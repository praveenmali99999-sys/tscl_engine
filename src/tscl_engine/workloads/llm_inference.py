"""Workload-specific Enterprise LLM Inference sizing and end-to-end commercial calculator.

Models transformer token-driven physics with exact Decimal arithmetic (zero float()):
    Monthly requests & input/output tokens -> Token volume (1M_tokens)
    -> Little's Law concurrency from TTFT + decode duration
    -> Model weights VRAM + architectural KV-cache VRAM (2 * L * n_kv * d_head * bytes * ctx / 1024^3)
    -> GPU sizing (via size_gpu_capacity) -> Rental / Power / Pricing / L2 Customer Offer

All throughput, latency, and hardware parameters are explicit caller-supplied variables
with E0-E5 evidence tracking. No fabricated GPU tok/s or vendor pricing is hardcoded.
"""

from __future__ import annotations

from decimal import Decimal, ROUND_CEILING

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
from tscl_engine.compute import size_gpu_capacity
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
    quantize_rate,
    quantize_ratio,
    to_decimal,
)
from tscl_engine.power import calculate_power_and_electricity

SECONDS_PER_HOUR = Decimal("3600")
MS_PER_SECOND = Decimal("1000")
ONE_MILLION = Decimal("1000000")
ONE_BILLION = Decimal("1000000000")
ONE_THOUSAND = Decimal("1000")
BYTES_PER_GIB = Decimal("1073741824")  # 1024^3 binary GiB convention for GPU VRAM

PRECISION_DEFAULT_BYTES: dict[PrecisionFormat, Decimal] = {
    PrecisionFormat.FP64: Decimal("8"),
    PrecisionFormat.FP32: Decimal("4"),
    PrecisionFormat.TF32: Decimal("4"),
    PrecisionFormat.FP16: Decimal("2"),
    PrecisionFormat.BF16: Decimal("2"),
    PrecisionFormat.FP8: Decimal("1"),
    PrecisionFormat.INT8: Decimal("1"),
    PrecisionFormat.FP4: Decimal("0.5"),
    PrecisionFormat.INT4: Decimal("0.5"),
}


class LLMInferenceSizingInput(StrictModel):
    """Variable-driven L3 engineering input for Enterprise LLM inference."""

    scenario_name: str = Field(min_length=1)
    model_name: str = Field(min_length=1, description="Human-readable model identifier.")

    # 1. Demand & token profile
    monthly_requests: Decimal = Field(ge=0, description="Modelled monthly LLM inference requests (>= 0).")
    avg_input_tokens_per_request: Decimal = Field(gt=0)
    avg_output_tokens_per_request: Decimal = Field(gt=0)
    max_context_length_tokens: int = Field(ge=1)
    operating_hours_per_month: Decimal = Field(gt=0, le=Decimal("744"))
    peak_to_average_ratio: Decimal = Field(ge=Decimal("1.0"))
    demand_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    # 2. Transformer weights & KV-cache memory physics
    model_parameters_billions: Decimal = Field(gt=0, description="Total model parameter count in billions.")
    weights_bytes_per_param: Decimal | None = Field(
        default=None,
        gt=0,
        description="Optional explicit bytes per weight; defaults from required_precision if omitted.",
    )
    runtime_overhead_vram_gb: Decimal = Field(
        ge=0,
        default=Decimal("2.0"),
        description="Framework, CUDA graph, and activation VRAM overhead per replica in GiB.",
    )
    num_hidden_layers: int | None = Field(default=None, ge=1)
    num_kv_heads: int | None = Field(default=None, ge=1)
    head_dim: int | None = Field(default=None, ge=1)
    kv_cache_bytes_per_element: Decimal = Field(
        default=Decimal("2"),
        gt=0,
        description="KV-cache precision bytes per element (e.g. 2 for FP16/BF16, 1 for FP8).",
    )
    kv_cache_gb_per_request_override: Decimal | None = Field(
        default=None,
        ge=0,
        description="Optional direct per-request KV-cache VRAM override (GiB); required if transformer dims are omitted.",
    )

    # 3. Throughput & latency SLA variables (caller-supplied, E0-E5 tracked)
    per_gpu_decode_tokens_per_sec_at_sla: Decimal = Field(
        gt=0,
        description="Aggregate sustainable decode tokens/sec per single GPU meeting latency SLA.",
    )
    per_request_min_decode_tokens_per_sec: Decimal = Field(
        gt=0,
        default=Decimal("25"),
        description="Minimum per-user decode speed SLA in tokens/sec.",
    )
    estimated_ttft_ms: Decimal = Field(gt=0, description="Modelled/measured Time-To-First-Token in ms.")
    target_ttft_ms: Decimal = Field(gt=0, default=Decimal("1000"), description="Maximum acceptable TTFT SLA in ms.")

    # 4. Candidate GPU & redundancy
    candidate_gpu: GPUSpec
    required_precision: PrecisionFormat
    vram_safety_headroom_fraction: Decimal = Field(ge=0, lt=Decimal("0.9"), default=Decimal("0.10"))
    target_utilization_cap: Decimal = Field(gt=0, le=Decimal("1"), default=Decimal("0.85"))
    gpus_per_server: int = Field(ge=1, le=16, default=4)
    redundancy_mode: RedundancyMode = Field(default=RedundancyMode.GPU_N_PLUS_K)
    redundancy_extra_gpus: int = Field(ge=0, default=0)
    require_mig_profile: str | None = Field(default=None)
    allow_tensor_parallel: bool = Field(default=False)
    workload_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    @field_validator(
        "monthly_requests",
        "avg_input_tokens_per_request",
        "avg_output_tokens_per_request",
        "operating_hours_per_month",
        "peak_to_average_ratio",
        "model_parameters_billions",
        "weights_bytes_per_param",
        "runtime_overhead_vram_gb",
        "kv_cache_bytes_per_element",
        "kv_cache_gb_per_request_override",
        "per_gpu_decode_tokens_per_sec_at_sla",
        "per_request_min_decode_tokens_per_sec",
        "estimated_ttft_ms",
        "target_ttft_ms",
        "vram_safety_headroom_fraction",
        "target_utilization_cap",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_llm_physics(self) -> LLMInferenceSizingInput:
        total_avg_tokens = self.avg_input_tokens_per_request + self.avg_output_tokens_per_request
        if Decimal(self.max_context_length_tokens) < total_avg_tokens:
            raise ValueError(
                f"max_context_length_tokens ({self.max_context_length_tokens}) must be >= "
                f"avg_input_tokens_per_request + avg_output_tokens_per_request ({total_avg_tokens})."
            )
        has_all_dims = (
            self.num_hidden_layers is not None
            and self.num_kv_heads is not None
            and self.head_dim is not None
        )
        has_any_dim = (
            self.num_hidden_layers is not None
            or self.num_kv_heads is not None
            or self.head_dim is not None
        )
        if has_any_dim and not has_all_dims:
            raise ValueError(
                "Partial transformer KV-cache dimensions provided: supply all of "
                "(num_hidden_layers, num_kv_heads, head_dim) or omit all and use kv_cache_gb_per_request_override."
            )
        if not has_all_dims and self.kv_cache_gb_per_request_override is None:
            raise ValueError(
                "KV-cache sizing requires either (num_hidden_layers, num_kv_heads, head_dim) "
                "or kv_cache_gb_per_request_override."
            )
        return self


class LLMInferenceSizingResult(StrictModel):
    """Deterministic L3 engineering sizing output for Enterprise LLM inference."""

    scenario_name: str
    model_name: str
    workload_domain: str = "ENTERPRISE_LLM"
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING
    monthly_requests: Decimal
    monthly_input_tokens: Decimal
    monthly_output_tokens: Decimal
    monthly_total_tokens: Decimal
    monthly_million_tokens: Decimal
    average_requests_per_sec: Decimal
    peak_requests_per_sec: Decimal
    average_request_duration_sec: Decimal
    average_concurrent_requests: Decimal
    peak_concurrent_requests: int
    peak_output_tokens_per_sec: Decimal
    peak_total_tokens_per_sec: Decimal
    weights_bytes_per_param: Decimal
    model_weights_vram_gb: Decimal
    runtime_overhead_vram_gb: Decimal
    total_model_vram_footprint_gb: Decimal
    kv_cache_gb_per_request: Decimal
    max_context_kv_cache_gb_per_request: Decimal | None
    derived_streams_per_gpu_at_sla: Decimal
    estimated_ttft_ms: Decimal
    target_ttft_ms: Decimal
    estimated_itl_ms: Decimal
    ttft_sla_met: bool
    compute_sizing: ComputeSizingResult
    governance: ValidationGateStatus
    audit: AuditRecord


class LLMInferenceWorkloadInput(LLMInferenceSizingInput):
    """Variable-driven end-to-end LLM Inference input (engineering + commercial)."""

    currency: Currency
    deployment_model: DeploymentModel = Field(default=DeploymentModel.THIRD_PARTY_RENTAL)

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

    separate_power_input: PowerCalculationInput | None = Field(default=None)
    additional_cost_items: list[CostLineItem] = Field(default_factory=list)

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
    def _validate_commercial_consistency(self) -> LLMInferenceWorkloadInput:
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


class LLMInferenceWorkloadResultL4(StrictModel):
    """Full L4 Confidential Founder end-to-end LLM Inference result."""

    scenario_name: str
    model_name: str
    workload_domain: str = "ENTERPRISE_LLM"
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    sizing: LLMInferenceSizingResult
    rental_economics: ComputeRentalResult | None
    power_economics: PowerCalculationResult | None
    pricing_l4: PricingResult | None
    customer_offer_l2: CustomerOfferProjection | None
    internal_cost_per_1m_output_tokens: Decimal | None
    internal_cost_per_1k_requests: Decimal | None
    proposed_price_per_1m_output_tokens: Decimal | None
    proposed_price_per_1k_requests: Decimal | None
    production_commitment_authorized: bool = False
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


class LLMInferenceOfferL2(StrictModel):
    """Strictly sanitized L2 Customer-Authorized LLM Inference offer."""

    scenario_name: str
    model_name: str
    workload_domain: str = "ENTERPRISE_LLM"
    disclosure_tier: DisclosureTier = DisclosureTier.L2_CUSTOMER_AUTHORIZED
    feasible: bool
    infeasibility_reasons: list[str]
    monthly_requests: Decimal
    monthly_total_tokens: Decimal
    monthly_million_tokens: Decimal
    average_concurrent_requests: Decimal
    peak_concurrent_requests: int
    peak_output_tokens_per_sec: Decimal
    total_model_vram_footprint_gb: Decimal
    kv_cache_gb_per_request: Decimal
    estimated_ttft_ms: Decimal
    target_ttft_ms: Decimal
    estimated_itl_ms: Decimal
    ttft_sla_met: bool
    recommended_gpu_sku: str
    total_allocated_gpus: int
    allocated_servers: int
    proposed_price_per_1m_output_tokens: Decimal | None
    proposed_price_per_1k_requests: Decimal | None
    customer_offer_l2: CustomerOfferProjection | None
    governance: ValidationGateStatus
    audit: AuditRecord


def size_llm_inference_workload(
    inp: LLMInferenceSizingInput,
    *,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> LLMInferenceSizingResult:
    """Compute LLM token throughput, Little's Law concurrency, KV-cache VRAM, and GPU sizing."""
    weights_bytes = (
        inp.weights_bytes_per_param
        if inp.weights_bytes_per_param is not None
        else PRECISION_DEFAULT_BYTES[inp.required_precision]
    )
    model_weights_vram_gb = quantize_ratio(
        (inp.model_parameters_billions * ONE_BILLION * weights_bytes) / BYTES_PER_GIB
    )
    total_model_vram_gb = quantize_ratio(model_weights_vram_gb + inp.runtime_overhead_vram_gb)

    avg_seq_tokens = inp.avg_input_tokens_per_request + inp.avg_output_tokens_per_request
    max_ctx_kv_gb: Decimal | None = None
    if inp.kv_cache_gb_per_request_override is not None:
        kv_cache_gb_per_request = quantize_ratio(inp.kv_cache_gb_per_request_override)
    else:
        assert inp.num_hidden_layers is not None
        assert inp.num_kv_heads is not None
        assert inp.head_dim is not None
        kv_bytes_per_token = (
            Decimal("2")
            * Decimal(inp.num_hidden_layers)
            * Decimal(inp.num_kv_heads)
            * Decimal(inp.head_dim)
            * inp.kv_cache_bytes_per_element
        )
        kv_cache_gb_per_request = quantize_ratio((kv_bytes_per_token * avg_seq_tokens) / BYTES_PER_GIB)
        max_ctx_kv_gb = quantize_ratio(
            (kv_bytes_per_token * Decimal(inp.max_context_length_tokens)) / BYTES_PER_GIB
        )

    monthly_input_tokens = quantize_ratio(inp.monthly_requests * inp.avg_input_tokens_per_request)
    monthly_output_tokens = quantize_ratio(inp.monthly_requests * inp.avg_output_tokens_per_request)
    monthly_total_tokens = quantize_ratio(monthly_input_tokens + monthly_output_tokens)
    monthly_million_tokens = quantize_ratio(monthly_total_tokens / ONE_MILLION)

    operating_seconds = inp.operating_hours_per_month * SECONDS_PER_HOUR
    avg_rps = quantize_ratio(inp.monthly_requests / operating_seconds)
    peak_rps = quantize_ratio(avg_rps * inp.peak_to_average_ratio)

    estimated_itl_ms = quantize_ratio(MS_PER_SECOND / inp.per_request_min_decode_tokens_per_sec)
    avg_duration_sec = quantize_ratio(
        (inp.estimated_ttft_ms / MS_PER_SECOND)
        + (inp.avg_output_tokens_per_request / inp.per_request_min_decode_tokens_per_sec)
    )

    if inp.monthly_requests == 0:
        avg_concurrent = Decimal("0.000000")
        peak_concurrent = 0
        peak_output_tps = Decimal("0.000000")
        peak_total_tps = Decimal("0.000000")
    else:
        raw_avg_rps = inp.monthly_requests / operating_seconds
        raw_peak_rps = raw_avg_rps * inp.peak_to_average_ratio
        raw_duration = (inp.estimated_ttft_ms / MS_PER_SECOND) + (
            inp.avg_output_tokens_per_request / inp.per_request_min_decode_tokens_per_sec
        )
        avg_concurrent = quantize_ratio(raw_avg_rps * raw_duration)
        peak_concurrent = int((raw_peak_rps * raw_duration).to_integral_value(rounding=ROUND_CEILING))
        peak_output_tps = quantize_ratio(raw_peak_rps * inp.avg_output_tokens_per_request)
        peak_total_tps = quantize_ratio(raw_peak_rps * avg_seq_tokens)

    derived_streams_per_gpu = quantize_ratio(
        inp.per_gpu_decode_tokens_per_sec_at_sla / inp.per_request_min_decode_tokens_per_sec
    )
    ttft_sla_met = inp.estimated_ttft_ms <= inp.target_ttft_ms

    wl = WorkloadRequirement(
        workload_id="WL-LLM-INFERENCE",
        workload_name=f"LLM Inference ({inp.model_name}) — {inp.scenario_name}",
        required_precision=inp.required_precision,
        peak_concurrent_streams=peak_concurrent,
        streams_per_gpu_at_sla=derived_streams_per_gpu,
        model_vram_footprint_gb=total_model_vram_gb,
        kv_cache_gb_per_stream=kv_cache_gb_per_request,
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
    if not ttft_sla_met:
        msg = (
            f"LLM estimated TTFT ({inp.estimated_ttft_ms} ms) exceeds "
            f"target TTFT SLA ({inp.target_ttft_ms} ms)."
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
        module="workloads.llm_inference.size_llm_inference_workload",
        input_payload=inp,
        evidence_grades=eng_grades,
        disclosure_tier=disclosure_tier,
        source_ids=[s for s in [inp.candidate_gpu.source_id] if s],
        warnings=warnings,
    )

    return LLMInferenceSizingResult(
        scenario_name=inp.scenario_name,
        model_name=inp.model_name,
        disclosure_tier=disclosure_tier,
        monthly_requests=quantize_ratio(inp.monthly_requests),
        monthly_input_tokens=monthly_input_tokens,
        monthly_output_tokens=monthly_output_tokens,
        monthly_total_tokens=monthly_total_tokens,
        monthly_million_tokens=monthly_million_tokens,
        average_requests_per_sec=avg_rps,
        peak_requests_per_sec=peak_rps,
        average_request_duration_sec=avg_duration_sec,
        average_concurrent_requests=avg_concurrent,
        peak_concurrent_requests=peak_concurrent,
        peak_output_tokens_per_sec=peak_output_tps,
        peak_total_tokens_per_sec=peak_total_tps,
        weights_bytes_per_param=quantize_ratio(weights_bytes),
        model_weights_vram_gb=model_weights_vram_gb,
        runtime_overhead_vram_gb=quantize_ratio(inp.runtime_overhead_vram_gb),
        total_model_vram_footprint_gb=total_model_vram_gb,
        kv_cache_gb_per_request=kv_cache_gb_per_request,
        max_context_kv_cache_gb_per_request=max_ctx_kv_gb,
        derived_streams_per_gpu_at_sla=derived_streams_per_gpu,
        estimated_ttft_ms=quantize_ratio(inp.estimated_ttft_ms),
        target_ttft_ms=quantize_ratio(inp.target_ttft_ms),
        estimated_itl_ms=estimated_itl_ms,
        ttft_sla_met=ttft_sla_met,
        compute_sizing=compute_sizing,
        governance=governance,
        audit=audit,
    )


def run_llm_inference_workload(inp: LLMInferenceWorkloadInput) -> LLMInferenceWorkloadResultL4:
    """Execute end-to-end LLM Inference sizing and commercial unit economics."""
    sizing_inp = LLMInferenceSizingInput(
        **{k: getattr(inp, k) for k in LLMInferenceSizingInput.model_fields}
    )
    sizing = size_llm_inference_workload(
        sizing_inp, disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    )

    eng_grades = [inp.candidate_gpu.evidence_grade, inp.workload_evidence_grade, inp.demand_evidence_grade]
    com_grades = [
        inp.rental_evidence_grade,
        inp.customer_baseline.evidence_grade,
        *[item.evidence_grade for item in inp.additional_cost_items],
    ]

    if not sizing.compute_sizing.feasible:
        extra_blockers = list(sizing.compute_sizing.infeasibility_reasons)
        if not sizing.ttft_sla_met:
            extra_blockers.append(
                f"LLM estimated TTFT ({sizing.estimated_ttft_ms} ms) exceeds target SLA ({sizing.target_ttft_ms} ms)."
            )
        governance = evaluate_governance_gates(
            math_ok=False,
            engineering_evidence_grades=eng_grades,
            commercial_evidence_grades=com_grades,
            extra_blockers=extra_blockers,
        )
        audit = build_audit_record(
            module="workloads.llm_inference.run_llm_inference_workload",
            input_payload=inp,
            evidence_grades=eng_grades + com_grades,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            warnings=sizing.audit.warnings,
        )
        return LLMInferenceWorkloadResultL4(
            scenario_name=inp.scenario_name,
            model_name=inp.model_name,
            sizing=sizing,
            rental_economics=None,
            power_economics=None,
            pricing_l4=None,
            customer_offer_l2=None,
            internal_cost_per_1m_output_tokens=None,
            internal_cost_per_1k_requests=None,
            proposed_price_per_1m_output_tokens=None,
            proposed_price_per_1k_requests=None,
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
        cost_id="llm_inference_compute_rental",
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
                cost_id="llm_inference_direct_electricity",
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
            billing_unit_label="1M_tokens",
            billable_units_monthly=sizing.monthly_million_tokens,
            cost_items=cost_items,
            target_margin_fraction=inp.target_margin_fraction,
            customer_baseline=inp.customer_baseline,
        )
    )
    l2_offer = project_l2_customer_offer(pricing_res)

    out_million = sizing.monthly_output_tokens / ONE_MILLION
    req_thousands = sizing.monthly_requests / ONE_THOUSAND
    int_per_1m_out = (
        quantize_rate(pricing_res.full_delivery_cost_monthly / out_million)
        if out_million > 0
        else quantize_rate(Decimal("0"))
    )
    int_per_1k_req = (
        quantize_rate(pricing_res.full_delivery_cost_monthly / req_thousands)
        if req_thousands > 0
        else quantize_rate(Decimal("0"))
    )
    price_per_1m_out = (
        quantize_rate(pricing_res.selling_price_monthly / out_million)
        if out_million > 0
        else quantize_rate(Decimal("0"))
    )
    price_per_1k_req = (
        quantize_rate(pricing_res.selling_price_monthly / req_thousands)
        if req_thousands > 0
        else quantize_rate(Decimal("0"))
    )

    extra_blockers: list[str] = []
    if not sizing.ttft_sla_met:
        extra_blockers.append(
            f"LLM estimated TTFT ({sizing.estimated_ttft_ms} ms) exceeds target SLA ({sizing.target_ttft_ms} ms)."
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
        module="workloads.llm_inference.run_llm_inference_workload",
        input_payload=inp,
        evidence_grades=eng_grades + com_grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        warnings=sizing.audit.warnings + pricing_res.audit.warnings,
    )

    return LLMInferenceWorkloadResultL4(
        scenario_name=inp.scenario_name,
        model_name=inp.model_name,
        sizing=sizing,
        rental_economics=rental_res,
        power_economics=power_res,
        pricing_l4=pricing_res,
        customer_offer_l2=l2_offer,
        internal_cost_per_1m_output_tokens=int_per_1m_out,
        internal_cost_per_1k_requests=int_per_1k_req,
        proposed_price_per_1m_output_tokens=price_per_1m_out,
        proposed_price_per_1k_requests=price_per_1k_req,
        production_commitment_authorized=False,
        capex_commitment_authorized=False,
        governance=governance,
        audit=audit,
    )


def project_llm_inference_l2(res: LLMInferenceWorkloadResultL4) -> LLMInferenceOfferL2:
    """Strictly project an LLM Inference result to L2 Customer-Authorized disclosure."""
    l2_audit = res.audit.model_copy(
        update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED}
    )
    return LLMInferenceOfferL2(
        scenario_name=res.scenario_name,
        model_name=res.model_name,
        feasible=res.sizing.compute_sizing.feasible,
        infeasibility_reasons=list(res.sizing.compute_sizing.infeasibility_reasons),
        monthly_requests=res.sizing.monthly_requests,
        monthly_total_tokens=res.sizing.monthly_total_tokens,
        monthly_million_tokens=res.sizing.monthly_million_tokens,
        average_concurrent_requests=res.sizing.average_concurrent_requests,
        peak_concurrent_requests=res.sizing.peak_concurrent_requests,
        peak_output_tokens_per_sec=res.sizing.peak_output_tokens_per_sec,
        total_model_vram_footprint_gb=res.sizing.total_model_vram_footprint_gb,
        kv_cache_gb_per_request=res.sizing.kv_cache_gb_per_request,
        estimated_ttft_ms=res.sizing.estimated_ttft_ms,
        target_ttft_ms=res.sizing.target_ttft_ms,
        estimated_itl_ms=res.sizing.estimated_itl_ms,
        ttft_sla_met=res.sizing.ttft_sla_met,
        recommended_gpu_sku=res.sizing.compute_sizing.sku_name,
        total_allocated_gpus=res.sizing.compute_sizing.total_allocated_gpus,
        allocated_servers=res.sizing.compute_sizing.allocated_servers,
        proposed_price_per_1m_output_tokens=res.proposed_price_per_1m_output_tokens,
        proposed_price_per_1k_requests=res.proposed_price_per_1k_requests,
        customer_offer_l2=res.customer_offer_l2,
        governance=res.governance,
        audit=l2_audit,
    )
