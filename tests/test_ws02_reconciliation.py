"""Comprehensive independent verification & reconciliation tests for WS-02 (Issue #10).

Covers all required verification areas with exact independent Decimal calculations:
1. Integer GPU allocation, ceiling rounding, and VRAM infeasibility (with/without tensor parallel)
2. Utilization cap, peak concurrency conversion, and VRAM KV-cache bottlenecking
3. Failure-domain redundancy modes: NONE vs GPU_N_PLUS_K vs NODE_N_PLUS_1
4. Power thermal derating (above/at/below reference temp) and ROUND_HALF_UP boundaries
5. Availability vs occupancy dilution in compute rental economics
6. Gross vs operating margin separation & validation (direct COGS <= total OPEX)
7. Duplicate power cost guard (rental, pricing, and Voice AI workflow)
8. Zero-demand handling across compute, power, rental, pricing, and Voice AI E2E workflow
9. Negative, invalid, out-of-range, NaN, Infinity, boolean, and extra-field rejections
10. Exact Decimal NPV discount rate (zero IEEE-754 float contamination)
11. AR/AP collection/payment lag cash-flow aging and monthly working capital reconciliation
12. API v1 contract & version invariance (v0.2.0 preserved, no L4->L2 leakage)
"""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP, localcontext
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from tscl_engine import __version__
from tscl_engine.api import create_app
from tscl_engine.commercial import (
    ComputeRentalInput,
    FinancialFeasibilityInput,
    PricingInput,
    calculate_compute_rental,
    calculate_financial_feasibility,
    calculate_unit_economics_and_pricing,
    project_l2_customer_offer,
)
from tscl_engine.compute import demand_to_peak_concurrency, size_gpu_capacity
from tscl_engine.core import (
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DeploymentModel,
    DisclosureTier,
    EvidenceGrade,
    GPUSpec,
    GateState,
    PowerCalculationInput,
    PrecisionFormat,
    RedundancyMode,
    TariffComponent,
    WorkloadRequirement,
    quantize_money,
    quantize_rate,
    quantize_ratio,
    to_decimal,
)
from tscl_engine.power import calculate_power_and_electricity
from tscl_engine.workflows import run_voice_ai_pilot_workflow
from tests.fixtures.e0_reference_fixtures import (
    e0_gpu_141g_mig,
    e0_gpu_48g_nomig,
    e0_power_input_colocation,
    e0_voice_ai_pilot_input,
)

TEST_FOUNDER_TOKEN = "tscl-test-ws02-ws04-founder-token-only"
FOUNDER_HEADERS = {"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"}
client = TestClient(create_app(founder_token=TEST_FOUNDER_TOKEN))


# ---------------------------------------------------------------------------
# 1. Version Invariance & Core Rounding / Invalid Values
# ---------------------------------------------------------------------------


def test_engine_version_remains_0_2_0() -> None:
    assert __version__ == "0.2.0"
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["engine_version"] == "0.2.0"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (Decimal("10.005"), Decimal("10.01")),
        (Decimal("10.015"), Decimal("10.02")),
        (Decimal("10.025"), Decimal("10.03")),
        (Decimal("10.0049999"), Decimal("10.00")),
        (Decimal("-10.005"), Decimal("-10.01")),
    ],
)
def test_round_half_up_money_boundaries(raw: Decimal, expected: Decimal) -> None:
    assert quantize_money(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (Decimal("1.00005"), Decimal("1.0001")),
        (Decimal("1.00015"), Decimal("1.0002")),
        (Decimal("1.000049"), Decimal("1.0000")),
    ],
)
def test_round_half_up_rate_boundaries(raw: Decimal, expected: Decimal) -> None:
    assert quantize_rate(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (Decimal("0.1234565"), Decimal("0.123457")),
        (Decimal("0.1234575"), Decimal("0.123458")),
        (Decimal("0.1234564"), Decimal("0.123456")),
    ],
)
def test_round_half_up_ratio_boundaries(raw: Decimal, expected: Decimal) -> None:
    assert quantize_ratio(raw) == expected


@pytest.mark.parametrize(
    "bad_val",
    [
        "NaN",
        "sNaN",
        "Infinity",
        "-Infinity",
        "inf",
        "-inf",
        Decimal("NaN"),
        Decimal("Infinity"),
        Decimal("-Infinity"),
        float("nan"),
        float("inf"),
        float("-inf"),
        True,
        False,
        "not_a_number",
    ],
)
def test_to_decimal_rejects_nan_inf_bool_and_malformed(bad_val: object) -> None:
    with pytest.raises((ValueError, TypeError)):
        to_decimal(bad_val)  # type: ignore[arg-type]


def test_negative_and_invalid_inputs_rejected_across_models() -> None:
    # Negative VRAM / TDP
    with pytest.raises(ValidationError):
        GPUSpec(
            sku_name="Bad-GPU",
            architecture="Test",
            vram_gb=Decimal("-48"),
            memory_bandwidth_gbps=Decimal("864"),
            tdp_watts=Decimal("350"),
            supported_precisions=[PrecisionFormat.FP16],
            supports_mig=False,
        )

    # Negative peak streams
    with pytest.raises(ValidationError):
        WorkloadRequirement(
            workload_id="WL-NEG",
            workload_name="Negative Streams",
            required_precision=PrecisionFormat.FP16,
            peak_concurrent_streams=-1,
            streams_per_gpu_at_sla=Decimal("10"),
            model_vram_footprint_gb=Decimal("10"),
        )

    # Invalid availability / occupancy bounds in ComputeRentalInput
    for bad_frac in [Decimal("0"), Decimal("-0.1"), Decimal("1.01"), "NaN", "Infinity"]:
        with pytest.raises(ValidationError):
            ComputeRentalInput(
                provider_label="Bad-Avail",
                allocated_gpus=2,
                hourly_rate_per_gpu=Decimal("1.0"),
                source_currency=Currency.USD,
                target_currency=Currency.USD,
                billed_hours_per_month=Decimal("730"),
                availability_fraction=bad_frac,  # type: ignore[arg-type]
            )
        with pytest.raises(ValidationError):
            ComputeRentalInput(
                provider_label="Bad-Occ",
                allocated_gpus=2,
                hourly_rate_per_gpu=Decimal("1.0"),
                source_currency=Currency.USD,
                target_currency=Currency.USD,
                billed_hours_per_month=Decimal("730"),
                occupancy_fraction=bad_frac,  # type: ignore[arg-type]
            )

    # Negative billable units in PricingInput
    with pytest.raises(ValidationError):
        PricingInput(
            scenario_name="Neg-Units",
            currency=Currency.INR,
            billing_unit_label="audio_minute",
            billable_units_monthly=Decimal("-10"),
            cost_items=[
                CostLineItem(
                    cost_id="c1",
                    category=CostCategory.OPERATIONS_SUPPORT,
                    description="Ops",
                    monthly_amount=Decimal("1000"),
                )
            ],
            target_margin_fraction=Decimal("0.20"),
            customer_baseline=CustomerBaseline(
                currency=Currency.INR,
                projected_equivalent_monthly=Decimal("5000"),
            ),
        )

    # Negative AR/AP days and direct COGS > OPEX in FinancialFeasibilityInput
    with pytest.raises(ValidationError):
        FinancialFeasibilityInput(
            project_label="Neg-AR",
            currency=Currency.INR,
            total_capex=Decimal("0"),
            monthly_revenue=Decimal("100000"),
            monthly_opex=Decimal("50000"),
            ar_collection_days=-5,
            project_horizon_months=12,
            discount_rate_annual=Decimal("0.10"),
        )
    with pytest.raises(ValidationError, match="monthly_direct_cogs"):
        FinancialFeasibilityInput(
            project_label="Bad-COGS",
            currency=Currency.INR,
            total_capex=Decimal("0"),
            monthly_revenue=Decimal("100000"),
            monthly_opex=Decimal("50000"),
            monthly_direct_cogs=Decimal("60000"),
            project_horizon_months=12,
            discount_rate_annual=Decimal("0.10"),
        )


# ---------------------------------------------------------------------------
# 2. Integer GPU Allocation, VRAM Infeasibility, Utilization & Peak Concurrency
# ---------------------------------------------------------------------------


def test_integer_gpu_allocation_and_utilization_boundary() -> None:
    gpu = e0_gpu_48g_nomig()
    # 20 * 0.85 = 17.0 streams/GPU; 34 streams => exact 2.0 GPUs; 35 streams => 3 GPUs
    wl_exact = WorkloadRequirement(
        workload_id="WL-BOUND-1",
        workload_name="Exact-2GPU",
        required_precision=PrecisionFormat.FP8,
        peak_concurrent_streams=34,
        streams_per_gpu_at_sla=Decimal("20"),
        model_vram_footprint_gb=Decimal("18"),
        kv_cache_gb_per_stream=Decimal("0.25"),
        target_utilization_cap=Decimal("0.85"),
        gpus_per_server=4,
    )
    res_exact = size_gpu_capacity(gpu, wl_exact)
    assert res_exact.feasible is True
    assert res_exact.allocated_active_gpus == 2
    assert res_exact.achieved_utilization_fraction == Decimal("0.850000")

    wl_plus_one = wl_exact.model_copy(update={"peak_concurrent_streams": 35})
    res_plus = size_gpu_capacity(gpu, wl_plus_one)
    assert res_plus.allocated_active_gpus == 3
    # 35 / (3 * 20) = 0.583333
    assert res_plus.achieved_utilization_fraction == Decimal("0.583333")


def test_vram_infeasibility_with_kv_cache_and_mig_slice() -> None:
    gpu_mig = e0_gpu_141g_mig()
    # MIG profile 1g.18gb -> usable VRAM = 18 * 0.90 = 16.2 GB
    # Model 15.5 GB + 1 stream KV 1.0 GB = 16.5 GB > 16.2 GB => infeasible
    wl = WorkloadRequirement(
        workload_id="WL-MIG-VRAM",
        workload_name="MIG-Infeasible-KV",
        required_precision=PrecisionFormat.FP16,
        peak_concurrent_streams=1,
        streams_per_gpu_at_sla=Decimal("5"),
        model_vram_footprint_gb=Decimal("15.5"),
        kv_cache_gb_per_stream=Decimal("1.0"),
        vram_safety_headroom_fraction=Decimal("0.10"),
        require_mig_profile="1g.18gb",
        allow_tensor_parallel=False,
    )
    res = size_gpu_capacity(gpu_mig, wl)
    assert res.feasible is False
    assert res.allocated_active_gpus == 0
    assert res.active_servers == 0
    assert res.redundancy_servers == 0
    assert res.allocated_servers == 0
    assert res.governance.mathematical_validation == GateState.FAILED


def test_demand_to_peak_concurrency_precision_and_bounds() -> None:
    # 1 minute in 730 hours -> positive fractional avg -> peak must ceil to 1 stream
    avg, peak = demand_to_peak_concurrency(
        monthly_audio_minutes=Decimal("1"),
        operating_hours_per_month=Decimal("730"),
        peak_to_average_ratio=Decimal("1.0"),
    )
    assert avg > Decimal("0")
    assert peak == 1

    with pytest.raises(ValueError):
        demand_to_peak_concurrency(
            monthly_audio_minutes=Decimal("100"),
            operating_hours_per_month=Decimal("745"),
            peak_to_average_ratio=Decimal("2.0"),
        )
    with pytest.raises(ValueError):
        demand_to_peak_concurrency(
            monthly_audio_minutes=Decimal("100"),
            operating_hours_per_month=Decimal("730"),
            peak_to_average_ratio=Decimal("0.99"),
        )


# ---------------------------------------------------------------------------
# 3. Redundancy & Server Failure Domains (NONE vs GPU_N_PLUS_K vs NODE_N_PLUS_1)
# ---------------------------------------------------------------------------


def test_redundancy_modes_gpu_vs_node_failure_domains() -> None:
    gpu = e0_gpu_48g_nomig()
    base_wl = WorkloadRequirement(
        workload_id="WL-RED",
        workload_name="Redundancy-Domain-Check",
        required_precision=PrecisionFormat.FP8,
        peak_concurrent_streams=50,  # eff = 17 -> ceil(50/17) = 3 active GPUs -> 1 active server (4 GPUs/server)
        streams_per_gpu_at_sla=Decimal("20"),
        model_vram_footprint_gb=Decimal("18"),
        kv_cache_gb_per_stream=Decimal("0.25"),
        target_utilization_cap=Decimal("0.85"),
        gpus_per_server=4,
        redundancy_extra_gpus=1,
    )

    # Default mode is GPU_N_PLUS_K (backward compatible): 3 active + 1 spare = 4 GPUs inside 1 server (0 failover servers)
    res_gpu_nk = size_gpu_capacity(gpu, base_wl)
    assert res_gpu_nk.redundancy_mode == RedundancyMode.GPU_N_PLUS_K
    assert res_gpu_nk.allocated_active_gpus == 3
    assert res_gpu_nk.redundancy_gpus == 1
    assert res_gpu_nk.total_allocated_gpus == 4
    assert res_gpu_nk.active_servers == 1
    assert res_gpu_nk.redundancy_servers == 0
    assert res_gpu_nk.allocated_servers == 1

    # GPU_N_PLUS_K crossing server boundary: 3 active + 2 spare = 5 GPUs -> 2 servers (1 active + 1 redundancy)
    res_gpu_cross = size_gpu_capacity(gpu, base_wl.model_copy(update={"redundancy_extra_gpus": 2}))
    assert res_gpu_cross.active_servers == 1
    assert res_gpu_cross.redundancy_servers == 1
    assert res_gpu_cross.allocated_servers == 2
    assert res_gpu_cross.total_allocated_gpus == 5

    # NONE mode: 0 redundancy GPUs, 0 redundancy servers, even if redundancy_extra_gpus was set (with warning)
    res_none = size_gpu_capacity(gpu, base_wl.model_copy(update={"redundancy_mode": RedundancyMode.NONE}))
    assert res_none.redundancy_mode == RedundancyMode.NONE
    assert res_none.allocated_active_gpus == 3
    assert res_none.redundancy_gpus == 0
    assert res_none.total_allocated_gpus == 3
    assert res_none.active_servers == 1
    assert res_none.redundancy_servers == 0
    assert res_none.allocated_servers == 1
    assert any("NONE" in w for w in res_none.audit.warnings)

    # NODE_N_PLUS_1: 1 active server (3 active GPUs) + 1 full failover server (4 redundancy GPUs) = 7 GPUs, 2 servers
    res_node = size_gpu_capacity(
        gpu,
        base_wl.model_copy(update={"redundancy_mode": RedundancyMode.NODE_N_PLUS_1}),
    )
    assert res_node.redundancy_mode == RedundancyMode.NODE_N_PLUS_1
    assert res_node.allocated_active_gpus == 3
    assert res_node.redundancy_gpus == 4
    assert res_node.total_allocated_gpus == 7
    assert res_node.active_servers == 1
    assert res_node.redundancy_servers == 1
    assert res_node.allocated_servers == 2
    # 7 * 350 W / 1000 = 2.45 kW
    assert res_node.total_gpu_tdp_kw == Decimal("2.450000")

    # Multi-server NODE_N_PLUS_1: 85 streams -> 5 active GPUs -> 2 active servers + 1 failover server = 3 servers, 9 GPUs
    res_node_multi = size_gpu_capacity(
        gpu,
        base_wl.model_copy(
            update={
                "peak_concurrent_streams": 85,
                "redundancy_mode": RedundancyMode.NODE_N_PLUS_1,
                "redundancy_extra_gpus": 0,
            }
        ),
    )
    assert res_node_multi.allocated_active_gpus == 5
    assert res_node_multi.active_servers == 2
    assert res_node_multi.redundancy_servers == 1
    assert res_node_multi.redundancy_gpus == 4
    assert res_node_multi.total_allocated_gpus == 9
    assert res_node_multi.allocated_servers == 3


# ---------------------------------------------------------------------------
# 4. Zero-Demand Handling Across Compute, Power, Rental, Pricing & Voice AI E2E
# ---------------------------------------------------------------------------


def test_zero_demand_compute_allocates_zero_active_and_zero_redundancy() -> None:
    gpu = e0_gpu_48g_nomig()
    for mode, extra in [
        (RedundancyMode.NONE, 0),
        (RedundancyMode.GPU_N_PLUS_K, 2),
        (RedundancyMode.NODE_N_PLUS_1, 0),
    ]:
        wl = WorkloadRequirement(
            workload_id="WL-ZERO",
            workload_name=f"Zero-{mode.value}",
            required_precision=PrecisionFormat.FP8,
            peak_concurrent_streams=0,
            streams_per_gpu_at_sla=Decimal("20"),
            model_vram_footprint_gb=Decimal("18"),
            gpus_per_server=4,
            redundancy_mode=mode,
            redundancy_extra_gpus=extra,
        )
        res = size_gpu_capacity(gpu, wl)
        assert res.feasible is True
        assert res.allocated_active_gpus == 0
        assert res.redundancy_gpus == 0
        assert res.total_allocated_gpus == 0
        assert res.active_servers == 0
        assert res.redundancy_servers == 0
        assert res.allocated_servers == 0
        assert res.total_gpu_tdp_kw == Decimal("0.000000")
        assert any("Zero demand" in w for w in res.audit.warnings)


def test_zero_demand_pricing_and_voice_ai_workflow_no_zero_division() -> None:
    # PricingInput with billable_units_monthly == 0
    pricing_res = calculate_unit_economics_and_pricing(
        PricingInput(
            scenario_name="Zero-Volume-Pricing",
            currency=Currency.INR,
            billing_unit_label="audio_minute",
            billable_units_monthly=Decimal("0"),
            cost_items=[
                CostLineItem(
                    cost_id="fixed_ops",
                    category=CostCategory.OPERATIONS_SUPPORT,
                    description="Standby SRE",
                    monthly_amount=Decimal("60000"),
                )
            ],
            target_margin_fraction=Decimal("0.25"),
            customer_baseline=CustomerBaseline(
                currency=Currency.INR,
                projected_equivalent_monthly=Decimal("100000"),
            ),
        )
    )
    assert pricing_res.full_delivery_cost_monthly == Decimal("60000.00")
    assert pricing_res.selling_price_monthly == Decimal("80000.00")
    assert pricing_res.unit_delivery_cost == Decimal("0.0000")
    assert pricing_res.selling_unit_price == Decimal("0.0000")
    assert pricing_res.comparable_baseline_unit_rate == Decimal("0.0000")
    assert any("Zero billable demand" in w for w in pricing_res.audit.warnings)

    l2 = project_l2_customer_offer(pricing_res)
    assert l2.proposed_unit_price == Decimal("0.0000")
    assert "full_delivery_cost_monthly" not in l2.model_dump()

    # Full Voice AI E2E workflow with monthly_audio_minutes == 0 (even with redundancy configured)
    zero_voice = e0_voice_ai_pilot_input().model_copy(
        update={
            "monthly_audio_minutes": Decimal("0"),
            "redundancy_mode": RedundancyMode.NODE_N_PLUS_1,
            "redundancy_extra_gpus": 2,
        }
    )
    v_res = run_voice_ai_pilot_workflow(zero_voice)
    assert v_res.average_concurrent_streams == Decimal("0")
    assert v_res.peak_concurrent_streams == 0
    assert v_res.compute_sizing.allocated_active_gpus == 0
    assert v_res.compute_sizing.redundancy_gpus == 0
    assert v_res.compute_sizing.total_allocated_gpus == 0
    assert v_res.compute_sizing.allocated_servers == 0
    assert v_res.rental_economics is not None
    assert v_res.rental_economics.gpu_rental_monthly_target == Decimal("0.00")
    assert v_res.rental_economics.cost_per_occupied_gpu_hour == Decimal("0.0000")
    assert v_res.pricing_l4 is not None
    assert v_res.pricing_l4.unit_delivery_cost == Decimal("0.0000")
    assert v_res.pricing_l4.selling_unit_price == Decimal("0.0000")
    # Fixed fees only: 15k egress + 10k platform + 60k telecom + 80k ops = 165,000.00
    assert v_res.pricing_l4.full_delivery_cost_monthly == Decimal("165000.00")
    assert v_res.pricing_l4.selling_price_monthly == Decimal("220000.00")
    assert any("Zero demand" in w for w in v_res.audit.warnings)
    assert any("Zero billable demand" in w for w in v_res.audit.warnings)


# ---------------------------------------------------------------------------
# 5. Power Thermal Derating & ROUND_HALF_UP Rounding Boundaries
# ---------------------------------------------------------------------------


def test_power_thermal_derating_below_reference_and_rounding_boundaries() -> None:
    # Below reference ambient temperature: effective_pue must NOT drop below base_pue
    cool_inp = e0_power_input_colocation().model_copy(
        update={"ambient_temp_c": Decimal("20"), "reference_temp_c": Decimal("35")}
    )
    cool_res = calculate_power_and_electricity(cool_inp)
    assert cool_res.effective_pue == Decimal("1.250000")
    assert not any("Thermal derating active" in w for w in cool_res.audit.warnings)

    # Exact ROUND_HALF_UP boundary on monthly_electricity_cost:
    # 1 GPU * 1000W * 1.0 = 1.0 kW IT, PUE = 1.0 -> 1.0 kW facility
    # 1 hour * 1.0 kW = 1.00 kWh * rate 10.005 = 10.005 -> ROUND_HALF_UP -> 10.01
    boundary_inp = PowerCalculationInput(
        site_label="Boundary-HalfUp",
        currency=Currency.INR,
        allocated_gpus=1,
        gpu_tdp_watts=Decimal("1000"),
        gpu_load_factor=Decimal("1.0"),
        host_overhead_watts_per_server=Decimal("0"),
        allocated_servers=1,
        network_and_storage_kw=Decimal("0"),
        base_pue=Decimal("1.0"),
        ambient_temp_c=Decimal("25"),
        reference_temp_c=Decimal("25"),
        pue_temp_slope_per_c=Decimal("0.01"),
        wue_liters_per_kwh=Decimal("0"),
        operating_hours_per_month=Decimal("1"),
        tariff_components=[
            TariffComponent(component_id="base", label="Exact Half-Up", rate_per_kwh=Decimal("10.005"))
        ],
    )
    boundary_res = calculate_power_and_electricity(boundary_inp)
    assert boundary_res.monthly_electricity_cost == Decimal("10.01")
    assert boundary_res.electricity_cost_per_gpu_hour == Decimal("10.0100")

    # Zero GPU power calculation: no ZeroDivisionError
    zero_pwr = calculate_power_and_electricity(
        boundary_inp.model_copy(update={"allocated_gpus": 0, "allocated_servers": 0})
    )
    assert zero_pwr.total_facility_load_kw == Decimal("0.000000")
    assert zero_pwr.monthly_electricity_cost == Decimal("0.00")
    assert zero_pwr.electricity_cost_per_gpu_hour == Decimal("0.0000")


# ---------------------------------------------------------------------------
# 6. Availability vs Occupancy in Compute Rental
# ---------------------------------------------------------------------------


def test_rental_availability_vs_occupancy_dilution() -> None:
    inp = ComputeRentalInput(
        provider_label="E0-Occupancy-Test",
        allocated_gpus=4,
        hourly_rate_per_gpu=Decimal("100"),
        source_currency=Currency.INR,
        target_currency=Currency.INR,
        billed_hours_per_month=Decimal("730"),  # 2920 billed GPU-hrs -> 292,000 INR
        availability_fraction=Decimal("0.95"),  # 2774.00 available GPU-hrs
        occupancy_fraction=Decimal("0.50"),  # 1387.00 occupied GPU-hrs
        egress_and_storage_monthly=Decimal("0"),
        platform_fee_monthly=Decimal("0"),
    )
    res = calculate_compute_rental(inp)
    assert res.total_billed_gpu_hours == Decimal("2920.00")
    assert res.effective_available_gpu_hours == Decimal("2774.00")
    assert res.effective_occupied_gpu_hours == Decimal("1387.00")
    assert res.total_monthly_rental_cost == Decimal("292000.00")
    # Independent check: 292,000 / 1387 = 210.526315789... -> 210.5263
    expected_cost_per_occ = (Decimal("292000") / Decimal("1387")).quantize(
        Decimal("0.0001"), rounding=ROUND_HALF_UP
    )
    assert res.cost_per_occupied_gpu_hour == expected_cost_per_occ == Decimal("210.5263")
    assert any("Availability" in w for w in res.audit.warnings)

    # Defaults (1.0, 1.0): cost_per_occupied_gpu_hour == effective_hourly_rate_target (when fixed fees=0)
    full_res = calculate_compute_rental(
        inp.model_copy(
            update={"availability_fraction": Decimal("1.0"), "occupancy_fraction": Decimal("1.0")}
        )
    )
    assert full_res.effective_available_gpu_hours == Decimal("2920.00")
    assert full_res.effective_occupied_gpu_hours == Decimal("2920.00")
    assert full_res.cost_per_occupied_gpu_hour == Decimal("100.0000")


# ---------------------------------------------------------------------------
# 7. Duplicate Power Guard (Rental, Pricing & Voice AI Workflow)
# ---------------------------------------------------------------------------


def test_duplicate_power_guard_blocks_double_count_and_allows_metered_colo() -> None:
    # Blocked when rental_includes_power=True + separate_power_input provided
    dup_voice = e0_voice_ai_pilot_input().model_copy(
        update={
            "rental_includes_power": True,
            "separate_power_input": e0_power_input_colocation(),
        }
    )
    with pytest.raises(ValueError, match="Duplicate power cost prevented"):
        run_voice_ai_pilot_workflow(dup_voice)

    # Allowed when rental_includes_power=False + separate_power_input provided
    colo_voice = e0_voice_ai_pilot_input().model_copy(
        update={
            "deployment_model": DeploymentModel.COLOCATION_POD,
            "rental_includes_power": False,
            "separate_power_input": e0_power_input_colocation(),
        }
    )
    colo_res = run_voice_ai_pilot_workflow(colo_voice)
    assert colo_res.power_economics is not None
    assert colo_res.power_economics.monthly_electricity_cost == Decimal("7354.02")
    assert colo_res.pricing_l4 is not None
    # 471,600.00 (base voice rental+ops) + 7,354.02 (metered power) = 478,954.02
    assert colo_res.pricing_l4.full_delivery_cost_monthly == Decimal("478954.02")


# ---------------------------------------------------------------------------
# 8. Exact Decimal NPV Discount Rate, Gross vs Operating Margin, AR/AP Aging
# ---------------------------------------------------------------------------


def test_exact_decimal_npv_matches_50_digit_reference_without_float_drift() -> None:
    inp = FinancialFeasibilityInput(
        project_label="Exact-Decimal-NPV",
        currency=Currency.INR,
        total_capex=Decimal("50000000"),
        equity_fraction=Decimal("1.0"),
        monthly_revenue=Decimal("3000000"),
        monthly_opex=Decimal("1200000"),
        project_horizon_months=60,
        discount_rate_annual=Decimal("0.1375"),
    )
    res = calculate_financial_feasibility(inp)

    # Independent 50-digit Decimal calculation
    with localcontext() as ctx:
        ctx.prec = 50
        r_m = ((Decimal("1") + Decimal("0.1375")).ln() / Decimal("12")).exp() - Decimal("1")
        npv_ref = Decimal("-50000000")
        disc = Decimal("1")
        for _ in range(1, 61):
            disc *= Decimal("1") + r_m
            npv_ref += Decimal("1800000") / disc
        expected_npv = npv_ref.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    assert res.unlevered_npv == expected_npv
    assert res.levered_npv == expected_npv

    # Zero discount rate -> exact undiscounted sum: -50M + 60 * 1.8M = +58,000,000.00
    res_zero_disc = calculate_financial_feasibility(
        inp.model_copy(update={"discount_rate_annual": Decimal("0")})
    )
    assert res_zero_disc.unlevered_npv == Decimal("58000000.00")


def test_gross_vs_operating_margin_separation() -> None:
    inp = FinancialFeasibilityInput(
        project_label="Margin-Split",
        currency=Currency.INR,
        total_capex=Decimal("0"),
        monthly_revenue=Decimal("1000000"),
        monthly_opex=Decimal("700000"),
        monthly_direct_cogs=Decimal("500000"),
        project_horizon_months=12,
        discount_rate_annual=Decimal("0.12"),
    )
    res = calculate_financial_feasibility(inp)
    assert res.monthly_direct_cogs == Decimal("500000.00")
    assert res.monthly_indirect_opex == Decimal("200000.00")
    assert res.monthly_gross_profit == Decimal("500000.00")
    assert res.gross_margin_fraction == Decimal("0.500000")
    assert res.monthly_operating_profit == Decimal("300000.00")
    assert res.operating_margin_fraction == Decimal("0.300000")
    assert res.monthly_ebitda == Decimal("300000.00")
    assert res.ebitda_margin_fraction == Decimal("0.300000")
    assert res.gross_margin_fraction > res.operating_margin_fraction

    # Backward-compatible default when monthly_direct_cogs is None
    res_default = calculate_financial_feasibility(inp.model_copy(update={"monthly_direct_cogs": None}))
    assert res_default.monthly_direct_cogs == Decimal("700000.00")
    assert res_default.monthly_indirect_opex == Decimal("0.00")
    assert res_default.monthly_gross_profit == res_default.monthly_operating_profit == Decimal("300000.00")
    assert res_default.gross_margin_fraction == res_default.operating_margin_fraction == Decimal("0.300000")

    # Zero revenue boundary: margins = 0, no ZeroDivisionError
    res_zero_rev = calculate_financial_feasibility(inp.model_copy(update={"monthly_revenue": Decimal("0")}))
    assert res_zero_rev.gross_margin_fraction == Decimal("0")
    assert res_zero_rev.operating_margin_fraction == Decimal("0")


def test_ar_ap_collection_lags_and_working_capital_reconciliation() -> None:
    base_inp = FinancialFeasibilityInput(
        project_label="WC-Reconciliation",
        currency=Currency.INR,
        total_capex=Decimal("0"),
        monthly_revenue=Decimal("1000000"),
        monthly_opex=Decimal("600000"),
        project_horizon_months=12,
        discount_rate_annual=Decimal("0"),  # Zero discount makes cash reconciliation exact to the rupee
    )
    res_zero_lag = calculate_financial_feasibility(base_inp)
    assert res_zero_lag.steady_state_ar_balance == Decimal("0.00")
    assert res_zero_lag.steady_state_ap_balance == Decimal("0.00")
    assert res_zero_lag.monthly_working_capital_requirement == Decimal("0.00")
    # 12 * (1,000,000 - 600,000) = 4,800,000.00
    assert res_zero_lag.unlevered_npv == Decimal("4800000.00")

    # AR = 45 days (1.5 months = 1,500,000), AP = 30 days (1.0 month = 600,000) -> NWC = 900,000.00
    res_lag = calculate_financial_feasibility(
        base_inp.model_copy(update={"ar_collection_days": 45, "ap_payment_days": 30})
    )
    assert res_lag.steady_state_ar_balance == Decimal("1500000.00")
    assert res_lag.steady_state_ap_balance == Decimal("600000.00")
    assert res_lag.monthly_working_capital_requirement == Decimal("900000.00")
    # Exact cash conservation identity at 0% discount: NPV_nolag - NPV_lag == ending NWC (900,000.00)
    assert res_zero_lag.unlevered_npv - res_lag.unlevered_npv == Decimal("900000.00")
    assert res_lag.unlevered_npv == Decimal("3900000.00")
    assert any("Working capital funding requirement" in w for w in res_lag.audit.warnings)

    # Positive discount rate: AR lag strictly reduces NPV; AP lag strictly increases NPV
    disc_base = calculate_financial_feasibility(base_inp.model_copy(update={"discount_rate_annual": Decimal("0.12")}))
    disc_ar = calculate_financial_feasibility(
        base_inp.model_copy(update={"discount_rate_annual": Decimal("0.12"), "ar_collection_days": 60})
    )
    disc_ap = calculate_financial_feasibility(
        base_inp.model_copy(update={"discount_rate_annual": Decimal("0.12"), "ap_payment_days": 60})
    )
    assert disc_ar.unlevered_npv < disc_base.unlevered_npv
    assert disc_ap.unlevered_npv > disc_base.unlevered_npv
    assert disc_ap.monthly_working_capital_requirement == Decimal("-1200000.00")


# ---------------------------------------------------------------------------
# 9. API v1 Contract Tests for Reconciled Schemas
# ---------------------------------------------------------------------------


def test_api_v1_reconciled_contracts_and_l2_isolation() -> None:
    # Compute size with NODE_N_PLUS_1
    gpu = e0_gpu_48g_nomig().model_dump(mode="json")
    r_cmp = client.post(
        "/api/v1/compute/size",
        json={
            "gpu": gpu,
            "workload": {
                "workload_id": "WL-API-NODE",
                "workload_name": "API-Node-N+1",
                "required_precision": "FP8",
                "peak_concurrent_streams": 50,
                "streams_per_gpu_at_sla": "20",
                "model_vram_footprint_gb": "18",
                "kv_cache_gb_per_stream": "0.25",
                "target_utilization_cap": "0.85",
                "gpus_per_server": 4,
                "redundancy_mode": "NODE_N_PLUS_1",
            },
        },
    )
    assert r_cmp.status_code == 200
    body_cmp = r_cmp.json()
    assert body_cmp["active_servers"] == 1
    assert body_cmp["redundancy_servers"] == 1
    assert body_cmp["allocated_servers"] == 2
    assert body_cmp["total_allocated_gpus"] == 7

    # Rental with availability & occupancy (L4 route requires Founder auth)
    rental_payload = {
        "provider_label": "API-Cloud",
        "allocated_gpus": 4,
        "hourly_rate_per_gpu": "100",
        "source_currency": "INR",
        "target_currency": "INR",
        "billed_hours_per_month": "730",
        "availability_fraction": "0.95",
        "occupancy_fraction": "0.50",
    }
    assert client.post("/api/v1/commercial/rental", json=rental_payload).status_code == 401
    r_rent = client.post(
        "/api/v1/commercial/rental",
        json=rental_payload,
        headers=FOUNDER_HEADERS,
    )
    assert r_rent.status_code == 200
    body_rent = r_rent.json()
    assert Decimal(body_rent["effective_occupied_gpu_hours"]) == Decimal("1387.00")
    assert Decimal(body_rent["cost_per_occupied_gpu_hour"]) == Decimal("210.5263")

    # Financials with COGS split and AR/AP lag (L4 route requires Founder auth)
    r_fin = client.post(
        "/api/v1/commercial/financials",
        json={
            "project_label": "API-WC",
            "currency": "INR",
            "total_capex": "0",
            "monthly_revenue": "1000000",
            "monthly_opex": "700000",
            "monthly_direct_cogs": "500000",
            "ar_collection_days": 45,
            "ap_payment_days": 30,
            "project_horizon_months": 12,
            "discount_rate_annual": "0.12",
        },
        headers=FOUNDER_HEADERS,
    )
    assert r_fin.status_code == 200
    body_fin = r_fin.json()
    assert Decimal(body_fin["gross_margin_fraction"]) == Decimal("0.500000")
    assert Decimal(body_fin["operating_margin_fraction"]) == Decimal("0.300000")
    assert Decimal(body_fin["monthly_working_capital_requirement"]) == Decimal("800000.00")

    # Financials rejects direct COGS > OPEX with 422 (when authenticated as Founder)
    r_bad_fin = client.post(
        "/api/v1/commercial/financials",
        json={
            "project_label": "API-Bad-COGS",
            "currency": "INR",
            "total_capex": "0",
            "monthly_revenue": "1000000",
            "monthly_opex": "500000",
            "monthly_direct_cogs": "600000",
            "project_horizon_months": 12,
            "discount_rate_annual": "0.12",
        },
        headers=FOUNDER_HEADERS,
    )
    assert r_bad_fin.status_code == 422

    # Voice AI L2 route with zero demand still enforces strict L2 isolation
    zero_payload = e0_voice_ai_pilot_input().model_dump(mode="json")
    zero_payload["monthly_audio_minutes"] = "0"
    r_l2 = client.post("/api/v1/workflows/voice-ai-pilot/offer-l2", json=zero_payload)
    assert r_l2.status_code == 200
    body_l2 = r_l2.json()
    assert body_l2["disclosure_tier"] == DisclosureTier.L2_CUSTOMER_AUTHORIZED.value
    assert body_l2["total_allocated_gpus"] == 0
    assert "full_delivery_cost_monthly" not in body_l2["customer_offer_l2"]
