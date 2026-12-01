"""Versioned persistence schema contracts, disclosure access policies, and SQLite DDL migrations.

DESIGN ONLY — NO PRODUCTION DATABASE PROVISIONED.

This module defines strict Pydantic v2 contracts and explicit forward-only SQLite DDL
migrations for local development and automated testing of TharScale scenario persistence
(GitHub Issue #14 / WS-06). It never opens network sockets, provisions cloud services,
or stores production credentials or customer records.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from enum import StrEnum
from typing import Any

from pydantic import Field, field_validator, model_validator

from tscl_engine import __version__
from tscl_engine.core.audit import compute_canonical_hash
from tscl_engine.core.evidence import DisclosureTier, EvidenceGrade, ValidationGateStatus
from tscl_engine.core.models import StrictModel


class PersistenceEngineOption(StrEnum):
    """Evaluated persistence engine candidates for the WS-06 database decision gate."""

    NO_DATABASE_BROWSER_ONLY = "NO_DATABASE_BROWSER_ONLY"
    LOCAL_SQLITE_JSON = "LOCAL_SQLITE_JSON"
    CLOUDFLARE_D1 = "CLOUDFLARE_D1"
    MANAGED_POSTGRESQL = "MANAGED_POSTGRESQL"


class RetentionClass(StrEnum):
    """Data retention and deletion lifecycle classifications."""

    EPHEMERAL_SESSION = "EPHEMERAL_SESSION"
    STANDARD_90D = "STANDARD_90D"
    AUDIT_7Y_INDIA_COMPLIANCE = "AUDIT_7Y_INDIA_COMPLIANCE"


class TenantIsolationMode(StrEnum):
    """Tenant boundary enforcement models across lifecycle phases."""

    SINGLE_TENANT_FOUNDER = "SINGLE_TENANT_FOUNDER"
    MULTI_TENANT_ROW_ISOLATED = "MULTI_TENANT_ROW_ISOLATED"


DISCLOSURE_TIER_RANK: dict[DisclosureTier, int] = {
    DisclosureTier.L1_PUBLIC: 1,
    DisclosureTier.L2_CUSTOMER_AUTHORIZED: 2,
    DisclosureTier.L3_INTERNAL_ENGINEERING: 3,
    DisclosureTier.L4_CONFIDENTIAL_FOUNDER: 4,
    DisclosureTier.L5_PROHIBITED: 5,
}

ALLOWED_PERSISTED_TIERS: tuple[DisclosureTier, ...] = (
    DisclosureTier.L1_PUBLIC,
    DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    DisclosureTier.L3_INTERNAL_ENGINEERING,
    DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
)


def is_disclosure_tier_allowed(
    caller_max_tier: DisclosureTier,
    record_tier: DisclosureTier,
) -> bool:
    """Return True iff caller_max_tier is authorized to access record_tier.

    L5_PROHIBITED is never permitted for persistence or retrieval by any caller.
    """
    if record_tier == DisclosureTier.L5_PROHIBITED:
        return False
    if caller_max_tier == DisclosureTier.L5_PROHIBITED:
        return False
    return DISCLOSURE_TIER_RANK[caller_max_tier] >= DISCLOSURE_TIER_RANK[record_tier]


def allowed_tiers_for_caller(caller_max_tier: DisclosureTier) -> tuple[DisclosureTier, ...]:
    """Return all persistable disclosure tiers readable by caller_max_tier."""
    return tuple(
        tier
        for tier in ALLOWED_PERSISTED_TIERS
        if is_disclosure_tier_allowed(caller_max_tier, tier)
    )


def utc_now_iso() -> str:
    """Return a timezone-aware ISO-8601 UTC timestamp."""
    return datetime.now(timezone.utc).isoformat()


def _reject_l5_prohibited(tier: DisclosureTier) -> DisclosureTier:
    if tier == DisclosureTier.L5_PROHIBITED:
        raise ValueError(
            "L5_PROHIBITED data is strictly forbidden from scenario persistence."
        )
    return tier


class CalculationProvenance(StrictModel):
    """Immutable calculation provenance attached to every persisted scenario version."""

    engine_version: str = Field(
        default=__version__,
        min_length=1,
        description="Semantic version of tscl_engine that produced this calculation.",
    )
    module: str = Field(
        min_length=1,
        description="Originating calculation module or workflow entrypoint.",
    )
    calculated_at_utc: str = Field(
        default_factory=utc_now_iso,
        min_length=1,
        description="UTC ISO-8601 timestamp when calculation ran.",
    )
    input_sha256: str = Field(
        pattern=r"^[a-f0-9]{64}$",
        description="Deterministic SHA-256 hex digest of canonical input_payload.",
    )
    lowest_evidence_grade: EvidenceGrade = Field(
        description="Conservative minimum E0-E5 evidence grade across inputs.",
    )
    source_ids: list[str] = Field(
        default_factory=list,
        description="Referenced TSCL source register IDs, sorted and deduplicated.",
    )
    governance: ValidationGateStatus = Field(
        description="Four-gate governance status (founder_approval never self-approves).",
    )


class DisclosureAccessPolicy(StrictModel):
    """Classification, retention, residency, access-control, and recovery policy per entity."""

    entity_name: str = Field(min_length=1)
    disclosure_tier: DisclosureTier
    retention_class: RetentionClass
    tenant_isolation_mode: TenantIsolationMode
    india_data_residency_required: bool = Field(
        default=True,
        description="True when Indian DPDP Act / sovereign residency pinning is required.",
    )
    allowed_roles: list[str] = Field(
        min_length=1,
        description="Least-privilege RBAC roles permitted to access this entity.",
    )
    encryption_at_rest_required: bool = Field(default=True)
    audit_reads: bool = Field(default=True)
    audit_writes: bool = Field(default=True)
    backup_rpo_minutes: int = Field(ge=0)
    backup_rto_minutes: int = Field(ge=0)

    @field_validator("disclosure_tier")
    @classmethod
    def _validate_tier(cls, v: DisclosureTier) -> DisclosureTier:
        return _reject_l5_prohibited(v)

    def allows_caller(self, caller_max_tier: DisclosureTier) -> bool:
        """Check whether a caller with caller_max_tier satisfies this entity's tier."""
        return is_disclosure_tier_allowed(caller_max_tier, self.disclosure_tier)


class ScenarioEntityRecord(StrictModel):
    """Top-level tenant-scoped scenario container metadata."""

    scenario_id: str = Field(min_length=1)
    tenant_id: str = Field(min_length=1)
    scenario_name: str = Field(min_length=1)
    workflow_type: str = Field(min_length=1)
    disclosure_tier: DisclosureTier
    retention_class: RetentionClass = Field(default=RetentionClass.STANDARD_90D)
    tags: list[str] = Field(default_factory=list)
    created_by: str = Field(min_length=1)
    created_at_utc: str = Field(default_factory=utc_now_iso)
    updated_at_utc: str = Field(default_factory=utc_now_iso)
    archived_at_utc: str | None = Field(default=None)
    archive_reason: str | None = Field(default=None)
    latest_version_number: int = Field(default=0, ge=0)

    @field_validator("disclosure_tier")
    @classmethod
    def _validate_tier(cls, v: DisclosureTier) -> DisclosureTier:
        return _reject_l5_prohibited(v)


class ScenarioVersionRecord(StrictModel):
    """Immutable versioned snapshot of inputs, L2/L4 outputs, and provenance."""

    version_id: str = Field(min_length=1)
    scenario_id: str = Field(min_length=1)
    tenant_id: str = Field(min_length=1)
    version_number: int = Field(ge=1)
    disclosure_tier: DisclosureTier
    provenance: CalculationProvenance
    input_payload: dict[str, Any]
    l2_result_payload: dict[str, Any]
    l4_result_payload: dict[str, Any] | None = Field(default=None)
    notes: str | None = Field(default=None)
    created_by: str = Field(min_length=1)
    created_at_utc: str = Field(default_factory=utc_now_iso)

    @field_validator("disclosure_tier")
    @classmethod
    def _validate_tier(cls, v: DisclosureTier) -> DisclosureTier:
        return _reject_l5_prohibited(v)

    @model_validator(mode="after")
    def _validate_invariants(self) -> ScenarioVersionRecord:
        if (
            self.l4_result_payload is not None
            and self.disclosure_tier != DisclosureTier.L4_CONFIDENTIAL_FOUNDER
        ):
            raise ValueError(
                "l4_result_payload may only be stored on L4_CONFIDENTIAL_FOUNDER records."
            )
        expected_hash = compute_canonical_hash(self.input_payload)
        if self.provenance.input_sha256 != expected_hash:
            raise ValueError(
                "Provenance input_sha256 does not match canonical hash of input_payload."
            )
        return self


class ScenarioDetail(StrictModel):
    """Scenario container paired with its ordered immutable version history."""

    scenario: ScenarioEntityRecord
    versions: list[ScenarioVersionRecord] = Field(default_factory=list)


class ScenarioVersionDiff(StrictModel):
    """Deterministic comparison between two immutable versions of the same scenario."""

    scenario_id: str = Field(min_length=1)
    tenant_id: str = Field(min_length=1)
    base_version_number: int = Field(ge=1)
    target_version_number: int = Field(ge=1)
    engine_version_changed: bool
    base_engine_version: str = Field(min_length=1)
    target_engine_version: str = Field(min_length=1)
    input_hash_changed: bool
    base_input_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    target_input_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    base_lowest_evidence_grade: EvidenceGrade
    target_lowest_evidence_grade: EvidenceGrade
    input_diffs: dict[str, dict[str, Any]] = Field(default_factory=dict)
    l2_result_diffs: dict[str, dict[str, Any]] = Field(default_factory=dict)
    l4_result_diffs: dict[str, dict[str, Any]] | None = Field(default=None)


class AuditEventRecord(StrictModel):
    """Append-only persistence access audit log record (never stores secrets or bodies)."""

    event_id: str = Field(min_length=1)
    occurred_at_utc: str = Field(default_factory=utc_now_iso)
    tenant_id: str = Field(min_length=1)
    actor_id: str = Field(min_length=1)
    caller_max_tier: DisclosureTier
    action: str = Field(min_length=1)
    resource_type: str = Field(min_length=1)
    resource_id: str = Field(min_length=1)
    decision: str = Field(pattern=r"^(ALLOW|DENY)$")
    reason: str = Field(min_length=1)


class PersistenceMigrationStep(StrictModel):
    """Explicit forward-only SQL DDL migration step with deterministic checksum."""

    version: int = Field(ge=1)
    name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    sql_statements: tuple[str, ...] = Field(min_length=1)
    checksum_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")


def _build_migration(
    *,
    version: int,
    name: str,
    description: str,
    sql_statements: tuple[str, ...],
) -> PersistenceMigrationStep:
    canonical_sql = "\n;\n".join(stmt.strip() for stmt in sql_statements)
    checksum = hashlib.sha256(canonical_sql.encode("utf-8")).hexdigest()
    return PersistenceMigrationStep(
        version=version,
        name=name,
        description=description,
        sql_statements=sql_statements,
        checksum_sha256=checksum,
    )


_V1_STATEMENTS: tuple[str, ...] = (
    """
    CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        checksum_sha256 TEXT NOT NULL CHECK (length(checksum_sha256) = 64),
        applied_at_utc TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS tenants (
        tenant_id TEXT PRIMARY KEY CHECK (length(trim(tenant_id)) > 0),
        display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
        isolation_mode TEXT NOT NULL CHECK (
            isolation_mode IN ('SINGLE_TENANT_FOUNDER', 'MULTI_TENANT_ROW_ISOLATED')
        ),
        data_residency_region TEXT NOT NULL DEFAULT 'IN' CHECK (length(trim(data_residency_region)) > 0),
        created_at_utc TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS scenarios (
        scenario_id TEXT PRIMARY KEY CHECK (length(trim(scenario_id)) > 0),
        tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE RESTRICT,
        scenario_name TEXT NOT NULL CHECK (length(trim(scenario_name)) > 0),
        workflow_type TEXT NOT NULL CHECK (length(trim(workflow_type)) > 0),
        disclosure_tier TEXT NOT NULL CHECK (
            disclosure_tier IN (
                'L1_PUBLIC',
                'L2_CUSTOMER_AUTHORIZED',
                'L3_INTERNAL_ENGINEERING',
                'L4_CONFIDENTIAL_FOUNDER'
            )
        ),
        retention_class TEXT NOT NULL CHECK (
            retention_class IN (
                'EPHEMERAL_SESSION',
                'STANDARD_90D',
                'AUDIT_7Y_INDIA_COMPLIANCE'
            )
        ),
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL CHECK (length(trim(created_by)) > 0),
        created_at_utc TEXT NOT NULL,
        updated_at_utc TEXT NOT NULL,
        UNIQUE (tenant_id, scenario_id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS scenario_versions (
        version_id TEXT PRIMARY KEY CHECK (length(trim(version_id)) > 0),
        scenario_id TEXT NOT NULL,
        tenant_id TEXT NOT NULL,
        version_number INTEGER NOT NULL CHECK (version_number >= 1),
        disclosure_tier TEXT NOT NULL CHECK (
            disclosure_tier IN (
                'L1_PUBLIC',
                'L2_CUSTOMER_AUTHORIZED',
                'L3_INTERNAL_ENGINEERING',
                'L4_CONFIDENTIAL_FOUNDER'
            )
        ),
        engine_version TEXT NOT NULL CHECK (length(trim(engine_version)) > 0),
        module TEXT NOT NULL CHECK (length(trim(module)) > 0),
        calculated_at_utc TEXT NOT NULL,
        input_sha256 TEXT NOT NULL CHECK (length(input_sha256) = 64),
        lowest_evidence_grade TEXT NOT NULL CHECK (
            lowest_evidence_grade IN ('E0', 'E1', 'E2', 'E3', 'E4', 'E5')
        ),
        source_ids_json TEXT NOT NULL DEFAULT '[]',
        governance_json TEXT NOT NULL,
        input_payload_json TEXT NOT NULL,
        l2_result_json TEXT NOT NULL,
        l4_result_json TEXT,
        notes TEXT,
        created_by TEXT NOT NULL CHECK (length(trim(created_by)) > 0),
        created_at_utc TEXT NOT NULL,
        FOREIGN KEY (tenant_id, scenario_id)
            REFERENCES scenarios(tenant_id, scenario_id)
            ON DELETE RESTRICT,
        UNIQUE (tenant_id, scenario_id, version_number),
        CHECK (
            l4_result_json IS NULL
            OR disclosure_tier = 'L4_CONFIDENTIAL_FOUNDER'
        )
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS audit_events (
        event_id TEXT PRIMARY KEY CHECK (length(trim(event_id)) > 0),
        occurred_at_utc TEXT NOT NULL,
        tenant_id TEXT NOT NULL CHECK (length(trim(tenant_id)) > 0),
        actor_id TEXT NOT NULL CHECK (length(trim(actor_id)) > 0),
        caller_max_tier TEXT NOT NULL CHECK (
            caller_max_tier IN (
                'L1_PUBLIC',
                'L2_CUSTOMER_AUTHORIZED',
                'L3_INTERNAL_ENGINEERING',
                'L4_CONFIDENTIAL_FOUNDER',
                'L5_PROHIBITED'
            )
        ),
        action TEXT NOT NULL CHECK (length(trim(action)) > 0),
        resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) > 0),
        resource_id TEXT NOT NULL CHECK (length(trim(resource_id)) > 0),
        decision TEXT NOT NULL CHECK (decision IN ('ALLOW', 'DENY')),
        reason TEXT NOT NULL CHECK (length(trim(reason)) > 0)
    )
    """,
    """
    CREATE TRIGGER IF NOT EXISTS trg_scenario_versions_no_update
    BEFORE UPDATE ON scenario_versions
    BEGIN
        SELECT RAISE(ABORT, 'scenario_versions records are immutable and cannot be updated');
    END
    """,
    """
    CREATE TRIGGER IF NOT EXISTS trg_scenario_versions_no_delete
    BEFORE DELETE ON scenario_versions
    BEGIN
        SELECT RAISE(ABORT, 'scenario_versions records are immutable and cannot be deleted');
    END
    """,
    """
    CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_update
    BEFORE UPDATE ON audit_events
    BEGIN
        SELECT RAISE(ABORT, 'audit_events records are append-only and cannot be updated');
    END
    """,
    """
    CREATE TRIGGER IF NOT EXISTS trg_audit_events_no_delete
    BEFORE DELETE ON audit_events
    BEGIN
        SELECT RAISE(ABORT, 'audit_events records are append-only and cannot be deleted');
    END
    """,
)

_V2_STATEMENTS: tuple[str, ...] = (
    "ALTER TABLE scenarios ADD COLUMN archived_at_utc TEXT",
    "ALTER TABLE scenarios ADD COLUMN archive_reason TEXT",
    """
    CREATE INDEX IF NOT EXISTS idx_scenarios_tenant_archived
    ON scenarios (tenant_id, archived_at_utc, updated_at_utc)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_scenario_versions_tenant_scenario
    ON scenario_versions (tenant_id, scenario_id, version_number)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_scenario_versions_input_hash
    ON scenario_versions (tenant_id, input_sha256)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_audit_events_tenant_time
    ON audit_events (tenant_id, occurred_at_utc)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_audit_events_decision
    ON audit_events (decision, occurred_at_utc)
    """,
)

MIGRATIONS: tuple[PersistenceMigrationStep, ...] = (
    _build_migration(
        version=1,
        name="001_initial_persistence_schema",
        description=(
            "Create schema_migrations, tenants, scenarios, immutable scenario_versions, "
            "and append-only audit_events tables with FK, disclosure-tier, and immutability guards."
        ),
        sql_statements=_V1_STATEMENTS,
    ),
    _build_migration(
        version=2,
        name="002_indexes_and_soft_archive",
        description=(
            "Add soft-archive metadata columns to scenarios and create tenant-scoped "
            "query, provenance hash, and audit indexes."
        ),
        sql_statements=_V2_STATEMENTS,
    ),
)

DEFAULT_DISCLOSURE_ACCESS_POLICIES: tuple[DisclosureAccessPolicy, ...] = (
    DisclosureAccessPolicy(
        entity_name="public_l1_reference_catalog",
        disclosure_tier=DisclosureTier.L1_PUBLIC,
        retention_class=RetentionClass.STANDARD_90D,
        tenant_isolation_mode=TenantIsolationMode.SINGLE_TENANT_FOUNDER,
        india_data_residency_required=False,
        allowed_roles=["ANONYMOUS", "CUSTOMER_L2", "ENGINEER_L3", "FOUNDER_L4"],
        encryption_at_rest_required=False,
        audit_reads=False,
        audit_writes=True,
        backup_rpo_minutes=1440,
        backup_rto_minutes=240,
    ),
    DisclosureAccessPolicy(
        entity_name="customer_l2_offer_scenarios",
        disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
        retention_class=RetentionClass.STANDARD_90D,
        tenant_isolation_mode=TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        india_data_residency_required=True,
        allowed_roles=["CUSTOMER_L2", "ENGINEER_L3", "FOUNDER_L4"],
        encryption_at_rest_required=True,
        audit_reads=True,
        audit_writes=True,
        backup_rpo_minutes=60,
        backup_rto_minutes=120,
    ),
    DisclosureAccessPolicy(
        entity_name="engineering_l3_compute_power_scenarios",
        disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
        retention_class=RetentionClass.STANDARD_90D,
        tenant_isolation_mode=TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        india_data_residency_required=True,
        allowed_roles=["ENGINEER_L3", "FOUNDER_L4"],
        encryption_at_rest_required=True,
        audit_reads=True,
        audit_writes=True,
        backup_rpo_minutes=60,
        backup_rto_minutes=120,
    ),
    DisclosureAccessPolicy(
        entity_name="founder_l4_commercial_financial_scenarios",
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        retention_class=RetentionClass.AUDIT_7Y_INDIA_COMPLIANCE,
        tenant_isolation_mode=TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        india_data_residency_required=True,
        allowed_roles=["FOUNDER_L4"],
        encryption_at_rest_required=True,
        audit_reads=True,
        audit_writes=True,
        backup_rpo_minutes=15,
        backup_rto_minutes=60,
    ),
    DisclosureAccessPolicy(
        entity_name="security_and_persistence_audit_events",
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        retention_class=RetentionClass.AUDIT_7Y_INDIA_COMPLIANCE,
        tenant_isolation_mode=TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        india_data_residency_required=True,
        allowed_roles=["FOUNDER_L4"],
        encryption_at_rest_required=True,
        audit_reads=True,
        audit_writes=True,
        backup_rpo_minutes=15,
        backup_rto_minutes=60,
    ),
)
