"""TSCL-DEV-010: Unit, Integration, Vendor-Neutrality & WS-04 Security Tests
for the AI Compute Economics Audit workflow (`tscl_engine.workflows.compute_audit`).

All test inputs are synthetic E0 fixtures unless explicitly testing >= E3 gate behavior.
"""

from __future__ import annotations

import ast
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.fixtures.e0_reference_fixtures import (
    e0_gpu_48g_nomig,
    e0_gpu_141g_mig,
    e0_power_input_colocation,
)
from tscl_engine import __version__
from tscl_engine.api import create_app
from tscl_engine.api.auth import (
    ENV_CUSTOMER_TOKEN,
    ENV_ENGINEER_TOKEN,
    ENV_FOUNDER_TOKEN,
)
from tscl_engine.core import (
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DisclosureTier,
    EvidenceGrade,
    GateState,
    PrecisionFormat,
    RedundancyMode,
)
from tscl_engine.workflows import (
    AuditCandidateOption,
    AuditEvidenceEntry,
    AuditOptionType,
    AuditPerformanceRequirements,
    AuditSensitivityPoint,
    ComputeEconomicsAuditInput,
    WorkloadDomain,
    project_compute_audit_l2_report,
    run_compute_economics_audit,
)

TEST_FOUNDER_TOKEN = "test-founder-l4-audit-token-010"
TEST_ENGINEER_TOKEN = "test-engineer-l3-audit-token-010"
TEST_CUSTOMER_TOKEN = "test-customer-l2-audit-token-010"

SECRET_VENDOR_LABEL = "INTERNAL-SECRET-GPU-VENDOR-XYZ"


def _high_volume_voice_audit_input() -> ComputeEconomicsAuditInput:
    """High-volume E0 Voice AI audit where dedicated GPU rental beats External API."""
    return ComputeEconomicsAuditInput(
        audit_id="AUDIT-E0-VOICE-HIGH",
        client_label="E0 Enterprise Voice AI Prospect",
        workload_domain=WorkloadDomain.VOICE_AI,
        currency=Currency.INR,
        billing_unit_label="audio_minute",
        monthly_billable_units=Decimal("600000"),
        peak_concurrent_streams=42,
        required_precision=PrecisionFormat.FP8,
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            historic_invoice_monthly=None,
            historic_invoice_unit_rate=None,
            projected_equivalent_monthly=Decimal("1500000"),
            projected_equivalent_unit_rate=Decimal("2.50"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
        tscl_target_margin_fraction=Decimal("0.25"),
        demand_evidence_grade=EvidenceGrade.E0,
        candidate_options=[
            AuditCandidateOption(
                option_id="opt_ext_api",
                option_label="External Managed Voice API",
                option_type=AuditOptionType.EXTERNAL_API,
                provider_label="External-API-Benchmark-Vendor",
                api_unit_rate=Decimal("2.50"),
                api_fixed_monthly_fee=Decimal("0"),
                evidence_grade=EvidenceGrade.E0,
                risk_notes=["Cross-border data residency requires legal review."],
            ),
            AuditCandidateOption(
                option_id="opt_gpu_rental_48g",
                option_label="Dedicated 48GB GPU Cloud Pod",
                option_type=AuditOptionType.THIRD_PARTY_GPU_RENTAL,
                provider_label=SECRET_VENDOR_LABEL,
                candidate_gpu=e0_gpu_48g_nomig(),
                streams_per_gpu_at_sla=Decimal("20"),
                model_vram_footprint_gb=Decimal("18"),
                kv_cache_gb_per_stream=Decimal("0.25"),
                vram_safety_headroom_fraction=Decimal("0.10"),
                target_utilization_cap=Decimal("0.85"),
                gpus_per_server=4,
                redundancy_mode=RedundancyMode.GPU_N_PLUS_K,
                redundancy_extra_gpus=1,
                gpu_hourly_rate=Decimal("1.25"),
                rate_currency=Currency.USD,
                fx_rate_to_target=Decimal("84.0"),
                billed_hours_per_month=Decimal("730"),
                committed_discount_fraction=Decimal("0.0"),
                egress_and_storage_monthly=Decimal("15000"),
                platform_fee_monthly=Decimal("10000"),
                rental_includes_power=True,
                additional_cost_items=[
                    CostLineItem(
                        cost_id="telecom_sip",
                        category=CostCategory.BANDWIDTH_TELECOM,
                        description="E0 SIP trunking & telemetry",
                        monthly_amount=Decimal("60000"),
                        includes_power=False,
                        evidence_grade=EvidenceGrade.E0,
                    ),
                    CostLineItem(
                        cost_id="ops_sre",
                        category=CostCategory.OPERATIONS_SUPPORT,
                        description="E0 SRE & monitoring allocation",
                        monthly_amount=Decimal("80000"),
                        includes_power=False,
                        evidence_grade=EvidenceGrade.E0,
                    ),
                ],
                evidence_grade=EvidenceGrade.E0,
            ),
            AuditCandidateOption(
                option_id="opt_colo_pod_141g",
                option_label="Colocation 141GB High-VRAM Pod (Metered Power)",
                option_type=AuditOptionType.COLOCATION_POD,
                provider_label="INTERNAL-SECRET-COLO-SITE-02",
                candidate_gpu=e0_gpu_141g_mig(),
                streams_per_gpu_at_sla=Decimal("55"),
                model_vram_footprint_gb=Decimal("18"),
                kv_cache_gb_per_stream=Decimal("0.25"),
                vram_safety_headroom_fraction=Decimal("0.10"),
                target_utilization_cap=Decimal("0.85"),
                gpus_per_server=4,
                redundancy_mode=RedundancyMode.GPU_N_PLUS_K,
                redundancy_extra_gpus=1,
                gpu_hourly_rate=Decimal("3.80"),
                rate_currency=Currency.USD,
                fx_rate_to_target=Decimal("84.0"),
                billed_hours_per_month=Decimal("730"),
                committed_discount_fraction=Decimal("0.10"),
                egress_and_storage_monthly=Decimal("20000"),
                platform_fee_monthly=Decimal("15000"),
                rental_includes_power=False,
                separate_power_input=e0_power_input_colocation(),
                additional_cost_items=[
                    CostLineItem(
                        cost_id="colo_ops",
                        category=CostCategory.OPERATIONS_SUPPORT,
                        description="E0 Colocation remote hands & SRE",
                        monthly_amount=Decimal("90000"),
                        includes_power=False,
                        evidence_grade=EvidenceGrade.E0,
                    ),
                ],
                evidence_grade=EvidenceGrade.E0,
            ),
        ],
    )


def _low_volume_external_api_wins_input() -> ComputeEconomicsAuditInput:
    """Low-volume E0 workload where EXTERNAL_API MUST win (strict vendor neutrality)."""
    return ComputeEconomicsAuditInput(
        audit_id="AUDIT-E0-LOW-VOL",
        client_label="E0 Early-Stage Voice Pilot",
        workload_domain=WorkloadDomain.VOICE_AI,
        currency=Currency.INR,
        billing_unit_label="audio_minute",
        monthly_billable_units=Decimal("50000"),
        peak_concurrent_streams=6,
        required_precision=PrecisionFormat.FP8,
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            projected_equivalent_monthly=Decimal("150000"),
            projected_equivalent_unit_rate=Decimal("3.00"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
        tscl_target_margin_fraction=Decimal("0.25"),
        candidate_options=[
            AuditCandidateOption(
                option_id="opt_ext_api",
                option_label="External Managed API",
                option_type=AuditOptionType.EXTERNAL_API,
                provider_label="External-API-Vendor",
                api_unit_rate=Decimal("2.50"),
                api_fixed_monthly_fee=Decimal("0"),
                evidence_grade=EvidenceGrade.E0,
            ),
            AuditCandidateOption(
                option_id="opt_gpu_rental",
                option_label="Dedicated 48GB GPU Pod (N+1)",
                option_type=AuditOptionType.THIRD_PARTY_GPU_RENTAL,
                provider_label=SECRET_VENDOR_LABEL,
                candidate_gpu=e0_gpu_48g_nomig(),
                streams_per_gpu_at_sla=Decimal("20"),
                model_vram_footprint_gb=Decimal("18"),
                kv_cache_gb_per_stream=Decimal("0.25"),
                gpus_per_server=4,
                redundancy_mode=RedundancyMode.GPU_N_PLUS_K,
                redundancy_extra_gpus=1,
                gpu_hourly_rate=Decimal("1.25"),
                rate_currency=Currency.USD,
                fx_rate_to_target=Decimal("84.0"),
                billed_hours_per_month=Decimal("730"),
                egress_and_storage_monthly=Decimal("15000"),
                platform_fee_monthly=Decimal("10000"),
                rental_includes_power=True,
                additional_cost_items=[
                    CostLineItem(
                        cost_id="ops_min",
                        category=CostCategory.OPERATIONS_SUPPORT,
                        description="Minimum managed SRE overhead",
                        monthly_amount=Decimal("60000"),
                        includes_power=False,
                        evidence_grade=EvidenceGrade.E0,
                    )
                ],
                evidence_grade=EvidenceGrade.E0,
            ),
        ],
    )


def _enterprise_70b_llm_infeasibility_input() -> ComputeEconomicsAuditInput:
    """70B LLM workload where 48GB GPU without tensor parallel MUST fail feasibility."""
    return ComputeEconomicsAuditInput(
        audit_id="AUDIT-E0-LLM-70B",
        client_label="E0 Enterprise 70B LLM Assistant",
        workload_domain=WorkloadDomain.ENTERPRISE_LLM,
        currency=Currency.USD,
        billing_unit_label="1M_tokens",
        monthly_billable_units=Decimal("4000"),
        peak_concurrent_streams=16,
        required_precision=PrecisionFormat.FP8,
        customer_baseline=CustomerBaseline(
            currency=Currency.USD,
            projected_equivalent_monthly=Decimal("12000"),
            projected_equivalent_unit_rate=Decimal("3.00"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
        tscl_target_margin_fraction=Decimal("0.25"),
        candidate_options=[
            AuditCandidateOption(
                option_id="opt_48g_no_tp",
                option_label="48GB Single-GPU Node (No Tensor Parallel)",
                option_type=AuditOptionType.THIRD_PARTY_GPU_RENTAL,
                provider_label=SECRET_VENDOR_LABEL,
                candidate_gpu=e0_gpu_48g_nomig(),
                streams_per_gpu_at_sla=Decimal("8"),
                model_vram_footprint_gb=Decimal("70"),
                kv_cache_gb_per_stream=Decimal("1.5"),
                allow_tensor_parallel=False,
                gpu_hourly_rate=Decimal("1.25"),
                rate_currency=Currency.USD,
                billed_hours_per_month=Decimal("730"),
                rental_includes_power=True,
                evidence_grade=EvidenceGrade.E0,
            ),
            AuditCandidateOption(
                option_id="opt_141g_single",
                option_label="141GB High-VRAM GPU Pod",
                option_type=AuditOptionType.THIRD_PARTY_GPU_RENTAL,
                provider_label="INTERNAL-HOPPER-VENDOR",
                candidate_gpu=e0_gpu_141g_mig(),
                streams_per_gpu_at_sla=Decimal("12"),
                model_vram_footprint_gb=Decimal("70"),
                kv_cache_gb_per_stream=Decimal("1.5"),
                allow_tensor_parallel=False,
                gpus_per_server=4,
                redundancy_mode=RedundancyMode.GPU_N_PLUS_K,
                redundancy_extra_gpus=1,
                gpu_hourly_rate=Decimal("2.80"),
                rate_currency=Currency.USD,
                billed_hours_per_month=Decimal("730"),
                egress_and_storage_monthly=Decimal("250"),
                platform_fee_monthly=Decimal("200"),
                rental_includes_power=True,
                evidence_grade=EvidenceGrade.E0,
            ),
            AuditCandidateOption(
                option_id="opt_ext_llm_api",
                option_label="External Frontier LLM API",
                option_type=AuditOptionType.EXTERNAL_API,
                provider_label="External-LLM-API",
                api_unit_rate=Decimal("2.75"),
                api_fixed_monthly_fee=Decimal("0"),
                evidence_grade=EvidenceGrade.E0,
            ),
        ],
    )


def _make_secured_client() -> TestClient:
    app = create_app(
        founder_token=TEST_FOUNDER_TOKEN,
        engineer_token=TEST_ENGINEER_TOKEN,
        customer_token=TEST_CUSTOMER_TOKEN,
    )
    return TestClient(app)


# ---------------------------------------------------------------------------
# 1. Vendor Neutrality & Core Calculation Proof Tests
# ---------------------------------------------------------------------------


def test_vendor_neutrality_low_volume_recommends_external_api() -> None:
    res = run_compute_economics_audit(_low_volume_external_api_wins_input())

    assert res.disclosure_tier == DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    assert res.feasible_option_count == 2
    assert res.recommended_option_id == "opt_ext_api"
    assert res.recommended_option_type == AuditOptionType.EXTERNAL_API
    assert res.vendor_neutral_external_api_preferred is True
    assert res.evaluated_options[0].option_id == "opt_ext_api"
    assert res.evaluated_options[0].rank == 1
    assert res.evaluated_options[0].proposed_client_monthly_cost == Decimal("125000.00")
    assert res.evaluated_options[0].cost_per_delivered_unit == Decimal("2.5000")
    assert res.evaluated_options[1].rank == 2
    assert res.evaluated_options[1].proposed_client_monthly_cost > Decimal("125000.00")
    assert res.governance.founder_approval == GateState.PENDING
    assert res.governance.release_blocked is True
    assert res.production_commitment_authorized is False
    assert res.capex_commitment_authorized is False
    assert "External API" in res.recommendation_rationale
    assert "UNVERIFIED / INDICATIVE DISCLAIMER (`E0`)" in res.markdown_brief_l2


def test_vendor_neutrality_high_volume_recommends_dedicated_gpu_with_exact_decimal_math() -> None:
    res = run_compute_economics_audit(_high_volume_voice_audit_input())

    assert res.feasible_option_count == 3
    assert res.recommended_option_id == "opt_gpu_rental_48g"
    assert res.recommended_option_type == AuditOptionType.THIRD_PARTY_GPU_RENTAL
    assert res.vendor_neutral_external_api_preferred is False

    top = res.evaluated_options[0]
    assert top.rank == 1
    # Must match the canonical Voice AI E0 fixture math exactly (reusing pricing & rental engines):
    # 4 GPUs * 730h * 1.25 USD * 84 INR = 306,600 + 15,000 + 10,000 = 331,600 rental
    # + 60,000 telecom + 80,000 ops = 471,600 internal delivery cost
    # / (1 - 0.25) = 628,800.00 client monthly price; unit = 1.0480 INR/min; savings = 871,200.00
    assert top.compute_sizing is not None
    assert top.compute_sizing.total_allocated_gpus == 4
    assert top.internal_delivery_cost_monthly == Decimal("471600.00")
    assert top.proposed_client_monthly_cost == Decimal("628800.00")
    assert top.cost_per_delivered_unit == Decimal("1.0480")
    assert top.estimated_savings_vs_baseline_monthly == Decimal("871200.00")

    # Verify Colocation Pod computed separate metered power
    colo = next(o for o in res.evaluated_options if o.option_id == "opt_colo_pod_141g")
    assert colo.feasible is True
    assert colo.power_economics is not None
    assert colo.power_economics.monthly_electricity_cost > Decimal("0")
    assert colo.power_economics.total_facility_load_kw > Decimal("0")

    # Verify L2 projection carries facility_load_kw for colo but strips all L4 fields
    l2 = project_compute_audit_l2_report(res)
    colo_l2 = next(o for o in l2.evaluated_options if o.option_id == "opt_colo_pod_141g")
    assert colo_l2.facility_load_kw == colo.power_economics.total_facility_load_kw


def test_physical_infeasibility_screens_out_undersized_gpu_and_ranks_feasible() -> None:
    res = run_compute_economics_audit(_enterprise_70b_llm_infeasibility_input())

    assert res.feasible_option_count == 2
    infeasible = next(o for o in res.evaluated_options if o.option_id == "opt_48g_no_tp")
    assert infeasible.feasible is False
    assert infeasible.rank is None
    assert infeasible.proposed_client_monthly_cost is None
    assert any("exceeds usable per-GPU VRAM" in r for r in infeasible.infeasibility_reasons)
    # Infeasible options MUST sort after feasible options
    assert res.evaluated_options[-1].option_id == "opt_48g_no_tp"

    # 141GB pod (3 GPUs * 730h * 2.80 + 450 = 6,582 / 0.75 = 8,776 USD) beats External API ($11,000)
    assert res.recommended_option_id == "opt_141g_single"
    assert res.vendor_neutral_external_api_preferred is False


def test_all_options_infeasible_blocks_math_gate_and_sets_no_recommendation() -> None:
    inp = _enterprise_70b_llm_infeasibility_input()
    only_infeasible = inp.model_copy(update={"candidate_options": [inp.candidate_options[0]]})
    res = run_compute_economics_audit(only_infeasible)

    assert res.feasible_option_count == 0
    assert res.recommended_option_id is None
    assert res.recommended_option_type is None
    assert res.vendor_neutral_external_api_preferred is False
    assert res.governance.mathematical_validation == GateState.FAILED
    assert res.governance.release_blocked is True


def test_zero_demand_handling_no_division_by_zero() -> None:
    base = _high_volume_voice_audit_input()
    zero_inp = base.model_copy(
        update={
            "monthly_billable_units": Decimal("0"),
            "peak_concurrent_streams": 0,
        }
    )
    res = run_compute_economics_audit(zero_inp)

    assert res.feasible_option_count == 3
    for ev in res.evaluated_options:
        assert ev.feasible is True
        assert ev.cost_per_delivered_unit == Decimal("0.0000")
        if ev.compute_sizing is not None:
            assert ev.compute_sizing.total_allocated_gpus == 0
            assert ev.compute_sizing.allocated_servers == 0
    # External API has 0.00 monthly cost at zero demand -> MUST win!
    assert res.recommended_option_id == "opt_ext_api"
    assert res.vendor_neutral_external_api_preferred is True


def test_duplicate_power_guard_and_duplicate_option_id_rejected() -> None:
    with pytest.raises(ValueError, match="Duplicate power cost prevented"):
        AuditCandidateOption(
            option_id="bad_dup_power",
            option_label="Invalid Duplicate Power",
            option_type=AuditOptionType.THIRD_PARTY_GPU_RENTAL,
            provider_label="E0-Vendor",
            candidate_gpu=e0_gpu_48g_nomig(),
            streams_per_gpu_at_sla=Decimal("20"),
            model_vram_footprint_gb=Decimal("18"),
            gpu_hourly_rate=Decimal("1.25"),
            rate_currency=Currency.USD,
            fx_rate_to_target=Decimal("84"),
            rental_includes_power=True,
            separate_power_input=e0_power_input_colocation(),
        )

    base = _low_volume_external_api_wins_input()
    dup_opt = base.candidate_options[0].model_copy()
    with pytest.raises(ValueError, match="Duplicate option_id"):
        ComputeEconomicsAuditInput(
            **{
                **base.model_dump(),
                "candidate_options": [base.candidate_options[0], dup_opt],
            }
        )


def test_verified_e3_inputs_omit_e0_disclaimer_but_keep_founder_approval_pending() -> None:
    inp = ComputeEconomicsAuditInput(
        audit_id="AUDIT-E3-CHECK",
        client_label="Verified E3 Client",
        workload_domain=WorkloadDomain.RAG_DOCUMENT_INTELLIGENCE,
        currency=Currency.USD,
        billing_unit_label="1M_tokens",
        monthly_billable_units=Decimal("1000"),
        peak_concurrent_streams=10,
        required_precision=PrecisionFormat.FP8,
        customer_baseline=CustomerBaseline(
            currency=Currency.USD,
            historic_invoice_monthly=Decimal("4000"),
            historic_invoice_unit_rate=Decimal("4.00"),
            projected_equivalent_monthly=Decimal("4000"),
            baseline_is_confirmed_invoice=True,
            evidence_grade=EvidenceGrade.E4,
        ),
        tscl_target_margin_fraction=Decimal("0.20"),
        demand_evidence_grade=EvidenceGrade.E3,
        candidate_options=[
            AuditCandidateOption(
                option_id="ext_e3",
                option_label="External Verified API",
                option_type=AuditOptionType.EXTERNAL_API,
                provider_label="Verified-API",
                api_unit_rate=Decimal("3.00"),
                evidence_grade=EvidenceGrade.E3,
            )
        ],
    )
    res = run_compute_economics_audit(inp)
    assert res.governance.engineering_validation == GateState.PASSED
    assert res.governance.commercial_validation == GateState.PASSED
    assert res.governance.founder_approval == GateState.PENDING
    assert res.governance.release_blocked is True
    assert "UNVERIFIED / INDICATIVE DISCLAIMER" not in res.markdown_brief_l2
    assert "Founder Approval:** `PENDING`" in res.markdown_brief_l2


# ---------------------------------------------------------------------------
# 2. FastAPI WS-04 RBAC & Strict L2 Redaction Tests
# ---------------------------------------------------------------------------


def test_api_l4_compute_audit_rbac_and_security_headers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    payload = _high_volume_voice_audit_input().model_dump(mode="json")

    # Fail-closed when unconfigured
    monkeypatch.delenv(ENV_FOUNDER_TOKEN, raising=False)
    monkeypatch.delenv(ENV_ENGINEER_TOKEN, raising=False)
    monkeypatch.delenv(ENV_CUSTOMER_TOKEN, raising=False)
    unconfigured = TestClient(create_app())
    r_unconf = unconfigured.post("/api/v1/workflows/compute-economics-audit", json=payload)
    assert r_unconf.status_code == 401
    assert r_unconf.headers.get("cache-control") == "no-store"
    assert r_unconf.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"
    assert r_unconf.headers.get("www-authenticate") == "Bearer"

    client = _make_secured_client()

    # Anonymous + spoofed headers -> 401
    r_anon = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=payload,
        headers={"X-Role": "FOUNDER_L4", "X-Disclosure-Tier": "L4_CONFIDENTIAL_FOUNDER"},
    )
    assert r_anon.status_code == 401
    assert r_anon.headers.get("cache-control") == "no-store"
    assert r_anon.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"

    # Customer L2 -> 403
    r_cust = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=payload,
        headers={"Authorization": f"Bearer {TEST_CUSTOMER_TOKEN}"},
    )
    assert r_cust.status_code == 403
    assert r_cust.headers.get("cache-control") == "no-store"

    # Engineer L3 -> 403
    r_eng = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=payload,
        headers={"Authorization": f"Bearer {TEST_ENGINEER_TOKEN}"},
    )
    assert r_eng.status_code == 403
    assert r_eng.headers.get("cache-control") == "no-store"

    # Founder L4 -> 200
    r_fnd = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=payload,
        headers={"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"},
    )
    assert r_fnd.status_code == 200
    assert r_fnd.headers.get("cache-control") == "no-store"
    assert r_fnd.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"
    body = r_fnd.json()
    assert body["disclosure_tier"] == "L4_CONFIDENTIAL_FOUNDER"
    assert body["recommended_option_id"] == "opt_gpu_rental_48g"
    assert Decimal(body["evaluated_options"][0]["internal_delivery_cost_monthly"]) == Decimal("471600.00")


def test_api_l2_client_report_zero_l4_leakage_in_200_and_422() -> None:
    client = _make_secured_client()
    payload: dict[str, Any] = _high_volume_voice_audit_input().model_dump(mode="json")

    # 1. Anonymous 200 response on /client-report-l2
    resp = client.post("/api/v1/workflows/compute-economics-audit/client-report-l2", json=payload)
    assert resp.status_code == 200
    assert resp.headers.get("x-disclosure-tier") == "L2_CUSTOMER_AUTHORIZED"
    body = resp.json()
    assert body["disclosure_tier"] == "L2_CUSTOMER_AUTHORIZED"
    assert body["recommended_option_id"] == "opt_gpu_rental_48g"
    assert Decimal(body["evaluated_options"][0]["client_monthly_cost"]) == Decimal("628800.00")

    # Strictly ZERO L4 keys or confidential numbers in entire JSON response & markdown_brief_l2
    full_text = resp.text
    forbidden_l4_markers = (
        "internal_delivery_cost_monthly",
        "full_delivery_cost_monthly",
        "gross_margin_monthly",
        "achieved_gross_margin_fraction",
        "tscl_target_margin_fraction",
        "target_margin_fraction",
        "committed_discount_fraction",
        "effective_hourly_rate_target",
        "gpu_hourly_rate",
        "pricing_l4",
        "rental_economics",
        "cost_breakdown",
        "provider_label",
        SECRET_VENDOR_LABEL,
        "INTERNAL-SECRET-COLO-SITE-02",
        "471600.00",
        "157200.00",
        "331600.00",
    )
    for marker in forbidden_l4_markers:
        assert marker.lower() not in full_text.lower(), f"L4 marker leaked in L2 200: {marker}"
        assert marker.lower() not in body["markdown_brief_l2"].lower(), (
            f"L4 marker leaked in markdown_brief_l2: {marker}"
        )

    # 2. 422 validation error redaction on /client-report-l2 (bad margin & negative hourly rate)
    bad_payload = _high_volume_voice_audit_input().model_dump(mode="json")
    bad_payload["tscl_target_margin_fraction"] = "0.999999"
    bad_payload["candidate_options"][1]["gpu_hourly_rate"] = "-99.75"
    bad_payload["candidate_options"][1]["committed_discount_fraction"] = "1.5"
    r_bad = client.post(
        "/api/v1/workflows/compute-economics-audit/client-report-l2",
        json=bad_payload,
    )
    assert r_bad.status_code == 422
    bad_text = r_bad.text.lower()
    for forbidden in (
        "tscl_target_margin_fraction",
        "margin",
        "gpu_hourly_rate",
        "hourly_rate",
        "committed_discount_fraction",
        "discount",
        "-99.75",
        "0.999999",
        '"input"',
    ):
        assert forbidden not in bad_text, f"Confidential detail {forbidden!r} leaked in L2 422: {r_bad.text}"

    # 3. Duplicate power guard -> 422 on L4 and redacted 422 on L2
    dup_payload = _high_volume_voice_audit_input().model_dump(mode="json")
    dup_payload["candidate_options"][1]["rental_includes_power"] = True
    dup_payload["candidate_options"][1]["separate_power_input"] = (
        e0_power_input_colocation().model_dump(mode="json")
    )
    r_dup_l4 = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=dup_payload,
        headers={"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"},
    )
    assert r_dup_l4.status_code == 422
    assert "Duplicate power cost prevented" in r_dup_l4.text

    r_dup_l2 = client.post(
        "/api/v1/workflows/compute-economics-audit/client-report-l2",
        json=dup_payload,
    )
    assert r_dup_l2.status_code == 422
    dup_l2_text = r_dup_l2.text.lower()
    assert "rental_includes_power" not in dup_l2_text
    assert "separate_power_input" not in dup_l2_text
    assert "cost" not in dup_l2_text


def test_deterministic_tie_breaking_and_mig_infeasibility() -> None:
    inp = ComputeEconomicsAuditInput(
        audit_id="AUDIT-E0-TIE-MIG",
        client_label="E0 Tie & MIG Check",
        workload_domain=WorkloadDomain.CUSTOM,
        currency=Currency.USD,
        billing_unit_label="1k_requests",
        monthly_billable_units=Decimal("1000"),
        peak_concurrent_streams=10,
        required_precision=PrecisionFormat.FP8,
        customer_baseline=CustomerBaseline(
            currency=Currency.USD,
            projected_equivalent_monthly=Decimal("5000"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
        tscl_target_margin_fraction=Decimal("0.20"),
        candidate_options=[
            AuditCandidateOption(
                option_id="opt_b_api",
                option_label="External API B",
                option_type=AuditOptionType.EXTERNAL_API,
                provider_label="Ext-B",
                api_unit_rate=Decimal("2.00"),
                evidence_grade=EvidenceGrade.E0,
            ),
            AuditCandidateOption(
                option_id="opt_a_api",
                option_label="External API A",
                option_type=AuditOptionType.EXTERNAL_API,
                provider_label="Ext-A",
                api_unit_rate=Decimal("2.00"),
                evidence_grade=EvidenceGrade.E0,
            ),
            AuditCandidateOption(
                option_id="opt_mig_fail",
                option_label="Non-MIG GPU with MIG Required",
                option_type=AuditOptionType.THIRD_PARTY_GPU_RENTAL,
                provider_label="Vendor-NoMIG",
                candidate_gpu=e0_gpu_48g_nomig(),
                streams_per_gpu_at_sla=Decimal("10"),
                model_vram_footprint_gb=Decimal("12"),
                require_mig_profile="1g.18gb",
                gpu_hourly_rate=Decimal("1.00"),
                rate_currency=Currency.USD,
                evidence_grade=EvidenceGrade.E0,
            ),
        ],
    )
    res1 = run_compute_economics_audit(inp)
    res2 = run_compute_economics_audit(inp)

    assert res1.audit.input_sha256 == res2.audit.input_sha256
    assert res1.feasible_option_count == 2
    assert res1.recommended_option_id == "opt_a_api"
    assert res1.evaluated_options[0].option_id == "opt_a_api"
    assert res1.evaluated_options[1].option_id == "opt_b_api"
    assert res1.evaluated_options[2].option_id == "opt_mig_fail"
    assert res1.evaluated_options[2].feasible is False
    assert any("does not support MIG" in r for r in res1.evaluated_options[2].infeasibility_reasons)


def test_currency_mismatch_and_api_key_header_auth() -> None:
    base = _low_volume_external_api_wins_input()
    with pytest.raises(ValueError, match="Currency mismatch"):
        ComputeEconomicsAuditInput(
            **{
                **base.model_dump(),
                "currency": Currency.USD,
            }
        )

    client = _make_secured_client()
    r_key = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=base.model_dump(mode="json"),
        headers={"X-TSCL-API-Key": TEST_FOUNDER_TOKEN},
    )
    assert r_key.status_code == 200
    assert r_key.json()["vendor_neutral_external_api_preferred"] is True


# ---------------------------------------------------------------------------
# 3. Structural Code-Quality Invariants (Zero float() & Unchanged Version)
# ---------------------------------------------------------------------------


def test_zero_float_calls_in_src_tscl_engine_and_version_unchanged() -> None:
    assert __version__ == "0.2.0"
    src_root = Path(__file__).resolve().parents[1] / "src" / "tscl_engine"
    violations: list[str] = []
    for py_file in sorted(src_root.rglob("*.py")):
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call):
                if isinstance(node.func, ast.Name) and node.func.id == "float":
                    violations.append(f"{py_file.relative_to(src_root)}:{node.lineno}")
                elif isinstance(node.func, ast.Attribute) and node.func.attr == "float":
                    violations.append(f"{py_file.relative_to(src_root)}:{node.lineno}")
    assert violations == [], f"Forbidden float() calls found in src/tscl_engine: {violations}"


# ---------------------------------------------------------------------------
# 4. TSCL-DEV-011 Phase 4: Complete Audit MVP Inputs & Outputs
# ---------------------------------------------------------------------------


def test_phase4_baseline_cost_components_reconciliation_and_validation() -> None:
    base = _high_volume_voice_audit_input()

    # Valid reconciled baseline components (1,200,000 + 300,000 = 1,500,000)
    reconciled_components = [
        CostLineItem(
            cost_id="base_api_spend",
            category=CostCategory.EXTERNAL_API_FEES,
            description="Current external speech API invoices",
            monthly_amount=Decimal("1200000.00"),
            includes_power=False,
            evidence_grade=EvidenceGrade.E3,
            source_id="SRC-INV-001",
        ),
        CostLineItem(
            cost_id="base_telecom",
            category=CostCategory.BANDWIDTH_TELECOM,
            description="Current PSTN / SIP routing charges",
            monthly_amount=Decimal("300000.00"),
            includes_power=False,
            evidence_grade=EvidenceGrade.E2,
            source_id="SRC-INV-002",
        ),
    ]
    reconciled = base.model_copy(update={"baseline_cost_components": reconciled_components})
    res = run_compute_economics_audit(reconciled)

    comp_entries = [
        e for e in res.evidence_register if e.category == "baseline_cost_component"
    ]
    assert len(comp_entries) == 2
    assert comp_entries[0].item_id == "baseline_component:base_api_spend"
    assert comp_entries[0].verified is True
    assert comp_entries[0].source_id == "SRC-INV-001"
    assert comp_entries[1].item_id == "baseline_component:base_telecom"
    assert comp_entries[1].verified is False
    assert "SRC-INV-001" in res.audit.source_ids
    assert "SRC-INV-002" in res.audit.source_ids

    # Mismatched sum (> 0.01) -> ValueError locally & HTTP 422 on API
    bad_components = [
        CostLineItem(
            cost_id="base_api_only",
            category=CostCategory.EXTERNAL_API_FEES,
            description="Incomplete baseline",
            monthly_amount=Decimal("1400000.00"),
            includes_power=False,
            evidence_grade=EvidenceGrade.E0,
        )
    ]
    with pytest.raises(ValueError, match="reconciliation failed"):
        ComputeEconomicsAuditInput(
            **{
                **base.model_dump(),
                "baseline_cost_components": [c.model_dump() for c in bad_components],
            }
        )

    client = _make_secured_client()
    bad_payload = base.model_dump(mode="json")
    bad_payload["baseline_cost_components"] = [c.model_dump(mode="json") for c in bad_components]
    r_l4 = client.post(
        "/api/v1/workflows/compute-economics-audit",
        json=bad_payload,
        headers={"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"},
    )
    assert r_l4.status_code == 422
    assert "reconciliation failed" in r_l4.text

    r_l2 = client.post(
        "/api/v1/workflows/compute-economics-audit/client-report-l2",
        json=bad_payload,
    )
    assert r_l2.status_code == 422
    assert "reconciliation" not in r_l2.text.lower()

    # Duplicate cost_id rejected
    dup_components = [
        reconciled_components[0],
        reconciled_components[1].model_copy(update={"cost_id": "base_api_spend"}),
    ]
    with pytest.raises(ValueError, match="Duplicate cost_id"):
        ComputeEconomicsAuditInput(
            **{
                **base.model_dump(),
                "baseline_cost_components": [c.model_dump() for c in dup_components],
            }
        )

    # Duplicate power cost rejected in baseline_cost_components
    dup_power_components = [
        CostLineItem(
            cost_id="base_colo_allin",
            category=CostCategory.COLOCATION_SPACE_POWER,
            description="Existing colocation with power included",
            monthly_amount=Decimal("1200000.00"),
            includes_power=True,
            evidence_grade=EvidenceGrade.E0,
        ),
        CostLineItem(
            cost_id="base_elec",
            category=CostCategory.ELECTRICITY_DIRECT,
            description="Duplicate electricity bill",
            monthly_amount=Decimal("300000.00"),
            includes_power=False,
            evidence_grade=EvidenceGrade.E0,
        ),
    ]
    with pytest.raises(ValueError, match="Duplicate power cost"):
        ComputeEconomicsAuditInput(
            **{
                **base.model_dump(),
                "baseline_cost_components": [c.model_dump() for c in dup_power_components],
            }
        )


def test_phase4_successful_workload_units_increases_cost_per_successful_unit() -> None:
    base = _high_volume_voice_audit_input()

    # Default (None) equals monthly_billable_units
    default_res = run_compute_economics_audit(base)
    assert default_res.successful_workload_units_monthly == Decimal("600000")
    assert default_res.baseline_total_cost == Decimal("1500000.00")
    assert default_res.baseline_cost_per_successful_unit == Decimal("2.5000")
    assert default_res.recommended_alternative_total_cost == Decimal("628800.00")
    assert default_res.recommended_cost_per_successful_unit == Decimal("1.0480")
    assert default_res.recommended_savings_or_additional_expenditure == Decimal("871200.00")
    assert default_res.recommended_savings_percentage == Decimal("58.08")

    # 10% failed / retried calls -> 540,000 successful units out of 600,000 billable units
    partial_inp = base.model_copy(
        update={"successful_workload_units_monthly": Decimal("540000")}
    )
    partial_res = run_compute_economics_audit(partial_inp)
    assert partial_res.successful_workload_units_monthly == Decimal("540000")
    # 1,500,000 / 540,000 = 2.777777... -> 2.7778
    assert partial_res.baseline_cost_per_successful_unit == Decimal("2.7778")
    # 628,800 / 540,000 = 1.164444... -> 1.1644 (> 1.0480 delivered unit cost)
    assert partial_res.recommended_cost_per_successful_unit == Decimal("1.1644")
    assert partial_res.evaluated_options[0].cost_per_delivered_unit == Decimal("1.0480")
    assert partial_res.evaluated_options[0].cost_per_successful_unit == Decimal("1.1644")
    assert (
        partial_res.recommended_cost_per_successful_unit
        > default_res.recommended_cost_per_successful_unit
    )

    # Exceeding monthly_billable_units must raise ValueError
    with pytest.raises(ValueError, match="cannot exceed monthly_billable_units"):
        ComputeEconomicsAuditInput(
            **{
                **base.model_dump(),
                "successful_workload_units_monthly": Decimal("600001"),
            }
        )


def test_phase4_performance_and_availability_requirements_sla_and_redundancy() -> None:
    base = _high_volume_voice_audit_input()
    # Lower opt_gpu_rental_48g availability to 0.980 while requiring 0.995 and NODE_N_PLUS_1
    modified_opts = [
        base.candidate_options[0],
        base.candidate_options[1].model_copy(
            update={"availability_fraction": Decimal("0.980")}
        ),
        base.candidate_options[2].model_copy(
            update={"availability_fraction": Decimal("0.999")}
        ),
    ]
    inp = base.model_copy(
        update={
            "candidate_options": modified_opts,
            "performance_and_availability_requirements": AuditPerformanceRequirements(
                max_p95_latency_ms=Decimal("350"),
                target_availability_fraction=Decimal("0.995"),
                data_residency_requirement="India onshore (strict)",
                required_redundancy_mode=RedundancyMode.NODE_N_PLUS_1,
            ),
        }
    )
    res = run_compute_economics_audit(inp)

    gpu_48g = next(o for o in res.evaluated_options if o.option_id == "opt_gpu_rental_48g")
    assert gpu_48g.feasible is False
    assert gpu_48g.rank is None
    assert any("Availability SLA breach" in r for r in gpu_48g.infeasibility_reasons)
    assert any("Redundancy mode mismatch" in f for f in gpu_48g.risk_flags)

    colo_141g = next(o for o in res.evaluated_options if o.option_id == "opt_colo_pod_141g")
    assert colo_141g.feasible is True
    assert any("Redundancy mode mismatch" in f for f in colo_141g.risk_flags)
    assert any("350 ms p95" in f for f in colo_141g.risk_flags)
    assert any("India onshore (strict)" in lim for lim in res.recommendation_limitations)


def test_phase4_exact_decimal_cost_sensitivity_evidence_register_and_l2_isolation() -> None:
    base = _high_volume_voice_audit_input()
    updated_opts = [
        base.candidate_options[0].model_copy(update={"uncertainty_fraction": Decimal("0.10")}),
        base.candidate_options[1].model_copy(update={"uncertainty_fraction": Decimal("0.20")}),
        base.candidate_options[2].model_copy(update={"uncertainty_fraction": Decimal("0.25")}),
    ]
    inp = base.model_copy(
        update={
            "baseline_uncertainty_fraction": Decimal("0.12"),
            "candidate_options": updated_opts,
        }
    )
    res_l4 = run_compute_economics_audit(inp)
    res_l2 = project_compute_audit_l2_report(res_l4)

    # Exact Decimal cost sensitivity across [0.85, 1.00, 1.15, 1.30]
    assert len(res_l4.cost_sensitivity) == 4
    assert [pt.cost_multiplier for pt in res_l4.cost_sensitivity] == [
        Decimal("0.85"),
        Decimal("1.00"),
        Decimal("1.15"),
        Decimal("1.30"),
    ]
    # Base (1.00): 628,800.00 -> savings 871,200.00 (58.08%)
    base_pt = res_l4.cost_sensitivity[1]
    assert isinstance(base_pt, AuditSensitivityPoint)
    assert base_pt.alternative_total_cost == Decimal("628800.00")
    assert base_pt.cost_per_successful_unit == Decimal("1.0480")
    assert base_pt.savings_or_additional_expenditure == Decimal("871200.00")
    assert base_pt.savings_percentage == Decimal("58.08")
    assert base_pt.favorable_vs_baseline is True

    # +30% shock: 628,800.00 * 1.30 = 817,440.00 -> savings 682,560.00 (45.50%)
    shock_pt = res_l4.cost_sensitivity[3]
    assert shock_pt.alternative_total_cost == Decimal("817440.00")
    assert shock_pt.savings_or_additional_expenditure == Decimal("682560.00")
    assert shock_pt.savings_percentage == Decimal("45.50")
    assert shock_pt.favorable_vs_baseline is True

    # L2 carries identical sensitivity, evidence register, and limitations with ZERO L4 leakage
    assert res_l2.cost_sensitivity == res_l4.cost_sensitivity
    assert res_l2.recommendation_limitations == res_l4.recommendation_limitations
    assert len(res_l2.recommendation_limitations) >= 3
    assert len(res_l2.evidence_register) == 5  # demand + baseline + 3 options
    assert all(isinstance(e, AuditEvidenceEntry) for e in res_l2.evidence_register)

    opt_entry = next(e for e in res_l2.evidence_register if e.item_id == "option:opt_gpu_rental_48g")
    assert opt_entry.uncertainty_fraction == Decimal("0.200000")
    assert opt_entry.verified is False

    # Verify zero internal vendor names or internal costs in L2 evidence_register & markdown_brief_l2
    l2_json = res_l2.model_dump_json()
    for secret in (SECRET_VENDOR_LABEL, "INTERNAL-SECRET-COLO-SITE-02", "471600.00", "157200.00"):
        assert secret not in l2_json
        assert secret not in res_l2.markdown_brief_l2

    # Verify markdown_brief_l2 contains all new Phase 4 sections
    assert "## 5. Cost Sensitivity Analysis" in res_l2.markdown_brief_l2
    assert "## 6. Evidence Register" in res_l2.markdown_brief_l2
    assert "## 7. Recommendation Limitations" in res_l2.markdown_brief_l2
    assert "Cost per Successful Unit" in res_l2.markdown_brief_l2

    # Zero feasible options -> empty cost_sensitivity list and None recommendation KPIs
    llm_inp = _enterprise_70b_llm_infeasibility_input()
    infeas_only = llm_inp.model_copy(update={"candidate_options": [llm_inp.candidate_options[0]]})
    infeas_res = run_compute_economics_audit(infeas_only)
    assert infeas_res.cost_sensitivity == []
    assert infeas_res.recommended_alternative_total_cost is None
    assert infeas_res.recommended_cost_per_successful_unit is None
    assert infeas_res.recommended_savings_or_additional_expenditure is None
    assert infeas_res.recommended_savings_percentage is None
    assert len(infeas_res.recommendation_limitations) >= 3

