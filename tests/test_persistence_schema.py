"""Deterministic schema, migration, security, provenance, and export tests for WS-06.

Tests strictly run against local/in-memory SQLite only — zero cloud services provisioned.
"""

from __future__ import annotations

import csv
import io
import json
import sqlite3
from pathlib import Path

import pytest

from tscl_engine import __version__
from tscl_engine.core import (
    DisclosureTier,
    EvidenceGrade,
    GateState,
    evaluate_governance_gates,
)
from tscl_engine.persistence import (
    DEFAULT_DISCLOSURE_ACCESS_POLICIES,
    MIGRATIONS,
    DisclosureAccessPolicy,
    LocalScenarioRepository,
    PersistenceEngineOption,
    RetentionClass,
    ScenarioEntityRecord,
    ScenarioVersionRecord,
    TenantIsolationMode,
    is_disclosure_tier_allowed,
)


def _sample_l2_input(streams: int = 42) -> dict[str, object]:
    return {
        "scenario_fixture": "E0-Synthetic-Pilot-Base",
        "peak_concurrent_streams": streams,
        "currency": "INR",
        "evidence_grade": "E0",
    }


def _sample_l2_result(monthly_price: str = "628800.00") -> dict[str, object]:
    return {
        "proposed_monthly_price_inr": monthly_price,
        "comparable_baseline_monthly_inr": "840000.00",
        "estimated_savings_fraction": "0.2514",
    }


def _sample_l4_result(
    delivery_cost: str = "471600.00",
    gross_margin: str = "157200.00",
) -> dict[str, object]:
    return {
        "internal_delivery_cost_monthly_inr": delivery_cost,
        "gross_margin_monthly_inr": gross_margin,
        "target_margin_fraction": "0.2500",
        "vendor_gpu_hourly_rate_usd": "1.85",
    }


def _setup_repo_with_two_tenants(db_path: str | Path = ":memory:") -> LocalScenarioRepository:
    repo = LocalScenarioRepository(db_path)
    repo.apply_migrations()
    repo.register_tenant(
        tenant_id="tenant-alpha",
        display_name="E0 Synthetic Tenant Alpha",
        isolation_mode=TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        data_residency_region="IN",
    )
    repo.register_tenant(
        tenant_id="tenant-beta",
        display_name="E0 Synthetic Tenant Beta",
        isolation_mode=TenantIsolationMode.MULTI_TENANT_ROW_ISOLATED,
        data_residency_region="IN",
    )
    return repo


# ---------------------------------------------------------------------------
# 1. Migration v1 -> v2, Idempotency & Schema Verification
# ---------------------------------------------------------------------------


def test_idempotent_migrations_v1_to_v2_and_schema_verification() -> None:
    with LocalScenarioRepository(":memory:") as repo:
        # Apply v1 only first
        applied_v1 = repo.apply_migrations(target_version=1)
        assert applied_v1 == [1]

        tables = {
            row["name"]
            for row in repo._conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            ).fetchall()
        }
        assert {
            "schema_migrations",
            "tenants",
            "scenarios",
            "scenario_versions",
            "audit_events",
        }.issubset(tables)

        fk_enabled = repo._conn.execute("PRAGMA foreign_keys").fetchone()[0]
        assert fk_enabled == 1

        v1_scenario_cols = {
            row["name"]
            for row in repo._conn.execute("PRAGMA table_info(scenarios)").fetchall()
        }
        assert "archived_at_utc" not in v1_scenario_cols
        assert "archive_reason" not in v1_scenario_cols

        # Upgrade forward v1 -> v2
        applied_v2 = repo.apply_migrations()
        assert applied_v2 == [1, 2]

        v2_scenario_cols = {
            row["name"]
            for row in repo._conn.execute("PRAGMA table_info(scenarios)").fetchall()
        }
        assert "archived_at_utc" in v2_scenario_cols
        assert "archive_reason" in v2_scenario_cols

        indexes = {
            row["name"]
            for row in repo._conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index'"
            ).fetchall()
        }
        assert {
            "idx_scenarios_tenant_archived",
            "idx_scenario_versions_tenant_scenario",
            "idx_scenario_versions_input_hash",
            "idx_audit_events_tenant_time",
            "idx_audit_events_decision",
        }.issubset(indexes)

        # Re-running apply_migrations is idempotent
        applied_again = repo.apply_migrations()
        assert applied_again == [1, 2]
        migration_count = repo._conn.execute(
            "SELECT COUNT(*) FROM schema_migrations"
        ).fetchone()[0]
        assert migration_count == len(MIGRATIONS) == 2


def test_migration_checksum_drift_is_detected() -> None:
    with LocalScenarioRepository(":memory:") as repo:
        repo.apply_migrations(target_version=1)
        with repo._conn:
            repo._conn.execute(
                "UPDATE schema_migrations SET checksum_sha256 = ? WHERE version = 1",
                ("0" * 64,),
            )
        with pytest.raises(RuntimeError, match="Migration checksum mismatch"):
            repo.apply_migrations()


def test_file_backed_local_sqlite_persistence_roundtrip(tmp_path: Path) -> None:
    db_file = tmp_path / "ws06_local_test.sqlite3"
    with _setup_repo_with_two_tenants(db_file) as repo:
        scn = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Local File Test Scenario",
            workflow_type="voice_ai_pilot",
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2_alpha",
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2_alpha",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot_l2",
            input_payload=_sample_l2_input(),
            l2_result_payload=_sample_l2_result(),
        )

    # Reopen from disk and verify persistence & idempotent migrations
    with LocalScenarioRepository(db_file) as reopened:
        assert reopened.apply_migrations() == [1, 2]
        detail = reopened.get_scenario(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2_alpha",
        )
        assert detail.scenario.scenario_name == "Local File Test Scenario"
        assert len(detail.versions) == 1
        assert detail.versions[0].provenance.engine_version == __version__


# ---------------------------------------------------------------------------
# 2. Reject Non-Local / Remote DB URIs
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "forbidden_uri",
    [
        "",
        "   ",
        "postgresql://user:pass@db.india.internal:5432/tscl",
        "postgres://localhost:5432/tscl",
        "mysql://root:pass@127.0.0.1:3306/tscl",
        "d1://cloudflare-account/tscl-prod-db",
        "libsql://tscl-db.turso.io",
        "https://api.cloudflare.com/client/v4/d1",
        "http://localhost:8080/db",
        "sqlite:///tmp/uri_not_allowed.db",
        "file:/tmp/test.db?mode=rwc",
        "//remote-host/share/tscl.sqlite",
    ],
)
def test_reject_non_local_or_remote_db_uri(forbidden_uri: str) -> None:
    with pytest.raises(ValueError):
        LocalScenarioRepository(forbidden_uri)


# ---------------------------------------------------------------------------
# 3. Tenant Isolation (Tenant A vs Tenant B)
# ---------------------------------------------------------------------------


def test_strict_tenant_isolation_blocks_cross_tenant_reads_writes_and_lists() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn_a = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Alpha L4 Founder Dossier",
            workflow_type="voice_ai_pilot",
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_alpha",
            retention_class=RetentionClass.AUDIT_7Y_INDIA_COMPLIANCE,
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn_a.scenario_id,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_alpha",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot",
            input_payload=_sample_l2_input(),
            l2_result_payload=_sample_l2_result(),
            l4_result_payload=_sample_l4_result(),
        )

        # Tenant B listing never sees Tenant A scenarios
        beta_list = repo.list_scenarios(
            tenant_id="tenant-beta",
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_beta",
        )
        assert beta_list == []

        # Tenant B direct read raises PermissionError and logs DENY
        with pytest.raises(PermissionError, match="Cross-tenant access denied"):
            repo.get_scenario(
                tenant_id="tenant-beta",
                scenario_id=scn_a.scenario_id,
                caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                actor_id="founder_beta",
            )

        # Tenant B version write raises PermissionError
        with pytest.raises(PermissionError, match="Cross-tenant access denied"):
            repo.add_scenario_version(
                tenant_id="tenant-beta",
                scenario_id=scn_a.scenario_id,
                disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                actor_id="founder_beta",
                module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot",
                input_payload=_sample_l2_input(99),
                l2_result_payload=_sample_l2_result(),
                l4_result_payload=_sample_l4_result(),
            )

        # Tenant B archive and export also denied
        with pytest.raises(PermissionError, match="Cross-tenant access denied"):
            repo.archive_scenario(
                tenant_id="tenant-beta",
                scenario_id=scn_a.scenario_id,
                caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                actor_id="founder_beta",
                reason="unauthorized attempt",
            )
        with pytest.raises(PermissionError, match="Cross-tenant access denied"):
            repo.export_scenario_json(
                tenant_id="tenant-beta",
                scenario_id=scn_a.scenario_id,
                caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                actor_id="founder_beta",
            )

        denies = repo.list_audit_events(tenant_id="tenant-beta", decision="DENY")
        assert len(denies) == 4
        assert all(ev.reason == "cross_tenant_access_denied" for ev in denies)


def test_foreign_key_blocks_unregistered_tenant() -> None:
    with LocalScenarioRepository(":memory:") as repo:
        repo.apply_migrations()
        with pytest.raises(sqlite3.IntegrityError):
            repo.create_scenario(
                tenant_id="unregistered-tenant",
                scenario_name="Orphan Scenario",
                workflow_type="power_thermal",
                disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
                caller_max_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
                actor_id="eng_l3",
            )


# ---------------------------------------------------------------------------
# 4. L1 / L2 / L3 / L4 Disclosure-Tier Enforcement & Audit DENY Logging
# ---------------------------------------------------------------------------


def test_disclosure_tier_enforcement_blocks_l2_and_l3_from_l4_with_audit_deny() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn_l2 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Customer L2 Offer Scenario",
            workflow_type="voice_ai_pilot_l2",
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        scn_l4 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Founder L4 Margin & IRR Model",
            workflow_type="voice_ai_pilot",
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            retention_class=RetentionClass.AUDIT_7Y_INDIA_COMPLIANCE,
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn_l4.scenario_id,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot",
            input_payload=_sample_l2_input(),
            l2_result_payload=_sample_l2_result(),
            l4_result_payload=_sample_l4_result(),
        )

        # L2 caller cannot create an L4 scenario
        with pytest.raises(PermissionError):
            repo.create_scenario(
                tenant_id="tenant-alpha",
                scenario_name="Escalated L4 Attempt",
                workflow_type="commercial_pricing",
                disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                actor_id="customer_l2",
            )

        # L2 caller denied reading L4 scenario + DENY logged
        with pytest.raises(PermissionError, match="Access denied"):
            repo.get_scenario(
                tenant_id="tenant-alpha",
                scenario_id=scn_l4.scenario_id,
                caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                actor_id="customer_l2",
            )

        # L3 engineer caller also denied reading L4 scenario + DENY logged
        with pytest.raises(PermissionError, match="Access denied"):
            repo.get_scenario(
                tenant_id="tenant-alpha",
                scenario_id=scn_l4.scenario_id,
                caller_max_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
                actor_id="engineer_l3",
            )

        # L2 list_scenarios returns only L2 scenario, never L4
        l2_visible = repo.list_scenarios(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        assert [s.scenario_id for s in l2_visible] == [scn_l2.scenario_id]

        # Founder L4 caller sees both L2 and L4 scenarios and reads L4 payload
        founder_visible = repo.list_scenarios(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )
        assert {s.scenario_id for s in founder_visible} == {
            scn_l2.scenario_id,
            scn_l4.scenario_id,
        }

        founder_detail = repo.get_scenario(
            tenant_id="tenant-alpha",
            scenario_id=scn_l4.scenario_id,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )
        assert founder_detail.versions[0].l4_result_payload == _sample_l4_result()

        # Verify DENY audit records exist and never leak sensitive payloads
        deny_events = repo.list_audit_events(tenant_id="tenant-alpha", decision="DENY")
        assert len(deny_events) == 3
        l2_read_denies = [
            ev
            for ev in deny_events
            if ev.action == "get_scenario"
            and ev.caller_max_tier == DisclosureTier.L2_CUSTOMER_AUTHORIZED
            and ev.resource_id == scn_l4.scenario_id
        ]
        assert len(l2_read_denies) == 1
        assert "L4_CONFIDENTIAL_FOUNDER" in l2_read_denies[0].reason
        assert "471600" not in json.dumps([ev.model_dump(mode="json") for ev in deny_events])


def test_l5_prohibited_and_l4_payload_on_l2_are_strictly_blocked() -> None:
    assert not is_disclosure_tier_allowed(
        DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        DisclosureTier.L5_PROHIBITED,
    )
    assert not is_disclosure_tier_allowed(
        DisclosureTier.L5_PROHIBITED,
        DisclosureTier.L1_PUBLIC,
    )

    with pytest.raises(ValueError, match="L5_PROHIBITED"):
        ScenarioEntityRecord(
            scenario_id="scn_bad",
            tenant_id="tenant-alpha",
            scenario_name="Forbidden L5",
            workflow_type="prohibited",
            disclosure_tier=DisclosureTier.L5_PROHIBITED,
            created_by="founder_l4",
        )

    with _setup_repo_with_two_tenants() as repo:
        scn_l2 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="L2 Only Scenario",
            workflow_type="voice_ai_pilot_l2",
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )
        with pytest.raises(ValueError, match="l4_result_payload"):
            repo.add_scenario_version(
                tenant_id="tenant-alpha",
                scenario_id=scn_l2.scenario_id,
                disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                actor_id="founder_l4",
                module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot_l2",
                input_payload=_sample_l2_input(),
                l2_result_payload=_sample_l2_result(),
                l4_result_payload=_sample_l4_result(),
            )


def test_default_disclosure_policies_and_engine_options() -> None:
    assert {opt.value for opt in PersistenceEngineOption} == {
        "NO_DATABASE_BROWSER_ONLY",
        "LOCAL_SQLITE_JSON",
        "CLOUDFLARE_D1",
        "MANAGED_POSTGRESQL",
    }
    l4_policy = next(
        p
        for p in DEFAULT_DISCLOSURE_ACCESS_POLICIES
        if p.entity_name == "founder_l4_commercial_financial_scenarios"
    )
    assert isinstance(l4_policy, DisclosureAccessPolicy)
    assert l4_policy.retention_class == RetentionClass.AUDIT_7Y_INDIA_COMPLIANCE
    assert l4_policy.india_data_residency_required is True
    assert l4_policy.allows_caller(DisclosureTier.L4_CONFIDENTIAL_FOUNDER) is True
    assert l4_policy.allows_caller(DisclosureTier.L2_CUSTOMER_AUTHORIZED) is False


# ---------------------------------------------------------------------------
# 5. Immutable Calculation Provenance & Version Comparison
# ---------------------------------------------------------------------------


def test_immutable_provenance_triggers_and_version_comparison() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Voice AI Pilot Sensitivity Run",
            workflow_type="voice_ai_pilot",
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )

        v1_gov = evaluate_governance_gates(
            math_ok=True,
            engineering_evidence_grades=[EvidenceGrade.E0],
            commercial_evidence_grades=[EvidenceGrade.E0],
        )
        v1 = repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot",
            input_payload=_sample_l2_input(streams=42),
            l2_result_payload=_sample_l2_result("628800.00"),
            l4_result_payload=_sample_l4_result("471600.00", "157200.00"),
            lowest_evidence_grade=EvidenceGrade.E0,
            governance=v1_gov,
            source_ids=["SRC-SYNTH-E0-01"],
            engine_version="0.2.0",
            notes="Baseline E0 run",
        )

        v2_gov = evaluate_governance_gates(
            math_ok=True,
            engineering_evidence_grades=[EvidenceGrade.E3],
            commercial_evidence_grades=[EvidenceGrade.E3],
        )
        v2 = repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot",
            input_payload=_sample_l2_input(streams=64),
            l2_result_payload=_sample_l2_result("912000.00"),
            l4_result_payload=_sample_l4_result("684000.00", "228000.00"),
            lowest_evidence_grade=EvidenceGrade.E3,
            governance=v2_gov,
            source_ids=["SRC-BENCH-E3-02", "SRC-QUOTE-E3-05"],
            engine_version="0.2.0",
            notes="Updated concurrency and E3 quotes",
        )

        assert v1.version_number == 1
        assert v2.version_number == 2
        assert v1.provenance.governance.founder_approval == GateState.PENDING
        assert v2.provenance.governance.engineering_validation == GateState.PASSED
        assert v2.provenance.governance.release_blocked is True

        # Database triggers block UPDATE and DELETE on scenario_versions & audit_events
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            repo._conn.execute(
                "UPDATE scenario_versions SET lowest_evidence_grade = 'E5' WHERE version_id = ?",
                (v1.version_id,),
            )
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            repo._conn.execute(
                "DELETE FROM scenario_versions WHERE version_id = ?",
                (v1.version_id,),
            )
        with pytest.raises(sqlite3.IntegrityError, match="append-only"):
            repo._conn.execute("DELETE FROM audit_events")

        # Compare v1 -> v2 as Founder L4
        diff = repo.compare_scenario_versions(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            base_version=1,
            target_version=2,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )
        assert diff.engine_version_changed is False
        assert diff.input_hash_changed is True
        assert diff.base_lowest_evidence_grade == EvidenceGrade.E0
        assert diff.target_lowest_evidence_grade == EvidenceGrade.E3
        assert diff.input_diffs["peak_concurrent_streams"] == {"base": 42, "target": 64}
        assert diff.l2_result_diffs["proposed_monthly_price_inr"] == {
            "base": "628800.00",
            "target": "912000.00",
        }
        assert diff.l4_result_diffs is not None
        assert diff.l4_result_diffs["gross_margin_monthly_inr"] == {
            "base": "157200.00",
            "target": "228000.00",
        }

        # L2 caller denied comparing L4 versions
        with pytest.raises(PermissionError):
            repo.compare_scenario_versions(
                tenant_id="tenant-alpha",
                scenario_id=scn.scenario_id,
                base_version=1,
                target_version=2,
                caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                actor_id="customer_l2",
            )


def test_provenance_hash_verification_catches_tampered_payload() -> None:
    with pytest.raises(ValueError, match="input_sha256 does not match"):
        ScenarioVersionRecord(
            version_id="ver_tampered",
            scenario_id="scn_1",
            tenant_id="tenant-alpha",
            version_number=1,
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            provenance={
                "engine_version": __version__,
                "module": "tscl_engine.workflows.voice_ai",
                "calculated_at_utc": "2026-11-30T00:00:00+00:00",
                "input_sha256": "a" * 64,
                "lowest_evidence_grade": EvidenceGrade.E0,
                "source_ids": [],
                "governance": evaluate_governance_gates(
                    math_ok=True,
                    engineering_evidence_grades=[EvidenceGrade.E0],
                    commercial_evidence_grades=[EvidenceGrade.E0],
                ),
            },
            input_payload=_sample_l2_input(),
            l2_result_payload=_sample_l2_result(),
            created_by="customer_l2",
        )


def test_soft_archive_lifecycle_excludes_archived_by_default() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Superseded Draft Scenario",
            workflow_type="power_thermal",
            disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            caller_max_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            actor_id="engineer_l3",
        )
        archived = repo.archive_scenario(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            caller_max_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            actor_id="engineer_l3",
            reason="Replaced by E3 thermal model",
        )
        assert archived.archived_at_utc is not None
        assert archived.archive_reason == "Replaced by E3 thermal model"

        active_only = repo.list_scenarios(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            actor_id="engineer_l3",
            include_archived=False,
        )
        assert active_only == []

        all_scenarios = repo.list_scenarios(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            actor_id="engineer_l3",
            include_archived=True,
        )
        assert len(all_scenarios) == 1
        assert all_scenarios[0].scenario_id == scn.scenario_id


# ---------------------------------------------------------------------------
# 6. Round-Trip JSON & CSV Export (L2 Strips L4 Confidential Payloads)
# ---------------------------------------------------------------------------


def test_roundtrip_json_and_csv_export_strips_l4_payloads_for_l2() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn_l2 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Customer Authorized Offer",
            workflow_type="voice_ai_pilot_l2",
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn_l2.scenario_id,
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot_l2",
            input_payload=_sample_l2_input(30),
            l2_result_payload=_sample_l2_result("450000.00"),
        )

        scn_l4 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Founder Confidential Economics",
            workflow_type="voice_ai_pilot",
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            retention_class=RetentionClass.AUDIT_7Y_INDIA_COMPLIANCE,
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn_l4.scenario_id,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot",
            input_payload=_sample_l2_input(42),
            l2_result_payload=_sample_l2_result("628800.00"),
            l4_result_payload=_sample_l4_result("471600.00", "157200.00"),
        )

        # 1) Founder full L4 JSON export preserves L4 confidential payload
        l4_json_text = repo.export_scenario_json(
            tenant_id="tenant-alpha",
            scenario_id=scn_l4.scenario_id,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )
        l4_parsed = json.loads(l4_json_text)
        assert l4_parsed["export_disclosure_tier"] == "L4_CONFIDENTIAL_FOUNDER"
        assert l4_parsed["versions"][0]["l4_result_payload"] == _sample_l4_result()

        # 2) Founder exporting L2 customer projection strips L4 payload completely
        l2_proj_json_text = repo.export_scenario_json(
            tenant_id="tenant-alpha",
            scenario_id=scn_l4.scenario_id,
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            export_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
        )
        l2_proj_parsed = json.loads(l2_proj_json_text)
        assert l2_proj_parsed["export_disclosure_tier"] == "L2_CUSTOMER_AUTHORIZED"
        assert "l4_result_payload" not in l2_proj_parsed["versions"][0]
        assert l2_proj_parsed["versions"][0]["l4_payload_stripped"] is True
        assert "internal_delivery_cost_monthly_inr" not in l2_proj_json_text
        assert "gross_margin_monthly_inr" not in l2_proj_json_text
        assert "471600.00" not in l2_proj_json_text
        assert l2_proj_parsed["versions"][0]["l2_result_payload"] == _sample_l2_result()

        # 3) L2 caller cannot export L4 scenario or escalate export_tier
        with pytest.raises(PermissionError):
            repo.export_scenario_json(
                tenant_id="tenant-alpha",
                scenario_id=scn_l4.scenario_id,
                caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                actor_id="customer_l2",
            )
        with pytest.raises(PermissionError):
            repo.export_scenario_json(
                tenant_id="tenant-alpha",
                scenario_id=scn_l2.scenario_id,
                caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                actor_id="customer_l2",
                export_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            )

        # 4) Round-trip CSV export: L4 Founder gets both rows + l4_result_json column
        l4_csv_text = repo.export_scenarios_csv(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
        )
        l4_rows = list(csv.DictReader(io.StringIO(l4_csv_text)))
        assert len(l4_rows) == 2
        assert "l4_result_json" in l4_rows[0]
        by_id = {row["scenario_id"]: row for row in l4_rows}
        assert json.loads(by_id[scn_l4.scenario_id]["l4_result_json"]) == _sample_l4_result()
        assert by_id[scn_l2.scenario_id]["l4_result_json"] == ""

        # 5) Round-trip CSV export as L2 caller: omits L4 scenarios AND strips l4_result_json column
        l2_csv_text = repo.export_scenarios_csv(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        l2_rows = list(csv.DictReader(io.StringIO(l2_csv_text)))
        assert len(l2_rows) == 1
        assert l2_rows[0]["scenario_id"] == scn_l2.scenario_id
        assert "l4_result_json" not in l2_rows[0]
        assert "internal_delivery_cost_monthly_inr" not in l2_csv_text
        assert "471600.00" not in l2_csv_text
        assert json.loads(l2_rows[0]["l2_result_json"]) == _sample_l2_result("450000.00")

        # 6) Founder L2-projected CSV export: omits l4_result_json column across all rows
        l2_proj_csv_text = repo.export_scenarios_csv(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            actor_id="founder_l4",
            export_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
        )
        l2_proj_rows = list(csv.DictReader(io.StringIO(l2_proj_csv_text)))
        assert len(l2_proj_rows) == 2
        assert "l4_result_json" not in l2_proj_rows[0]
        assert "internal_delivery_cost_monthly_inr" not in l2_proj_csv_text
        assert "gross_margin_monthly_inr" not in l2_proj_csv_text


def test_l1_through_l4_tier_ladder_and_l2_version_comparison() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn_l1 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="L1 Public Reference",
            workflow_type="public_reference",
            disclosure_tier=DisclosureTier.L1_PUBLIC,
            caller_max_tier=DisclosureTier.L1_PUBLIC,
            actor_id="public_catalog",
        )
        scn_l2 = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="L2 Customer Proposal",
            workflow_type="voice_ai_pilot_l2",
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn_l2.scenario_id,
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot_l2",
            input_payload=_sample_l2_input(30),
            l2_result_payload=_sample_l2_result("450000.00"),
        )
        repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn_l2.scenario_id,
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot_l2",
            input_payload=_sample_l2_input(40),
            l2_result_payload=_sample_l2_result("590000.00"),
        )

        # L1 caller sees L1 only and is denied L2 with DENY audit record
        l1_list = repo.list_scenarios(
            tenant_id="tenant-alpha",
            caller_max_tier=DisclosureTier.L1_PUBLIC,
            actor_id="anonymous",
        )
        assert [s.scenario_id for s in l1_list] == [scn_l1.scenario_id]
        with pytest.raises(PermissionError):
            repo.get_scenario(
                tenant_id="tenant-alpha",
                scenario_id=scn_l2.scenario_id,
                caller_max_tier=DisclosureTier.L1_PUBLIC,
                actor_id="anonymous",
            )

        # L2 caller compares its own L2 versions cleanly with l4_result_diffs=None
        l2_diff = repo.compare_scenario_versions(
            tenant_id="tenant-alpha",
            scenario_id=scn_l2.scenario_id,
            base_version=1,
            target_version=2,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        assert l2_diff.l4_result_diffs is None
        assert l2_diff.input_diffs["peak_concurrent_streams"] == {"base": 30, "target": 40}
        assert l2_diff.l2_result_diffs["proposed_monthly_price_inr"] == {
            "base": "450000.00",
            "target": "590000.00",
        }


def test_read_time_verification_rejects_corrupted_sqlite_input_payload() -> None:
    with _setup_repo_with_two_tenants() as repo:
        scn = repo.create_scenario(
            tenant_id="tenant-alpha",
            scenario_name="Tamper Detection Scenario",
            workflow_type="voice_ai_pilot_l2",
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
        )
        ver = repo.add_scenario_version(
            tenant_id="tenant-alpha",
            scenario_id=scn.scenario_id,
            disclosure_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            actor_id="customer_l2",
            module="tscl_engine.workflows.voice_ai.run_voice_ai_pilot_l2",
            input_payload=_sample_l2_input(42),
            l2_result_payload=_sample_l2_result(),
        )
        # Simulate offline disk corruption bypassing the SQLite immutability trigger
        with repo._conn:
            repo._conn.execute("DROP TRIGGER trg_scenario_versions_no_update")
            repo._conn.execute(
                "UPDATE scenario_versions SET input_payload_json = ? WHERE version_id = ?",
                (json.dumps(_sample_l2_input(999)), ver.version_id),
            )

        with pytest.raises(ValueError, match="input_sha256 does not match"):
            repo.get_scenario(
                tenant_id="tenant-alpha",
                scenario_id=scn.scenario_id,
                caller_max_tier=DisclosureTier.L2_CUSTOMER_AUTHORIZED,
                actor_id="customer_l2",
            )

