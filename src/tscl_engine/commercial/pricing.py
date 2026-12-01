"""Commercial unit economics, pricing, duplicate-cost prevention, and L2/L4 disclosure separation."""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field, field_validator, model_validator

from tscl_engine.core import (
    AuditRecord,
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DisclosureTier,
    EvidenceGrade,
    StrictModel,
    ValidationGateStatus,
    build_audit_record,
    evaluate_governance_gates,
    quantize_money,
    quantize_rate,
    quantize_ratio,
    to_decimal,
)


class PricingInput(StrictModel):
    """Variable-driven unit economics & pricing input per TSCL-DPR-20261127."""

    scenario_name: str = Field(min_length=1)
    currency: Currency
    billing_unit_label: str = Field(min_length=1, description="e.g. 'audio_minute', '1M_tokens', 'gpu_hour'.")
    billable_units_monthly: Decimal = Field(ge=0, description="Modelled billable volume per month (>= 0).")
    cost_items: list[CostLineItem] = Field(min_length=1, description="Disaggregated monthly delivery cost items.")
    target_margin_fraction: Decimal = Field(
        ge=0,
        lt=Decimal("1"),
        description="Target gross margin fraction (0 <= margin < 1). Selling price = cost / (1 - margin).",
    )
    customer_baseline: CustomerBaseline

    @field_validator("billable_units_monthly", "target_margin_fraction", mode="before")
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_costs_and_currency(self) -> PricingInput:
        if self.customer_baseline.currency != self.currency:
            raise ValueError(
                f"Currency mismatch: pricing currency {self.currency.value} != "
                f"customer_baseline currency {self.customer_baseline.currency.value}."
            )
        # Duplicate Cost Guard 1: Unique cost_id
        ids = [item.cost_id for item in self.cost_items]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate cost_id detected in cost_items; double-counting is prohibited.")

        # Duplicate Cost Guard 2: Block separate ELECTRICITY_DIRECT when any line already includes power
        has_power_inclusive = any(item.includes_power and item.monthly_amount > 0 for item in self.cost_items)
        has_direct_elec = any(
            item.category == CostCategory.ELECTRICITY_DIRECT and item.monthly_amount > 0
            for item in self.cost_items
        )
        if has_power_inclusive and has_direct_elec:
            raise ValueError(
                "Duplicate power cost detected: cost_items contains both a power-inclusive item "
                "(includes_power=True) and a positive ELECTRICITY_DIRECT item."
            )
        return self


class CustomerOfferProjection(StrictModel):
    """L2 Customer-Authorized output strictly excluding internal delivery cost and margin."""

    scenario_name: str
    disclosure_tier: DisclosureTier = DisclosureTier.L2_CUSTOMER_AUTHORIZED
    currency: Currency
    billing_unit_label: str
    billable_units_monthly: Decimal
    proposed_monthly_price: Decimal
    proposed_unit_price: Decimal
    historic_invoice_monthly: Decimal | None
    historic_invoice_unit_rate: Decimal | None
    comparable_baseline_monthly: Decimal
    comparable_baseline_unit_rate: Decimal
    estimated_customer_savings_monthly: Decimal
    estimated_customer_savings_fraction: Decimal
    baseline_is_confirmed_invoice: bool
    governance: ValidationGateStatus
    audit: AuditRecord


class PricingResult(StrictModel):
    """L4 Confidential Founder pricing & unit-economics output."""

    scenario_name: str
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    currency: Currency
    billing_unit_label: str
    billable_units_monthly: Decimal
    cost_breakdown: list[CostLineItem]
    full_delivery_cost_monthly: Decimal
    unit_delivery_cost: Decimal
    target_margin_fraction: Decimal
    selling_price_monthly: Decimal
    selling_unit_price: Decimal
    gross_margin_monthly: Decimal
    achieved_gross_margin_fraction: Decimal
    historic_invoice_monthly: Decimal | None
    historic_invoice_unit_rate: Decimal | None
    comparable_baseline_monthly: Decimal
    comparable_baseline_unit_rate: Decimal
    customer_savings_monthly: Decimal
    customer_savings_fraction: Decimal
    is_customer_savings_positive: bool
    governance: ValidationGateStatus
    audit: AuditRecord


def calculate_unit_economics_and_pricing(inp: PricingInput) -> PricingResult:
    """Compute exact full delivery cost, selling price, gross margin, and customer savings.

    Formulas (TSCL-DPR-20261127):
        selling_price = full_delivery_cost / (1 - target_margin)
        savings       = (confirmed_equivalent_baseline - selling_price) / confirmed_equivalent_baseline
    """
    raw_delivery_cost = sum((item.monthly_amount for item in inp.cost_items), Decimal("0"))
    full_delivery_cost = quantize_money(raw_delivery_cost)
    unit_delivery_cost = (
        quantize_rate(raw_delivery_cost / inp.billable_units_monthly)
        if inp.billable_units_monthly > 0
        else quantize_rate(Decimal("0"))
    )

    denom = Decimal("1") - inp.target_margin_fraction
    raw_selling_price = raw_delivery_cost / denom
    selling_price = quantize_money(raw_selling_price)
    selling_unit_price = (
        quantize_rate(raw_selling_price / inp.billable_units_monthly)
        if inp.billable_units_monthly > 0
        else quantize_rate(Decimal("0"))
    )

    gross_margin_monthly = quantize_money(selling_price - full_delivery_cost)
    achieved_margin_fraction = (
        quantize_ratio(gross_margin_monthly / selling_price)
        if selling_price > 0
        else Decimal("0")
    )

    baseline_monthly = quantize_money(inp.customer_baseline.projected_equivalent_monthly)
    if inp.customer_baseline.projected_equivalent_unit_rate is not None:
        baseline_unit_rate = quantize_rate(inp.customer_baseline.projected_equivalent_unit_rate)
    elif inp.billable_units_monthly > 0:
        baseline_unit_rate = quantize_rate(baseline_monthly / inp.billable_units_monthly)
    else:
        baseline_unit_rate = quantize_rate(Decimal("0"))

    savings_monthly = quantize_money(baseline_monthly - selling_price)
    savings_fraction = (
        quantize_ratio(savings_monthly / baseline_monthly)
        if baseline_monthly > 0
        else Decimal("0")
    )

    warnings: list[str] = []
    if inp.billable_units_monthly == 0:
        warnings.append(
            "Zero billable demand (billable_units_monthly=0): per-unit delivery cost and selling unit price set to 0.0000."
        )
    if savings_monthly <= 0:
        warnings.append(
            f"Negative or zero customer savings ({savings_monthly} {inp.currency.value}/mo): "
            "selling price is not below comparable baseline."
        )
    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        warnings.append(
            "Customer baseline is NOT backed by confirmed invoices (published/estimated reference only)."
        )

    commercial_grades: list[EvidenceGrade] = [item.evidence_grade for item in inp.cost_items] + [
        inp.customer_baseline.evidence_grade
    ]
    source_ids = [item.source_id for item in inp.cost_items if item.source_id]
    if inp.customer_baseline.source_id:
        source_ids.append(inp.customer_baseline.source_id)

    extra_blockers: list[str] = []
    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        extra_blockers.append("Comparable customer baseline lacks confirmed customer invoice verification.")

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=[],
        commercial_evidence_grades=commercial_grades,
        extra_blockers=extra_blockers,
    )
    audit = build_audit_record(
        module="commercial.pricing.calculate_unit_economics_and_pricing",
        input_payload=inp,
        evidence_grades=commercial_grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        source_ids=source_ids,
        warnings=warnings,
    )

    return PricingResult(
        scenario_name=inp.scenario_name,
        currency=inp.currency,
        billing_unit_label=inp.billing_unit_label,
        billable_units_monthly=inp.billable_units_monthly,
        cost_breakdown=inp.cost_items,
        full_delivery_cost_monthly=full_delivery_cost,
        unit_delivery_cost=unit_delivery_cost,
        target_margin_fraction=quantize_ratio(inp.target_margin_fraction),
        selling_price_monthly=selling_price,
        selling_unit_price=selling_unit_price,
        gross_margin_monthly=gross_margin_monthly,
        achieved_gross_margin_fraction=achieved_margin_fraction,
        historic_invoice_monthly=(
            quantize_money(inp.customer_baseline.historic_invoice_monthly)
            if inp.customer_baseline.historic_invoice_monthly is not None
            else None
        ),
        historic_invoice_unit_rate=(
            quantize_rate(inp.customer_baseline.historic_invoice_unit_rate)
            if inp.customer_baseline.historic_invoice_unit_rate is not None
            else None
        ),
        comparable_baseline_monthly=baseline_monthly,
        comparable_baseline_unit_rate=baseline_unit_rate,
        customer_savings_monthly=savings_monthly,
        customer_savings_fraction=savings_fraction,
        is_customer_savings_positive=savings_monthly > 0,
        governance=governance,
        audit=audit,
    )


def project_l2_customer_offer(result: PricingResult) -> CustomerOfferProjection:
    """Strictly project L4 PricingResult to L2 Customer-Authorized view with zero cost/margin leakage."""
    l2_audit = result.audit.model_copy(update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED})
    return CustomerOfferProjection(
        scenario_name=result.scenario_name,
        currency=result.currency,
        billing_unit_label=result.billing_unit_label,
        billable_units_monthly=result.billable_units_monthly,
        proposed_monthly_price=result.selling_price_monthly,
        proposed_unit_price=result.selling_unit_price,
        historic_invoice_monthly=result.historic_invoice_monthly,
        historic_invoice_unit_rate=result.historic_invoice_unit_rate,
        comparable_baseline_monthly=result.comparable_baseline_monthly,
        comparable_baseline_unit_rate=result.comparable_baseline_unit_rate,
        estimated_customer_savings_monthly=result.customer_savings_monthly,
        estimated_customer_savings_fraction=result.customer_savings_fraction,
        baseline_is_confirmed_invoice="Comparable customer baseline lacks confirmed customer invoice verification."
        not in result.governance.blocking_reasons,
        governance=result.governance,
        audit=l2_audit,
    )
