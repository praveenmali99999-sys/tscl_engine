"""Executable 45-case Independent Verification & Validation Harness (TSCL-DEV-002 Task 4).

Executes real tscl_engine functions, records actual vs expected results, computes exact
absolute and relative errors, and writes:
  - docs/TSCL-DEV-002-C_Executed_Validation_Register.md
  - docs/validation_results.json

Never fabricates or substitutes reference calculations for actual engine execution.
"""

from __future__ import annotations

import json
import math
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any, Callable

from pydantic import ValidationError

from tscl_engine import __version__
from tscl_engine.commercial import (
    ComputeRentalInput,
    FinancialFeasibilityInput,
    PricingInput,
    calculate_compute_rental,
    calculate_financial_feasibility,
    calculate_unit_economics_and_pricing,
    compare_scenarios,
    project_l2_customer_offer,
    run_cost_margin_sensitivity,
)
from tscl_engine.compute import (
    demand_to_peak_concurrency,
    rank_candidate_gpus,
    size_gpu_capacity,
)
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
    TariffComponent,
    WorkloadRequirement,
    build_audit_record,
    evaluate_governance_gates,
    quantize_money,
    quantize_rate,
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


@dataclass
class ValidationCaseRecord:
    test_id: str
    category: str
    description: str
    inputs_summary: str
    expected_result: str
    actual_result: str
    abs_error: str
    rel_error: str
    status: str  # PASS | FAIL | BLOCKED | NOT IMPLEMENTED
    source_file_and_function: str
    root_cause: str = "-"


def _eval_numeric_case(
    *,
    test_id: str,
    category: str,
    description: str,
    inputs_summary: str,
    expected: Decimal,
    fn: Callable[[], Decimal],
    tol_abs: Decimal,
    source_ref: str,
) -> ValidationCaseRecord:
    try:
        actual = fn()
        abs_err = abs(actual - expected)
        rel_err = (abs_err / abs(expected)) if expected != 0 else (Decimal("0") if abs_err == 0 else Decimal("1"))
        passed = abs_err <= tol_abs
        return ValidationCaseRecord(
            test_id=test_id,
            category=category,
            description=description,
            inputs_summary=inputs_summary,
            expected_result=str(expected),
            actual_result=str(actual),
            abs_error=f"{abs_err:.8f}",
            rel_error=f"{rel_err:.8f}",
            status="PASS" if passed else "FAIL",
            source_file_and_function=source_ref,
            root_cause="-" if passed else f"Exceeded abs tolerance {tol_abs}",
        )
    except Exception as exc:
        return ValidationCaseRecord(
            test_id=test_id,
            category=category,
            description=description,
            inputs_summary=inputs_summary,
            expected_result=str(expected),
            actual_result=f"EXCEPTION: {type(exc).__name__}: {exc}",
            abs_error="N/A",
            rel_error="N/A",
            status="FAIL",
            source_file_and_function=source_ref,
            root_cause=str(exc),
        )


def _eval_bool_or_exception_case(
    *,
    test_id: str,
    category: str,
    description: str,
    inputs_summary: str,
    expected_desc: str,
    fn: Callable[[], tuple[bool, str]],
    source_ref: str,
) -> ValidationCaseRecord:
    try:
        passed, actual_desc = fn()
        return ValidationCaseRecord(
            test_id=test_id,
            category=category,
            description=description,
            inputs_summary=inputs_summary,
            expected_result=expected_desc,
            actual_result=actual_desc,
            abs_error="0",
            rel_error="0",
            status="PASS" if passed else "FAIL",
            source_file_and_function=source_ref,
            root_cause="-" if passed else f"Assertion mismatch: got {actual_desc}",
        )
    except Exception as exc:
        return ValidationCaseRecord(
            test_id=test_id,
            category=category,
            description=description,
            inputs_summary=inputs_summary,
            expected_result=expected_desc,
            actual_result=f"EXCEPTION: {type(exc).__name__}: {exc}",
            abs_error="N/A",
            rel_error="N/A",
            status="FAIL",
            source_file_and_function=source_ref,
            root_cause=str(exc),
        )


def _expect_raises(exc_types: tuple[type[BaseException], ...], fn: Callable[[], Any]) -> tuple[bool, str]:
    try:
        val = fn()
        return False, f"Did not raise; returned {val!r}"
    except exc_types as exc:
        return True, f"Raised {type(exc).__name__}: {str(exc).splitlines()[0][:90]}"


def execute_all_independent_cases() -> list[ValidationCaseRecord]:
    """Run all 45 real engine test cases across all 8 modules & Voice AI E2E."""
    cases: list[ValidationCaseRecord] = []

    # --- 1. Core Units, Precision & Invalid Input Handling (IND-01..IND-08) ---
    cases.append(
        _eval_numeric_case(
            test_id="IND-01",
            category="Core Precision",
            description="Currency ROUND_HALF_UP boundary (0.005 -> 0.01)",
            inputs_summary="amount=10.005",
            expected=Decimal("10.01"),
            fn=lambda: quantize_money(Decimal("10.005")),
            tol_abs=Decimal("0"),
            source_ref="core/units.py::quantize_money",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-02",
            category="Core Precision",
            description="Exact Decimal addition eliminates binary float drift (0.1 + 0.2)",
            inputs_summary="0.1 + 0.2 via to_decimal",
            expected=Decimal("0.30"),
            fn=lambda: quantize_money(to_decimal("0.1") + to_decimal("0.2")),
            tol_abs=Decimal("0"),
            source_ref="core/units.py::to_decimal",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-03",
            category="Core Precision",
            description="Unit rate 4-dp precision rounding",
            inputs_summary="1 / 3 -> 0.3333",
            expected=Decimal("0.3333"),
            fn=lambda: quantize_rate(Decimal("1") / Decimal("3")),
            tol_abs=Decimal("0"),
            source_ref="core/units.py::quantize_rate",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-04",
            category="Invalid Input",
            description="Reject NaN in Decimal coercion",
            inputs_summary="to_decimal('NaN')",
            expected_desc="Raises ValueError",
            fn=lambda: _expect_raises((ValueError,), lambda: to_decimal("NaN")),
            source_ref="core/units.py::to_decimal",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-05",
            category="Invalid Input",
            description="Reject +Infinity in Decimal coercion",
            inputs_summary="to_decimal(float('inf'))",
            expected_desc="Raises ValueError",
            fn=lambda: _expect_raises((ValueError,), lambda: to_decimal(float("inf"))),
            source_ref="core/units.py::to_decimal",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-06",
            category="Invalid Input",
            description="Reject boolean passed as monetary Decimal",
            inputs_summary="to_decimal(True)",
            expected_desc="Raises ValueError",
            fn=lambda: _expect_raises((ValueError,), lambda: to_decimal(True)),
            source_ref="core/units.py::to_decimal",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-07",
            category="Schema Guard",
            description="Reject unknown extra fields on StrictModel",
            inputs_summary="GPUSpec(..., unknown_flag=123)",
            expected_desc="Raises ValidationError (extra_forbidden)",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: GPUSpec(
                    sku_name="X",
                    architecture="Y",
                    vram_gb=Decimal("16"),
                    memory_bandwidth_gbps=Decimal("320"),
                    tdp_watts=Decimal("70"),
                    supported_precisions=[PrecisionFormat.FP16],
                    supports_mig=False,
                    unknown_flag=123,  # type: ignore[call-arg]
                ),
            ),
            source_ref="core/models.py::StrictModel",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-08",
            category="Physical Feasibility",
            description="Reject MIG profile declared on supports_mig=False GPU",
            inputs_summary="supports_mig=False, mig_profiles={'1g.12gb': 12}",
            expected_desc="Raises ValidationError",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: GPUSpec(
                    sku_name="Bad-NoMIG",
                    architecture="Test",
                    vram_gb=Decimal("48"),
                    memory_bandwidth_gbps=Decimal("864"),
                    tdp_watts=Decimal("350"),
                    supported_precisions=[PrecisionFormat.FP16],
                    supports_mig=False,
                    mig_profiles={"1g.12gb": Decimal("12")},
                ),
            ),
            source_ref="core/models.py::GPUSpec",
        )
    )

    # --- 2. Compute & Integer GPU Allocation (IND-09..IND-16) ---
    gpu48 = e0_gpu_48g_nomig()
    gpu141 = e0_gpu_141g_mig()

    cases.append(
        _eval_numeric_case(
            test_id="IND-09",
            category="Integer GPU Allocation",
            description="Fractional GPU demand rounds strictly UP (50 streams / 17 eff = 2.941 -> 3 active + 1 red = 4)",
            inputs_summary="streams=50, sla=20, util_cap=0.85, red=1",
            expected=Decimal("4"),
            fn=lambda: Decimal(
                size_gpu_capacity(
                    gpu48,
                    WorkloadRequirement(
                        workload_id="WL-01",
                        workload_name="Voice-50",
                        required_precision=PrecisionFormat.FP8,
                        peak_concurrent_streams=50,
                        streams_per_gpu_at_sla=Decimal("20"),
                        model_vram_footprint_gb=Decimal("18"),
                        kv_cache_gb_per_stream=Decimal("0.25"),
                        vram_safety_headroom_fraction=Decimal("0.10"),
                        target_utilization_cap=Decimal("0.85"),
                        gpus_per_server=4,
                        redundancy_extra_gpus=1,
                    ),
                ).total_allocated_gpus
            ),
            tol_abs=Decimal("0"),
            source_ref="compute/gpu_capacity.py::size_gpu_capacity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-10",
            category="Boundary Condition",
            description="Single stream (peak=1) allocates integer 1 GPU and 1 server",
            inputs_summary="streams=1, sla=20, gpus_per_server=4",
            expected=Decimal("1"),
            fn=lambda: Decimal(
                size_gpu_capacity(
                    gpu48,
                    WorkloadRequirement(
                        workload_id="WL-01",
                        workload_name="Voice-1",
                        required_precision=PrecisionFormat.FP8,
                        peak_concurrent_streams=1,
                        streams_per_gpu_at_sla=Decimal("20"),
                        model_vram_footprint_gb=Decimal("18"),
                        kv_cache_gb_per_stream=Decimal("0.25"),
                        gpus_per_server=4,
                    ),
                ).total_allocated_gpus
            ),
            tol_abs=Decimal("0"),
            source_ref="compute/gpu_capacity.py::size_gpu_capacity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-11",
            category="Boundary Condition",
            description="Zero demand (peak=0, redundancy=0) allocates 0 GPUs and 0 servers",
            inputs_summary="streams=0, red=0",
            expected=Decimal("0"),
            fn=lambda: Decimal(
                size_gpu_capacity(
                    gpu48,
                    WorkloadRequirement(
                        workload_id="WL-01",
                        workload_name="Zero",
                        required_precision=PrecisionFormat.FP16,
                        peak_concurrent_streams=0,
                        streams_per_gpu_at_sla=Decimal("20"),
                        model_vram_footprint_gb=Decimal("18"),
                    ),
                ).total_allocated_gpus
            ),
            tol_abs=Decimal("0"),
            source_ref="compute/gpu_capacity.py::size_gpu_capacity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-12",
            category="Integer Server Rounding",
            description="5 allocated GPUs across 4-GPU chassis require integer 2 servers",
            inputs_summary="streams=85, eff=17 -> 5 GPUs, gpus_per_server=4 -> 2 servers",
            expected=Decimal("2"),
            fn=lambda: Decimal(
                size_gpu_capacity(
                    gpu48,
                    WorkloadRequirement(
                        workload_id="WL-01",
                        workload_name="Voice-85",
                        required_precision=PrecisionFormat.FP8,
                        peak_concurrent_streams=85,
                        streams_per_gpu_at_sla=Decimal("20"),
                        model_vram_footprint_gb=Decimal("18"),
                        target_utilization_cap=Decimal("0.85"),
                        gpus_per_server=4,
                    ),
                ).allocated_servers
            ),
            tol_abs=Decimal("0"),
            source_ref="compute/gpu_capacity.py::size_gpu_capacity",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-13",
            category="Physical Feasibility",
            description="Non-MIG GPU marked infeasible when workload requires MIG slice",
            inputs_summary="gpu48 (supports_mig=False), require_mig_profile='1g.18gb'",
            expected_desc="feasible=False, allocated=0",
            fn=lambda: (
                lambda r: (not r.feasible and r.total_allocated_gpus == 0, f"feasible={r.feasible}, gpus={r.total_allocated_gpus}")
            )(
                size_gpu_capacity(
                    gpu48,
                    WorkloadRequirement(
                        workload_id="WL-01",
                        workload_name="MIG-Req",
                        required_precision=PrecisionFormat.FP16,
                        peak_concurrent_streams=5,
                        streams_per_gpu_at_sla=Decimal("10"),
                        model_vram_footprint_gb=Decimal("10"),
                        require_mig_profile="1g.18gb",
                    ),
                )
            ),
            source_ref="compute/gpu_capacity.py::size_gpu_capacity",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-14",
            category="Physical Feasibility",
            description="Unsupported precision (FP64 on Ada) rejected and ranked below feasible GPU",
            inputs_summary="candidates=[gpu48, gpu141], required_precision=FP64",
            expected_desc="Rank 0=gpu141(feasible=True), Rank 1=gpu48(feasible=False)",
            fn=lambda: (
                lambda ranked: (
                    ranked[0].sku_name == gpu141.sku_name and ranked[0].feasible and not ranked[1].feasible,
                    f"top={ranked[0].sku_name}({ranked[0].feasible}), second={ranked[1].sku_name}({ranked[1].feasible})",
                )
            )(
                rank_candidate_gpus(
                    [gpu48, gpu141],
                    WorkloadRequirement(
                        workload_id="WL-07",
                        workload_name="HPC-FP64",
                        required_precision=PrecisionFormat.FP64,
                        peak_concurrent_streams=4,
                        streams_per_gpu_at_sla=Decimal("2"),
                        model_vram_footprint_gb=Decimal("20"),
                        target_utilization_cap=Decimal("1.0"),
                    ),
                )
            ),
            source_ref="compute/gpu_capacity.py::rank_candidate_gpus",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-15",
            category="VRAM Constraint",
            description="VRAM KV-cache caps streams/GPU below SLA cap when memory-bound",
            inputs_summary="usable=43.2GB, model=33.2GB, kv=2.0GB/stream -> max 5 streams/GPU -> 12 streams => 3 GPUs",
            expected=Decimal("3"),
            fn=lambda: Decimal(
                size_gpu_capacity(
                    gpu48,
                    WorkloadRequirement(
                        workload_id="WL-02",
                        workload_name="VRAM-Bound",
                        required_precision=PrecisionFormat.FP16,
                        peak_concurrent_streams=12,
                        streams_per_gpu_at_sla=Decimal("20"),
                        model_vram_footprint_gb=Decimal("33.2"),
                        kv_cache_gb_per_stream=Decimal("2.0"),
                        vram_safety_headroom_fraction=Decimal("0.10"),
                        target_utilization_cap=Decimal("1.0"),
                    ),
                ).allocated_active_gpus
            ),
            tol_abs=Decimal("0"),
            source_ref="compute/gpu_capacity.py::size_gpu_capacity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-16",
            category="Demand Conversion",
            description="Demand-to-peak concurrency exact ceiling (600,000 min / 730 hr * 3.0 peak = 41.095 -> 42)",
            inputs_summary="minutes=600000, hours=730, peak_ratio=3.0",
            expected=Decimal("42"),
            fn=lambda: Decimal(
                demand_to_peak_concurrency(
                    monthly_audio_minutes=600_000,
                    operating_hours_per_month=730,
                    peak_to_average_ratio=Decimal("3.0"),
                )[1]
            ),
            tol_abs=Decimal("0"),
            source_ref="compute/gpu_capacity.py::demand_to_peak_concurrency",
        )
    )

    # --- 3. Compute Rental Economics (IND-17..IND-21) ---
    cases.append(
        _eval_numeric_case(
            test_id="IND-17",
            category="Rental Economics",
            description="USD->INR rental cost with commitment discount + egress + platform fee",
            inputs_summary="4 GPUs, $1.25/hr, 20% disc, FX=84, 730h + 10k + 5k",
            expected=Decimal("260280.00"),
            fn=lambda: calculate_compute_rental(
                ComputeRentalInput(
                    provider_label="E0-Cloud",
                    allocated_gpus=4,
                    hourly_rate_per_gpu=Decimal("1.25"),
                    source_currency=Currency.USD,
                    target_currency=Currency.INR,
                    fx_rate_to_target=Decimal("84"),
                    billed_hours_per_month=Decimal("730"),
                    committed_discount_fraction=Decimal("0.20"),
                    egress_and_storage_monthly=Decimal("10000"),
                    platform_fee_monthly=Decimal("5000"),
                )
            ).total_monthly_rental_cost,
            tol_abs=Decimal("0.01"),
            source_ref="commercial/rental.py::calculate_compute_rental",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-18",
            category="Rental Economics",
            description="Zero GPU boundary yields only fixed platform/storage fees",
            inputs_summary="0 GPUs, platform_fee=5000",
            expected=Decimal("5000.00"),
            fn=lambda: calculate_compute_rental(
                ComputeRentalInput(
                    provider_label="E0-Zero",
                    allocated_gpus=0,
                    hourly_rate_per_gpu=Decimal("1.50"),
                    source_currency=Currency.USD,
                    target_currency=Currency.USD,
                    billed_hours_per_month=Decimal("730"),
                    platform_fee_monthly=Decimal("5000"),
                )
            ).total_monthly_rental_cost,
            tol_abs=Decimal("0"),
            source_ref="commercial/rental.py::calculate_compute_rental",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-19",
            category="Invalid Input",
            description="Missing FX rate when source_currency != target_currency rejected",
            inputs_summary="source=USD, target=INR, fx_rate=None",
            expected_desc="Raises ValidationError",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: ComputeRentalInput(
                    provider_label="NoFX",
                    allocated_gpus=2,
                    hourly_rate_per_gpu=Decimal("1.0"),
                    source_currency=Currency.USD,
                    target_currency=Currency.INR,
                    billed_hours_per_month=Decimal("730"),
                ),
            ),
            source_ref="commercial/rental.py::ComputeRentalInput",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-20",
            category="Invalid Input",
            description="Billed hours > 744 per month rejected",
            inputs_summary="billed_hours_per_month=745",
            expected_desc="Raises ValidationError",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: ComputeRentalInput(
                    provider_label="BadHours",
                    allocated_gpus=1,
                    hourly_rate_per_gpu=Decimal("1.0"),
                    source_currency=Currency.USD,
                    target_currency=Currency.USD,
                    billed_hours_per_month=Decimal("745"),
                ),
            ),
            source_ref="commercial/rental.py::ComputeRentalInput",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-21",
            category="Invalid Input",
            description="Commitment discount >= 1.0 (100%) rejected",
            inputs_summary="committed_discount_fraction=1.0",
            expected_desc="Raises ValidationError",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: ComputeRentalInput(
                    provider_label="BadDisc",
                    allocated_gpus=1,
                    hourly_rate_per_gpu=Decimal("1.0"),
                    source_currency=Currency.USD,
                    target_currency=Currency.USD,
                    billed_hours_per_month=Decimal("730"),
                    committed_discount_fraction=Decimal("1.0"),
                ),
            ),
            source_ref="commercial/rental.py::ComputeRentalInput",
        )
    )

    # --- 4. Power & Infrastructure Calculations (IND-22..IND-27) ---
    p_inp = e0_power_input_colocation()
    p_res = calculate_power_and_electricity(p_inp)

    cases.append(
        _eval_numeric_case(
            test_id="IND-22",
            category="Power Engine",
            description="Total IT load (GPU + Host + Network/Storage) exact sum",
            inputs_summary="4*350W*0.8 + 500W + 0.38kW = 2.00 kW",
            expected=Decimal("2.000000"),
            fn=lambda: p_res.total_it_load_kw,
            tol_abs=Decimal("0"),
            source_ref="power/power_systems.py::calculate_power_and_electricity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-23",
            category="Thermal Derating",
            description="Effective PUE increases linearly above reference ambient temp",
            inputs_summary="base_pue=1.25, T=45C, T_ref=35C, slope=0.013 -> 1.38",
            expected=Decimal("1.380000"),
            fn=lambda: p_res.effective_pue,
            tol_abs=Decimal("0"),
            source_ref="power/power_systems.py::calculate_power_and_electricity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-24",
            category="Power Engine",
            description="Disaggregated net landed electricity tariff (2.85 + 0.80 = 3.65)",
            inputs_summary="base=2.85, wheeling=0.80",
            expected=Decimal("3.6500"),
            fn=lambda: p_res.net_landed_tariff_per_kwh,
            tol_abs=Decimal("0"),
            source_ref="power/power_systems.py::calculate_power_and_electricity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-25",
            category="Power Engine",
            description="Monthly electricity cost exact Decimal (2.00kW * 1.38 * 730h * 3.65 = 7354.02)",
            inputs_summary="2014.80 kWh * 3.65 INR/kWh",
            expected=Decimal("7354.02"),
            fn=lambda: p_res.monthly_electricity_cost,
            tol_abs=Decimal("0.01"),
            source_ref="power/power_systems.py::calculate_power_and_electricity",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-26",
            category="Boundary Condition",
            description="Closed-loop dry cooling (WUE=0) yields exact 0.00 L monthly water",
            inputs_summary="wue=0.0 L/kWh",
            expected=Decimal("0.00"),
            fn=lambda: p_res.monthly_water_liters,
            tol_abs=Decimal("0"),
            source_ref="power/power_systems.py::calculate_power_and_electricity",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-27",
            category="Duplicate Cost Guard",
            description="Reject duplicate tariff component_id in PowerCalculationInput",
            inputs_summary="two tariff components with id='base'",
            expected_desc="Raises ValidationError",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: PowerCalculationInput.model_validate(
                    {
                        **p_inp.model_dump(),
                        "tariff_components": [
                            {"component_id": "base", "label": "A", "rate_per_kwh": Decimal("2")},
                            {"component_id": "base", "label": "B", "rate_per_kwh": Decimal("1")},
                        ],
                    }
                ),
            ),
            source_ref="core/models.py::PowerCalculationInput",
        )
    )

    # --- 5. Commercial Pricing, Duplicate Cost Prevention & L2/L4 (IND-28..IND-34) ---
    base_pricing_inp = PricingInput(
        scenario_name="E0-Pricing-Check",
        currency=Currency.INR,
        billing_unit_label="audio_minute",
        billable_units_monthly=Decimal("500000"),
        cost_items=[
            CostLineItem(
                cost_id="gpu_rent",
                category=CostCategory.GPU_RENTAL_ALL_IN,
                description="All-in GPU rental",
                monthly_amount=Decimal("450000"),
                includes_power=True,
            ),
            CostLineItem(
                cost_id="ops",
                category=CostCategory.OPERATIONS_SUPPORT,
                description="Ops",
                monthly_amount=Decimal("150000"),
                includes_power=False,
            ),
        ],
        target_margin_fraction=Decimal("0.25"),
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            historic_invoice_monthly=Decimal("950000"),
            historic_invoice_unit_rate=Decimal("1.90"),
            projected_equivalent_monthly=Decimal("1000000"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
    )
    base_pricing_res = calculate_unit_economics_and_pricing(base_pricing_inp)

    cases.append(
        _eval_numeric_case(
            test_id="IND-28",
            category="Commercial Pricing",
            description="Selling price = full_delivery_cost / (1 - target_margin) = 600k / 0.75 = 800k",
            inputs_summary="cost=600000, margin=0.25",
            expected=Decimal("800000.00"),
            fn=lambda: base_pricing_res.selling_price_monthly,
            tol_abs=Decimal("0.01"),
            source_ref="commercial/pricing.py::calculate_unit_economics_and_pricing",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-29",
            category="Commercial Pricing",
            description="Customer savings fraction = (1,000,000 - 800,000) / 1,000,000 = 0.20",
            inputs_summary="baseline=1000000, price=800000",
            expected=Decimal("0.200000"),
            fn=lambda: base_pricing_res.customer_savings_fraction,
            tol_abs=Decimal("0.000001"),
            source_ref="commercial/pricing.py::calculate_unit_economics_and_pricing",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-30",
            category="Boundary Condition",
            description="Zero target margin (0.0) yields selling_price == full_delivery_cost",
            inputs_summary="cost=600000, margin=0.0",
            expected=Decimal("600000.00"),
            fn=lambda: calculate_unit_economics_and_pricing(
                base_pricing_inp.model_copy(update={"target_margin_fraction": Decimal("0")})
            ).selling_price_monthly,
            tol_abs=Decimal("0"),
            source_ref="commercial/pricing.py::calculate_unit_economics_and_pricing",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-31",
            category="Invalid Input",
            description="Target margin == 1.0 (division by zero) rejected by Pydantic validation",
            inputs_summary="target_margin_fraction=1.0",
            expected_desc="Raises ValidationError",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: PricingInput.model_validate(
                    {**base_pricing_inp.model_dump(), "target_margin_fraction": Decimal("1.0")}
                ),
            ),
            source_ref="commercial/pricing.py::PricingInput",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-32",
            category="Duplicate Cost Guard",
            description="Block adding ELECTRICITY_DIRECT when power-inclusive rental already present",
            inputs_summary="GPU_RENTAL_ALL_IN(includes_power=True) + ELECTRICITY_DIRECT(25000)",
            expected_desc="Raises ValidationError (Duplicate power cost detected)",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: PricingInput.model_validate(
                    {
                        **base_pricing_inp.model_dump(),
                        "cost_items": [i.model_dump() for i in base_pricing_inp.cost_items]
                        + [
                            {
                                "cost_id": "elec_dup",
                                "category": CostCategory.ELECTRICITY_DIRECT,
                                "description": "Dup electricity",
                                "monthly_amount": Decimal("25000"),
                            }
                        ],
                    }
                ),
            ),
            source_ref="commercial/pricing.py::PricingInput",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-33",
            category="Duplicate Cost Guard",
            description="Block duplicate cost_id within cost_items ledger",
            inputs_summary="two CostLineItem entries with cost_id='ops'",
            expected_desc="Raises ValidationError (Duplicate cost_id)",
            fn=lambda: _expect_raises(
                (ValidationError,),
                lambda: PricingInput.model_validate(
                    {
                        **base_pricing_inp.model_dump(),
                        "cost_items": [i.model_dump() for i in base_pricing_inp.cost_items]
                        + [
                            {
                                "cost_id": "ops",
                                "category": CostCategory.OVERHEAD_GNA,
                                "description": "Dup ID",
                                "monthly_amount": Decimal("1000"),
                            }
                        ],
                    }
                ),
            ),
            source_ref="commercial/pricing.py::PricingInput",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-34",
            category="Disclosure Governance",
            description="L2 customer projection strips internal costs/margins & preserves historic vs projected baseline",
            inputs_summary="project_l2_customer_offer(base_pricing_res)",
            expected_desc="No internal cost/margin fields; historic=950000 != comparable=1000000",
            fn=lambda: (
                lambda l2: (
                    l2.disclosure_tier == DisclosureTier.L2_CUSTOMER_AUTHORIZED
                    and "full_delivery_cost_monthly" not in l2.model_dump()
                    and "gross_margin_monthly" not in l2.model_dump()
                    and l2.historic_invoice_monthly == Decimal("950000.00")
                    and l2.comparable_baseline_monthly == Decimal("1000000.00"),
                    f"tier={l2.disclosure_tier.value}, historic={l2.historic_invoice_monthly}, comparable={l2.comparable_baseline_monthly}",
                )
            )(project_l2_customer_offer(base_pricing_res)),
            source_ref="commercial/pricing.py::project_l2_customer_offer",
        )
    )

    # --- 6. Financial Feasibility Reconciliation (IND-35..IND-38) ---
    fin_inp = FinancialFeasibilityInput(
        project_label="E0-Levered-Recon",
        currency=Currency.INR,
        total_capex=Decimal("10000000"),
        equity_fraction=Decimal("0.30"),
        debt_annual_interest_rate=Decimal("0.12"),  # 1%/month exact -> closed-form EMI easy to verify!
        debt_tenor_months=36,
        monthly_revenue=Decimal("2000000"),
        monthly_opex=Decimal("1000000"),
        project_horizon_months=60,
        discount_rate_annual=Decimal("0.12"),
    )
    fin_res = calculate_financial_feasibility(fin_inp)
    # Closed-form independent EMI for P=7,000,000, r=0.01/mo, n=36:
    # 7,000,000 * 0.01 * (1.01^36) / (1.01^36 - 1) = 232,500.17
    expected_emi = quantize_money(
        Decimal("7000000") * Decimal("0.01") * (Decimal("1.01") ** 36) / ((Decimal("1.01") ** 36) - Decimal("1"))
    )

    cases.append(
        _eval_numeric_case(
            test_id="IND-35",
            category="Financial Reconciliation",
            description="Amortizing monthly EMI matches exact closed-form annuity formula",
            inputs_summary="P=7,000,000, r=12% p.a. (1%/mo), n=36",
            expected=expected_emi,
            fn=lambda: fin_res.monthly_debt_service_emi,
            tol_abs=Decimal("0.01"),
            source_ref="commercial/financials.py::calculate_financial_feasibility",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-36",
            category="Financial Reconciliation",
            description="DSCR = monthly_ebitda / monthly_emi reconciliation",
            inputs_summary="EBITDA=1,000,000 / EMI=232,500.17",
            expected=Decimal("1000000") / expected_emi,
            fn=lambda: fin_res.dscr or Decimal("0"),
            tol_abs=Decimal("0.00001"),
            source_ref="commercial/financials.py::calculate_financial_feasibility",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-37",
            category="Financial Reconciliation",
            description="Simple payback = CAPEX / monthly_ebitda = 10M / 1M = 10.0 months",
            inputs_summary="CAPEX=10M, EBITDA=1M/mo",
            expected=Decimal("10.000000"),
            fn=lambda: fin_res.simple_payback_months or Decimal("0"),
            tol_abs=Decimal("0.000001"),
            source_ref="commercial/financials.py::calculate_financial_feasibility",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-38",
            category="Financial Governance",
            description="Zero-CAPEX asset-light pilot returns None for DSCR/Payback/IRR and blocks CAPEX auth",
            inputs_summary="total_capex=0, rev=800k, opex=600k",
            expected_desc="dscr=None, payback=None, irr=None, capex_auth=False",
            fn=lambda: (
                lambda r: (
                    r.dscr is None
                    and r.simple_payback_months is None
                    and r.unlevered_irr_annual is None
                    and r.capex_commitment_authorized is False,
                    f"dscr={r.dscr}, payback={r.simple_payback_months}, irr={r.unlevered_irr_annual}, capex_auth={r.capex_commitment_authorized}",
                )
            )(
                calculate_financial_feasibility(
                    FinancialFeasibilityInput(
                        project_label="AssetLight-ZeroCAPEX",
                        currency=Currency.INR,
                        total_capex=Decimal("0"),
                        equity_fraction=Decimal("1.0"),
                        monthly_revenue=Decimal("800000"),
                        monthly_opex=Decimal("600000"),
                        project_horizon_months=12,
                        discount_rate_annual=Decimal("0.12"),
                    )
                )
            ),
            source_ref="commercial/financials.py::calculate_financial_feasibility",
        )
    )

    # --- 7. Scenario & Sensitivity Analysis (IND-39..IND-40) ---
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-39",
            category="Scenario Comparison",
            description="Deterministic ranking picks lower-cost / higher-savings scenario",
            inputs_summary="Base (600k cost) vs Optimized (500k cost)",
            expected_desc="lowest_unit_cost=Optimized, highest_savings=Optimized",
            fn=lambda: (
                lambda cmp: (
                    cmp.lowest_unit_cost_scenario == "Optimized" and cmp.highest_savings_scenario == "Optimized",
                    f"best_cost={cmp.lowest_unit_cost_scenario}, best_sav={cmp.highest_savings_scenario}",
                )
            )(
                compare_scenarios(
                    [
                        base_pricing_inp,
                        base_pricing_inp.model_copy(
                            update={
                                "scenario_name": "Optimized",
                                "cost_items": [
                                    CostLineItem(
                                        cost_id="gpu_rent",
                                        category=CostCategory.GPU_RENTAL_ALL_IN,
                                        description="Opt GPU",
                                        monthly_amount=Decimal("350000"),
                                        includes_power=True,
                                    ),
                                    CostLineItem(
                                        cost_id="ops",
                                        category=CostCategory.OPERATIONS_SUPPORT,
                                        description="Ops",
                                        monthly_amount=Decimal("150000"),
                                    ),
                                ],
                            }
                        ),
                    ]
                )
            ),
            source_ref="commercial/scenarios.py::compare_scenarios",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-40",
            category="Sensitivity Analysis",
            description="2D cost-shock x margin sensitivity correctly identifies 5/6 viable cells",
            inputs_summary="cost_mult=[0.9,1.0,1.3], margins=[0.20,0.30] vs 1M baseline",
            expected=Decimal("5"),
            fn=lambda: Decimal(
                run_cost_margin_sensitivity(
                    base_pricing_inp,
                    cost_multipliers=[Decimal("0.9"), Decimal("1.0"), Decimal("1.3")],
                    margin_targets=[Decimal("0.20"), Decimal("0.30")],
                ).viable_cell_count
            ),
            tol_abs=Decimal("0"),
            source_ref="commercial/scenarios.py::run_cost_margin_sensitivity",
        )
    )

    # --- 8. Audit Trail, Evidence & Governance (IND-41..IND-42) ---
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-41",
            category="Audit & Versioning",
            description="Deterministic SHA-256 input digest and conservative minimum evidence grade",
            inputs_summary="grades=[E4, E0, E3], same payload twice",
            expected_desc="identical sha256, lowest=E0, engine_version matches",
            fn=lambda: (
                lambda a1, a2: (
                    a1.input_sha256 == a2.input_sha256
                    and a1.lowest_evidence_grade == EvidenceGrade.E0
                    and a1.engine_version == __version__,
                    f"hash_eq={a1.input_sha256 == a2.input_sha256}, lowest={a1.lowest_evidence_grade.value}, ver={a1.engine_version}",
                )
            )(
                build_audit_record(
                    module="validation.test",
                    input_payload={"k": "v", "n": 1},
                    evidence_grades=[EvidenceGrade.E4, EvidenceGrade.E0, EvidenceGrade.E3],
                    disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                ),
                build_audit_record(
                    module="validation.test",
                    input_payload={"n": 1, "k": "v"},
                    evidence_grades=[EvidenceGrade.E0, EvidenceGrade.E3, EvidenceGrade.E4],
                    disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
                ),
            ),
            source_ref="core/audit.py::build_audit_record",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-42",
            category="Governance Gates",
            description="Even E5 inputs maintain founder_approval=PENDING and release_blocked=True",
            inputs_summary="math_ok=True, eng=[E4], com=[E5]",
            expected_desc="math=PASSED, eng=PASSED, com=PASSED, founder=PENDING, blocked=True",
            fn=lambda: (
                lambda g: (
                    g.mathematical_validation == GateState.PASSED
                    and g.engineering_validation == GateState.PASSED
                    and g.commercial_validation == GateState.PASSED
                    and g.founder_approval == GateState.PENDING
                    and g.release_blocked is True,
                    f"math={g.mathematical_validation.value}, eng={g.engineering_validation.value}, com={g.commercial_validation.value}, founder={g.founder_approval.value}",
                )
            )(
                evaluate_governance_gates(
                    math_ok=True,
                    engineering_evidence_grades=[EvidenceGrade.E4],
                    commercial_evidence_grades=[EvidenceGrade.E5],
                )
            ),
            source_ref="core/evidence.py::evaluate_governance_gates",
        )
    )

    # --- 9. Task 6: Voice AI Asset-Light Pilot End-to-End (IND-43..IND-45) ---
    voice_inp = e0_voice_ai_pilot_input()
    voice_res = run_voice_ai_pilot_workflow(voice_inp)
    # Independent hand check for E0 fixture:
    # 600,000 min / (730*60) = 13.69863 avg -> * 3.0 = 41.09589 -> ceil = 42 streams
    # eff streams/GPU = 20 * 0.85 = 17 -> ceil(42/17) = 3 active + 1 red = 4 GPUs
    # rental = 4 * 730 * ($1.25 * 84 = 105 INR/hr) = 306,600 + 15,000 + 10,000 = 331,600 INR
    # additional = 60,000 + 80,000 = 140,000 INR -> full delivery cost = 471,600.00 INR
    # selling_price = 471,600 / 0.75 = 628,800.00 INR (1.0480 INR/min)
    # customer savings vs 1,500,000 = 871,200.00 INR (58.08%)

    cases.append(
        _eval_numeric_case(
            test_id="IND-43",
            category="Voice AI E2E Pilot",
            description="End-to-end Voice AI delivery cost (demand->concurrency->4 GPUs->rental+ops = 471,600 INR)",
            inputs_summary="600k min/mo, peak 3x -> 42 streams -> 4 GPUs @ $1.25*84 + 25k + 140k",
            expected=Decimal("471600.00"),
            fn=lambda: voice_res.pricing_l4.full_delivery_cost_monthly if voice_res.pricing_l4 else Decimal("-1"),
            tol_abs=Decimal("0.01"),
            source_ref="workflows/voice_ai.py::run_voice_ai_pilot_workflow",
        )
    )
    cases.append(
        _eval_numeric_case(
            test_id="IND-44",
            category="Voice AI E2E Pilot",
            description="End-to-end Voice AI selling price at 25% margin (471,600 / 0.75 = 628,800.00 INR)",
            inputs_summary="delivery_cost=471,600, target_margin=0.25",
            expected=Decimal("628800.00"),
            fn=lambda: voice_res.pricing_l4.selling_price_monthly if voice_res.pricing_l4 else Decimal("-1"),
            tol_abs=Decimal("0.01"),
            source_ref="workflows/voice_ai.py::run_voice_ai_pilot_workflow",
        )
    )
    cases.append(
        _eval_bool_or_exception_case(
            test_id="IND-45",
            category="Voice AI Governance",
            description="E0 Voice AI pilot reports math=PASSED, eng=UNVERIFIED, com=UNVERIFIED, founder=PENDING, no CAPEX",
            inputs_summary="e0_voice_ai_pilot_input()",
            expected_desc="math=PASSED, eng=UNVERIFIED, com=UNVERIFIED, founder=PENDING, capex_auth=False",
            fn=lambda: (
                voice_res.governance.mathematical_validation == GateState.PASSED
                and voice_res.governance.engineering_validation == GateState.UNVERIFIED
                and voice_res.governance.commercial_validation == GateState.UNVERIFIED
                and voice_res.governance.founder_approval == GateState.PENDING
                and voice_res.capex_commitment_authorized is False
                and voice_res.production_commitment_authorized is False
                and voice_res.customer_offer_l2 is not None
                and "full_delivery_cost_monthly" not in voice_res.customer_offer_l2.model_dump(),
                f"math={voice_res.governance.mathematical_validation.value}, "
                f"eng={voice_res.governance.engineering_validation.value}, "
                f"com={voice_res.governance.commercial_validation.value}, "
                f"founder={voice_res.governance.founder_approval.value}",
            ),
            source_ref="workflows/voice_ai.py::run_voice_ai_pilot_workflow",
        )
    )

    return cases


def write_validation_deliverable(repo_root: Path) -> list[ValidationCaseRecord]:
    """Execute all cases and write TSCL-DEV-002-C Markdown + JSON reports."""
    results = execute_all_independent_cases()
    passed = sum(1 for r in results if r.status == "PASS")
    failed = sum(1 for r in results if r.status == "FAIL")
    run_ts = datetime.now(timezone.utc).isoformat()

    json_path = repo_root / "docs" / "validation_results.json"
    json_path.write_text(
        json.dumps(
            {
                "document_id": "TSCL-DEV-002-C",
                "engine_version": __version__,
                "executed_at_utc": run_ts,
                "original_tscl_tst_001_status": "BLOCKED (Source document TSCL-TST-001 not present in local workspace, GitHub, or Google Drive)",
                "independent_suite_summary": {
                    "total_executed": len(results),
                    "passed": passed,
                    "failed": failed,
                },
                "cases": [asdict(r) for r in results],
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )

    md_lines = [
        "# TSCL-DEV-002-C — Executed Validation Register",
        "",
        f"**Document ID:** `TSCL-DEV-002-C`  ",
        f"**Engine Version:** `tscl_engine v{__version__}`  ",
        f"**Executed At (UTC):** `{run_ts}`  ",
        f"**Execution Command:** `python3 -m tests.validation.run_independent_validation`  ",
        "",
        "---",
        "",
        "## 1. Original `TSCL-TST-001` (39-Case Reference Specification) Status",
        "",
        "> **STATUS: BLOCKED — NOT SUPPLIED IN ENVIRONMENT (`BLK-002`)**  ",
        "> Exhaustive searches across `/home/antigravity`, connected GitHub (`praveenmali99999-sys`), and connected Google Drive (`Thar Sovereign Compute Labs`, including content-indexed and trashed files) confirmed `TSCL-TST-001` is not available in this workspace. Per `TSCL-DEV-002` governance, no original `TST-01..TST-39` results have been fabricated. Once `TSCL-TST-001` is uploaded, those exact 39 vectors will be added and executed verbatim.",
        "",
        "---",
        "",
        "## 2. Executed Independent Verification & Validation Suite (`IND-01` to `IND-45`)",
        "",
        f"- **Total Independent Cases Executed Against Real Engine:** `{len(results)}`",
        f"- **PASS:** `{passed}`",
        f"- **FAIL:** `{failed}`",
        f"- **Original `TSCL-TST-001` Cases (`TST-01..TST-39`):** `39 BLOCKED (NOT SUPPLIED)`",
        "",
        "| Test ID | Category | Inputs | Expected | Actual | Abs Err | Rel Err | Status | Source File & Function | Root Cause |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for r in results:
        md_lines.append(
            f"| `{r.test_id}` | {r.category} | {r.inputs_summary} | `{r.expected_result}` | `{r.actual_result}` | `{r.abs_error}` | `{r.rel_error}` | **{r.status}** | `{r.source_file_and_function}` | {r.root_cause} |"
        )

    md_path = repo_root / "docs" / "TSCL-DEV-002-C_Executed_Validation_Register.md"
    md_path.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return results


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[2]
    recs = write_validation_deliverable(root)
    passed_cnt = sum(1 for r in recs if r.status == "PASS")
    failed_cnt = sum(1 for r in recs if r.status == "FAIL")
    print(f"Executed {len(recs)} independent validation cases: {passed_cnt} PASS, {failed_cnt} FAIL.")
    if failed_cnt > 0:
        raise SystemExit(1)
