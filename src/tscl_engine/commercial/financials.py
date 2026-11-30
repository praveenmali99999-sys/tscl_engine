"""Revenue, CAPEX, OPEX, debt service (EMI/DSCR), payback, NPV, and IRR financial feasibility engine."""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field, field_validator, model_validator

from tscl_engine.core import (
    AuditRecord,
    Currency,
    DisclosureTier,
    EvidenceGrade,
    StrictModel,
    ValidationGateStatus,
    build_audit_record,
    evaluate_governance_gates,
    quantize_money,
    quantize_ratio,
    to_decimal,
)


class FinancialFeasibilityInput(StrictModel):
    """Variable-driven financial appraisal input supporting both zero-CAPEX pilots and CAPEX projects."""

    project_label: str = Field(min_length=1)
    currency: Currency
    total_capex: Decimal = Field(ge=0, description="Total initial capital expenditure (0 for asset-light pilot).")
    equity_fraction: Decimal = Field(
        gt=0,
        le=Decimal("1"),
        default=Decimal("1.0"),
        description="Promoter equity share of CAPEX (0 < equity_fraction <= 1).",
    )
    debt_annual_interest_rate: Decimal = Field(
        ge=0, le=Decimal("1"), default=Decimal("0"), description="Annual nominal debt interest rate."
    )
    debt_tenor_months: int = Field(ge=0, default=0, description="Debt amortization tenor in months.")
    monthly_revenue: Decimal = Field(ge=0)
    monthly_opex: Decimal = Field(ge=0)
    tax_rate_fraction: Decimal = Field(ge=0, lt=Decimal("1"), default=Decimal("0"))
    project_horizon_months: int = Field(ge=1, le=240, description="Appraisal horizon in months.")
    discount_rate_annual: Decimal = Field(
        ge=0, le=Decimal("1"), description="Annual discount rate for NPV appraisal."
    )
    salvage_value_end: Decimal = Field(ge=0, default=Decimal("0"))
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator(
        "total_capex",
        "equity_fraction",
        "debt_annual_interest_rate",
        "monthly_revenue",
        "monthly_opex",
        "tax_rate_fraction",
        "discount_rate_annual",
        "salvage_value_end",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_debt_terms(self) -> FinancialFeasibilityInput:
        debt = self.total_capex * (Decimal("1") - self.equity_fraction)
        if debt > 0 and self.debt_tenor_months <= 0:
            raise ValueError("debt_tenor_months must be > 0 when debt principal > 0.")
        return self


class FinancialFeasibilityResult(StrictModel):
    """Deterministic L4 financial appraisal result."""

    project_label: str
    currency: Currency
    total_capex: Decimal
    promoter_equity: Decimal
    debt_principal: Decimal
    monthly_revenue: Decimal
    monthly_opex: Decimal
    monthly_ebitda: Decimal
    ebitda_margin_fraction: Decimal
    monthly_debt_service_emi: Decimal
    monthly_free_cash_after_debt: Decimal
    dscr: Decimal | None
    simple_payback_months: Decimal | None
    unlevered_npv: Decimal
    levered_npv: Decimal
    unlevered_irr_annual: Decimal | None
    levered_irr_annual: Decimal | None
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


def _monthly_emi(principal: Decimal, annual_rate: Decimal, tenor_months: int) -> Decimal:
    """Compute exact standard amortizing monthly EMI."""
    if principal <= 0 or tenor_months <= 0:
        return Decimal("0")
    if annual_rate == 0:
        return principal / Decimal(tenor_months)
    r = annual_rate / Decimal("12")
    factor = (Decimal("1") + r) ** tenor_months
    return principal * r * factor / (factor - Decimal("1"))


def _npv(cashflows: list[Decimal], monthly_rate: Decimal) -> Decimal:
    """Compute Net Present Value for monthly cash flow stream starting at t=0."""
    total = Decimal("0")
    one_plus_r = Decimal("1") + monthly_rate
    discount = Decimal("1")
    for cf in cashflows:
        total += cf / discount
        discount *= one_plus_r
    return total


def _solve_monthly_irr(cashflows: list[Decimal]) -> Decimal | None:
    """Deterministic bisection IRR solver returning annualized IRR or None if undefined."""
    has_neg = any(cf < 0 for cf in cashflows)
    has_pos = any(cf > 0 for cf in cashflows)
    if not (has_neg and has_pos):
        return None

    low = Decimal("-0.95")
    high = Decimal("2.00")
    f_low = _npv(cashflows, low)
    f_high = _npv(cashflows, high)
    if f_low * f_high > 0:
        return None

    for _ in range(100):
        mid = (low + high) / Decimal("2")
        f_mid = _npv(cashflows, mid)
        if abs(f_mid) < Decimal("1e-9"):
            low = high = mid
            break
        if f_low * f_mid <= 0:
            high = mid
            f_high = f_mid
        else:
            low = mid
            f_low = f_mid

    monthly_irr = (low + high) / Decimal("2")
    # Annualized effective IRR: (1 + r_m)^12 - 1
    annual_irr = ((Decimal("1") + monthly_irr) ** 12) - Decimal("1")
    return quantize_ratio(annual_irr)


def calculate_financial_feasibility(inp: FinancialFeasibilityInput) -> FinancialFeasibilityResult:
    """Evaluate EBITDA, EMI, DSCR, payback, NPV, and IRR with exact Decimal math."""
    promoter_equity = quantize_money(inp.total_capex * inp.equity_fraction)
    debt_principal = quantize_money(inp.total_capex - promoter_equity)

    monthly_ebitda = quantize_money(inp.monthly_revenue - inp.monthly_opex)
    ebitda_margin = (
        quantize_ratio(monthly_ebitda / inp.monthly_revenue)
        if inp.monthly_revenue > 0
        else Decimal("0")
    )

    raw_emi = _monthly_emi(debt_principal, inp.debt_annual_interest_rate, inp.debt_tenor_months)
    monthly_emi = quantize_money(raw_emi)
    monthly_free_cash = quantize_money(monthly_ebitda - monthly_emi)

    dscr = quantize_ratio(monthly_ebitda / monthly_emi) if monthly_emi > 0 else None
    simple_payback = (
        quantize_ratio(inp.total_capex / monthly_ebitda)
        if inp.total_capex > 0 and monthly_ebitda > 0
        else None
    )

    # Monthly effective discount rate: (1 + r_annual)^(1/12) - 1 computed via high-precision power
    monthly_disc = Decimal(str((1.0 + float(inp.discount_rate_annual)) ** (1.0 / 12.0) - 1.0))

    # Build monthly cashflows (t=0..horizon)
    after_tax_ebitda = monthly_ebitda * (Decimal("1") - inp.tax_rate_fraction) if monthly_ebitda > 0 else monthly_ebitda
    unlevered_cfs: list[Decimal] = [-inp.total_capex]
    levered_cfs: list[Decimal] = [-promoter_equity]

    for month in range(1, inp.project_horizon_months + 1):
        terminal = inp.salvage_value_end if month == inp.project_horizon_months else Decimal("0")
        unlevered_cfs.append(after_tax_ebitda + terminal)
        debt_outflow = raw_emi if month <= inp.debt_tenor_months else Decimal("0")
        levered_cfs.append(after_tax_ebitda - debt_outflow + terminal)

    unlevered_npv = quantize_money(_npv(unlevered_cfs, monthly_disc))
    levered_npv = quantize_money(_npv(levered_cfs, monthly_disc))
    unlevered_irr = _solve_monthly_irr(unlevered_cfs)
    levered_irr = _solve_monthly_irr(levered_cfs)

    extra_blockers: list[str] = []
    if inp.total_capex > 0:
        extra_blockers.append(
            "Model includes CAPEX; physical data-centre or hardware CAPEX cannot be committed from synthetic scenarios."
        )

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=[],
        commercial_evidence_grades=[inp.evidence_grade],
        extra_blockers=extra_blockers,
    )
    audit = build_audit_record(
        module="commercial.financials.calculate_financial_feasibility",
        input_payload=inp,
        evidence_grades=[inp.evidence_grade],
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        source_ids=[inp.source_id] if inp.source_id else [],
    )

    return FinancialFeasibilityResult(
        project_label=inp.project_label,
        currency=inp.currency,
        total_capex=quantize_money(inp.total_capex),
        promoter_equity=promoter_equity,
        debt_principal=debt_principal,
        monthly_revenue=quantize_money(inp.monthly_revenue),
        monthly_opex=quantize_money(inp.monthly_opex),
        monthly_ebitda=monthly_ebitda,
        ebitda_margin_fraction=ebitda_margin,
        monthly_debt_service_emi=monthly_emi,
        monthly_free_cash_after_debt=monthly_free_cash,
        dscr=dscr,
        simple_payback_months=simple_payback,
        unlevered_npv=unlevered_npv,
        levered_npv=levered_npv,
        unlevered_irr_annual=unlevered_irr,
        levered_irr_annual=levered_irr,
        capex_commitment_authorized=False,
        governance=governance,
        audit=audit,
    )
