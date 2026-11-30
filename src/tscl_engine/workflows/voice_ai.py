"""Task 6: First Commercial Use Case — Asset-Light Voice AI Service Pilot End-to-End Workflow.

Models the full value chain:
    Customer demand -> Concurrency -> Compute requirement -> Service delivery cost
    -> Selling price -> Gross margin -> Customer savings

All parameters are caller-supplied variables with explicit E0-E5 evidence grades and
four independent governance validation statuses.
"""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field, field_validator

from tscl_engine.commercial import (
    ComputeRentalInput,
    ComputeRentalResult,
    CustomerOfferProjection,
    PricingInput,
    PricingResult,
    calculate_compute_rental,
    calculate_unit_economics_and_pricing,
    project_l2_customer_offer,
)
from tscl_engine.compute import demand_to_peak_concurrency, size_gpu_capacity
from tscl_engine.core import (
    AuditRecord,
    ComputeSizingResult,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DeploymentModel,
    DisclosureTier,
    EvidenceGrade,
    GPUSpec,
    PowerCalculationInput,
    PowerCalculationResult,
    PrecisionFormat,
    RedundancyMode,
    StrictModel,
    ValidationGateStatus,
    WorkloadRequirement,
    build_audit_record,
    evaluate_governance_gates,
    to_decimal,
)
from tscl_engine.power import calculate_power_and_electricity


class VoiceAIPilotInput(StrictModel):
    """Variable-driven input for the end-to-end Voice AI asset-light service pilot."""

    scenario_name: str = Field(min_length=1)
    currency: Currency
    deployment_model: DeploymentModel = Field(default=DeploymentModel.THIRD_PARTY_RENTAL)

    # 1. Customer demand
    monthly_audio_minutes: Decimal = Field(ge=0, description="Modelled monthly billable audio minutes (>= 0).")
    operating_hours_per_month: Decimal = Field(gt=0, le=Decimal("744"))
    peak_to_average_ratio: Decimal = Field(ge=Decimal("1.0"))
    demand_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    # 2. Candidate GPU & workload parameters
    candidate_gpu: GPUSpec
    required_precision: PrecisionFormat
    streams_per_gpu_at_sla: Decimal = Field(gt=0)
    model_vram_footprint_gb: Decimal = Field(gt=0)
    kv_cache_gb_per_stream: Decimal = Field(ge=0)
    vram_safety_headroom_fraction: Decimal = Field(ge=0, lt=Decimal("0.9"), default=Decimal("0.10"))
    target_utilization_cap: Decimal = Field(gt=0, le=Decimal("1"), default=Decimal("0.85"))
    gpus_per_server: int = Field(ge=1, le=16, default=4)
    redundancy_mode: RedundancyMode = Field(default=RedundancyMode.GPU_N_PLUS_K)
    redundancy_extra_gpus: int = Field(ge=0, default=0)
    require_mig_profile: str | None = Field(default=None)
    allow_tensor_parallel: bool = Field(default=False)
    workload_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    # 3. Asset-light compute rental (or colocation space) rate
    provider_label: str = Field(min_length=1)
    gpu_hourly_rate: Decimal = Field(ge=0)
    rate_currency: Currency
    fx_rate_to_target: Decimal | None = Field(default=None, gt=0)
    billed_hours_per_month: Decimal = Field(gt=0, le=Decimal("744"))
    committed_discount_fraction: Decimal = Field(ge=0, lt=Decimal("1"), default=Decimal("0"))
    egress_and_storage_monthly: Decimal = Field(ge=0, default=Decimal("0"))
    platform_fee_monthly: Decimal = Field(ge=0, default=Decimal("0"))
    rental_includes_power: bool = Field(default=True)
    rental_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    # 4. Optional separate metered power input (only valid if rental_includes_power=False)
    separate_power_input: PowerCalculationInput | None = Field(default=None)

    # 5. Additional non-compute operating cost items (telecom, ops, software, overhead)
    additional_cost_items: list[CostLineItem] = Field(default_factory=list)

    # 6. Pricing & customer baseline
    target_margin_fraction: Decimal = Field(ge=0, lt=Decimal("1"))
    customer_baseline: CustomerBaseline

    @field_validator(
        "monthly_audio_minutes",
        "operating_hours_per_month",
        "peak_to_average_ratio",
        "streams_per_gpu_at_sla",
        "model_vram_footprint_gb",
        "kv_cache_gb_per_stream",
        "vram_safety_headroom_fraction",
        "target_utilization_cap",
        "gpu_hourly_rate",
        "fx_rate_to_target",
        "billed_hours_per_month",
        "committed_discount_fraction",
        "egress_and_storage_monthly",
        "platform_fee_monthly",
        "target_margin_fraction",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]


class VoiceAIPilotResult(StrictModel):
    """Full L4 Confidential Founder output for the Voice AI asset-light pilot."""

    scenario_name: str
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    average_concurrent_streams: Decimal
    peak_concurrent_streams: int
    compute_sizing: ComputeSizingResult
    rental_economics: ComputeRentalResult | None
    power_economics: PowerCalculationResult | None
    pricing_l4: PricingResult | None
    customer_offer_l2: CustomerOfferProjection | None
    production_commitment_authorized: bool = False
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


def run_voice_ai_pilot_workflow(inp: VoiceAIPilotInput) -> VoiceAIPilotResult:
    """Execute the complete Voice AI pilot calculation chain with strict governance."""
    avg_streams, peak_streams = demand_to_peak_concurrency(
        monthly_audio_minutes=inp.monthly_audio_minutes,
        operating_hours_per_month=inp.operating_hours_per_month,
        peak_to_average_ratio=inp.peak_to_average_ratio,
    )

    wl = WorkloadRequirement(
        workload_id="WL-01",
        workload_name=f"Voice AI Pilot — {inp.scenario_name}",
        required_precision=inp.required_precision,
        peak_concurrent_streams=peak_streams,
        streams_per_gpu_at_sla=inp.streams_per_gpu_at_sla,
        model_vram_footprint_gb=inp.model_vram_footprint_gb,
        kv_cache_gb_per_stream=inp.kv_cache_gb_per_stream,
        vram_safety_headroom_fraction=inp.vram_safety_headroom_fraction,
        target_utilization_cap=inp.target_utilization_cap,
        gpus_per_server=inp.gpus_per_server,
        redundancy_mode=inp.redundancy_mode,
        redundancy_extra_gpus=inp.redundancy_extra_gpus,
        require_mig_profile=inp.require_mig_profile,
        allow_tensor_parallel=inp.allow_tensor_parallel,
        evidence_grade=inp.workload_evidence_grade,
    )
    sizing = size_gpu_capacity(inp.candidate_gpu, wl)

    eng_grades = [inp.candidate_gpu.evidence_grade, inp.workload_evidence_grade, inp.demand_evidence_grade]
    com_grades = [
        inp.rental_evidence_grade,
        inp.customer_baseline.evidence_grade,
        *[item.evidence_grade for item in inp.additional_cost_items],
    ]

    if not sizing.feasible:
        governance = evaluate_governance_gates(
            math_ok=False,
            engineering_evidence_grades=eng_grades,
            commercial_evidence_grades=com_grades,
            extra_blockers=sizing.infeasibility_reasons,
        )
        audit = build_audit_record(
            module="workflows.voice_ai.run_voice_ai_pilot_workflow",
            input_payload=inp,
            evidence_grades=eng_grades + com_grades,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        )
        return VoiceAIPilotResult(
            scenario_name=inp.scenario_name,
            average_concurrent_streams=avg_streams,
            peak_concurrent_streams=peak_streams,
            compute_sizing=sizing,
            rental_economics=None,
            power_economics=None,
            pricing_l4=None,
            customer_offer_l2=None,
            governance=governance,
            audit=audit,
        )

    rental_res = calculate_compute_rental(
        ComputeRentalInput(
            provider_label=inp.provider_label,
            deployment_model=inp.deployment_model,
            allocated_gpus=sizing.total_allocated_gpus,
            hourly_rate_per_gpu=inp.gpu_hourly_rate,
            source_currency=inp.rate_currency,
            target_currency=inp.currency,
            fx_rate_to_target=inp.fx_rate_to_target,
            billed_hours_per_month=inp.billed_hours_per_month,
            committed_discount_fraction=inp.committed_discount_fraction,
            egress_and_storage_monthly=inp.egress_and_storage_monthly,
            platform_fee_monthly=inp.platform_fee_monthly,
            includes_power=inp.rental_includes_power,
            evidence_grade=inp.rental_evidence_grade,
        ),
        cost_id="voice_ai_compute_rental",
    )

    cost_items: list[CostLineItem] = [rental_res.cost_line_item]
    power_res: PowerCalculationResult | None = None

    if inp.separate_power_input is not None:
        if inp.rental_includes_power:
            raise ValueError(
                "Duplicate power cost prevented: separate_power_input cannot be supplied when rental_includes_power=True."
            )
        synced_power = inp.separate_power_input.model_copy(
            update={
                "allocated_gpus": sizing.total_allocated_gpus,
                "allocated_servers": sizing.allocated_servers,
                "gpu_tdp_watts": inp.candidate_gpu.tdp_watts,
            }
        )
        power_res = calculate_power_and_electricity(synced_power)
        eng_grades.append(synced_power.evidence_grade)
        com_grades.extend(c.evidence_grade for c in synced_power.tariff_components)
        from tscl_engine.core import CostCategory

        cost_items.append(
            CostLineItem(
                cost_id="voice_ai_direct_electricity",
                category=CostCategory.ELECTRICITY_DIRECT,
                description=f"Metered electricity ({synced_power.site_label})",
                monthly_amount=power_res.monthly_electricity_cost,
                includes_power=False,
                evidence_grade=power_res.audit.lowest_evidence_grade,
            )
        )

    cost_items.extend(inp.additional_cost_items)

    pricing_res = calculate_unit_economics_and_pricing(
        PricingInput(
            scenario_name=inp.scenario_name,
            currency=inp.currency,
            billing_unit_label="audio_minute",
            billable_units_monthly=inp.monthly_audio_minutes,
            cost_items=cost_items,
            target_margin_fraction=inp.target_margin_fraction,
            customer_baseline=inp.customer_baseline,
        )
    )
    l2_offer = project_l2_customer_offer(pricing_res)

    extra_blockers = []
    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        extra_blockers.append("Customer baseline is unconfirmed (requires verified customer invoice).")
    if not pricing_res.is_customer_savings_positive:
        extra_blockers.append("Indicative selling price yields non-positive customer savings.")

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=eng_grades,
        commercial_evidence_grades=com_grades,
        extra_blockers=extra_blockers,
    )
    audit = build_audit_record(
        module="workflows.voice_ai.run_voice_ai_pilot_workflow",
        input_payload=inp,
        evidence_grades=eng_grades + com_grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        warnings=sizing.audit.warnings + pricing_res.audit.warnings,
    )

    return VoiceAIPilotResult(
        scenario_name=inp.scenario_name,
        average_concurrent_streams=avg_streams,
        peak_concurrent_streams=peak_streams,
        compute_sizing=sizing,
        rental_economics=rental_res,
        power_economics=power_res,
        pricing_l4=pricing_res,
        customer_offer_l2=l2_offer,
        production_commitment_authorized=False,
        capex_commitment_authorized=False,
        governance=governance,
        audit=audit,
    )
