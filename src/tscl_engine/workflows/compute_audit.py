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
    peak_concurrent_streams: int = Field(ge=0, description="Peak simultaneous streams/requests (>= 0).")
    required_precision: PrecisionFormat
    customer_baseline: CustomerBaseline
    tscl_target_margin_fraction: Decimal = Field(
        ge=0,
        lt=Decimal("1"),
        description="TSCL target gross margin fraction applied ONLY to managed dedicated infrastructure options.",
    )
    demand_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    candidate_options: list[AuditCandidateOption] = Field(min_length=1, max_length=8)

    @field_validator("monthly_billable_units", "tscl_target_margin_fraction", mode="before")
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_audit_invariants(self) -> ComputeEconomicsAuditInput:
        if self.customer_baseline.currency != self.currency:
            raise ValueError(
                f"Currency mismatch: audit currency {self.currency.value} != "
                f"customer_baseline currency {self.customer_baseline.currency.value}."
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
    peak_concurrent_streams: int
    required_precision: PrecisionFormat
    comparable_baseline_monthly: Decimal
    comparable_baseline_unit_rate: Decimal
    baseline_is_confirmed_invoice: bool
    evaluated_options: list[AuditOptionEvaluationL2]
    feasible_option_count: int
    recommended_option_id: str | None
    recommended_option_label: str | None
    recommended_option_type: AuditOptionType | None
    recommendation_rationale: str
    vendor_neutral_external_api_preferred: bool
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
    peak_concurrent_streams: int
    required_precision: PrecisionFormat
    comparable_baseline_monthly: Decimal
    comparable_baseline_unit_rate: Decimal
    baseline_is_confirmed_invoice: bool
    tscl_target_margin_fraction: Decimal
    evaluated_options: list[AuditOptionEvaluationL4]
    feasible_option_count: int
    recommended_option_id: str | None
    recommended_option_label: str | None
    recommended_option_type: AuditOptionType | None
    recommendation_rationale: str
    vendor_neutral_external_api_preferred: bool
    markdown_brief_l2: str
    production_commitment_authorized: bool = False
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


def _min_evidence(grades: list[EvidenceGrade]) -> EvidenceGrade:
    if not grades:
        return EvidenceGrade.E0
    return min(grades, key=lambda g: EVIDENCE_RANK[g])


def _format_pct(fraction: Decimal) -> str:
    pct = quantize_money(fraction * Decimal("100"))
    return f"{pct}%"


def _render_markdown_brief_l2(
    *,
    audit_id: str,
    client_label: str,
    workload_domain: WorkloadDomain,
    currency: Currency,
    billing_unit_label: str,
    monthly_billable_units: Decimal,
    peak_concurrent_streams: int,
    required_precision: PrecisionFormat,
    comparable_baseline_monthly: Decimal,
    comparable_baseline_unit_rate: Decimal,
    baseline_is_confirmed_invoice: bool,
    options_l2: list[AuditOptionEvaluationL2],
    recommended_option_id: str | None,
    recommended_option_label: str | None,
    recommended_option_type: AuditOptionType | None,
    recommendation_rationale: str,
    vendor_neutral_external_api_preferred: bool,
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
        f"- **Billing Unit / Monthly Volume:** `{monthly_billable_units}` `{billing_unit_label}` ({peak_concurrent_streams} peak concurrent streams, `{required_precision.value}`)",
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

    lines.extend(
        [
            "## 1. Executive Recommendation (Vendor-Neutral)",
            "",
            f"- **Recommended Option:** {recommended_option_label or 'None (no feasible architecture)'}"
            + (f" (`{recommended_option_id}` · `{recommended_option_type.value}`)" if recommended_option_id and recommended_option_type else ""),
            f"- **External API Preferred (Vendor-Neutral Check):** `{'YES' if vendor_neutral_external_api_preferred else 'NO'}`",
            f"- **Decision Rationale:** {recommendation_rationale}",
            "",
            "## 2. Comparable Baseline Reference",
            "",
            f"- **Comparable Monthly Baseline:** `{comparable_baseline_monthly} {currency.value}/mo`",
            f"- **Comparable Unit Rate:** `{comparable_baseline_unit_rate} {currency.value}/{billing_unit_label}`",
            f"- **Baseline Invoice Verified:** `{'CONFIRMED_INVOICE' if baseline_is_confirmed_invoice else 'UNCONFIRMED_ESTIMATE'}`",
            "",
            "## 3. Side-by-Side Compute Alternatives",
            "",
            f"| Rank | Option | Type | Feasible | GPUs / Servers | Facility kW | Est. Client Monthly ({currency.value}) | Est. Unit Cost ({currency.value}/{billing_unit_label}) | Est. Savings vs Baseline | Evidence |",
            "| :---: | :--- | :--- | :---: | :---: | :---: | ---: | ---: | ---: | :---: |",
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
        unit_str = f"{opt.client_unit_cost}" if opt.client_unit_cost is not None else "—"
        if (
            opt.estimated_savings_vs_baseline_monthly is not None
            and opt.estimated_savings_vs_baseline_fraction is not None
        ):
            sav_str = f"{opt.estimated_savings_vs_baseline_monthly} ({_format_pct(opt.estimated_savings_vs_baseline_fraction)})"
        else:
            sav_str = "—"
        lines.append(
            f"| {rank_str} | {opt.option_label} (`{opt.option_id}`) | `{opt.option_type.value}` | {feas_str} | {hw_str} | {kw_str} | {mo_str} | {unit_str} | {sav_str} | `{opt.lowest_evidence_grade.value}` |"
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

    lines.extend(
        [
            "## 5. Governance & Release Gates",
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
        if EVIDENCE_RANK[lowest_grade] < EVIDENCE_RANK[EvidenceGrade.E3]:
            risk_flags.append(
                f"Indicative only: relies on unverified inputs (lowest evidence grade: {lowest_grade.value}; requires >= E3)."
            )
        if not pricing_res.is_customer_savings_positive:
            risk_flags.append(
                "Estimated monthly spend is at or above the supplied comparable customer baseline."
            )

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

    if not sizing.feasible:
        lowest_grade = _min_evidence(eng_grades + com_grades)
        risk_flags.append("Physically infeasible under current precision, MIG, or VRAM constraints.")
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
            infeasibility_reasons=list(sizing.infeasibility_reasons),
            compute_sizing=sizing,
            rental_economics=None,
            power_economics=None,
            pricing_l4=None,
            customer_offer_l2=None,
            internal_delivery_cost_monthly=None,
            proposed_client_monthly_cost=None,
            cost_per_delivered_unit=None,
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
    if not pricing_res.is_customer_savings_positive:
        risk_flags.append(
            "Proposed client monthly price is at or above the supplied comparable customer baseline."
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
    evaluations: list[AuditOptionEvaluationL4] = []
    all_eng_grades: list[EvidenceGrade] = [inp.demand_evidence_grade]
    all_com_grades: list[EvidenceGrade] = [inp.customer_baseline.evidence_grade]
    all_source_ids: list[str] = []
    all_warnings: list[str] = []

    if inp.customer_baseline.source_id:
        all_source_ids.append(inp.customer_baseline.source_id)

    for opt in inp.candidate_options:
        ev, eng_g, com_g, src_ids, warns = _evaluate_option(inp, opt)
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

    feasible_count = len(feasible_evals)
    extra_blockers: list[str] = []

    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        extra_blockers.append("Comparable customer baseline lacks confirmed customer invoice verification.")

    if feasible_count == 0:
        recommended_id: str | None = None
        recommended_label: str | None = None
        recommended_type: AuditOptionType | None = None
        ext_api_preferred = False
        rationale = (
            "No evaluated compute option passed engineering feasibility screening under the supplied "
            "precision, VRAM, MIG, and concurrency constraints. Re-specify candidate GPU classes, "
            "enable tensor parallelism where architecturally valid, or include an External API option."
        )
        extra_blockers.append("Zero feasible compute alternatives identified under current workload constraints.")
        math_ok = False
    else:
        winner = ranked_evals[0]
        recommended_id = winner.option_id
        recommended_label = winner.option_label
        recommended_type = winner.option_type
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
                f" Dedicated alternatives ({', '.join(infeasible_dedicated)}) also failed physical feasibility checks."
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
        peak_concurrent_streams=inp.peak_concurrent_streams,
        required_precision=inp.required_precision,
        comparable_baseline_monthly=baseline_monthly,
        comparable_baseline_unit_rate=baseline_unit_rate,
        baseline_is_confirmed_invoice=inp.customer_baseline.baseline_is_confirmed_invoice,
        options_l2=options_l2,
        recommended_option_id=recommended_id,
        recommended_option_label=recommended_label,
        recommended_option_type=recommended_type,
        recommendation_rationale=rationale,
        vendor_neutral_external_api_preferred=ext_api_preferred,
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
        peak_concurrent_streams=inp.peak_concurrent_streams,
        required_precision=inp.required_precision,
        comparable_baseline_monthly=baseline_monthly,
        comparable_baseline_unit_rate=baseline_unit_rate,
        baseline_is_confirmed_invoice=inp.customer_baseline.baseline_is_confirmed_invoice,
        tscl_target_margin_fraction=quantize_ratio(inp.tscl_target_margin_fraction),
        evaluated_options=ranked_evals,
        feasible_option_count=feasible_count,
        recommended_option_id=recommended_id,
        recommended_option_label=recommended_label,
        recommended_option_type=recommended_type,
        recommendation_rationale=rationale,
        vendor_neutral_external_api_preferred=ext_api_preferred,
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
        peak_concurrent_streams=result.peak_concurrent_streams,
        required_precision=result.required_precision,
        comparable_baseline_monthly=result.comparable_baseline_monthly,
        comparable_baseline_unit_rate=result.comparable_baseline_unit_rate,
        baseline_is_confirmed_invoice=result.baseline_is_confirmed_invoice,
        evaluated_options=[_project_option_l2(ev) for ev in result.evaluated_options],
        feasible_option_count=result.feasible_option_count,
        recommended_option_id=result.recommended_option_id,
        recommended_option_label=result.recommended_option_label,
        recommended_option_type=result.recommended_option_type,
        recommendation_rationale=result.recommendation_rationale,
        vendor_neutral_external_api_preferred=result.vendor_neutral_external_api_preferred,
        markdown_brief_l2=result.markdown_brief_l2,
        governance=result.governance,
        audit=l2_audit,
    )
