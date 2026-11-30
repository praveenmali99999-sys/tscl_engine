"""Local/test-only SQLite scenario persistence prototype (WS-06).

DESIGN ONLY — NO PRODUCTION DATABASE PROVISIONED.

Security & provenance invariants enforced by LocalScenarioRepository:
1. Local-only boundary: accepts ``":memory:"`` or a plain local filesystem path ONLY;
   rejects all remote/network database URIs (PostgreSQL, MySQL, D1, HTTP, libsql, etc.).
2. Forward-only versioned migrations with deterministic SHA-256 checksum verification.
3. Strict tenant isolation: cross-tenant reads/writes raise ``PermissionError`` and
   record a ``DENY`` event in ``audit_events``; listings strictly scope to ``tenant_id``.
4. Disclosure-tier access guard: callers below a record's ``DisclosureTier`` (e.g., an
   ``L2_CUSTOMER_AUTHORIZED`` caller accessing ``L4_CONFIDENTIAL_FOUNDER``) are denied
   with ``PermissionError`` and logged as ``DENY`` in ``audit_events``.
5. Immutable calculation provenance: ``engine_version``, ``input_sha256``,
   ``lowest_evidence_grade``, and ``governance_json`` are stored immutably (protected by
   SQLite triggers) and cryptographically verified on every read.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any

from tscl_engine import __version__
from tscl_engine.core.audit import compute_canonical_hash
from tscl_engine.core.evidence import (
    DisclosureTier,
    EvidenceGrade,
    ValidationGateStatus,
    evaluate_governance_gates,
)
from tscl_engine.persistence.schema import (
    DISCLOSURE_TIER_RANK,
    MIGRATIONS,
    AuditEventRecord,
    CalculationProvenance,
    RetentionClass,
    ScenarioDetail,
    ScenarioEntityRecord,
    ScenarioVersionDiff,
    ScenarioVersionRecord,
    TenantIsolationMode,
    allowed_tiers_for_caller,
    is_disclosure_tier_allowed,
    utc_now_iso,
)

_FORBIDDEN_URI_PREFIXES: tuple[str, ...] = (
    "postgresql://",
    "postgres://",
    "mysql://",
    "mariadb://",
    "mongodb://",
    "redis://",
    "http://",
    "https://",
    "ws://",
    "wss://",
    "d1://",
    "libsql://",
    "sqlite://",
    "sqlite+aiosqlite://",
    "file:",
    "//",
)


def _validate_local_db_path(db_path: str | Path) -> str:
    """Allow strictly ``:memory:`` or a plain local filesystem path; reject URIs."""
    raw = str(db_path).strip()
    if not raw:
        raise ValueError("db_path must be ':memory:' or a non-empty local file path.")
    if raw == ":memory:":
        return raw

    lowered = raw.lower()
    if "://" in lowered or lowered.startswith(_FORBIDDEN_URI_PREFIXES):
        raise ValueError(
            "LocalScenarioRepository accepts only ':memory:' or a local filesystem path; "
            f"remote or URI database targets are strictly prohibited (received: {raw!r})."
        )
    if "?" in raw and ("mode=" in lowered or "cache=" in lowered):
        raise ValueError(
            f"SQLite URI query parameters are not permitted in local prototype path: {raw!r}."
        )
    return str(Path(raw))


def _canonical_json(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)


def _compute_dict_diff(
    base: dict[str, Any] | None,
    target: dict[str, Any] | None,
) -> dict[str, dict[str, Any]]:
    """Compute deterministic key-level differences between two dictionaries."""
    base_map = base or {}
    target_map = target or {}
    diffs: dict[str, dict[str, Any]] = {}
    for key in sorted(set(base_map.keys()) | set(target_map.keys())):
        b_val = base_map.get(key)
        t_val = target_map.get(key)
        if b_val != t_val:
            diffs[key] = {"base": b_val, "target": t_val}
    return diffs


class LocalScenarioRepository:
    """Local/test-only SQLite prototype implementing WS-06 persistence invariants."""

    def __init__(self, db_path: str | Path = ":memory:") -> None:
        self._db_path = _validate_local_db_path(db_path)
        self._conn = sqlite3.connect(self._db_path, uri=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA foreign_keys = ON")
        if self._db_path != ":memory:":
            self._conn.execute("PRAGMA journal_mode = WAL")

    @property
    def db_path(self) -> str:
        """Resolved local SQLite path or ``:memory:``."""
        return self._db_path

    def close(self) -> None:
        """Close the underlying local SQLite connection."""
        self._conn.close()

    def __enter__(self) -> LocalScenarioRepository:
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()

    # ------------------------------------------------------------------
    # Forward-Only Migrations
    # ------------------------------------------------------------------

    def apply_migrations(self, *, target_version: int | None = None) -> list[int]:
        """Idempotently apply forward-only DDL migrations up to target_version.

        Returns the sorted list of all applied migration version numbers.
        """
        if target_version is not None and target_version < 1:
            raise ValueError("target_version must be >= 1 when specified.")

        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version INTEGER PRIMARY KEY,
                    name TEXT NOT NULL,
                    checksum_sha256 TEXT NOT NULL CHECK (length(checksum_sha256) = 64),
                    applied_at_utc TEXT NOT NULL
                )
                """
            )

        applied_rows = self._conn.execute(
            "SELECT version, name, checksum_sha256 FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        applied_map: dict[int, tuple[str, str]] = {
            int(row["version"]): (str(row["name"]), str(row["checksum_sha256"]))
            for row in applied_rows
        }

        for step in MIGRATIONS:
            if target_version is not None and step.version > target_version:
                break
            if step.version in applied_map:
                recorded_name, recorded_checksum = applied_map[step.version]
                if recorded_checksum != step.checksum_sha256:
                    raise RuntimeError(
                        f"Migration checksum mismatch for v{step.version} ({recorded_name}): "
                        f"expected {step.checksum_sha256}, found {recorded_checksum}."
                    )
                continue

            with self._conn:
                for sql in step.sql_statements:
                    self._conn.execute(sql)
                self._conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, checksum_sha256, applied_at_utc)
                    VALUES (?, ?, ?, ?)
                    """,
                    (step.version, step.name, step.checksum_sha256, utc_now_iso()),
                )

        return self.get_applied_migration_versions()

    def get_applied_migration_versions(self) -> list[int]:
        """Return sorted list of migration versions currently recorded in schema_migrations."""
        rows = self._conn.execute(
            "SELECT version FROM schema_migrations ORDER BY version ASC"
        ).fetchall()
        return [int(row["version"]) for row in rows]

    def _has_soft_archive_columns(self) -> bool:
        cols = {
            str(row["name"])
            for row in self._conn.execute("PRAGMA table_info(scenarios)").fetchall()
        }
        return "archived_at_utc" in cols and "archive_reason" in cols

    # ------------------------------------------------------------------
    # Audit Helper (Append-Only, Zero Secret/Payload Logging)
    # ------------------------------------------------------------------

    def _record_audit_event(
        self,
        *,
        tenant_id: str,
        actor_id: str,
        caller_max_tier: DisclosureTier,
        action: str,
        resource_type: str,
        resource_id: str,
        decision: str,
        reason: str,
    ) -> AuditEventRecord:
        event = AuditEventRecord(
            event_id=f"aud_{uuid.uuid4().hex}",
            occurred_at_utc=utc_now_iso(),
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            decision=decision,
            reason=reason,
        )
        with self._conn:
            self._conn.execute(
                """
                INSERT INTO audit_events (
                    event_id, occurred_at_utc, tenant_id, actor_id, caller_max_tier,
                    action, resource_type, resource_id, decision, reason
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    event.event_id,
                    event.occurred_at_utc,
                    event.tenant_id,
                    event.actor_id,
                    event.caller_max_tier.value,
                    event.action,
                    event.resource_type,
                    event.resource_id,
                    event.decision,
                    event.reason,
                ),
            )
        return event

    def list_audit_events(
        self,
        *,
        tenant_id: str | None = None,
        decision: str | None = None,
    ) -> list[AuditEventRecord]:
        """Return recorded audit events filtered optionally by tenant_id and decision."""
        clauses: list[str] = []
        params: list[Any] = []
        if tenant_id is not None:
            clauses.append("tenant_id = ?")
            params.append(tenant_id)
        if decision is not None:
            clauses.append("decision = ?")
            params.append(decision)
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = self._conn.execute(
            f"SELECT * FROM audit_events {where_sql} ORDER BY occurred_at_utc ASC, rowid ASC",
            params,
        ).fetchall()
        return [
            AuditEventRecord(
                event_id=str(r["event_id"]),
                occurred_at_utc=str(r["occurred_at_utc"]),
                tenant_id=str(r["tenant_id"]),
                actor_id=str(r["actor_id"]),
                caller_max_tier=DisclosureTier(r["caller_max_tier"]),
                action=str(r["action"]),
                resource_type=str(r["resource_type"]),
                resource_id=str(r["resource_id"]),
                decision=str(r["decision"]),
                reason=str(r["reason"]),
            )
            for r in rows
        ]

    # ------------------------------------------------------------------
    # Tenant Management
    # ------------------------------------------------------------------

    def register_tenant(
        self,
        *,
        tenant_id: str,
        display_name: str,
        isolation_mode: TenantIsolationMode = TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        data_residency_region: str = "IN",
    ) -> None:
        """Register a tenant boundary record before storing tenant-scoped scenarios."""
        if not tenant_id.strip():
            raise ValueError("tenant_id must be non-empty.")
        if not display_name.strip():
            raise ValueError("display_name must be non-empty.")
        if not data_residency_region.strip():
            raise ValueError("data_residency_region must be non-empty.")
        with self._conn:
            self._conn.execute(
                """
                INSERT OR IGNORE INTO tenants (
                    tenant_id, display_name, isolation_mode, data_residency_region, created_at_utc
                ) VALUES (?, ?, ?, ?, ?)
                """,
                (
                    tenant_id.strip(),
                    display_name.strip(),
                    isolation_mode.value,
                    data_residency_region.strip(),
                    utc_now_iso(),
                ),
            )

    # ------------------------------------------------------------------
    # Scenario CRUD & Immutable Versioning
    # ------------------------------------------------------------------

    def create_scenario(
        self,
        *,
        tenant_id: str,
        scenario_name: str,
        workflow_type: str,
        disclosure_tier: DisclosureTier,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        retention_class: RetentionClass = RetentionClass.STANDARD_90D,
        tags: list[str] | None = None,
        scenario_id: str | None = None,
    ) -> ScenarioEntityRecord:
        """Create a tenant-scoped scenario container with disclosure-tier enforcement."""
        if disclosure_tier == DisclosureTier.L5_PROHIBITED:
            raise ValueError("L5_PROHIBITED scenarios cannot be persisted.")

        resolved_id = scenario_id or f"scn_{uuid.uuid4().hex[:16]}"
        if not is_disclosure_tier_allowed(caller_max_tier, disclosure_tier):
            self._record_audit_event(
                tenant_id=tenant_id,
                actor_id=actor_id,
                caller_max_tier=caller_max_tier,
                action="create_scenario",
                resource_type="scenario",
                resource_id=resolved_id,
                decision="DENY",
                reason=f"caller_tier_{caller_max_tier.value}_cannot_create_{disclosure_tier.value}",
            )
            raise PermissionError(
                f"Caller disclosure tier {caller_max_tier.value} is not authorized to "
                f"create {disclosure_tier.value} scenarios."
            )

        now = utc_now_iso()
        clean_tags = sorted(set(tags or []))
        record = ScenarioEntityRecord(
            scenario_id=resolved_id,
            tenant_id=tenant_id,
            scenario_name=scenario_name,
            workflow_type=workflow_type,
            disclosure_tier=disclosure_tier,
            retention_class=retention_class,
            tags=clean_tags,
            created_by=actor_id,
            created_at_utc=now,
            updated_at_utc=now,
            archived_at_utc=None,
            archive_reason=None,
            latest_version_number=0,
        )

        with self._conn:
            self._conn.execute(
                """
                INSERT INTO scenarios (
                    scenario_id, tenant_id, scenario_name, workflow_type,
                    disclosure_tier, retention_class, tags_json,
                    created_by, created_at_utc, updated_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record.scenario_id,
                    record.tenant_id,
                    record.scenario_name,
                    record.workflow_type,
                    record.disclosure_tier.value,
                    record.retention_class.value,
                    _canonical_json(record.tags),
                    record.created_by,
                    record.created_at_utc,
                    record.updated_at_utc,
                ),
            )

        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="create_scenario",
            resource_type="scenario",
            resource_id=record.scenario_id,
            decision="ALLOW",
            reason="scenario_created",
        )
        return record

    def _row_to_scenario_entity(self, row: sqlite3.Row) -> ScenarioEntityRecord:
        keys = set(row.keys())
        max_ver_row = self._conn.execute(
            """
            SELECT COALESCE(MAX(version_number), 0) AS max_ver
            FROM scenario_versions
            WHERE tenant_id = ? AND scenario_id = ?
            """,
            (row["tenant_id"], row["scenario_id"]),
        ).fetchone()
        latest_ver = int(max_ver_row["max_ver"]) if max_ver_row is not None else 0
        return ScenarioEntityRecord(
            scenario_id=str(row["scenario_id"]),
            tenant_id=str(row["tenant_id"]),
            scenario_name=str(row["scenario_name"]),
            workflow_type=str(row["workflow_type"]),
            disclosure_tier=DisclosureTier(row["disclosure_tier"]),
            retention_class=RetentionClass(row["retention_class"]),
            tags=json.loads(str(row["tags_json"])),
            created_by=str(row["created_by"]),
            created_at_utc=str(row["created_at_utc"]),
            updated_at_utc=str(row["updated_at_utc"]),
            archived_at_utc=row["archived_at_utc"] if "archived_at_utc" in keys else None,
            archive_reason=row["archive_reason"] if "archive_reason" in keys else None,
            latest_version_number=latest_ver,
        )

    def _row_to_version_record(self, row: sqlite3.Row) -> ScenarioVersionRecord:
        input_payload = json.loads(str(row["input_payload_json"]))
        l2_result_payload = json.loads(str(row["l2_result_json"]))
        l4_raw = row["l4_result_json"]
        l4_result_payload = json.loads(str(l4_raw)) if l4_raw is not None else None
        governance = ValidationGateStatus.model_validate_json(str(row["governance_json"]))
        provenance = CalculationProvenance(
            engine_version=str(row["engine_version"]),
            module=str(row["module"]),
            calculated_at_utc=str(row["calculated_at_utc"]),
            input_sha256=str(row["input_sha256"]),
            lowest_evidence_grade=EvidenceGrade(row["lowest_evidence_grade"]),
            source_ids=json.loads(str(row["source_ids_json"])),
            governance=governance,
        )
        return ScenarioVersionRecord(
            version_id=str(row["version_id"]),
            scenario_id=str(row["scenario_id"]),
            tenant_id=str(row["tenant_id"]),
            version_number=int(row["version_number"]),
            disclosure_tier=DisclosureTier(row["disclosure_tier"]),
            provenance=provenance,
            input_payload=input_payload,
            l2_result_payload=l2_result_payload,
            l4_result_payload=l4_result_payload,
            notes=row["notes"],
            created_by=str(row["created_by"]),
            created_at_utc=str(row["created_at_utc"]),
        )

    def _fetch_verified_scenario_row(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        action: str,
    ) -> sqlite3.Row:
        row = self._conn.execute(
            "SELECT * FROM scenarios WHERE scenario_id = ?",
            (scenario_id,),
        ).fetchone()
        if row is None:
            raise KeyError(f"Scenario {scenario_id!r} not found.")

        if str(row["tenant_id"]) != tenant_id:
            self._record_audit_event(
                tenant_id=tenant_id,
                actor_id=actor_id,
                caller_max_tier=caller_max_tier,
                action=action,
                resource_type="scenario",
                resource_id=scenario_id,
                decision="DENY",
                reason="cross_tenant_access_denied",
            )
            raise PermissionError(
                f"Cross-tenant access denied for scenario {scenario_id!r}."
            )

        scenario_tier = DisclosureTier(row["disclosure_tier"])
        if not is_disclosure_tier_allowed(caller_max_tier, scenario_tier):
            self._record_audit_event(
                tenant_id=tenant_id,
                actor_id=actor_id,
                caller_max_tier=caller_max_tier,
                action=action,
                resource_type="scenario",
                resource_id=scenario_id,
                decision="DENY",
                reason=(
                    f"insufficient_disclosure_tier_"
                    f"{caller_max_tier.value}_for_{scenario_tier.value}"
                ),
            )
            raise PermissionError(
                f"Access denied: caller tier {caller_max_tier.value} cannot access "
                f"{scenario_tier.value} scenario {scenario_id!r}."
            )

        return row

    def add_scenario_version(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        disclosure_tier: DisclosureTier,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        module: str,
        input_payload: dict[str, Any],
        l2_result_payload: dict[str, Any],
        l4_result_payload: dict[str, Any] | None = None,
        lowest_evidence_grade: EvidenceGrade = EvidenceGrade.E0,
        governance: ValidationGateStatus | None = None,
        source_ids: list[str] | None = None,
        engine_version: str = __version__,
        notes: str | None = None,
        calculated_at_utc: str | None = None,
    ) -> ScenarioVersionRecord:
        """Append a new immutable version snapshot with cryptographic provenance."""
        if disclosure_tier == DisclosureTier.L5_PROHIBITED:
            raise ValueError("L5_PROHIBITED versions cannot be persisted.")

        scenario_row = self._fetch_verified_scenario_row(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="add_scenario_version",
        )
        scenario_tier = DisclosureTier(scenario_row["disclosure_tier"])

        if DISCLOSURE_TIER_RANK[disclosure_tier] > DISCLOSURE_TIER_RANK[scenario_tier]:
            raise ValueError(
                f"Version disclosure_tier ({disclosure_tier.value}) cannot exceed parent "
                f"scenario disclosure_tier ({scenario_tier.value})."
            )

        if not is_disclosure_tier_allowed(caller_max_tier, disclosure_tier):
            self._record_audit_event(
                tenant_id=tenant_id,
                actor_id=actor_id,
                caller_max_tier=caller_max_tier,
                action="add_scenario_version",
                resource_type="scenario_version",
                resource_id=scenario_id,
                decision="DENY",
                reason=(
                    f"insufficient_disclosure_tier_"
                    f"{caller_max_tier.value}_for_{disclosure_tier.value}"
                ),
            )
            raise PermissionError(
                f"Caller tier {caller_max_tier.value} cannot write "
                f"{disclosure_tier.value} version."
            )

        resolved_governance = governance or evaluate_governance_gates(
            math_ok=True,
            engineering_evidence_grades=[lowest_evidence_grade],
            commercial_evidence_grades=[lowest_evidence_grade],
        )
        now = utc_now_iso()
        calc_ts = calculated_at_utc or now
        input_hash = compute_canonical_hash(input_payload)
        provenance = CalculationProvenance(
            engine_version=engine_version,
            module=module,
            calculated_at_utc=calc_ts,
            input_sha256=input_hash,
            lowest_evidence_grade=lowest_evidence_grade,
            source_ids=sorted(set(source_ids or [])),
            governance=resolved_governance,
        )

        with self._conn:
            max_row = self._conn.execute(
                """
                SELECT COALESCE(MAX(version_number), 0) AS max_ver
                FROM scenario_versions
                WHERE tenant_id = ? AND scenario_id = ?
                """,
                (tenant_id, scenario_id),
            ).fetchone()
            next_version = int(max_row["max_ver"]) + 1
            version_record = ScenarioVersionRecord(
                version_id=f"ver_{uuid.uuid4().hex[:16]}",
                scenario_id=scenario_id,
                tenant_id=tenant_id,
                version_number=next_version,
                disclosure_tier=disclosure_tier,
                provenance=provenance,
                input_payload=input_payload,
                l2_result_payload=l2_result_payload,
                l4_result_payload=l4_result_payload,
                notes=notes,
                created_by=actor_id,
                created_at_utc=now,
            )

            self._conn.execute(
                """
                INSERT INTO scenario_versions (
                    version_id, scenario_id, tenant_id, version_number,
                    disclosure_tier, engine_version, module, calculated_at_utc,
                    input_sha256, lowest_evidence_grade, source_ids_json,
                    governance_json, input_payload_json, l2_result_json,
                    l4_result_json, notes, created_by, created_at_utc
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    version_record.version_id,
                    version_record.scenario_id,
                    version_record.tenant_id,
                    version_record.version_number,
                    version_record.disclosure_tier.value,
                    version_record.provenance.engine_version,
                    version_record.provenance.module,
                    version_record.provenance.calculated_at_utc,
                    version_record.provenance.input_sha256,
                    version_record.provenance.lowest_evidence_grade.value,
                    _canonical_json(version_record.provenance.source_ids),
                    version_record.provenance.governance.model_dump_json(),
                    _canonical_json(version_record.input_payload),
                    _canonical_json(version_record.l2_result_payload),
                    (
                        _canonical_json(version_record.l4_result_payload)
                        if version_record.l4_result_payload is not None
                        else None
                    ),
                    version_record.notes,
                    version_record.created_by,
                    version_record.created_at_utc,
                ),
            )
            self._conn.execute(
                "UPDATE scenarios SET updated_at_utc = ? WHERE tenant_id = ? AND scenario_id = ?",
                (now, tenant_id, scenario_id),
            )

        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="add_scenario_version",
            resource_type="scenario_version",
            resource_id=version_record.version_id,
            decision="ALLOW",
            reason=f"version_{next_version}_appended",
        )
        return version_record

    def _load_verified_versions(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        action: str,
    ) -> list[ScenarioVersionRecord]:
        rows = self._conn.execute(
            """
            SELECT * FROM scenario_versions
            WHERE tenant_id = ? AND scenario_id = ?
            ORDER BY version_number ASC
            """,
            (tenant_id, scenario_id),
        ).fetchall()

        versions: list[ScenarioVersionRecord] = []
        for row in rows:
            ver_tier = DisclosureTier(row["disclosure_tier"])
            if not is_disclosure_tier_allowed(caller_max_tier, ver_tier):
                self._record_audit_event(
                    tenant_id=tenant_id,
                    actor_id=actor_id,
                    caller_max_tier=caller_max_tier,
                    action=action,
                    resource_type="scenario_version",
                    resource_id=str(row["version_id"]),
                    decision="DENY",
                    reason=(
                        f"insufficient_disclosure_tier_"
                        f"{caller_max_tier.value}_for_{ver_tier.value}"
                    ),
                )
                raise PermissionError(
                    f"Caller tier {caller_max_tier.value} cannot read "
                    f"{ver_tier.value} version {row['version_id']!r}."
                )
            if (
                row["l4_result_json"] is not None
                and caller_max_tier != DisclosureTier.L4_CONFIDENTIAL_FOUNDER
            ):
                self._record_audit_event(
                    tenant_id=tenant_id,
                    actor_id=actor_id,
                    caller_max_tier=caller_max_tier,
                    action=action,
                    resource_type="scenario_version",
                    resource_id=str(row["version_id"]),
                    decision="DENY",
                    reason="raw_l4_payload_access_denied",
                )
                raise PermissionError(
                    "Raw L4 confidential payloads cannot be read by non-L4 callers."
                )
            versions.append(self._row_to_version_record(row))
        return versions

    def get_scenario(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
    ) -> ScenarioDetail:
        """Fetch a scenario and its immutable verified versions under tenant & tier guards."""
        row = self._fetch_verified_scenario_row(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="get_scenario",
        )
        versions = self._load_verified_versions(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="get_scenario",
        )
        entity = self._row_to_scenario_entity(row)
        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="get_scenario",
            resource_type="scenario",
            resource_id=scenario_id,
            decision="ALLOW",
            reason="scenario_read",
        )
        return ScenarioDetail(scenario=entity, versions=versions)

    def list_scenarios(
        self,
        *,
        tenant_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        include_archived: bool = False,
    ) -> list[ScenarioEntityRecord]:
        """List scenarios strictly scoped to tenant_id and caller's authorized tiers."""
        tiers = allowed_tiers_for_caller(caller_max_tier)
        if not tiers:
            self._record_audit_event(
                tenant_id=tenant_id,
                actor_id=actor_id,
                caller_max_tier=caller_max_tier,
                action="list_scenarios",
                resource_type="scenario",
                resource_id="*",
                decision="DENY",
                reason="no_readable_tiers",
            )
            return []

        placeholders = ", ".join("?" for _ in tiers)
        params: list[Any] = [tenant_id, *(t.value for t in tiers)]
        archive_clause = ""
        if not include_archived and self._has_soft_archive_columns():
            archive_clause = "AND archived_at_utc IS NULL"

        rows = self._conn.execute(
            f"""
            SELECT * FROM scenarios
            WHERE tenant_id = ?
              AND disclosure_tier IN ({placeholders})
              {archive_clause}
            ORDER BY updated_at_utc DESC, scenario_id ASC
            """,
            params,
        ).fetchall()

        results = [self._row_to_scenario_entity(r) for r in rows]
        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="list_scenarios",
            resource_type="scenario",
            resource_id="*",
            decision="ALLOW",
            reason=f"listed_{len(results)}_scenarios",
        )
        return results

    def archive_scenario(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        reason: str,
    ) -> ScenarioEntityRecord:
        """Soft-archive a scenario (requires migration v2)."""
        if not self._has_soft_archive_columns():
            raise RuntimeError("Migration v2 must be applied before soft-archiving scenarios.")
        if not reason.strip():
            raise ValueError("archive reason must be non-empty.")

        self._fetch_verified_scenario_row(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="archive_scenario",
        )
        now = utc_now_iso()
        with self._conn:
            self._conn.execute(
                """
                UPDATE scenarios
                SET archived_at_utc = ?, archive_reason = ?, updated_at_utc = ?
                WHERE tenant_id = ? AND scenario_id = ?
                """,
                (now, reason.strip(), now, tenant_id, scenario_id),
            )
        updated_row = self._conn.execute(
            "SELECT * FROM scenarios WHERE tenant_id = ? AND scenario_id = ?",
            (tenant_id, scenario_id),
        ).fetchone()
        assert updated_row is not None
        entity = self._row_to_scenario_entity(updated_row)
        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="archive_scenario",
            resource_type="scenario",
            resource_id=scenario_id,
            decision="ALLOW",
            reason="scenario_soft_archived",
        )
        return entity

    # ------------------------------------------------------------------
    # Version Comparison & Redaction-Safe Export
    # ------------------------------------------------------------------

    def compare_scenario_versions(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        base_version: int,
        target_version: int,
        caller_max_tier: DisclosureTier,
        actor_id: str,
    ) -> ScenarioVersionDiff:
        """Compare two immutable versions of a scenario with disclosure-tier enforcement."""
        self._fetch_verified_scenario_row(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="compare_scenario_versions",
        )
        versions = self._load_verified_versions(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="compare_scenario_versions",
        )
        by_num = {v.version_number: v for v in versions}
        if base_version not in by_num:
            raise KeyError(f"Base version {base_version} not found for scenario {scenario_id!r}.")
        if target_version not in by_num:
            raise KeyError(
                f"Target version {target_version} not found for scenario {scenario_id!r}."
            )

        v_base = by_num[base_version]
        v_target = by_num[target_version]

        l4_diffs: dict[str, dict[str, Any]] | None = None
        if caller_max_tier == DisclosureTier.L4_CONFIDENTIAL_FOUNDER and (
            v_base.l4_result_payload is not None or v_target.l4_result_payload is not None
        ):
            l4_diffs = _compute_dict_diff(v_base.l4_result_payload, v_target.l4_result_payload)

        diff = ScenarioVersionDiff(
            scenario_id=scenario_id,
            tenant_id=tenant_id,
            base_version_number=base_version,
            target_version_number=target_version,
            engine_version_changed=(
                v_base.provenance.engine_version != v_target.provenance.engine_version
            ),
            base_engine_version=v_base.provenance.engine_version,
            target_engine_version=v_target.provenance.engine_version,
            input_hash_changed=(
                v_base.provenance.input_sha256 != v_target.provenance.input_sha256
            ),
            base_input_sha256=v_base.provenance.input_sha256,
            target_input_sha256=v_target.provenance.input_sha256,
            base_lowest_evidence_grade=v_base.provenance.lowest_evidence_grade,
            target_lowest_evidence_grade=v_target.provenance.lowest_evidence_grade,
            input_diffs=_compute_dict_diff(v_base.input_payload, v_target.input_payload),
            l2_result_diffs=_compute_dict_diff(
                v_base.l2_result_payload, v_target.l2_result_payload
            ),
            l4_result_diffs=l4_diffs,
        )

        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="compare_scenario_versions",
            resource_type="scenario",
            resource_id=scenario_id,
            decision="ALLOW",
            reason=f"compared_v{base_version}_to_v{target_version}",
        )
        return diff

    def _resolve_export_tier(
        self,
        *,
        tenant_id: str,
        actor_id: str,
        caller_max_tier: DisclosureTier,
        export_tier: DisclosureTier | None,
        action: str,
        resource_id: str,
    ) -> DisclosureTier:
        effective = export_tier or caller_max_tier
        if not is_disclosure_tier_allowed(caller_max_tier, effective):
            self._record_audit_event(
                tenant_id=tenant_id,
                actor_id=actor_id,
                caller_max_tier=caller_max_tier,
                action=action,
                resource_type="scenario_export",
                resource_id=resource_id,
                decision="DENY",
                reason=f"export_tier_{effective.value}_exceeds_caller_{caller_max_tier.value}",
            )
            raise PermissionError(
                f"Requested export tier {effective.value} exceeds caller tier "
                f"{caller_max_tier.value}."
            )
        return effective

    def export_scenario_json(
        self,
        *,
        tenant_id: str,
        scenario_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        version_number: int | None = None,
        export_tier: DisclosureTier | None = None,
    ) -> str:
        """Export a single scenario and its version(s) as canonical JSON.

        Enforces tenant isolation and caller authorization. When ``export_tier`` is below
        ``L4_CONFIDENTIAL_FOUNDER`` (e.g., Founder exporting an L2 customer-safe projection,
        or an L2 caller exporting an L2 scenario), all ``l4_result_payload`` fields are
        strictly stripped from the output.
        """
        effective_tier = self._resolve_export_tier(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            export_tier=export_tier,
            action="export_scenario_json",
            resource_id=scenario_id,
        )
        row = self._fetch_verified_scenario_row(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="export_scenario_json",
        )
        versions = self._load_verified_versions(
            tenant_id=tenant_id,
            scenario_id=scenario_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            action="export_scenario_json",
        )
        if version_number is not None:
            versions = [v for v in versions if v.version_number == version_number]
            if not versions:
                raise KeyError(
                    f"Version {version_number} not found for scenario {scenario_id!r}."
                )

        include_l4 = effective_tier == DisclosureTier.L4_CONFIDENTIAL_FOUNDER
        serialized_versions: list[dict[str, Any]] = []
        for ver in versions:
            ver_dict = ver.model_dump(mode="json")
            if not include_l4:
                ver_dict.pop("l4_result_payload", None)
                ver_dict["l4_payload_stripped"] = True
            serialized_versions.append(ver_dict)

        entity = self._row_to_scenario_entity(row)
        payload = {
            "schema_format": "tscl_scenario_export_v1",
            "export_disclosure_tier": effective_tier.value,
            "scenario": entity.model_dump(mode="json"),
            "versions": serialized_versions,
        }

        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="export_scenario_json",
            resource_type="scenario",
            resource_id=scenario_id,
            decision="ALLOW",
            reason=f"exported_json_{effective_tier.value}",
        )
        return json.dumps(payload, indent=2, sort_keys=True)

    def export_scenarios_csv(
        self,
        *,
        tenant_id: str,
        caller_max_tier: DisclosureTier,
        actor_id: str,
        export_tier: DisclosureTier | None = None,
        include_archived: bool = False,
    ) -> str:
        """Export tenant-scoped authorized scenarios (latest version) as RFC-4180 CSV.

        Omits ``l4_result_json`` completely whenever the effective export tier is below
        ``L4_CONFIDENTIAL_FOUNDER``.
        """
        effective_tier = self._resolve_export_tier(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            export_tier=export_tier,
            action="export_scenarios_csv",
            resource_id="*",
        )
        scenarios = self.list_scenarios(
            tenant_id=tenant_id,
            caller_max_tier=caller_max_tier,
            actor_id=actor_id,
            include_archived=include_archived,
        )

        include_l4 = effective_tier == DisclosureTier.L4_CONFIDENTIAL_FOUNDER
        fieldnames = [
            "scenario_id",
            "tenant_id",
            "scenario_name",
            "workflow_type",
            "disclosure_tier",
            "retention_class",
            "archived_at_utc",
            "version_number",
            "engine_version",
            "input_sha256",
            "lowest_evidence_grade",
            "governance_json",
            "input_payload_json",
            "l2_result_json",
        ]
        if include_l4:
            fieldnames.append("l4_result_json")

        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=fieldnames, lineterminator="\n")
        writer.writeheader()

        for scn in scenarios:
            versions = self._load_verified_versions(
                tenant_id=tenant_id,
                scenario_id=scn.scenario_id,
                caller_max_tier=caller_max_tier,
                actor_id=actor_id,
                action="export_scenarios_csv",
            )
            latest = versions[-1] if versions else None
            row_dict: dict[str, Any] = {
                "scenario_id": scn.scenario_id,
                "tenant_id": scn.tenant_id,
                "scenario_name": scn.scenario_name,
                "workflow_type": scn.workflow_type,
                "disclosure_tier": scn.disclosure_tier.value,
                "retention_class": scn.retention_class.value,
                "archived_at_utc": scn.archived_at_utc or "",
                "version_number": str(latest.version_number) if latest else "",
                "engine_version": latest.provenance.engine_version if latest else "",
                "input_sha256": latest.provenance.input_sha256 if latest else "",
                "lowest_evidence_grade": (
                    latest.provenance.lowest_evidence_grade.value if latest else ""
                ),
                "governance_json": (
                    latest.provenance.governance.model_dump_json() if latest else ""
                ),
                "input_payload_json": (
                    _canonical_json(latest.input_payload) if latest else ""
                ),
                "l2_result_json": (
                    _canonical_json(latest.l2_result_payload) if latest else ""
                ),
            }
            if include_l4:
                row_dict["l4_result_json"] = (
                    _canonical_json(latest.l4_result_payload)
                    if latest and latest.l4_result_payload is not None
                    else ""
                )
            writer.writerow(row_dict)

        self._record_audit_event(
            tenant_id=tenant_id,
            actor_id=actor_id,
            caller_max_tier=caller_max_tier,
            action="export_scenarios_csv",
            resource_type="scenario_export",
            resource_id="*",
            decision="ALLOW",
            reason=f"exported_csv_{len(scenarios)}_rows_{effective_tier.value}",
        )
        return buf.getvalue()
