"""Workload-specific Voice AI (STT + LLM + TTS) sizing and end-to-end commercial calculator.

Models the full real-time duplex Voice AI pipeline:
    Monthly audio minutes -> Calls & peak concurrent streams
    -> Pipeline VRAM (STT + LLM + TTS + audio/KV buffers) & turn latency budget
    -> Duplex audio bandwidth & monthly egress
    -> GPU sizing (via size_gpu_capacity) -> Rental / Power / Pricing / L2 Customer Offer

All parameters are caller-supplied variables with exact Decimal arithmetic (zero float())
and E0-E5 evidence tracking.
"""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field, field_validator, model_validator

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
    CostCategory,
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
    quantize_ratio,
    to_decimal,
)
from tscl_engine.power import calculate_power_and_electricity

SECONDS_PER_MINUTE = Decimal("60")
KBITS_PER_MBIT = Decimal("1000")
BITS_PER_BYTE = Decimal("8")
BYTES_PER_GB = Decimal("1000000000")


class VoiceAIWorkloadSizingInput(StrictModel):
    """Variable-driven L3 engineering input for real-time Voice AI (STT + LLM + TTS)."""

    scenario_name: str = Field(min_length=1)

    # 1. Demand & call profile
    monthly_audio_minutes: Decimal = Field(ge=0, description="Modelled monthly billable audio minutes (>= 0).")
    operating_hours_per_month: Decimal = Field(gt=0, le=Decimal("744"))
    peak_to_average_ratio: Decimal = Field(ge=Decimal("1.0"))
    average_call_duration_minutes: Decimal = Field(
        gt=0,
        default=Decimal("4.0"),
        description="Average call length in minutes used to estimate monthly call volume.",
    )
    demand_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    # 2. Voice AI multi-stage pipeline VRAM & latency budget
    stt_vram_gb: Decimal = Field(ge=0, description="Static STT model VRAM footprint in GB.")
    llm_vram_gb: Decimal = Field(gt=0, description="Static conversational LLM VRAM footprint in GB.")
    tts_vram_gb: Decimal = Field(ge=0, description="Static TTS model VRAM footprint in GB.")
    kv_cache_gb_per_stream: Decimal = Field(
        ge=0,
        description="Incremental KV-cache + streaming audio buffer VRAM per concurrent call in GB.",
    )
    stt_latency_ms: Decimal = Field(ge=0, default=Decimal("150"))
    llm_ttft_ms: Decimal = Field(ge=0, default=Decimal("220"))
    tts_ttfb_ms: Decimal = Field(ge=0, default=Decimal("160"))
    network_overhead_ms: Decimal = Field(ge=0, default=Decimal("90"))
    max_turn_latency_sla_ms: Decimal = Field(
        gt=0,
        default=Decimal("800"),
        description="Target maximum end-to-end conversational turn latency SLA in milliseconds.",
    )
    duplex_audio_kbps_per_stream: Decimal = Field(
        ge=0,
        default=Decimal("64"),
        description="Bidirectional audio stream bitrate per concurrent call in kbps.",
    )

    # 3. Candidate GPU & sizing parameters
    candidate_gpu: GPUSpec
    required_precision: PrecisionFormat
    streams_per_gpu_at_sla: Decimal = Field(
        gt=0,
        description="Caller-supplied sustainable concurrent voice streams per single GPU at SLA.",
    )
    vram_safety_headroom_fraction: Decimal = Field(ge=0, lt=Decimal("0.9"), default=Decimal("0.10"))
    target_utilization_cap: Decimal = Field(gt=0, le=Decimal("1"), default=Decimal("0.85"))
    gpus_per_server: int = Field(ge=1, le=16, default=4)
    redundancy_mode: RedundancyMode = Field(default=RedundancyMode.GPU_N_PLUS_K)
    redundancy_extra_gpus: int = Field(ge=0, default=0)
    require_mig_profile: str | None = Field(default=None)
    allow_tensor_parallel: bool = Field(default=False)
    workload_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    @field_validator(
        "monthly_audio_minutes",
        "operating_hours_per_month",
        "peak_to_average_ratio",
        "average_call_duration_minutes",
        "stt_vram_gb",
        "llm_vram_gb",
        "tts_vram_gb",
        "kv_cache_gb_per_stream",
        "stt_latency_ms",
        "llm_ttft_ms",
        "tts_ttfb_ms",
        "network_overhead_ms",
        "max_turn_latency_sla_ms",
        "duplex_audio_kbps_per_stream",
        "streams_per_gpu_at_sla",
        "vram_safety_headroom_fraction",
        "target_utilization_cap",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]


class VoiceAIWorkloadSizingResult(StrictModel):
    """Deterministic L3 engineering sizing output for real-time Voice AI."""

    scenario_name: str
    workload_domain: str = "VOICE_AI"
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING
    monthly_audio_minutes: Decimal
    estimated_monthly_calls: Decimal
    average_concurrent_streams: Decimal
    peak_concurrent_streams: int
    stt_vram_gb: Decimal
    llm_vram_gb: Decimal
    tts_vram_gb: Decimal
    total_pipeline_vram_gb: Decimal
    end_to_end_turn_latency_ms: Decimal
    max_turn_latency_sla_ms: Decimal
    latency_sla_met: bool
    latency_headroom_ms: Decimal
    peak_audio_bandwidth_mbps: Decimal
    monthly_audio_egress_gb: Decimal
    compute_sizing: ComputeSizingResult
    governance: ValidationGateStatus
    audit: AuditRecord


class VoiceAIWorkloadInput(VoiceAIWorkloadSizingInput):
    """Variable-driven end-to-end Voice AI workload input (engineering + commercial)."""

    currency: Currency
    deployment_model: DeploymentModel = Field(default=DeploymentModel.THIRD_PARTY_RENTAL)

    # Compute rental / colocation economics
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

    # Optional separate metered power (only when rental_includes_power=False)
    separate_power_input: PowerCalculationInput | None = Field(default=None)

    # Non-compute operating costs (telecom SIP trunking, ops, overhead)
    additional_cost_items: list[CostLineItem] = Field(default_factory=list)

    # Pricing & baseline
    target_margin_fraction: Decimal = Field(ge=0, lt=Decimal("1"))
    customer_baseline: CustomerBaseline

    @field_validator(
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
    def _coerce_commercial_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_commercial_consistency(self) -> VoiceAIWorkloadInput:
        if self.customer_baseline.currency != self.currency:
            raise ValueError(
                f"Currency mismatch: workload currency {self.currency.value} != "
                f"customer_baseline currency {self.customer_baseline.currency.value}."
            )
        if self.rate_currency != self.currency and self.fx_rate_to_target is None:
            raise ValueError(
                f"fx_rate_to_target is required when rate_currency ({self.rate_currency.value}) "
                f"!= target currency ({self.currency.value})."
            )
        if self.separate_power_input is not None:
            if self.rental_includes_power:
                raise ValueError(
                    "Duplicate power cost prevented: separate_power_input cannot be supplied when rental_includes_power=True."
                )
            if self.separate_power_input.currency != self.currency:
                raise ValueError(
                    f"Currency mismatch: separate_power_input currency {self.separate_power_input.currency.value} "
                    f"!= workload currency {self.currency.value}."
                )
        return self


class VoiceAIWorkloadResultL4(StrictModel):
    """Full L4 Confidential Founder end-to-end Voice AI workload result."""

    scenario_name: str
    workload_domain: str = "VOICE_AI"
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    sizing: VoiceAIWorkloadSizingResult
    rental_economics: ComputeRentalResult | None
    power_economics: PowerCalculationResult | None
    pricing_l4: PricingResult | None
    customer_offer_l2: CustomerOfferProjection | None
    production_commitment_authorized: bool = False
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


class VoiceAIWorkloadOfferL2(StrictModel):
    """Strictly sanitized L2 Customer-Authorized Voice AI workload offer."""

    scenario_name: str
    workload_domain: str = "VOICE_AI"
    disclosure_tier: DisclosureTier = DisclosureTier.L2_CUSTOMER_AUTHORIZED
    feasible: bool
    infeasibility_reasons: list[str]
    monthly_audio_minutes: Decimal
    estimated_monthly_calls: Decimal
    average_concurrent_streams: Decimal
    peak_concurrent_streams: int
    total_pipeline_vram_gb: Decimal
    end_to_end_turn_latency_ms: Decimal
    max_turn_latency_sla_ms: Decimal
    latency_sla_met: bool
    peak_audio_bandwidth_mbps: Decimal
    monthly_audio_egress_gb: Decimal
    recommended_gpu_sku: str
    total_allocated_gpus: int
    allocated_servers: int
    customer_offer_l2: CustomerOfferProjection | None
    governance: ValidationGateStatus
    audit: AuditRecord


def size_voice_ai_workload(
    inp: VoiceAIWorkloadSizingInput,
    *,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> VoiceAIWorkloadSizingResult:
    """Compute Voice AI pipeline concurrency, VRAM, turn latency, bandwidth, and GPU sizing."""
    avg_streams, peak_streams = demand_to_peak_concurrency(
        monthly_audio_minutes=inp.monthly_audio_minutes,
        operating_hours_per_month=inp.operating_hours_per_month,
        peak_to_average_ratio=inp.peak_to_average_ratio,
    )

    estimated_calls = quantize_ratio(inp.monthly_audio_minutes / inp.average_call_duration_minutes)
    total_pipeline_vram_gb = quantize_ratio(inp.stt_vram_gb + inp.llm_vram_gb + inp.tts_vram_gb)

    end_to_end_latency_ms = quantize_ratio(
        inp.stt_latency_ms + inp.llm_ttft_ms + inp.tts_ttfb_ms + inp.network_overhead_ms
    )
    latency_headroom_ms = quantize_ratio(inp.max_turn_latency_sla_ms - end_to_end_latency_ms)
    latency_sla_met = end_to_end_latency_ms <= inp.max_turn_latency_sla_ms

    # Peak duplex bandwidth in Mbps and monthly audio transfer in decimal GB
    peak_bandwidth_mbps = quantize_ratio(
        (Decimal(peak_streams) * inp.duplex_audio_kbps_per_stream) / KBITS_PER_MBIT
    )
    monthly_audio_bits = (
        inp.monthly_audio_minutes
        * SECONDS_PER_MINUTE
        * inp.duplex_audio_kbps_per_stream
        * KBITS_PER_MBIT
    )
    monthly_audio_egress_gb = quantize_ratio((monthly_audio_bits / BITS_PER_BYTE) / BYTES_PER_GB)

    wl = WorkloadRequirement(
        workload_id="WL-VOICE-AI",
        workload_name=f"Voice AI Pipeline — {inp.scenario_name}",
        required_precision=inp.required_precision,
        peak_concurrent_streams=peak_streams,
        streams_per_gpu_at_sla=inp.streams_per_gpu_at_sla,
        model_vram_footprint_gb=total_pipeline_vram_gb,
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
    compute_sizing = size_gpu_capacity(inp.candidate_gpu, wl, disclosure_tier=disclosure_tier)

    warnings = list(compute_sizing.audit.warnings)
    extra_blockers = list(compute_sizing.infeasibility_reasons)
    if not latency_sla_met:
        msg = (
            f"Voice AI end-to-end turn latency ({end_to_end_latency_ms} ms) exceeds "
            f"target SLA ({inp.max_turn_latency_sla_ms} ms)."
        )
        warnings.append(msg)
        extra_blockers.append(msg)

    eng_grades = [inp.candidate_gpu.evidence_grade, inp.workload_evidence_grade, inp.demand_evidence_grade]
    governance = evaluate_governance_gates(
        math_ok=compute_sizing.feasible,
        engineering_evidence_grades=eng_grades,
        commercial_evidence_grades=[],
        extra_blockers=extra_blockers or None,
    )
    audit = build_audit_record(
        module="workloads.voice_ai_workload.size_voice_ai_workload",
        input_payload=inp,
        evidence_grades=eng_grades,
        disclosure_tier=disclosure_tier,
        source_ids=[s for s in [inp.candidate_gpu.source_id] if s],
        warnings=warnings,
    )

    return VoiceAIWorkloadSizingResult(
        scenario_name=inp.scenario_name,
        disclosure_tier=disclosure_tier,
        monthly_audio_minutes=quantize_ratio(inp.monthly_audio_minutes),
        estimated_monthly_calls=estimated_calls,
        average_concurrent_streams=avg_streams,
        peak_concurrent_streams=peak_streams,
        stt_vram_gb=quantize_ratio(inp.stt_vram_gb),
        llm_vram_gb=quantize_ratio(inp.llm_vram_gb),
        tts_vram_gb=quantize_ratio(inp.tts_vram_gb),
        total_pipeline_vram_gb=total_pipeline_vram_gb,
        end_to_end_turn_latency_ms=end_to_end_latency_ms,
        max_turn_latency_sla_ms=quantize_ratio(inp.max_turn_latency_sla_ms),
        latency_sla_met=latency_sla_met,
        latency_headroom_ms=latency_headroom_ms,
        peak_audio_bandwidth_mbps=peak_bandwidth_mbps,
        monthly_audio_egress_gb=monthly_audio_egress_gb,
        compute_sizing=compute_sizing,
        governance=governance,
        audit=audit,
    )


def run_voice_ai_workload(inp: VoiceAIWorkloadInput) -> VoiceAIWorkloadResultL4:
    """Execute end-to-end Voice AI pipeline sizing and commercial economics."""
    sizing_inp = VoiceAIWorkloadSizingInput(
        **{k: getattr(inp, k) for k in VoiceAIWorkloadSizingInput.model_fields}
    )
    sizing = size_voice_ai_workload(sizing_inp, disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER)

    eng_grades = [inp.candidate_gpu.evidence_grade, inp.workload_evidence_grade, inp.demand_evidence_grade]
    com_grades = [
        inp.rental_evidence_grade,
        inp.customer_baseline.evidence_grade,
        *[item.evidence_grade for item in inp.additional_cost_items],
    ]

    if not sizing.compute_sizing.feasible:
        extra_blockers = list(sizing.compute_sizing.infeasibility_reasons)
        if not sizing.latency_sla_met:
            extra_blockers.append(
                f"Voice AI turn latency ({sizing.end_to_end_turn_latency_ms} ms) exceeds SLA ({sizing.max_turn_latency_sla_ms} ms)."
            )
        governance = evaluate_governance_gates(
            math_ok=False,
            engineering_evidence_grades=eng_grades,
            commercial_evidence_grades=com_grades,
            extra_blockers=extra_blockers,
        )
        audit = build_audit_record(
            module="workloads.voice_ai_workload.run_voice_ai_workload",
            input_payload=inp,
            evidence_grades=eng_grades + com_grades,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            warnings=sizing.audit.warnings,
        )
        return VoiceAIWorkloadResultL4(
            scenario_name=inp.scenario_name,
            sizing=sizing,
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
            allocated_gpus=sizing.compute_sizing.total_allocated_gpus,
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
        cost_id="voice_ai_workload_compute_rental",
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
                "allocated_gpus": sizing.compute_sizing.total_allocated_gpus,
                "allocated_servers": sizing.compute_sizing.allocated_servers,
                "gpu_tdp_watts": inp.candidate_gpu.tdp_watts,
            }
        )
        power_res = calculate_power_and_electricity(synced_power)
        eng_grades.append(synced_power.evidence_grade)
        com_grades.extend(c.evidence_grade for c in synced_power.tariff_components)
        cost_items.append(
            CostLineItem(
                cost_id="voice_ai_workload_direct_electricity",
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

    extra_blockers: list[str] = []
    if not sizing.latency_sla_met:
        extra_blockers.append(
            f"Voice AI end-to-end turn latency ({sizing.end_to_end_turn_latency_ms} ms) exceeds SLA ({sizing.max_turn_latency_sla_ms} ms)."
        )
    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        extra_blockers.append("Customer baseline is unconfirmed (requires verified customer invoice).")
    if not pricing_res.is_customer_savings_positive:
        extra_blockers.append("Indicative selling price yields non-positive customer savings.")

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=eng_grades,
        commercial_evidence_grades=com_grades,
        extra_blockers=extra_blockers or None,
    )
    audit = build_audit_record(
        module="workloads.voice_ai_workload.run_voice_ai_workload",
        input_payload=inp,
        evidence_grades=eng_grades + com_grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        warnings=sizing.audit.warnings + pricing_res.audit.warnings,
    )

    return VoiceAIWorkloadResultL4(
        scenario_name=inp.scenario_name,
        sizing=sizing,
        rental_economics=rental_res,
        power_economics=power_res,
        pricing_l4=pricing_res,
        customer_offer_l2=l2_offer,
        production_commitment_authorized=False,
        capex_commitment_authorized=False,
        governance=governance,
        audit=audit,
    )


def project_voice_ai_workload_l2(res: VoiceAIWorkloadResultL4) -> VoiceAIWorkloadOfferL2:
    """Strictly project a Voice AI workload result to L2 Customer-Authorized disclosure."""
    l2_audit = res.audit.model_copy(
        update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED}
    )
    return VoiceAIWorkloadOfferL2(
        scenario_name=res.scenario_name,
        feasible=res.sizing.compute_sizing.feasible,
        infeasibility_reasons=list(res.sizing.compute_sizing.infeasibility_reasons),
        monthly_audio_minutes=res.sizing.monthly_audio_minutes,
        estimated_monthly_calls=res.sizing.estimated_monthly_calls,
        average_concurrent_streams=res.sizing.average_concurrent_streams,
        peak_concurrent_streams=res.sizing.peak_concurrent_streams,
        total_pipeline_vram_gb=res.sizing.total_pipeline_vram_gb,
        end_to_end_turn_latency_ms=res.sizing.end_to_end_turn_latency_ms,
        max_turn_latency_sla_ms=res.sizing.max_turn_latency_sla_ms,
        latency_sla_met=res.sizing.latency_sla_met,
        peak_audio_bandwidth_mbps=res.sizing.peak_audio_bandwidth_mbps,
        monthly_audio_egress_gb=res.sizing.monthly_audio_egress_gb,
        recommended_gpu_sku=res.sizing.compute_sizing.sku_name,
        total_allocated_gpus=res.sizing.compute_sizing.total_allocated_gpus,
        allocated_servers=res.sizing.compute_sizing.allocated_servers,
        customer_offer_l2=res.customer_offer_l2,
        governance=res.governance,
        audit=l2_audit,
    )
