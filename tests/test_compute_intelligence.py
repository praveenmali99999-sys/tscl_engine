"""Comprehensive unit tests for WS-05 Compute Intelligence, Site Matrix & GPU Benchmarking."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
import json

import pytest
from pydantic import ValidationError

from tscl_engine.core import GateState, PrecisionFormat
from tscl_engine.intelligence import (
    BenchmarkComparisonResult,
    BenchmarkGatePolicy,
    BenchmarkMetricValue,
    BenchmarkRunRecord,
    BenchmarkVerificationStatus,
    CoolingArchitecture,
    DeploymentSegment,
    DisclosureTier,
    EvidenceGrade,
    EvidenceProvenance,
    EvidenceTierBucket,
    GPUHardwareProfile,
    IndianRegionCode,
    REQUIRED_TELEMETRY_FIELDS,
    SegmentGatePolicy,
    SegmentWeightProfile,
    SiteCriterion,
    SourcedMetric,
    UncertaintyBand,
    classify_evidence_tier,
    compare_benchmark_runs,
    default_segment_weight_profiles,
    e0_gpu_benchmark_placeholders,
    e0_india_site_fixtures,
    evaluate_benchmark_run,
    evaluate_sites_for_segment,
    lowest_evidence_grade,
    meets_minimum_grade,
    run_counterfactual_test,
    run_weight_sensitivity,
    summarize_evidence_gaps,
)


# ---------------------------------------------------------------------------
# 1. Sourced / Versioned Evidence Schema Tests
# ---------------------------------------------------------------------------


def test_evidence_provenance_validation_and_disclosure_tiers() -> None:
    # Valid E0 synthetic placeholder
    p_e0 = EvidenceProvenance(
        source_id="SRC-E0-TEST-01",
        source_title="Synthetic test assumption",
        publisher="TSCL Test",
        as_of_date=date(2026, 11, 30),
        evidence_grade=EvidenceGrade.E0,
        disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
        is_synthetic_placeholder=True,
    )
    assert p_e0.evidence_grade == EvidenceGrade.E0
    assert p_e0.disclosure_tier == DisclosureTier.L3_INTERNAL_ENGINEERING

    # E3+ requires a traceable URL or document_id
    with pytest.raises(ValidationError, match="source_url or document_id"):
        EvidenceProvenance(
            source_id="SRC-E4-NO-REF",
            source_title="Missing reference",
            publisher="Lab",
            as_of_date=date(2026, 11, 30),
            evidence_grade=EvidenceGrade.E4,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        )

    # Synthetic placeholder cannot claim E1..E5
    with pytest.raises(ValidationError, match="Synthetic placeholders must be graded E0"):
        EvidenceProvenance(
            source_id="SRC-E3-FAKE",
            source_title="Fake verified placeholder",
            publisher="TSCL",
            document_id="DOC-001",
            as_of_date=date(2026, 11, 30),
            evidence_grade=EvidenceGrade.E3,
            is_synthetic_placeholder=True,
        )

    # Non-http(s) URL rejected
    with pytest.raises(ValidationError, match="https://' or 'http://'"):
        EvidenceProvenance(
            source_id="SRC-BAD-URL",
            source_title="Bad URL",
            publisher="Test",
            source_url="ftp://example.com/file.pdf",
            as_of_date=date(2026, 11, 30),
            evidence_grade=EvidenceGrade.E2,
            disclosure_tier=DisclosureTier.L1_PUBLIC,
        )

    # Valid E5 audited record with L5 disclosure tier supported
    p_e5 = EvidenceProvenance(
        source_id="SRC-E5-AUDIT-01",
        source_title="Executed PPA Contract",
        publisher="Utility",
        document_id="PPA-2026-009",
        source_url="https://example.org/orders/ppa-2026-009",
        as_of_date=date(2026, 11, 30),
        evidence_grade=EvidenceGrade.E5,
        disclosure_tier=DisclosureTier.L5_PROHIBITED,
    )
    assert meets_minimum_grade(p_e5.evidence_grade, EvidenceGrade.E4)
    assert lowest_evidence_grade([p_e5.evidence_grade, p_e0.evidence_grade]) == EvidenceGrade.E0


def test_uncertainty_band_and_sourced_metric_invariants() -> None:
    band = UncertaintyBand(
        low=Decimal("10.0"),
        base=Decimal("12.5"),
        high=Decimal("15.0"),
        unit="ms",
    )
    assert band.spread() == Decimal("5.0")
    assert band.relative_spread() == Decimal("0.400000")

    # Reject low > base or base > high
    with pytest.raises(ValidationError, match="low <= base <= high"):
        UncertaintyBand(low=Decimal("13"), base=Decimal("12"), high=Decimal("15"), unit="ms")
    with pytest.raises(ValidationError, match="low <= base <= high"):
        UncertaintyBand(low=Decimal("10"), base=Decimal("16"), high=Decimal("15"), unit="ms")

    prov = EvidenceProvenance(
        source_id="SRC-E0-METRIC",
        source_title="E0 placeholder",
        publisher="TSCL",
        as_of_date=date(2026, 11, 30),
        evidence_grade=EvidenceGrade.E0,
        is_synthetic_placeholder=True,
    )

    # value=None requires missing_evidence=True and a reason
    with pytest.raises(ValidationError, match="missing_evidence=True"):
        SourcedMetric(
            metric_id="m_null",
            metric_name="Null metric",
            unit="ms",
            value=None,
            provenance=prov,
            missing_evidence=False,
        )

    # Value outside uncertainty band rejected
    with pytest.raises(ValidationError, match="must lie within uncertainty band"):
        SourcedMetric(
            metric_id="m_oob",
            metric_name="Out of band",
            unit="ms",
            value=Decimal("20"),
            uncertainty=band,
            provenance=prov,
        )

    missing_metric = SourcedMetric(
        metric_id="m_missing",
        metric_name="Unmeasured Fibre RTT",
        unit="ms",
        value=None,
        provenance=prov,
        missing_evidence=True,
        missing_evidence_reason="Pending carrier OTDR and live traceroute measurement.",
    )
    gaps = summarize_evidence_gaps([missing_metric], required_min_grade=EvidenceGrade.E3)
    assert len(gaps) == 1
    assert "MISSING EVIDENCE" in gaps[0]


# ---------------------------------------------------------------------------
# 2. Multi-Segment National Site Comparison & Unprivileged Rajasthan Tests
# ---------------------------------------------------------------------------


def test_four_segments_produce_distinct_top_regions_no_universal_winner() -> None:
    sites = e0_india_site_fixtures()
    assert len(sites) == 7
    assert all(s.is_synthetic_e0_fixture for s in sites)

    # Verify CAPEX/OPEX criterion is explicitly qualitative E0 placeholder (zero fabricated quotes)
    for site in sites:
        capex_metric = site.criterion_scores[SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX].score
        assert capex_metric.qualitative_only is True
        assert capex_metric.provenance.evidence_grade == EvidenceGrade.E0
        assert capex_metric.provenance.is_synthetic_placeholder is True

    top_by_segment: dict[DeploymentSegment, IndianRegionCode | None] = {}
    for segment in DeploymentSegment:
        result = evaluate_sites_for_segment(sites, segment)
        top_by_segment[segment] = result.top_eligible_region

        # Verify governance blocks self-approval and public release for E0 fixtures
        assert result.governance.founder_approval == GateState.PENDING
        assert result.governance.release_blocked is True
        assert len(result.evidence_gaps) > 0

        # Verify uncertainty monotonicity (low <= base <= high) for every site
        for row in result.ranked_sites:
            assert row.weighted_score_low <= row.weighted_score_base <= row.weighted_score_high

        # Verify JSON exportability for future India Compute Intelligence UI
        payload = result.to_json_payload()
        serialized = json.dumps(payload)
        assert segment.value in serialized

    # Four distinct customer segments yield distinct #1 winners (no universal winner!)
    assert top_by_segment[DeploymentSegment.NEOCLOUD_INFERENCE] == IndianRegionCode.BENGALURU
    assert top_by_segment[DeploymentSegment.ENTERPRISE_COLOCATION] == IndianRegionCode.MUMBAI_PUNE
    assert top_by_segment[DeploymentSegment.HYPERSCALER_CAMPUS] == IndianRegionCode.HYDERABAD
    assert top_by_segment[DeploymentSegment.NEOCLOUD_TRAINING_BATCH] == IndianRegionCode.GUJARAT
    assert len(set(top_by_segment.values())) == 4


def test_rajasthan_is_strictly_unprivileged_across_default_segments() -> None:
    sites = e0_india_site_fixtures()

    # Rajasthan MUST NOT be #1 for NEOCLOUD_INFERENCE or ENTERPRISE_COLOCATION (in fact disqualified & last)
    inf_res = evaluate_sites_for_segment(sites, DeploymentSegment.NEOCLOUD_INFERENCE)
    rj_inf = next(r for r in inf_res.ranked_sites if r.region_code == IndianRegionCode.RAJASTHAN)
    assert inf_res.top_eligible_region != IndianRegionCode.RAJASTHAN
    assert rj_inf.disqualified is True
    assert rj_inf.eligible_rank is None
    assert rj_inf.raw_score_rank == 7
    assert any("GATE-FIB-RTT" in g.gate_id and not g.passed for g in rj_inf.gate_results)

    colo_res = evaluate_sites_for_segment(sites, DeploymentSegment.ENTERPRISE_COLOCATION)
    rj_colo = next(r for r in colo_res.ranked_sites if r.region_code == IndianRegionCode.RAJASTHAN)
    assert colo_res.top_eligible_region != IndianRegionCode.RAJASTHAN
    assert rj_colo.disqualified is True
    assert rj_colo.eligible_rank is None
    assert rj_colo.raw_score_rank == 7

    # Even in HYPERSCALER_CAMPUS and NEOCLOUD_TRAINING_BATCH default weights, Rajasthan is NOT #1
    hyp_res = evaluate_sites_for_segment(sites, DeploymentSegment.HYPERSCALER_CAMPUS)
    assert hyp_res.top_eligible_region != IndianRegionCode.RAJASTHAN

    trn_res = evaluate_sites_for_segment(sites, DeploymentSegment.NEOCLOUD_TRAINING_BATCH)
    assert trn_res.top_eligible_region != IndianRegionCode.RAJASTHAN
    rj_trn = next(r for r in trn_res.ranked_sites if r.region_code == IndianRegionCode.RAJASTHAN)
    assert rj_trn.disqualified is False
    assert rj_trn.eligible_rank is not None and rj_trn.eligible_rank > 1


def test_hard_disqualifying_gates_water_scarcity_latency_and_scale() -> None:
    # 1. Evaporative cooling in water-stressed regions triggers GATE-WTR-COOL disqualification
    evap_sites = e0_india_site_fixtures(default_cooling=CoolingArchitecture.EVAPORATIVE_OPEN)
    trn_evap = evaluate_sites_for_segment(evap_sites, DeploymentSegment.NEOCLOUD_TRAINING_BATCH)
    rj_evap = next(r for r in trn_evap.ranked_sites if r.region_code == IndianRegionCode.RAJASTHAN)
    assert rj_evap.disqualified is True
    assert any("Water sustainability gate FAILED" in reason for reason in rj_evap.disqualification_reasons)

    # Hyderabad (water_stress=3.4 <= 3.5) still passes evaporative water gate
    hyd_evap = next(r for r in trn_evap.ranked_sites if r.region_code == IndianRegionCode.HYDERABAD)
    assert hyd_evap.disqualified is False

    # 2. Hyperscaler grid & land gates disqualify Bengaluru (60 MW < 100 MW, 18 acres < 40 acres)
    dry_sites = e0_india_site_fixtures(default_cooling=CoolingArchitecture.CLOSED_LOOP_DRY_OR_DLC)
    hyp_res = evaluate_sites_for_segment(dry_sites, DeploymentSegment.HYPERSCALER_CAMPUS)
    blr_hyp = next(r for r in hyp_res.ranked_sites if r.region_code == IndianRegionCode.BENGALURU)
    assert blr_hyp.disqualified is True
    failed_ids = {g.gate_id for g in blr_hyp.gate_results if not g.passed}
    assert "GATE-PWR-MW" in failed_ids
    assert "GATE-LND-ACRES" in failed_ids


def test_counterfactual_and_weight_sensitivity_deterministic_shifts() -> None:
    sites = e0_india_site_fixtures(default_cooling=CoolingArchitecture.CLOSED_LOOP_DRY_OR_DLC)

    # Counterfactual 1: Power + Land dominance in Training/Batch with dry cooling mandated
    cf_power_land = run_counterfactual_test(
        sites,
        DeploymentSegment.NEOCLOUD_TRAINING_BATCH,
        scenario_name="Renewable Power + Land Dominance (Dry Cooling Mandated)",
        description=(
            "Tests threshold where delivered power cost (0.45) and contiguous land (0.25) "
            "dominate batch training site economics with closed-loop dry/DLC cooling."
        ),
        weight_overrides={
            SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: Decimal("0.45"),
            SiteCriterion.LAND_EXPANSION_READINESS: Decimal("0.25"),
        },
    )
    assert cf_power_land.baseline_top_region == IndianRegionCode.GUJARAT
    assert cf_power_land.counterfactual_top_region == IndianRegionCode.RAJASTHAN
    assert cf_power_land.leader_changed is True

    # Deterministic repeat check
    cf_repeat = run_counterfactual_test(
        sites,
        DeploymentSegment.NEOCLOUD_TRAINING_BATCH,
        scenario_name="Renewable Power + Land Dominance (Dry Cooling Mandated)",
        description=(
            "Tests threshold where delivered power cost (0.45) and contiguous land (0.25) "
            "dominate batch training site economics with closed-loop dry/DLC cooling."
        ),
        weight_overrides={
            SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: Decimal("0.45"),
            SiteCriterion.LAND_EXPANSION_READINESS: Decimal("0.25"),
        },
    )
    assert cf_power_land.audit.input_sha256 == cf_repeat.audit.input_sha256
    assert cf_power_land.site_deltas == cf_repeat.site_deltas

    # Counterfactual 2: Revoking dry cooling on Rajasthan immediately disqualifies it
    cf_no_dry = run_counterfactual_test(
        sites,
        DeploymentSegment.NEOCLOUD_TRAINING_BATCH,
        scenario_name="Rajasthan Evaporative Cooling Disqualification",
        description="Verifies water-stress gate disqualifies Rajasthan if dry cooling is dropped.",
        site_cooling_overrides={IndianRegionCode.RAJASTHAN: CoolingArchitecture.EVAPORATIVE_OPEN},
    )
    rj_delta = next(d for d in cf_no_dry.site_deltas if d.region_code == IndianRegionCode.RAJASTHAN)
    assert rj_delta.baseline_disqualified is False
    assert rj_delta.counterfactual_disqualified is True
    assert rj_delta.disqualification_changed is True

    # One-way weight sensitivity sweep on NEOCLOUD_INFERENCE fibre latency weight
    sens = run_weight_sensitivity(
        sites,
        DeploymentSegment.NEOCLOUD_INFERENCE,
        target_criterion=SiteCriterion.FIBRE_LATENCY_DIVERSITY,
        weight_deltas=[Decimal("-0.10"), Decimal("0.00"), Decimal("0.20")],
    )
    assert len(sens.steps) == 3
    assert sens.baseline_top_region == IndianRegionCode.BENGALURU
    # Increasing fibre latency weight by +0.20 shifts inference leader to Mumbai/Pune!
    assert sens.steps[2].top_eligible_region == IndianRegionCode.MUMBAI_PUNE
    assert sens.leader_changed is True
    # Every step's normalized weights sum strictly to 1.0
    for step in sens.steps:
        assert sum(step.normalized_weights.values(), Decimal("0")) == Decimal("1")


def test_weight_profile_rejects_invalid_sum() -> None:
    base = default_segment_weight_profiles()[DeploymentSegment.NEOCLOUD_INFERENCE]
    bad_weights = dict(base.weights)
    bad_weights[SiteCriterion.DELIVERED_POWER_COST_RELIABILITY] = Decimal("0.50")
    with pytest.raises(ValidationError, match="must sum to 1.00"):
        SegmentWeightProfile(
            segment=DeploymentSegment.NEOCLOUD_INFERENCE,
            profile_name="Bad Weights",
            description="Invalid sum",
            weights=bad_weights,
            gate_policy=SegmentGatePolicy(),
        )


# ---------------------------------------------------------------------------
# 3. GPU Benchmark Ingestion & E4 Verification Gate Tests
# ---------------------------------------------------------------------------


def _make_verified_e4_run(
    *,
    run_id: str = "BM-E4-LAB-H100-01",
    grade: EvidenceGrade = EvidenceGrade.E4,
    ttft_ms: Decimal = Decimal("145.0"),
    tpot_ms: Decimal = Decimal("18.5"),
    streams: Decimal = Decimal("48"),
    watts: Decimal = Decimal("520"),
    precision: PrecisionFormat = PrecisionFormat.FP8,
    peak_vram_gb: Decimal = Decimal("62.0"),
    thermal_throttling: bool = False,
) -> BenchmarkRunRecord:
    prov_kwargs: dict[str, object] = {
        "publisher": "TSCL Benchmark Lab" if grade in (EvidenceGrade.E4, EvidenceGrade.E5) else "MLCommons",
        "as_of_date": date(2026, 11, 30),
        "evidence_grade": grade,
        "disclosure_tier": DisclosureTier.L3_INTERNAL_ENGINEERING,
        "is_synthetic_placeholder": grade == EvidenceGrade.E0,
    }
    if grade in (EvidenceGrade.E3, EvidenceGrade.E4, EvidenceGrade.E5):
        prov_kwargs["document_id"] = f"LAB-REPORT-{run_id}"

    hw_prov = EvidenceProvenance(
        source_id=f"SRC-HW-{run_id}",
        source_title="Lab nvidia-smi Hardware Inventory",
        **prov_kwargs,  # type: ignore[arg-type]
    )
    run_prov = EvidenceProvenance(
        source_id=f"SRC-RUN-{run_id}",
        source_title="Load Test Telemetry Trace",
        **prov_kwargs,  # type: ignore[arg-type]
    )
    hw = GPUHardwareProfile(
        sku_id="GPU-H100-SXM-80G",
        sku_name="NVIDIA H100 SXM 80GB",
        vendor="NVIDIA",
        architecture="Hopper",
        vram_gb=Decimal("80"),
        memory_bandwidth_gbps=Decimal("3350"),
        rated_tdp_watts=Decimal("700"),
        supported_precisions=[PrecisionFormat.FP16, PrecisionFormat.BF16, PrecisionFormat.FP8, PrecisionFormat.INT8],
        interconnect="NVLink 4.0",
        supports_mig=True,
        evidence_grade=grade,
        provenance=hw_prov,
    )
    return BenchmarkRunRecord(
        run_id=run_id,
        hardware_profile=hw,
        workload_id="WL-VOICE-INFERENCE",
        workload_name="Real-Time Voice AI Inference",
        model_name="Voice-LLM-8B",
        precision=precision,
        batch_size=8,
        concurrency_target=48,
        serving_stack="vLLM 0.6 + TensorRT-LLM",
        run_date=date(2026, 11, 30),
        provenance=run_prov,
        ttft_p95_ms=BenchmarkMetricValue(
            metric_name="ttft_p95_ms", unit="ms", value=ttft_ms, evidence_grade=grade
        ),
        tpot_p95_ms=BenchmarkMetricValue(
            metric_name="tpot_p95_ms", unit="ms", value=tpot_ms, evidence_grade=grade
        ),
        sustained_streams_per_gpu=BenchmarkMetricValue(
            metric_name="sustained_streams_per_gpu", unit="streams/gpu", value=streams, evidence_grade=grade
        ),
        measured_active_watts=BenchmarkMetricValue(
            metric_name="measured_active_watts", unit="W", value=watts, evidence_grade=grade
        ),
        peak_vram_used_gb=BenchmarkMetricValue(
            metric_name="peak_vram_used_gb", unit="GB", value=peak_vram_gb, evidence_grade=grade
        ),
        sla_error_rate_fraction=BenchmarkMetricValue(
            metric_name="sla_error_rate_fraction", unit="fraction", value=Decimal("0.002"), evidence_grade=grade
        ),
        thermal_throttling_observed=thermal_throttling,
    )


def test_e0_benchmark_placeholders_have_zero_fabricated_throughput_and_block_sizing() -> None:
    placeholders = e0_gpu_benchmark_placeholders()
    assert len(placeholders) == 3

    for rec in placeholders:
        assert rec.provenance.evidence_grade == EvidenceGrade.E0
        assert rec.provenance.is_synthetic_placeholder is True
        for field_name in REQUIRED_TELEMETRY_FIELDS:
            metric = getattr(rec, field_name)
            assert metric.value is None
            assert metric.missing is True
            assert metric.missing_reason

    policy = BenchmarkGatePolicy(
        max_ttft_p95_ms=Decimal("250"),
        max_tpot_p95_ms=Decimal("30"),
        min_sustained_streams_per_gpu=Decimal("16"),
    )
    comparison = compare_benchmark_runs(placeholders, policy)
    assert isinstance(comparison, BenchmarkComparisonResult)
    assert comparison.verified_for_sizing is False
    assert comparison.overall_verification_status == BenchmarkVerificationStatus.BLOCKED_MISSING_TELEMETRY
    assert comparison.sizing_eligible_run_ids == []
    assert len(comparison.missing_telemetry_summary) == 3
    for ev in comparison.evaluations:
        assert ev.streams_per_kw is None
        assert set(ev.missing_telemetry_fields) == set(REQUIRED_TELEMETRY_FIELDS)
        assert ev.evidence_tier == EvidenceTierBucket.E0_E1_UNMEASURED_OR_DATASHEET


def test_benchmark_strict_tier_separation_blocks_e1_and_e3_from_verified_for_sizing() -> None:
    policy = BenchmarkGatePolicy(
        max_ttft_p95_ms=Decimal("250"),
        max_tpot_p95_ms=Decimal("30"),
        min_sustained_streams_per_gpu=Decimal("16"),
    )

    e1_run = _make_verified_e4_run(run_id="BM-E1-DATASHEET", grade=EvidenceGrade.E1)
    e1_eval = evaluate_benchmark_run(e1_run, policy)
    assert e1_eval.evidence_tier == EvidenceTierBucket.E0_E1_UNMEASURED_OR_DATASHEET
    assert e1_eval.verification_status == BenchmarkVerificationStatus.UNVERIFIED_PLACEHOLDER
    assert e1_eval.verified_for_sizing is False

    e3_run = _make_verified_e4_run(run_id="BM-E3-MLPERF", grade=EvidenceGrade.E3)
    e3_eval = evaluate_benchmark_run(e3_run, policy)
    assert e3_eval.evidence_tier == EvidenceTierBucket.E2_E3_PUBLISHED_OR_MLPERF
    assert e3_eval.verification_status == BenchmarkVerificationStatus.PUBLISHED_REFERENCE_ONLY
    assert e3_eval.verified_for_sizing is False

    # Cannot downgrade BenchmarkGatePolicy below E4
    with pytest.raises(ValidationError, match="cannot be lower than E4"):
        BenchmarkGatePolicy(min_sizing_evidence_grade=EvidenceGrade.E3)


def test_benchmark_accepts_valid_e4_records_and_enforces_disqualifying_gates() -> None:
    policy = BenchmarkGatePolicy(
        max_ttft_p95_ms=Decimal("200"),
        max_tpot_p95_ms=Decimal("25"),
        min_sustained_streams_per_gpu=Decimal("32"),
        max_active_watts=Decimal("650"),
    )

    valid_e4 = _make_verified_e4_run(run_id="BM-E4-PASS-01", grade=EvidenceGrade.E4)
    comp_pass = compare_benchmark_runs([valid_e4], policy)
    assert comp_pass.verified_for_sizing is True
    assert comp_pass.overall_verification_status == BenchmarkVerificationStatus.VERIFIED_FOR_SIZING
    assert comp_pass.sizing_eligible_run_ids == ["BM-E4-PASS-01"]
    assert comp_pass.min_evidence_grade == EvidenceGrade.E4
    # 48 streams / 0.520 kW = 92.3077 streams/kW
    assert comp_pass.evaluations[0].streams_per_kw == Decimal("92.3077")
    assert comp_pass.governance.founder_approval == GateState.PENDING
    assert comp_pass.governance.release_blocked is True

    # Disqualifying gates on E4 run block VERIFIED_FOR_SIZING
    bad_e4 = _make_verified_e4_run(
        run_id="BM-E4-FAIL-GATES",
        grade=EvidenceGrade.E4,
        ttft_ms=Decimal("310"),  # > 200 ms
        precision=PrecisionFormat.FP4,  # unsupported on H100 profile
        peak_vram_gb=Decimal("84"),  # > 80 GB
        thermal_throttling=True,
    )
    comp_fail = compare_benchmark_runs([valid_e4, bad_e4], policy)
    assert comp_fail.verified_for_sizing is False
    assert comp_fail.overall_verification_status == BenchmarkVerificationStatus.BLOCKED_DISQUALIFYING_GATE
    assert comp_fail.sizing_eligible_run_ids == ["BM-E4-PASS-01"]
    failed_eval = next(e for e in comp_fail.evaluations if e.run_id == "BM-E4-FAIL-GATES")
    failed_gate_ids = {g.gate_id for g in failed_eval.gate_results if not g.passed}
    assert {"BM-GATE-TTFT", "BM-GATE-PRECISION", "BM-GATE-VRAM", "BM-GATE-THERMAL"}.issubset(failed_gate_ids)


def test_benchmark_rejects_negative_latency_and_power() -> None:
    with pytest.raises(ValidationError, match="cannot be negative"):
        BenchmarkMetricValue(
            metric_name="ttft_p95_ms",
            unit="ms",
            value=Decimal("-5.0"),
            evidence_grade=EvidenceGrade.E4,
        )

    with pytest.raises(ValidationError, match="cannot be negative"):
        BenchmarkMetricValue(
            metric_name="measured_active_watts",
            unit="W",
            value=Decimal("-100"),
            evidence_grade=EvidenceGrade.E4,
        )

    # Zero active watts also rejected on BenchmarkRunRecord
    with pytest.raises(ValidationError, match="measured_active_watts must be > 0"):
        _make_verified_e4_run(watts=Decimal("0"))

    assert classify_evidence_tier(EvidenceGrade.E5) == EvidenceTierBucket.E4_E5_MEASURED_TELEMETRY


def test_single_missing_e4_telemetry_field_blocks_verified_for_sizing() -> None:
    base_e4 = _make_verified_e4_run(run_id="BM-E4-PARTIAL", grade=EvidenceGrade.E4)
    partial_e4 = base_e4.model_copy(
        update={
            "measured_active_watts": BenchmarkMetricValue.missing_metric(
                metric_name="measured_active_watts",
                unit="W",
                reason="PDU power meter disconnected during run.",
            )
        }
    )
    policy = BenchmarkGatePolicy(max_ttft_p95_ms=Decimal("250"))
    ev = evaluate_benchmark_run(partial_e4, policy)
    assert ev.verified_for_sizing is False
    assert ev.verification_status == BenchmarkVerificationStatus.BLOCKED_MISSING_TELEMETRY
    assert ev.missing_telemetry_fields == ["measured_active_watts"]
    assert ev.streams_per_kw is None


def test_missing_site_gate_metric_and_score_floor_disqualify_conservatively() -> None:
    sites = e0_india_site_fixtures()
    # Replace Hyderabad's metro_enterprise_rtt_ms with an explicitly missing metric
    hyd = next(s for s in sites if s.region_code == IndianRegionCode.HYDERABAD)
    missing_rtt = SourcedMetric(
        metric_id="hyderabad_metro_rtt_ms",
        metric_name="Metro RTT (Missing)",
        unit="ms",
        value=None,
        provenance=hyd.gate_metrics.metro_enterprise_rtt_ms.provenance,
        missing_evidence=True,
        missing_evidence_reason="Pending carrier latency test.",
    )
    hyd_missing = hyd.model_copy(
        update={
            "gate_metrics": hyd.gate_metrics.model_copy(
                update={"metro_enterprise_rtt_ms": missing_rtt}
            )
        }
    )
    res = evaluate_sites_for_segment([hyd_missing], DeploymentSegment.HYPERSCALER_CAMPUS)
    assert res.ranked_sites[0].disqualified is True
    assert res.top_eligible_region is None
    assert any("missing evidence" in r for r in res.ranked_sites[0].disqualification_reasons)

    # Criterion score floor gate
    base_profile = default_segment_weight_profiles()[DeploymentSegment.NEOCLOUD_TRAINING_BATCH]
    strict_profile = base_profile.model_copy(
        update={
            "gate_policy": base_profile.gate_policy.model_copy(
                update={"min_criterion_score_floor": Decimal("50")}
            )
        }
    )
    floor_res = evaluate_sites_for_segment(
        sites, DeploymentSegment.NEOCLOUD_TRAINING_BATCH, weight_profile=strict_profile
    )
    rj_floor = next(r for r in floor_res.ranked_sites if r.region_code == IndianRegionCode.RAJASTHAN)
    assert rj_floor.disqualified is True
    assert any("GATE-SCORE-FLOOR" == g.gate_id and not g.passed for g in rj_floor.gate_results)


def test_duplicate_ids_and_mismatched_workloads_rejected() -> None:
    sites = e0_india_site_fixtures()
    with pytest.raises(ValueError, match="Duplicate site_id"):
        evaluate_sites_for_segment([sites[0], sites[0]], DeploymentSegment.NEOCLOUD_INFERENCE)

    e4_a = _make_verified_e4_run(run_id="BM-DUP-01")
    e4_b = _make_verified_e4_run(run_id="BM-DUP-02").model_copy(update={"workload_id": "WL-OTHER"})
    policy = BenchmarkGatePolicy()
    with pytest.raises(ValueError, match="Duplicate run_id"):
        compare_benchmark_runs([e4_a, e4_a], policy)
    with pytest.raises(ValueError, match="same workload_id"):
        compare_benchmark_runs([e4_a, e4_b], policy)

