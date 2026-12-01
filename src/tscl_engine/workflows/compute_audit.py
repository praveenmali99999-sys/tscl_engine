"""TSCL-DEV-010: Vendor-Neutral AI Compute Economics Audit Workflow (Issue #20).

Implements the commercial "Compute Economics First" audit pipeline:
    Customer Problem -> AI Workload -> Model/Compute Alternatives
    -> Engineering Feasibility -> Performance & Reliability -> Total Cost
    -> Commercial Decision -> Client-Safe L2 Audit Deliverable

Core invariants:
- Strict Vendor Neutrality: Evaluates EXTERNAL_API, THIRD_PARTY_GPU_RENTAL, and
  COLOCATION_POD on identical unit-cost and engineering-feasibility footing.
  If EXTERNAL_API yields the lowest total client monthly/unit cost (or dedicated
  GPU candidates are physically infeasible), the engine MUST recommend EXTERNAL_API.
- Strict Reuse: Delegates GPU feasibility/allocation to `size_gpu_capacity`,
  rental economics to `calculate_compute_rental`, power/thermal physics to
  `calculate_power_and_electricity`, unit economics/pricing to
  `calculate_unit_economics_and_pricing`, and L2 stripping to
  `project_l2_customer_offer`. Zero duplicate math.
- Strict Decimal Precision: Zero `float()` calls; deterministic `ROUND_HALF_UP`.
- Strict L2/L4 Disclosure Separation: Client-safe L2 reports and Markdown briefs
  NEVER leak internal delivery cost, gross margins, vendor hourly rates, vendor
  discounts, or internal cost line breakdowns.
"""

from __future__ import annotations

from decimal import Decimal
from enum import StrEnum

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
    EVIDENCE_RANK,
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
    quantize_money,
    quantize_rate,
    quantize_ratio,
    to_decimal,
)
from tscl_engine.power import calculate_power_and_electricity


class WorkloadDomain(StrEnum):
    """Supported enterprise AI workload categories for Compute Economics Audits."""

    VOICE_AI = "VOICE_AI"
    ENTERPRISE_LLM = "ENTERPRISE_LLM"
    RAG_DOCUMENT_INTELLIGENCE = "RAG_DOCUMENT_INTELLIGENCE"
    COMPUTER_VISION = "COMPUTER_VISION"
    CUSTOM = "CUSTOM"


class AuditOptionType(StrEnum):
    """Vendor-neutral compute architecture alternatives evaluated side-by-side."""

    EXTERNAL_API = "EXTERNAL_API"
    THIRD_PARTY_GPU_RENTAL = "THIRD_PARTY_GPU_RENTAL"
    COLOCATION_POD = "COLOCATION_POD"


class AuditPerformanceRequirements(StrictModel):
    """Workload performance, availability, residency, and redundancy requirements."""

    max_p95_latency_ms: Decimal | None = Field(
        default=None,
        gt=0,
        description="Optional maximum acceptable p95 inference latency in milliseconds.",
    )
    target_availability_fraction: Decimal = Field(
        default=Decimal("0.995"),
        gt=0,
        le=Decimal("1"),
        description="Minimum required availability fraction (0 < target <= 1).",
    )
    data_residency_requirement: str = Field(
        default="India onshore (indicative)",
        min_length=1,
        description="Data residency / sovereign boundary requirement.",
    )
    required_redundancy_mode: RedundancyMode | None = Field(
        default=None,
        description="Optional required hardware redundancy topology.",
    )

    @field_validator("max_p95_latency_ms", "target_availability_fraction", mode="before")
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]


class AuditSensitivityPoint(StrictModel):
    """Deterministic exact-Decimal cost sensitivity point for the recommended option."""

    cost_multiplier: Decimal
    shock_label: str
    alternative_total_cost: Decimal
    cost_per_successful_unit: Decimal
    savings_or_additional_expenditure: Decimal
    savings_percentage: Decimal
    favorable_vs_baseline: bool


class AuditEvidenceEntry(StrictModel):
    """Structured client-safe evidence and uncertainty register entry."""

    item_id: str
    category: str
    label: str
    evidence_grade: EvidenceGrade
    source_id: str | None = None
    uncertainty_fraction: Decimal
    verified: bool
    notes: str


class AuditCandidateOption(StrictModel):
    """Single candidate compute alternative (External API, GPU Rental, or Colocation Pod)."""

    option_id: str = Field(min_length=1, description="Unique candidate option identifier.")
    option_label: str = Field(
        min_length=1,
        description="Client-safe human-readable label for this architecture option.",
    )
    option_type: AuditOptionType
    provider_label: str = Field(
        min_length=1,
        description="Internal vendor/provider label (L4 only; excluded from L2 client output).",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)
    uncertainty_fraction: Decimal = Field(
        default=Decimal("0.15"),
        ge=0,
        le=Decimal("1"),
        description="Indicative uncertainty band fraction (0 <= u <= 1) for this option's estimates.",
    )
    risk_notes: list[str] = Field(
        default_factory=list,
        description="Optional client-safe latency, residency, or operational risk notes.",
    )

    # --- EXTERNAL_API fields ---
    api_unit_rate: Decimal | None = Field(
        default=None,
        ge=0,
        description="External API metered rate per billing unit in audit currency.",
    )
    api_fixed_monthly_fee: Decimal = Field(
        default=Decimal("0"),
        ge=0,
        description="Optional fixed monthly external API platform/commitment fee in audit currency.",
    )

    # --- THIRD_PARTY_GPU_RENTAL / COLOCATION_POD fields ---
    candidate_gpu: GPUSpec | None = Field(default=None)
    streams_per_gpu_at_sla: Decimal | None = Field(default=None, gt=0)
    model_vram_footprint_gb: Decimal | None = Field(default=None, gt=0)
    kv_cache_gb_per_stream: Decimal = Field(default=Decimal("0"), ge=0)
    vram_safety_headroom_fraction: Decimal = Field(
        default=Decimal("0.10"), ge=0, lt=Decimal("0.9")
    )
    target_utilization_cap: Decimal = Field(
        default=Decimal("0.85"), gt=0, le=Decimal("1")
    )
    gpus_per_server: int = Field(default=4, ge=1, le=16)
    redundancy_mode: RedundancyMode = Field(default=RedundancyMode.GPU_N_PLUS_K)
    redundancy_extra_gpus: int = Field(default=0, ge=0)
    require_mig_profile: str | None = Field(default=None)
    allow_tensor_parallel: bool = Field(default=False)

    gpu_hourly_rate: Decimal | None = Field(default=None, ge=0)
    rate_currency: Currency | None = Field(default=None)
    fx_rate_to_target: Decimal | None = Field(default=None, gt=0)
    billed_hours_per_month: Decimal = Field(default=Decimal("730"), gt=0, le=Decimal("744"))
    committed_discount_fraction: Decimal = Field(default=Decimal("0"), ge=0, lt=Decimal("1"))
    availability_fraction: Decimal = Field(default=Decimal("1.0"), gt=0, le=Decimal("1"))
    occupancy_fraction: Decimal = Field(default=Decimal("1.0"), gt=0, le=Decimal("1"))
    egress_and_storage_monthly: Decimal = Field(default=Decimal("0"), ge=0)
    platform_fee_monthly: Decimal = Field(default=Decimal("0"), ge=0)
    rental_includes_power: bool = Field(default=True)
    separate_power_input: PowerCalculationInput | None = Field(default=None)

    # --- Shared non-compute additional operating cost items ---
    additional_cost_items: list[CostLineItem] = Field(default_factory=list)

    @field_validator(
        "uncertainty_fraction",
        "api_unit_rate",
        "api_fixed_monthly_fee",
        "streams_per_gpu_at_sla",
        "model_vram_footprint_gb",
        "kv_cache_gb_per_stream",
        "vram_safety_headroom_fraction",
        "target_utilization_cap",
        "gpu_hourly_rate",
        "fx_rate_to_target",
        "billed_hours_per_month",
        "committed_discount_fraction",
        "availability_fraction",
        "occupancy_fraction",
        "egress_and_storage_monthly",
        "platform_fee_monthly",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_option_consistency(self) -> AuditCandidateOption:
        if self.option_type == AuditOptionType.EXTERNAL_API:
            if self.api_unit_rate is None:
                raise ValueError(
                    f"Option {self.option_id!r} (EXTERNAL_API) requires api_unit_rate."
                )
            if self.candidate_gpu is not None or self.gpu_hourly_rate is not None:
                raise ValueError(
                    f"Option {self.option_id!r} (EXTERNAL_API) must not specify candidate_gpu or gpu_hourly_rate."
                )
            if self.separate_power_input is not None:
                raise ValueError(
                    f"Option {self.option_id!r} (EXTERNAL_API) must not specify separate_power_input."
                )
        else:
            missing: list[str] = []
            if self.candidate_gpu is None:
                missing.append("candidate_gpu")
            if self.streams_per_gpu_at_sla is None:
                missing.append("streams_per_gpu_at_sla")
            if self.model_vram_footprint_gb is None:
                missing.append("model_vram_footprint_gb")
            if self.gpu_hourly_rate is None:
                missing.append("gpu_hourly_rate")
            if self.rate_currency is None:
                missing.append("rate_currency")
            if missing:
                raise ValueError(
                    f"Option {self.option_id!r} ({self.option_type.value}) missing required fields: {', '.join(missing)}."
                )
            if self.api_unit_rate is not None or self.api_fixed_monthly_fee > 0:
                raise ValueError(
                    f"Option {self.option_id!r} ({self.option_type.value}) must not specify api_unit_rate or api_fixed_monthly_fee."
                )
            if self.rental_includes_power and self.separate_power_input is not None:
                raise ValueError(
                    "Duplicate power cost prevented: separate_power_input cannot be supplied when rental_includes_power=True."
                )
        return self


class ComputeEconomicsAuditInput(StrictModel):
    """Variable-driven input for the vendor-neutral AI Compute Economics Audit."""

    audit_id: str = Field(min_length=1, description="Unique audit engagement identifier.")
    client_label: str = Field(min_length=1, description="Anonymized or named client engagement label.")
    workload_domain: WorkloadDomain
    currency: Currency
    billing_unit_label: str = Field(
        min_length=1, description="e.g. 'audio_minute', '1M_tokens', 'image_1k'."
    )
    monthly_billable_units: Decimal = Field(ge=0, description="Modelled monthly billable volume (>= 0).")
    successful_workload_units_monthly: Decimal | None = Field(
        default=None,
        ge=0,
        description="Optional successful delivered workload units/month (<= monthly_billable_units; defaults to monthly_billable_units).",
    )
    peak_concurrent_streams: int = Field(ge=0, description="Peak simultaneous streams/requests (>= 0).")
    required_precision: PrecisionFormat
    customer_baseline: CustomerBaseline
    baseline_cost_components: list[CostLineItem] = Field(
        default_factory=list,
        description="Optional disaggregated baseline cost components; must reconcile to customer_baseline.projected_equivalent_monthly within 0.01.",
    )
    baseline_uncertainty_fraction: Decimal = Field(
        default=Decimal("0.15"),
        ge=0,
        le=Decimal("1"),
        description="Indicative uncertainty band fraction (0 <= u <= 1) for baseline and demand inputs.",
    )
    performance_and_availability_requirements: AuditPerformanceRequirements | None = Field(
        default=None,
        description="Optional performance, availability SLA, residency, and redundancy requirements.",
    )
    tscl_target_margin_fraction: Decimal = Field(
        ge=0,
        lt=Decimal("1"),
        description="TSCL target gross margin fraction applied ONLY to managed dedicated infrastructure options.",
    )
    demand_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    candidate_options: list[AuditCandidateOption] = Field(min_length=1, max_length=8)

    @field_validator(
        "monthly_billable_units",
        "tscl_target_margin_fraction",
        "baseline_uncertainty_fraction",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @field_validator("successful_workload_units_monthly", mode="before")
    @classmethod
    def _coerce_opt_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_audit_invariants(self) -> ComputeEconomicsAuditInput:
        if self.customer_baseline.currency != self.currency:
            raise ValueError(
                f"Currency mismatch: audit currency {self.currency.value} != "
                f"customer_baseline currency {self.customer_baseline.currency.value}."
            )
        if (
            self.successful_workload_units_monthly is not None
            and self.successful_workload_units_monthly > self.monthly_billable_units
        ):
            raise ValueError(
                f"Invalid workload units: successful_workload_units_monthly ({self.successful_workload_units_monthly}) "
                f"cannot exceed monthly_billable_units ({self.monthly_billable_units})."
            )

        if self.baseline_cost_components:
            b_ids = [item.cost_id for item in self.baseline_cost_components]
            if len(b_ids) != len(set(b_ids)):
                raise ValueError(
                    "Duplicate cost_id detected in baseline_cost_components; double-counting is prohibited."
                )
            has_power_inclusive = any(
                item.includes_power and item.monthly_amount > 0
                for item in self.baseline_cost_components
            )
            has_direct_elec = any(
                item.category == CostCategory.ELECTRICITY_DIRECT and item.monthly_amount > 0
                for item in self.baseline_cost_components
            )
            if has_power_inclusive and has_direct_elec:
                raise ValueError(
                    "Duplicate power cost detected in baseline_cost_components: contains both a "
                    "power-inclusive item (includes_power=True) and a positive ELECTRICITY_DIRECT item."
                )
            comp_sum = quantize_money(
                sum((item.monthly_amount for item in self.baseline_cost_components), Decimal("0"))
            )
            baseline_total = quantize_money(self.customer_baseline.projected_equivalent_monthly)
            if abs(comp_sum - baseline_total) > Decimal("0.01"):
                raise ValueError(
                    f"Baseline cost component accounting reconciliation failed: sum of "
                    f"baseline_cost_components ({comp_sum}) differs from "
                    f"customer_baseline.projected_equivalent_monthly ({baseline_total}) by more than 0.01."
                )

        option_ids = [opt.option_id for opt in self.candidate_options]
        if len(option_ids) != len(set(option_ids)):
            raise ValueError("Duplicate option_id detected in candidate_options; option_ids must be unique.")

        for opt in self.candidate_options:
            if opt.separate_power_input is not None and opt.separate_power_input.currency != self.currency:
                raise ValueError(
                    f"Currency mismatch on option {opt.option_id!r}: separate_power_input currency "
                    f"{opt.separate_power_input.currency.value} != audit currency {self.currency.value}."
                )
        return self


class AuditOptionEvaluationL4(StrictModel):
    """Full L4 Confidential Founder evaluation for one candidate compute option."""

    option_id: str
    option_label: str
    option_type: AuditOptionType
    provider_label: str
    feasible: bool
    infeasibility_reasons: list[str] = Field(default_factory=list)
    rank: int | None = None
    compute_sizing: ComputeSizingResult | None = None
    rental_economics: ComputeRentalResult | None = None
    power_economics: PowerCalculationResult | None = None
    pricing_l4: PricingResult | None = None
    customer_offer_l2: CustomerOfferProjection | None = None
    internal_delivery_cost_monthly: Decimal | None = None
    proposed_client_monthly_cost: Decimal | None = None
    cost_per_delivered_unit: Decimal | None = None
    cost_per_successful_unit: Decimal | None = None
    uncertainty_fraction: Decimal = Field(default=Decimal("0.150000"))
    estimated_savings_vs_baseline_monthly: Decimal | None = None
    estimated_savings_vs_baseline_fraction: Decimal | None = None
    risk_flags: list[str] = Field(default_factory=list)
    lowest_evidence_grade: EvidenceGrade


class AuditOptionEvaluationL2(StrictModel):
    """Strictly sanitized L2 Client-Authorized evaluation for one candidate compute option.

    Contains ZERO internal delivery cost, ZERO gross margin, ZERO vendor discount,
    ZERO hourly vendor rates, and ZERO internal provider/cost-line breakdown.
    """

    option_id: str
    option_label: str
    option_type: AuditOptionType
    feasible: bool
    infeasibility_reasons: list[str] = Field(default_factory=list)
    rank: int | None = None
    recommended_gpu_sku: str | None = None
    total_allocated_gpus: int | None = None
    allocated_servers: int | None = None
    facility_load_kw: Decimal | None = None
    client_monthly_cost: Decimal | None = None
    client_unit_cost: Decimal | None = None
    cost_per_successful_unit: Decimal | None = None
    uncertainty_fraction: Decimal = Field(default=Decimal("0.150000"))
    estimated_savings_vs_baseline_monthly: Decimal | None = None
    estimated_savings_vs_baseline_fraction: Decimal | None = None
    risk_flags: list[str] = Field(default_factory=list)
    lowest_evidence_grade: EvidenceGrade


class ComputeEconomicsAuditClientReportL2(StrictModel):
    """Strictly sanitized L2 Client-Authorized Compute Economics Audit Report."""

    audit_id: str
    client_label: str
    workload_domain: WorkloadDomain
    disclosure_tier: DisclosureTier = DisclosureTier.L2_CUSTOMER_AUTHORIZED
    currency: Currency
    billing_unit_label: str
    monthly_billable_units: Decimal
    successful_workload_units_monthly: Decimal
    peak_concurrent_streams: int
    required_precision: PrecisionFormat
    comparable_baseline_monthly: Decimal
    comparable_baseline_unit_rate: Decimal
    baseline_total_cost: Decimal
    baseline_cost_per_successful_unit: Decimal
    baseline_is_confirmed_invoice: bool
    evaluated_options: list[AuditOptionEvaluationL2]
    feasible_option_count: int
    recommended_option_id: str | None
    recommended_option_label: str | None
    recommended_option_type: AuditOptionType | None
    recommended_alternative_total_cost: Decimal | None
    recommended_cost_per_successful_unit: Decimal | None
    recommended_savings_or_additional_expenditure: Decimal | None
    recommended_savings_percentage: Decimal | None
    recommendation_rationale: str
    vendor_neutral_external_api_preferred: bool
    cost_sensitivity: list[AuditSensitivityPoint]
    evidence_register: list[AuditEvidenceEntry]
    recommendation_limitations: list[str]
    markdown_brief_l2: str
    governance: ValidationGateStatus
    audit: AuditRecord


class ComputeEconomicsAuditResultL4(StrictModel):
    """Full L4 Confidential Founder Compute Economics Audit Result."""

    audit_id: str
    client_label: str
    workload_domain: WorkloadDomain
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    currency: Currency
    billing_unit_label: str
    monthly_billable_units: Decimal
    successful_workload_units_monthly: Decimal
    peak_concurrent_streams: int
    required_precision: PrecisionFormat
    comparable_baseline_monthly: Decimal
    comparable_baseline_unit_rate: Decimal
    baseline_total_cost: Decimal
    baseline_cost_per_successful_unit: Decimal
    baseline_is_confirmed_invoice: bool
    tscl_target_margin_fraction: Decimal
    evaluated_options: list[AuditOptionEvaluationL4]
    feasible_option_count: int
    recommended_option_id: str | None
    recommended_option_label: str | None
    recommended_option_type: AuditOptionType | None
    recommended_alternative_total_cost: Decimal | None
    recommended_cost_per_successful_unit: Decimal | None
    recommended_savings_or_additional_expenditure: Decimal | None
    recommended_savings_percentage: Decimal | None
    recommendation_rationale: str
    vendor_neutral_external_api_preferred: bool
    cost_sensitivity: list[AuditSensitivityPoint]
    evidence_register: list[AuditEvidenceEntry]
    recommendation_limitations: list[str]
    markdown_brief_l2: str
    production_commitment_authorized: bool = False
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


_AUDIT_SENSITIVITY_SHOCKS: tuple[tuple[Decimal, str], ...] = (
    (Decimal("0.85"), "-15% favorable"),
    (Decimal("1.00"), "Base (100%)"),
    (Decimal("1.15"), "+15% adverse"),
    (Decimal("1.30"), "+30% severe shock"),
)


def _min_evidence(grades: list[EvidenceGrade]) -> EvidenceGrade:
    if not grades:
        return EvidenceGrade.E0
    return min(grades, key=lambda g: EVIDENCE_RANK[g])


def _format_pct(fraction: Decimal) -> str:
    pct = quantize_money(fraction * Decimal("100"))
    return f"{pct}%"


def _cost_per_unit(total_cost: Decimal, units: Decimal) -> Decimal:
    if units > 0:
        return quantize_rate(total_cost / units)
    return quantize_rate(Decimal("0"))


def _build_cost_sensitivity(
    *,
    recommended_total_cost: Decimal | None,
    baseline_total_cost: Decimal,
    successful_units: Decimal,
) -> list[AuditSensitivityPoint]:
    """Build deterministic exact-Decimal cost sensitivity points for the recommended option."""
    if recommended_total_cost is None:
        return []
    points: list[AuditSensitivityPoint] = []
    for mult, label in _AUDIT_SENSITIVITY_SHOCKS:
        alt_cost = quantize_money(recommended_total_cost * mult)
        alt_unit = _cost_per_unit(alt_cost, successful_units)
        savings = quantize_money(baseline_total_cost - alt_cost)
        savings_pct = (
            quantize_money((savings / baseline_total_cost) * Decimal("100"))
            if baseline_total_cost > 0
            else quantize_money(Decimal("0"))
        )
        points.append(
            AuditSensitivityPoint(
                cost_multiplier=quantize_money(mult),
                shock_label=label,
                alternative_total_cost=alt_cost,
                cost_per_successful_unit=alt_unit,
                savings_or_additional_expenditure=savings,
                savings_percentage=savings_pct,
                favorable_vs_baseline=savings > 0,
            )
        )
    return points


def _build_evidence_register(
    *,
    inp: ComputeEconomicsAuditInput,
    successful_units: Decimal,
    ranked_evals: list[AuditOptionEvaluationL4],
) -> list[AuditEvidenceEntry]:
    """Build a strictly client-safe evidence and uncertainty register (zero L4 vendor/cost leaks)."""
    entries: list[AuditEvidenceEntry] = []
    base_unc = quantize_ratio(inp.baseline_uncertainty_fraction)

    entries.append(
        AuditEvidenceEntry(
            item_id="demand",
            category="demand",
            label=f"{inp.workload_domain.value} Monthly Demand ({inp.monthly_billable_units} {inp.billing_unit_label})",
            evidence_grade=inp.demand_evidence_grade,
            source_id=None,
            uncertainty_fraction=base_unc,
            verified=EVIDENCE_RANK[inp.demand_evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3],
            notes=(
                f"Successful units/mo: {successful_units} {inp.billing_unit_label}; "
                f"peak streams: {inp.peak_concurrent_streams}; precision: {inp.required_precision.value}."
            ),
        )
    )

    entries.append(
        AuditEvidenceEntry(
            item_id="baseline",
            category="baseline",
            label="Customer Comparable Baseline",
            evidence_grade=inp.customer_baseline.evidence_grade,
            source_id=inp.customer_baseline.source_id,
            uncertainty_fraction=base_unc,
            verified=EVIDENCE_RANK[inp.customer_baseline.evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3],
            notes=(
                "Confirmed customer invoice baseline."
                if inp.customer_baseline.baseline_is_confirmed_invoice
                else "Unconfirmed baseline estimate; invoice verification required."
            ),
        )
    )

    for comp in inp.baseline_cost_components:
        entries.append(
            AuditEvidenceEntry(
                item_id=f"baseline_component:{comp.cost_id}",
                category="baseline_cost_component",
                label=comp.description,
                evidence_grade=comp.evidence_grade,
                source_id=comp.source_id,
                uncertainty_fraction=base_unc,
                verified=EVIDENCE_RANK[comp.evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3],
                notes=f"Category: {comp.category.value}; includes_power={comp.includes_power}.",
            )
        )

    opt_by_id = {opt.option_id: opt for opt in inp.candidate_options}
    for ev in ranked_evals:
        opt = opt_by_id[ev.option_id]
        entries.append(
            AuditEvidenceEntry(
                item_id=f"option:{ev.option_id}",
                category="candidate_option",
                label=ev.option_label,
                evidence_grade=ev.lowest_evidence_grade,
                source_id=opt.source_id,
                uncertainty_fraction=ev.uncertainty_fraction,
                verified=EVIDENCE_RANK[ev.lowest_evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3],
                notes=(
                    f"Architecture: {ev.option_type.value}; "
                    f"status={'FEASIBLE' if ev.feasible else 'INFEASIBLE'}."
                ),
            )
        )

    return entries


def _build_recommendation_limitations(
    *,
    inp: ComputeEconomicsAuditInput,
    lowest_grade: EvidenceGrade,
    feasible_count: int,
) -> list[str]:
    """Construct explicit non-empty governance and methodology limitations."""
    limitations: list[str] = []
    if EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E3]:
        limitations.append(
            f"Relies on unverified / synthetic assumptions (lowest evidence grade {lowest_grade.value} < E3); "
            "all figures are indicative decision-support estimates only."
        )
    limitations.append(
        "Candidate infrastructure pricing, throughput at SLA, and reliability assumptions remain "
        "subject to >= E3 commercial quote and E4 empirical benchmark verification."
    )
    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        limitations.append(
            "Comparable customer baseline is not backed by a confirmed invoice; estimated variance vs baseline is indicative."
        )
    if inp.performance_and_availability_requirements is not None:
        req = inp.performance_and_availability_requirements
        latency_part = (
            f"p95 latency <= {req.max_p95_latency_ms} ms, "
            if req.max_p95_latency_ms is not None
            else ""
        )
        limitations.append(
            f"Target SLA constraints ({latency_part}availability >= {quantize_ratio(req.target_availability_fraction)}, "
            f"residency: {req.data_residency_requirement}) require load-test and legal sign-off prior to migration."
        )
    if feasible_count == 0:
        limitations.append(
            "Zero candidate options passed engineering and availability feasibility screening under current constraints."
        )
    limitations.append(
        "This audit output does NOT constitute a binding commercial quote, guaranteed savings claim, or SLA commitment."
    )
    limitations.append(
        "Founder approval remains PENDING; zero production commitment or CAPEX authorization is granted."
    )
    return limitations


def _render_markdown_brief_l2(
    *,
    audit_id: str,
    client_label: str,
    workload_domain: WorkloadDomain,
    currency: Currency,
    billing_unit_label: str,
    monthly_billable_units: Decimal,
    successful_workload_units_monthly: Decimal,
    peak_concurrent_streams: int,
    required_precision: PrecisionFormat,
    comparable_baseline_monthly: Decimal,
    comparable_baseline_unit_rate: Decimal,
    baseline_cost_per_successful_unit: Decimal,
    baseline_is_confirmed_invoice: bool,
    options_l2: list[AuditOptionEvaluationL2],
    recommended_option_id: str | None,
    recommended_option_label: str | None,
    recommended_option_type: AuditOptionType | None,
    recommended_alternative_total_cost: Decimal | None,
    recommended_cost_per_successful_unit: Decimal | None,
    recommended_savings_or_additional_expenditure: Decimal | None,
    recommended_savings_percentage: Decimal | None,
    recommendation_rationale: str,
    vendor_neutral_external_api_preferred: bool,
    cost_sensitivity: list[AuditSensitivityPoint],
    evidence_register: list[AuditEvidenceEntry],
    recommendation_limitations: list[str],
    governance: ValidationGateStatus,
    audit: AuditRecord,
) -> str:
    """Render a strictly L2 client-safe Markdown audit brief (zero L4 fields)."""
    lines: list[str] = [
        f"# AI Compute Economics Audit Brief — {client_label}",
        "",
        f"- **Audit ID:** `{audit_id}`",
        f"- **Workload Domain:** `{workload_domain.value}`",
        f"- **Disclosure Tier:** `{DisclosureTier.L2_CUSTOMER_AUTHORIZED.value}`",
        f"- **Billing Unit / Monthly Volume:** `{monthly_billable_units}` `{billing_unit_label}` (`{successful_workload_units_monthly}` successful units/mo, {peak_concurrent_streams} peak concurrent streams, `{required_precision.value}`)",
        f"- **Currency:** `{currency.value}`",
        f"- **Engine Provenance:** `tscl_engine v{audit.engine_version}` · SHA-256 `{audit.input_sha256[:16]}`",
        "",
    ]

    if EVIDENCE_RANK[audit.lowest_evidence_grade] < EVIDENCE_RANK[EvidenceGrade.E3]:
        lines.extend(
            [
                f"> **UNVERIFIED / INDICATIVE DISCLAIMER (`{audit.lowest_evidence_grade.value}`):** "
                "This audit brief relies on unverified assumptions or synthetic/public reference inputs "
                f"(lowest evidence grade `{audit.lowest_evidence_grade.value}`; commercial & engineering release requires `>= E3`). "
                "Figures are indicative decision-support estimates only — **NOT** a binding quote, guaranteed savings claim, or SLA commitment.",
                "",
            ]
        )

    rec_cost_str = (
        f"`{recommended_alternative_total_cost} {currency.value}/mo`"
        if recommended_alternative_total_cost is not None
        else "N/A"
    )
    rec_succ_str = (
        f"`{recommended_cost_per_successful_unit} {currency.value}/{billing_unit_label}`"
        if recommended_cost_per_successful_unit is not None
        else "N/A"
    )
    if (
        recommended_savings_or_additional_expenditure is not None
        and recommended_savings_percentage is not None
    ):
        rec_var_str = (
            f"`{recommended_savings_or_additional_expenditure} {currency.value}/mo` "
            f"(`{recommended_savings_percentage}%`)"
        )
    else:
        rec_var_str = "N/A"

    lines.extend(
        [
            "## 1. Executive Recommendation (Vendor-Neutral)",
            "",
            f"- **Recommended Option:** {recommended_option_label or 'None (no feasible architecture)'}"
            + (
                f" (`{recommended_option_id}` · `{recommended_option_type.value}`)"
                if recommended_option_id and recommended_option_type
                else ""
            ),
            f"- **Recommended Alternative Total Cost:** {rec_cost_str}",
            f"- **Cost per Successful Unit:** {rec_succ_str}",
            f"- **Indicative Savings / Additional Expenditure vs Baseline:** {rec_var_str}",
            f"- **External API Preferred (Vendor-Neutral Check):** `{'YES' if vendor_neutral_external_api_preferred else 'NO'}`",
            f"- **Decision Rationale:** {recommendation_rationale}",
            "",
            "## 2. Comparable Baseline Reference",
            "",
            f"- **Comparable Monthly Baseline:** `{comparable_baseline_monthly} {currency.value}/mo`",
            f"- **Comparable Delivered Unit Rate:** `{comparable_baseline_unit_rate} {currency.value}/{billing_unit_label}`",
            f"- **Baseline Cost per Successful Unit:** `{baseline_cost_per_successful_unit} {currency.value}/{billing_unit_label}`",
            f"- **Baseline Invoice Verified:** `{'CONFIRMED_INVOICE' if baseline_is_confirmed_invoice else 'UNCONFIRMED_ESTIMATE'}`",
            "",
            "## 3. Side-by-Side Compute Alternatives",
            "",
            f"| Rank | Option | Type | Feasible | GPUs / Servers | Facility kW | Est. Client Monthly ({currency.value}) | Cost / Successful Unit ({currency.value}/{billing_unit_label}) | Est. Savings vs Baseline | Uncertainty | Evidence |",
            "| :---: | :--- | :--- | :---: | :---: | :---: | ---: | ---: | ---: | :---: | :---: |",
        ]
    )

    for opt in options_l2:
        rank_str = f"#{opt.rank}" if opt.rank is not None else "—"
        feas_str = "PASS" if opt.feasible else "INFEASIBLE"
        hw_str = (
            f"{opt.total_allocated_gpus} GPU / {opt.allocated_servers} srv ({opt.recommended_gpu_sku})"
            if opt.total_allocated_gpus is not None and opt.allocated_servers is not None
            else "Managed API"
        )
        kw_str = f"{opt.facility_load_kw}" if opt.facility_load_kw is not None else "Included / N/A"
        mo_str = f"{opt.client_monthly_cost}" if opt.client_monthly_cost is not None else "—"
        succ_unit_str = (
            f"{opt.cost_per_successful_unit}" if opt.cost_per_successful_unit is not None else "—"
        )
        if (
            opt.estimated_savings_vs_baseline_monthly is not None
            and opt.estimated_savings_vs_baseline_fraction is not None
        ):
            sav_str = f"{opt.estimated_savings_vs_baseline_monthly} ({_format_pct(opt.estimated_savings_vs_baseline_fraction)})"
        else:
            sav_str = "—"
        unc_str = f"±{_format_pct(opt.uncertainty_fraction)}"
        lines.append(
            f"| {rank_str} | {opt.option_label} (`{opt.option_id}`) | `{opt.option_type.value}` | {feas_str} | {hw_str} | {kw_str} | {mo_str} | {succ_unit_str} | {sav_str} | {unc_str} | `{opt.lowest_evidence_grade.value}` |"
        )

    lines.extend(["", "## 4. Engineering Feasibility & Risk Assessment", ""])
    for opt in options_l2:
        lines.append(f"### {opt.option_label} (`{opt.option_id}`)")
        if opt.infeasibility_reasons:
            for reason in opt.infeasibility_reasons:
                lines.append(f"- **Infeasibility:** {reason}")
        if opt.risk_flags:
            for flag in opt.risk_flags:
                lines.append(f"- **Risk / Caveat:** {flag}")
        if not opt.infeasibility_reasons and not opt.risk_flags:
            lines.append("- No additional engineering or operational risk flags recorded.")
        lines.append("")

    lines.extend(["## 5. Cost Sensitivity Analysis", ""])
    if cost_sensitivity:
        lines.extend(
            [
                f"| Shock Scenario | Multiplier | Alternative Total Cost ({currency.value}) | Cost / Successful Unit ({currency.value}/{billing_unit_label}) | Savings / Additional Expenditure ({currency.value}) | Savings % | Favorable vs Baseline |",
                "| :--- | :---: | ---: | ---: | ---: | ---: | :---: |",
            ]
        )
        for pt in cost_sensitivity:
            lines.append(
                f"| {pt.shock_label} | `{pt.cost_multiplier}x` | {pt.alternative_total_cost} | {pt.cost_per_successful_unit} | {pt.savings_or_additional_expenditure} | {pt.savings_percentage}% | `{'YES' if pt.favorable_vs_baseline else 'NO'}` |"
            )
    else:
        lines.append("- Cost sensitivity table omitted (no feasible recommended option).")
    lines.append("")

    lines.extend(
        [
            "## 6. Evidence Register",
            "",
            "| Item | Category | Evidence Grade | Verified (>= E3) | Uncertainty | Source | Notes |",
            "| :--- | :--- | :---: | :---: | :---: | :--- | :--- |",
        ]
    )
    for entry in evidence_register:
        src = f"`{entry.source_id}`" if entry.source_id else "—"
        lines.append(
            f"| {entry.label} (`{entry.item_id}`) | `{entry.category}` | `{entry.evidence_grade.value}` | `{'YES' if entry.verified else 'NO'}` | ±{_format_pct(entry.uncertainty_fraction)} | {src} | {entry.notes} |"
        )
    lines.append("")

    lines.extend(["## 7. Recommendation Limitations", ""])
    for lim in recommendation_limitations:
        lines.append(f"- {lim}")
    lines.append("")

    lines.extend(
        [
            "## 8. Governance & Release Gates",
            "",
            f"- **Mathematical Validation:** `{governance.mathematical_validation.value}`",
            f"- **Engineering Validation:** `{governance.engineering_validation.value}`",
            f"- **Commercial Validation:** `{governance.commercial_validation.value}`",
            f"- **Founder Approval:** `{governance.founder_approval.value}`",
            f"- **Commercial / Production Release Blocked:** `{'YES' if governance.release_blocked else 'NO'}`",
        ]
    )
    if governance.blocking_reasons:
        lines.append("")
        lines.append("**Open Governance Blockers:**")
        for reason in governance.blocking_reasons:
            lines.append(f"- {reason}")

    return "\n".join(lines).strip() + "\n"


def _project_option_l2(ev: AuditOptionEvaluationL4) -> AuditOptionEvaluationL2:
    """Strip all L4 confidential economics from a single evaluated option."""
    offer = ev.customer_offer_l2
    sizing = ev.compute_sizing
    power = ev.power_economics
    return AuditOptionEvaluationL2(
        option_id=ev.option_id,
        option_label=ev.option_label,
        option_type=ev.option_type,
        feasible=ev.feasible,
        infeasibility_reasons=list(ev.infeasibility_reasons),
        rank=ev.rank,
        recommended_gpu_sku=sizing.sku_name if sizing is not None else None,
        total_allocated_gpus=sizing.total_allocated_gpus if sizing is not None else None,
        allocated_servers=sizing.allocated_servers if sizing is not None else None,
        facility_load_kw=power.total_facility_load_kw if power is not None else None,
        client_monthly_cost=offer.proposed_monthly_price if offer is not None else None,
        client_unit_cost=offer.proposed_unit_price if offer is not None else None,
        cost_per_successful_unit=ev.cost_per_successful_unit,
        uncertainty_fraction=ev.uncertainty_fraction,
        estimated_savings_vs_baseline_monthly=(
            offer.estimated_customer_savings_monthly if offer is not None else None
        ),
        estimated_savings_vs_baseline_fraction=(
            offer.estimated_customer_savings_fraction if offer is not None else None
        ),
        risk_flags=list(ev.risk_flags),
        lowest_evidence_grade=ev.lowest_evidence_grade,
    )


def _evaluate_option(
    inp: ComputeEconomicsAuditInput,
    opt: AuditCandidateOption,
    successful_units: Decimal,
) -> tuple[AuditOptionEvaluationL4, list[EvidenceGrade], list[EvidenceGrade], list[str], list[str]]:
    """Evaluate a single candidate option reusing real tscl_engine sub-engines."""
    eng_grades: list[EvidenceGrade] = [inp.demand_evidence_grade]
    com_grades: list[EvidenceGrade] = [
        opt.evidence_grade,
        inp.customer_baseline.evidence_grade,
        *[item.evidence_grade for item in opt.additional_cost_items],
    ]
    source_ids: list[str] = []
    if opt.source_id:
        source_ids.append(opt.source_id)
    for item in opt.additional_cost_items:
        if item.source_id:
            source_ids.append(item.source_id)

    warnings: list[str] = []
    risk_flags: list[str] = list(opt.risk_notes)
    opt_uncertainty = quantize_ratio(opt.uncertainty_fraction)
    perf_req = inp.performance_and_availability_requirements

    if opt.option_type == AuditOptionType.EXTERNAL_API:
        assert opt.api_unit_rate is not None
        api_usage_monthly = quantize_money(inp.monthly_billable_units * opt.api_unit_rate)
        cost_items: list[CostLineItem] = [
            CostLineItem(
                cost_id=f"{opt.option_id}_api_usage",
                category=CostCategory.EXTERNAL_API_FEES,
                description=f"{opt.provider_label} metered API usage",
                monthly_amount=api_usage_monthly,
                includes_power=False,
                evidence_grade=opt.evidence_grade,
                source_id=opt.source_id,
            )
        ]
        if opt.api_fixed_monthly_fee > 0:
            cost_items.append(
                CostLineItem(
                    cost_id=f"{opt.option_id}_api_fixed",
                    category=CostCategory.EXTERNAL_API_FEES,
                    description=f"{opt.provider_label} fixed API platform fee",
                    monthly_amount=quantize_money(opt.api_fixed_monthly_fee),
                    includes_power=False,
                    evidence_grade=opt.evidence_grade,
                    source_id=opt.source_id,
                )
            )
        cost_items.extend(opt.additional_cost_items)

        # Vendor-neutral rule: External API is customer direct spend (0% TSCL managed markup).
        pricing_res = calculate_unit_economics_and_pricing(
            PricingInput(
                scenario_name=f"{inp.audit_id}:{opt.option_id}",
                currency=inp.currency,
                billing_unit_label=inp.billing_unit_label,
                billable_units_monthly=inp.monthly_billable_units,
                cost_items=cost_items,
                target_margin_fraction=Decimal("0"),
                customer_baseline=inp.customer_baseline,
            )
        )
        l2_offer = project_l2_customer_offer(pricing_res)
        warnings.extend(pricing_res.audit.warnings)

        lowest_grade = _min_evidence(eng_grades + com_grades)
        if inp.monthly_billable_units == 0:
            risk_flags.append("Zero modelled monthly demand; per-unit cost reported as 0.0000.")
        elif successful_units == 0:
            risk_flags.append(
                "Zero successful workload units modelled; cost_per_successful_unit reported as 0.0000."
            )
        if (
            perf_req is not None
            and perf_req.max_p95_latency_ms is not None
            and EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E4]
        ):
            risk_flags.append(
                f"Latency target ({perf_req.max_p95_latency_ms} ms p95) requires empirical load-test verification (>= E4)."
            )
        if EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E3]:
            risk_flags.append(
                f"Indicative only: relies on unverified inputs (lowest evidence grade: {lowest_grade.value}; requires >= E3)."
            )
        if not pricing_res.is_customer_savings_positive:
            risk_flags.append(
                "Estimated monthly spend is at or above the supplied comparable customer baseline."
            )

        cost_per_successful = _cost_per_unit(pricing_res.selling_price_monthly, successful_units)

        ev = AuditOptionEvaluationL4(
            option_id=opt.option_id,
            option_label=opt.option_label,
            option_type=opt.option_type,
            provider_label=opt.provider_label,
            feasible=True,
            infeasibility_reasons=[],
            compute_sizing=None,
            rental_economics=None,
            power_economics=None,
            pricing_l4=pricing_res,
            customer_offer_l2=l2_offer,
            internal_delivery_cost_monthly=pricing_res.full_delivery_cost_monthly,
            proposed_client_monthly_cost=pricing_res.selling_price_monthly,
            cost_per_delivered_unit=pricing_res.selling_unit_price,
            cost_per_successful_unit=cost_per_successful,
            uncertainty_fraction=opt_uncertainty,
            estimated_savings_vs_baseline_monthly=pricing_res.customer_savings_monthly,
            estimated_savings_vs_baseline_fraction=pricing_res.customer_savings_fraction,
            risk_flags=risk_flags,
            lowest_evidence_grade=lowest_grade,
        )
        return ev, eng_grades, com_grades, source_ids, warnings

    # --- THIRD_PARTY_GPU_RENTAL or COLOCATION_POD ---
    assert opt.candidate_gpu is not None
    assert opt.streams_per_gpu_at_sla is not None
    assert opt.model_vram_footprint_gb is not None
    assert opt.gpu_hourly_rate is not None
    assert opt.rate_currency is not None

    eng_grades.extend([opt.candidate_gpu.evidence_grade, opt.evidence_grade])
    if opt.candidate_gpu.source_id:
        source_ids.append(opt.candidate_gpu.source_id)

    wl = WorkloadRequirement(
        workload_id=f"{inp.audit_id}:{opt.option_id}",
        workload_name=f"{inp.workload_domain.value} — {opt.option_label}",
        required_precision=inp.required_precision,
        peak_concurrent_streams=inp.peak_concurrent_streams,
        streams_per_gpu_at_sla=opt.streams_per_gpu_at_sla,
        model_vram_footprint_gb=opt.model_vram_footprint_gb,
        kv_cache_gb_per_stream=opt.kv_cache_gb_per_stream,
        vram_safety_headroom_fraction=opt.vram_safety_headroom_fraction,
        target_utilization_cap=opt.target_utilization_cap,
        gpus_per_server=opt.gpus_per_server,
        redundancy_mode=opt.redundancy_mode,
        redundancy_extra_gpus=opt.redundancy_extra_gpus,
        require_mig_profile=opt.require_mig_profile,
        allow_tensor_parallel=opt.allow_tensor_parallel,
        evidence_grade=opt.evidence_grade,
        source_id=opt.source_id,
    )
    sizing = size_gpu_capacity(opt.candidate_gpu, wl)
    warnings.extend(sizing.audit.warnings)

    infeasibility_reasons = list(sizing.infeasibility_reasons)
    sla_infeasible = False
    if perf_req is not None:
        if opt.availability_fraction < perf_req.target_availability_fraction:
            sla_infeasible = True
            sla_msg = (
                f"Availability SLA breach: option availability {quantize_ratio(opt.availability_fraction)} "
                f"is below required target_availability_fraction {quantize_ratio(perf_req.target_availability_fraction)}."
            )
            infeasibility_reasons.append(sla_msg)
            risk_flags.append(sla_msg)
        if (
            perf_req.required_redundancy_mode is not None
            and opt.redundancy_mode != perf_req.required_redundancy_mode
        ):
            risk_flags.append(
                f"Redundancy mode mismatch: option uses {opt.redundancy_mode.value}, "
                f"whereas requirements specify {perf_req.required_redundancy_mode.value}."
            )

    if not sizing.feasible or sla_infeasible:
        lowest_grade = _min_evidence(eng_grades + com_grades)
        if not sizing.feasible:
            risk_flags.append("Physically infeasible under current precision, MIG, or VRAM constraints.")
        if (
            perf_req is not None
            and perf_req.max_p95_latency_ms is not None
            and EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E4]
        ):
            risk_flags.append(
                f"Latency target ({perf_req.max_p95_latency_ms} ms p95) requires empirical load-test verification (>= E4)."
            )
        if EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E3]:
            risk_flags.append(
                f"Indicative only: relies on unverified inputs (lowest evidence grade: {lowest_grade.value}; requires >= E3)."
            )
        ev = AuditOptionEvaluationL4(
            option_id=opt.option_id,
            option_label=opt.option_label,
            option_type=opt.option_type,
            provider_label=opt.provider_label,
            feasible=False,
            infeasibility_reasons=infeasibility_reasons,
            compute_sizing=sizing,
            rental_economics=None,
            power_economics=None,
            pricing_l4=None,
            customer_offer_l2=None,
            internal_delivery_cost_monthly=None,
            proposed_client_monthly_cost=None,
            cost_per_delivered_unit=None,
            cost_per_successful_unit=None,
            uncertainty_fraction=opt_uncertainty,
            estimated_savings_vs_baseline_monthly=None,
            estimated_savings_vs_baseline_fraction=None,
            risk_flags=risk_flags,
            lowest_evidence_grade=lowest_grade,
        )
        return ev, eng_grades, com_grades, source_ids, warnings

    deployment_model = (
        DeploymentModel.THIRD_PARTY_RENTAL
        if opt.option_type == AuditOptionType.THIRD_PARTY_GPU_RENTAL
        else DeploymentModel.COLOCATION_POD
    )
    rental_res = calculate_compute_rental(
        ComputeRentalInput(
            provider_label=opt.provider_label,
            deployment_model=deployment_model,
            allocated_gpus=sizing.total_allocated_gpus,
            hourly_rate_per_gpu=opt.gpu_hourly_rate,
            source_currency=opt.rate_currency,
            target_currency=inp.currency,
            fx_rate_to_target=opt.fx_rate_to_target,
            billed_hours_per_month=opt.billed_hours_per_month,
            availability_fraction=opt.availability_fraction,
            occupancy_fraction=opt.occupancy_fraction,
            committed_discount_fraction=opt.committed_discount_fraction,
            egress_and_storage_monthly=opt.egress_and_storage_monthly,
            platform_fee_monthly=opt.platform_fee_monthly,
            includes_power=opt.rental_includes_power,
            evidence_grade=opt.evidence_grade,
            source_id=opt.source_id,
        ),
        cost_id=f"{opt.option_id}_compute_rental",
    )
    warnings.extend(rental_res.audit.warnings)

    cost_items = [rental_res.cost_line_item]
    power_res: PowerCalculationResult | None = None

    if opt.separate_power_input is not None:
        if opt.rental_includes_power:
            raise ValueError(
                "Duplicate power cost prevented: separate_power_input cannot be supplied when rental_includes_power=True."
            )
        synced_power = opt.separate_power_input.model_copy(
            update={
                "allocated_gpus": sizing.total_allocated_gpus,
                "allocated_servers": sizing.allocated_servers,
                "gpu_tdp_watts": opt.candidate_gpu.tdp_watts,
            }
        )
        power_res = calculate_power_and_electricity(synced_power)
        eng_grades.append(synced_power.evidence_grade)
        com_grades.extend(c.evidence_grade for c in synced_power.tariff_components)
        if synced_power.source_id:
            source_ids.append(synced_power.source_id)
        warnings.extend(power_res.audit.warnings)

        cost_items.append(
            CostLineItem(
                cost_id=f"{opt.option_id}_direct_electricity",
                category=CostCategory.ELECTRICITY_DIRECT,
                description=f"Metered electricity ({synced_power.site_label})",
                monthly_amount=power_res.monthly_electricity_cost,
                includes_power=False,
                evidence_grade=power_res.audit.lowest_evidence_grade,
                source_id=synced_power.source_id,
            )
        )

    cost_items.extend(opt.additional_cost_items)

    pricing_res = calculate_unit_economics_and_pricing(
        PricingInput(
            scenario_name=f"{inp.audit_id}:{opt.option_id}",
            currency=inp.currency,
            billing_unit_label=inp.billing_unit_label,
            billable_units_monthly=inp.monthly_billable_units,
            cost_items=cost_items,
            target_margin_fraction=inp.tscl_target_margin_fraction,
            customer_baseline=inp.customer_baseline,
        )
    )
    l2_offer = project_l2_customer_offer(pricing_res)
    warnings.extend(pricing_res.audit.warnings)

    lowest_grade = _min_evidence(eng_grades + com_grades)
    if inp.monthly_billable_units > 0 and successful_units == 0:
        risk_flags.append(
            "Zero successful workload units modelled; cost_per_successful_unit reported as 0.0000."
        )
    if inp.peak_concurrent_streams > 0 and sizing.achieved_utilization_fraction < Decimal("0.35"):
        util_pct = quantize_money(sizing.achieved_utilization_fraction * Decimal("100"))
        risk_flags.append(
            f"Low GPU utilization ({util_pct}%): dedicated hardware may be underutilized at current concurrency."
        )
    if opt.availability_fraction < Decimal("1") or opt.occupancy_fraction < Decimal("1"):
        risk_flags.append(
            "Uptime availability or occupancy derating applied; effective usable GPU-hours are reduced."
        )
    if power_res is not None and any("Thermal derating active" in w for w in power_res.audit.warnings):
        risk_flags.append("Thermal derating active at modelled ambient temperature (PUE penalty applied).")
    if (
        perf_req is not None
        and perf_req.max_p95_latency_ms is not None
        and EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E4]
    ):
        risk_flags.append(
            f"Latency target ({perf_req.max_p95_latency_ms} ms p95) requires empirical load-test verification (>= E4)."
        )
    if not pricing_res.is_customer_savings_positive:
        risk_flags.append(
            "Proposed client monthly price is at or above the supplied comparable customer baseline."
        )
    if EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E3]:
        risk_flags.append(
            f"Indicative only: relies on unverified inputs (lowest evidence grade: {lowest_grade.value}; requires >= E3)."
        )

    cost_per_successful = _cost_per_unit(pricing_res.selling_price_monthly, successful_units)

    ev = AuditOptionEvaluationL4(
        option_id=opt.option_id,
        option_label=opt.option_label,
        option_type=opt.option_type,
        provider_label=opt.provider_label,
        feasible=True,
        infeasibility_reasons=[],
        compute_sizing=sizing,
        rental_economics=rental_res,
        power_economics=power_res,
        pricing_l4=pricing_res,
        customer_offer_l2=l2_offer,
        internal_delivery_cost_monthly=pricing_res.full_delivery_cost_monthly,
        proposed_client_monthly_cost=pricing_res.selling_price_monthly,
        cost_per_delivered_unit=pricing_res.selling_unit_price,
        cost_per_successful_unit=cost_per_successful,
        uncertainty_fraction=opt_uncertainty,
        estimated_savings_vs_baseline_monthly=pricing_res.customer_savings_monthly,
        estimated_savings_vs_baseline_fraction=pricing_res.customer_savings_fraction,
        risk_flags=risk_flags,
        lowest_evidence_grade=lowest_grade,
    )
    return ev, eng_grades, com_grades, source_ids, warnings


def run_compute_economics_audit(
    inp: ComputeEconomicsAuditInput,
) -> ComputeEconomicsAuditResultL4:
    """Execute the vendor-neutral AI Compute Economics Audit across all candidate options."""
    successful_units = (
        inp.successful_workload_units_monthly
        if inp.successful_workload_units_monthly is not None
        else inp.monthly_billable_units
    )

    evaluations: list[AuditOptionEvaluationL4] = []
    all_eng_grades: list[EvidenceGrade] = [inp.demand_evidence_grade]
    all_com_grades: list[EvidenceGrade] = [
        inp.customer_baseline.evidence_grade,
        *[item.evidence_grade for item in inp.baseline_cost_components],
    ]
    all_source_ids: list[str] = []
    all_warnings: list[str] = []

    if inp.customer_baseline.source_id:
        all_source_ids.append(inp.customer_baseline.source_id)
    for item in inp.baseline_cost_components:
        if item.source_id:
            all_source_ids.append(item.source_id)

    for opt in inp.candidate_options:
        ev, eng_g, com_g, src_ids, warns = _evaluate_option(inp, opt, successful_units)
        evaluations.append(ev)
        all_eng_grades.extend(eng_g)
        all_com_grades.extend(com_g)
        all_source_ids.extend(src_ids)
        all_warnings.extend(warns)

    # Deterministic vendor-neutral ranking:
    # Feasible options sorted by lowest proposed client monthly cost, then unit cost, then option_id.
    feasible_evals = sorted(
        [ev for ev in evaluations if ev.feasible],
        key=lambda ev: (
            ev.proposed_client_monthly_cost if ev.proposed_client_monthly_cost is not None else Decimal("0"),
            ev.cost_per_delivered_unit if ev.cost_per_delivered_unit is not None else Decimal("0"),
            ev.option_id,
        ),
    )
    infeasible_evals = sorted(
        [ev for ev in evaluations if not ev.feasible],
        key=lambda ev: ev.option_id,
    )

    ranked_evals: list[AuditOptionEvaluationL4] = []
    for idx, ev in enumerate(feasible_evals, start=1):
        ranked_evals.append(ev.model_copy(update={"rank": idx}))
    for ev in infeasible_evals:
        ranked_evals.append(ev.model_copy(update={"rank": None}))

    baseline_monthly = quantize_money(inp.customer_baseline.projected_equivalent_monthly)
    if inp.customer_baseline.projected_equivalent_unit_rate is not None:
        baseline_unit_rate = quantize_rate(inp.customer_baseline.projected_equivalent_unit_rate)
    elif inp.monthly_billable_units > 0:
        baseline_unit_rate = quantize_rate(baseline_monthly / inp.monthly_billable_units)
    else:
        baseline_unit_rate = quantize_rate(Decimal("0"))

    baseline_total_cost = baseline_monthly
    baseline_cost_per_successful = _cost_per_unit(baseline_total_cost, successful_units)

    feasible_count = len(feasible_evals)
    extra_blockers: list[str] = []

    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        extra_blockers.append("Comparable customer baseline lacks confirmed customer invoice verification.")

    if feasible_count == 0:
        recommended_id: str | None = None
        recommended_label: str | None = None
        recommended_type: AuditOptionType | None = None
        rec_total_cost: Decimal | None = None
        rec_cost_per_successful: Decimal | None = None
        rec_savings_or_exp: Decimal | None = None
        rec_savings_pct: Decimal | None = None
        ext_api_preferred = False
        rationale = (
            "No evaluated compute option passed engineering feasibility screening under the supplied "
            "precision, VRAM, MIG, availability SLA, and concurrency constraints. Re-specify candidate "
            "GPU classes, enable tensor parallelism where architecturally valid, or include an External API option."
        )
        extra_blockers.append("Zero feasible compute alternatives identified under current workload constraints.")
        math_ok = False
    else:
        winner = ranked_evals[0]
        recommended_id = winner.option_id
        recommended_label = winner.option_label
        recommended_type = winner.option_type
        rec_total_cost = winner.proposed_client_monthly_cost
        rec_cost_per_successful = winner.cost_per_successful_unit
        if rec_total_cost is not None:
            rec_savings_or_exp = quantize_money(baseline_total_cost - rec_total_cost)
            rec_savings_pct = (
                quantize_money((rec_savings_or_exp / baseline_total_cost) * Decimal("100"))
                if baseline_total_cost > 0
                else quantize_money(Decimal("0"))
            )
        else:
            rec_savings_or_exp = None
            rec_savings_pct = None
        ext_api_preferred = winner.option_type == AuditOptionType.EXTERNAL_API
        math_ok = True

        win_mo = winner.proposed_client_monthly_cost
        win_unit = winner.cost_per_delivered_unit
        win_sav = winner.estimated_savings_vs_baseline_monthly
        win_sav_frac = winner.estimated_savings_vs_baseline_fraction

        if ext_api_preferred:
            infeasible_dedicated = [
                ev.option_label
                for ev in infeasible_evals
                if ev.option_type != AuditOptionType.EXTERNAL_API
            ]
            infeas_note = (
                f" Dedicated alternatives ({', '.join(infeasible_dedicated)}) also failed engineering or SLA feasibility checks."
                if infeasible_dedicated
                else ""
            )
            rationale = (
                f"Vendor-neutral recommendation: stay on or use External API ({winner.option_label}). "
                f"At {inp.monthly_billable_units} {inp.billing_unit_label}/mo ({inp.peak_concurrent_streams} peak streams), "
                f"External API delivers the lowest estimated total client cost at {win_mo} {inp.currency.value}/mo "
                f"({win_unit} {inp.currency.value}/{inp.billing_unit_label}).{infeas_note} "
                "Dedicated GPU migration is not economically justified until verified sustained demand increases."
            )
        else:
            sav_pct = _format_pct(win_sav_frac) if win_sav_frac is not None else "0.00%"
            rationale = (
                f"Vendor-neutral recommendation: {winner.option_label} ({winner.option_type.value}) "
                f"passes engineering feasibility screening and yields the lowest estimated total client cost "
                f"at {win_mo} {inp.currency.value}/mo ({win_unit} {inp.currency.value}/{inp.billing_unit_label}), "
                f"an indicative monthly variance of {win_sav} {inp.currency.value}/mo ({sav_pct}) versus the comparable baseline."
            )
            if win_sav is not None and win_sav <= 0:
                extra_blockers.append(
                    "Top-ranked feasible option does not deliver positive savings below the supplied comparable baseline."
                )

    cost_sensitivity = _build_cost_sensitivity(
        recommended_total_cost=rec_total_cost,
        baseline_total_cost=baseline_total_cost,
        successful_units=successful_units,
    )
    evidence_register = _build_evidence_register(
        inp=inp,
        successful_units=successful_units,
        ranked_evals=ranked_evals,
    )
    overall_lowest_grade = _min_evidence(all_eng_grades + all_com_grades)
    recommendation_limitations = _build_recommendation_limitations(
        inp=inp,
        lowest_grade=overall_lowest_grade,
        feasible_count=feasible_count,
    )

    governance = evaluate_governance_gates(
        math_ok=math_ok,
        engineering_evidence_grades=all_eng_grades,
        commercial_evidence_grades=all_com_grades,
        extra_blockers=extra_blockers,
    )
    dedup_warnings = list(dict.fromkeys(all_warnings))
    audit_l4 = build_audit_record(
        module="workflows.compute_audit.run_compute_economics_audit",
        input_payload=inp,
        evidence_grades=all_eng_grades + all_com_grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        source_ids=all_source_ids,
        warnings=dedup_warnings,
    )

    options_l2 = [_project_option_l2(ev) for ev in ranked_evals]
    audit_l2_for_brief = audit_l4.model_copy(
        update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED}
    )
    markdown_brief_l2 = _render_markdown_brief_l2(
        audit_id=inp.audit_id,
        client_label=inp.client_label,
        workload_domain=inp.workload_domain,
        currency=inp.currency,
        billing_unit_label=inp.billing_unit_label,
        monthly_billable_units=inp.monthly_billable_units,
        successful_workload_units_monthly=successful_units,
        peak_concurrent_streams=inp.peak_concurrent_streams,
        required_precision=inp.required_precision,
        comparable_baseline_monthly=baseline_monthly,
        comparable_baseline_unit_rate=baseline_unit_rate,
        baseline_cost_per_successful_unit=baseline_cost_per_successful,
        baseline_is_confirmed_invoice=inp.customer_baseline.baseline_is_confirmed_invoice,
        options_l2=options_l2,
        recommended_option_id=recommended_id,
        recommended_option_label=recommended_label,
        recommended_option_type=recommended_type,
        recommended_alternative_total_cost=rec_total_cost,
        recommended_cost_per_successful_unit=rec_cost_per_successful,
        recommended_savings_or_additional_expenditure=rec_savings_or_exp,
        recommended_savings_percentage=rec_savings_pct,
        recommendation_rationale=rationale,
        vendor_neutral_external_api_preferred=ext_api_preferred,
        cost_sensitivity=cost_sensitivity,
        evidence_register=evidence_register,
        recommendation_limitations=recommendation_limitations,
        governance=governance,
        audit=audit_l2_for_brief,
    )

    return ComputeEconomicsAuditResultL4(
        audit_id=inp.audit_id,
        client_label=inp.client_label,
        workload_domain=inp.workload_domain,
        currency=inp.currency,
        billing_unit_label=inp.billing_unit_label,
        monthly_billable_units=inp.monthly_billable_units,
        successful_workload_units_monthly=successful_units,
        peak_concurrent_streams=inp.peak_concurrent_streams,
        required_precision=inp.required_precision,
        comparable_baseline_monthly=baseline_monthly,
        comparable_baseline_unit_rate=baseline_unit_rate,
        baseline_total_cost=baseline_total_cost,
        baseline_cost_per_successful_unit=baseline_cost_per_successful,
        baseline_is_confirmed_invoice=inp.customer_baseline.baseline_is_confirmed_invoice,
        tscl_target_margin_fraction=quantize_ratio(inp.tscl_target_margin_fraction),
        evaluated_options=ranked_evals,
        feasible_option_count=feasible_count,
        recommended_option_id=recommended_id,
        recommended_option_label=recommended_label,
        recommended_option_type=recommended_type,
        recommended_alternative_total_cost=rec_total_cost,
        recommended_cost_per_successful_unit=rec_cost_per_successful,
        recommended_savings_or_additional_expenditure=rec_savings_or_exp,
        recommended_savings_percentage=rec_savings_pct,
        recommendation_rationale=rationale,
        vendor_neutral_external_api_preferred=ext_api_preferred,
        cost_sensitivity=cost_sensitivity,
        evidence_register=evidence_register,
        recommendation_limitations=recommendation_limitations,
        markdown_brief_l2=markdown_brief_l2,
        production_commitment_authorized=False,
        capex_commitment_authorized=False,
        governance=governance,
        audit=audit_l4,
    )


def project_compute_audit_l2_report(
    result: ComputeEconomicsAuditResultL4,
) -> ComputeEconomicsAuditClientReportL2:
    """Strictly project an L4 Compute Economics Audit into an L2 Client-Safe Report.

    Strips all internal delivery costs, TSCL margins, vendor hourly rates,
    vendor discounts, and provider/cost-line breakdowns.
    """
    l2_audit = result.audit.model_copy(
        update={
            "disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
            # Strip any internal rental/cost-specific warnings while keeping governance caveats.
            "warnings": [
                w
                for w in result.audit.warnings
                if not any(
                    tok in w.lower()
                    for tok in ("margin", "discount", "hourly_rate", "delivery cost", "vendor")
                )
            ],
        }
    )
    return ComputeEconomicsAuditClientReportL2(
        audit_id=result.audit_id,
        client_label=result.client_label,
        workload_domain=result.workload_domain,
        currency=result.currency,
        billing_unit_label=result.billing_unit_label,
        monthly_billable_units=result.monthly_billable_units,
        successful_workload_units_monthly=result.successful_workload_units_monthly,
        peak_concurrent_streams=result.peak_concurrent_streams,
        required_precision=result.required_precision,
        comparable_baseline_monthly=result.comparable_baseline_monthly,
        comparable_baseline_unit_rate=result.comparable_baseline_unit_rate,
        baseline_total_cost=result.baseline_total_cost,
        baseline_cost_per_successful_unit=result.baseline_cost_per_successful_unit,
        baseline_is_confirmed_invoice=result.baseline_is_confirmed_invoice,
        evaluated_options=[_project_option_l2(ev) for ev in result.evaluated_options],
        feasible_option_count=result.feasible_option_count,
        recommended_option_id=result.recommended_option_id,
        recommended_option_label=result.recommended_option_label,
        recommended_option_type=result.recommended_option_type,
        recommended_alternative_total_cost=result.recommended_alternative_total_cost,
        recommended_cost_per_successful_unit=result.recommended_cost_per_successful_unit,
        recommended_savings_or_additional_expenditure=result.recommended_savings_or_additional_expenditure,
        recommended_savings_percentage=result.recommended_savings_percentage,
        recommendation_rationale=result.recommendation_rationale,
        vendor_neutral_external_api_preferred=result.vendor_neutral_external_api_preferred,
        cost_sensitivity=[pt.model_copy() for pt in result.cost_sensitivity],
        evidence_register=[entry.model_copy() for entry in result.evidence_register],
        recommendation_limitations=list(result.recommendation_limitations),
        markdown_brief_l2=result.markdown_brief_l2,
        governance=result.governance,
        audit=l2_audit,
    )
