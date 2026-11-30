"""Revenue, CAPEX, OPEX, debt service (EMI/DSCR), payback, NPV, and IRR financial feasibility engine."""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field, field_validator, model_validator

from tscl_engine.core import (
    AuditRecord,
    Currency,
    DAYS_PER_STANDARD_MONTH,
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
    monthly_direct_cogs: Decimal | None = Field(
        default=None,
        ge=0,
        description="Direct monthly COGS subset of monthly_opex (defaults to monthly_opex when omitted).",
    )
    ar_collection_days: int = Field(
        default=0,
        ge=0,
        le=365,
        description="Accounts receivable collection lag in days (DSO; 0 = immediate cash collection).",
    )
    ap_payment_days: int = Field(
        default=0,
        ge=0,
        le=365,
        description="Accounts payable settlement lag in days (DPO; 0 = immediate cash payment).",
    )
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
        "monthly_direct_cogs",
        "tax_rate_fraction",
        "discount_rate_annual",
        "salvage_value_end",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_debt_terms(self) -> FinancialFeasibilityInput:
        debt = self.total_capex * (Decimal("1") - self.equity_fraction)
        if debt > 0 and self.debt_tenor_months <= 0:
            raise ValueError("debt_tenor_months must be > 0 when debt principal > 0.")
        if self.monthly_direct_cogs is not None and self.monthly_direct_cogs > self.monthly_opex:
            raise ValueError(
                f"monthly_direct_cogs ({self.monthly_direct_cogs}) cannot exceed "
                f"monthly_opex ({self.monthly_opex})."
            )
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
    monthly_direct_cogs: Decimal
    monthly_indirect_opex: Decimal
    monthly_gross_profit: Decimal
    gross_margin_fraction: Decimal
    monthly_operating_profit: Decimal
    operating_margin_fraction: Decimal
    monthly_ebitda: Decimal
    ebitda_margin_fraction: Decimal
    steady_state_ar_balance: Decimal
    steady_state_ap_balance: Decimal
    monthly_working_capital_requirement: Decimal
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


def _monthly_cash_with_lag(monthly_amount: Decimal, month: int, lag_days: int) -> Decimal:
    """Compute cash receipt/disbursement in 1-indexed `month` under a `lag_days` accrual lag (30-day month)."""
    if lag_days == 0:
        return monthly_amount
    full_months = lag_days // 30
    frac_month = Decimal(lag_days % 30) / DAYS_PER_STANDARD_MONTH
    cash = Decimal("0")
    if month - full_months >= 1:
        cash += monthly_amount * (Decimal("1") - frac_month)
    if month - full_months - 1 >= 1:
        cash += monthly_amount * frac_month
    return cash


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
    """Evaluate Gross/Operating Margin, EBITDA, Working Capital, EMI, DSCR, payback, NPV, and IRR with exact Decimal math."""
    promoter_equity = quantize_money(inp.total_capex * inp.equity_fraction)
    debt_principal = quantize_money(inp.total_capex - promoter_equity)

    raw_direct_cogs = inp.monthly_direct_cogs if inp.monthly_direct_cogs is not None else inp.monthly_opex
    raw_indirect_opex = inp.monthly_opex - raw_direct_cogs
    monthly_direct_cogs = quantize_money(raw_direct_cogs)
    monthly_indirect_opex = quantize_money(raw_indirect_opex)

    monthly_gross_profit = quantize_money(inp.monthly_revenue - raw_direct_cogs)
    gross_margin_fraction = (
        quantize_ratio(monthly_gross_profit / inp.monthly_revenue)
        if inp.monthly_revenue > 0
        else Decimal("0")
    )

    monthly_ebitda = quantize_money(inp.monthly_revenue - inp.monthly_opex)
    monthly_operating_profit = monthly_ebitda
    ebitda_margin = (
        quantize_ratio(monthly_ebitda / inp.monthly_revenue)
        if inp.monthly_revenue > 0
        else Decimal("0")
    )
    operating_margin_fraction = ebitda_margin

    steady_state_ar_balance = quantize_money(
        inp.monthly_revenue * Decimal(inp.ar_collection_days) / DAYS_PER_STANDARD_MONTH
    )
    steady_state_ap_balance = quantize_money(
        inp.monthly_opex * Decimal(inp.ap_payment_days) / DAYS_PER_STANDARD_MONTH
    )
    monthly_working_capital_requirement = quantize_money(
        steady_state_ar_balance - steady_state_ap_balance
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

    # Exact Decimal monthly effective discount rate: exp(ln(1 + r_annual) / 12) - 1
    if inp.discount_rate_annual > 0:
        monthly_disc = (
            ((Decimal("1") + inp.discount_rate_annual).ln() / Decimal("12")).exp()
            - Decimal("1")
        )
    else:
        monthly_disc = Decimal("0")

    # Build monthly cashflows (t=0..horizon)
    after_tax_ebitda = (
        monthly_ebitda * (Decimal("1") - inp.tax_rate_fraction)
        if monthly_ebitda > 0
        else monthly_ebitda
    )
    monthly_tax = (
        monthly_ebitda * inp.tax_rate_fraction
        if monthly_ebitda > 0
        else Decimal("0")
    )
    use_wc_lag = inp.ar_collection_days > 0 or inp.ap_payment_days > 0

    unlevered_cfs: list[Decimal] = [-inp.total_capex]
    levered_cfs: list[Decimal] = [-promoter_equity]

    for month in range(1, inp.project_horizon_months + 1):
        terminal = inp.salvage_value_end if month == inp.project_horizon_months else Decimal("0")
        if use_wc_lag:
            cash_rev = _monthly_cash_with_lag(inp.monthly_revenue, month, inp.ar_collection_days)
            cash_opex = _monthly_cash_with_lag(inp.monthly_opex, month, inp.ap_payment_days)
            operating_cf = cash_rev - cash_opex - monthly_tax
        else:
            operating_cf = after_tax_ebitda
        unlevered_cfs.append(operating_cf + terminal)
        debt_outflow = raw_emi if month <= inp.debt_tenor_months else Decimal("0")
        levered_cfs.append(operating_cf - debt_outflow + terminal)

    unlevered_npv = quantize_money(_npv(unlevered_cfs, monthly_disc))
    levered_npv = quantize_money(_npv(levered_cfs, monthly_disc))
    unlevered_irr = _solve_monthly_irr(unlevered_cfs)
    levered_irr = _solve_monthly_irr(levered_cfs)

    warnings: list[str] = []
    if monthly_working_capital_requirement > 0:
        warnings.append(
            f"Working capital funding requirement: AR ({inp.ar_collection_days}d) exceeds AP "
            f"({inp.ap_payment_days}d) by {monthly_working_capital_requirement} {inp.currency.value}."
        )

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
        warnings=warnings,
    )

    return FinancialFeasibilityResult(
        project_label=inp.project_label,
        currency=inp.currency,
        total_capex=quantize_money(inp.total_capex),
        promoter_equity=promoter_equity,
        debt_principal=debt_principal,
        monthly_revenue=quantize_money(inp.monthly_revenue),
        monthly_opex=quantize_money(inp.monthly_opex),
        monthly_direct_cogs=monthly_direct_cogs,
        monthly_indirect_opex=monthly_indirect_opex,
        monthly_gross_profit=monthly_gross_profit,
        gross_margin_fraction=gross_margin_fraction,
        monthly_operating_profit=monthly_operating_profit,
        operating_margin_fraction=operating_margin_fraction,
        monthly_ebitda=monthly_ebitda,
        ebitda_margin_fraction=ebitda_margin,
        steady_state_ar_balance=steady_state_ar_balance,
        steady_state_ap_balance=steady_state_ap_balance,
        monthly_working_capital_requirement=monthly_working_capital_requirement,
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
