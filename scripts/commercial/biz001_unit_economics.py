"""TSCL-BIZ-001 Deterministic Commercial Unit Economics & Scenario Engine.

GOVERNANCE & DISCLOSURE NOTICE:
- Confidentiality Tier: L4_CONFIDENTIAL_FOUNDER (internal commercial hypotheses).
- Evidence Grade: E0_HYPOTHESIS_UNVERIFIED — all pricing, volumes, conversion rates,
  and CAC assumptions are planning hypotheses until validated by real customer
  interviews, signed proposals, and paid pilot engagements.
- Monetary Precision: decimal.Decimal with ROUND_HALF_UP (aligned with tscl_engine ASM-002).
- Zero Universal Hardcoding: all service tiers, rates, tax percentages, FX rates,
  and scenarios are caller-supplied dataclasses; defaults represent TSCL-BIZ-001
  Rev00 baseline hypotheses only.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from decimal import Decimal, ROUND_HALF_UP
import json
from typing import Dict, List


D = Decimal


def q2(val: Decimal) -> Decimal:
    return val.quantize(D("0.01"), rounding=ROUND_HALF_UP)


def q4(val: Decimal) -> Decimal:
    return val.quantize(D("0.0001"), rounding=ROUND_HALF_UP)


def q_int(val: Decimal) -> Decimal:
    return val.quantize(D("1"), rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class TaxAndMacroParams:
    fx_inr_per_usd: Decimal = D("93.44")  # ECB ref rate 2026-11-18 (E1 public ref)
    gst_rate: Decimal = D("0.18")         # India GST 18% B2B IT/advisory (SAC 998313/14)
    tds_rate_194j: Decimal = D("0.10")    # India TDS 10% u/s 194J technical/professional
    founder_imputed_rate_inr_hr: Decimal = D("2500")
    specialist_rate_inr_hr: Decimal = D("1500")
    founder_annual_capacity_hrs: Decimal = D("1800")  # 45 wks x 40 hrs
    ar_days: Decimal = D("45")            # Typical Indian enterprise B2B collection cycle


@dataclass(frozen=True)
class ServiceTierSpec:
    tier_code: str
    name: str
    evidence_target: str
    duration_weeks: Decimal
    price_inr_net_gst: Decimal
    founder_hrs: Decimal
    specialist_hrs: Decimal
    cloud_tooling_var_cost_inr: Decimal


@dataclass(frozen=True)
class TierUnitEconomics:
    tier_code: str
    name: str
    price_inr_net_gst: Decimal
    price_usd_ref: Decimal
    gst_18pct_inr: Decimal
    gross_invoice_inr: Decimal
    tds_194j_10pct_inr: Decimal
    net_cash_collected_inr: Decimal
    founder_hrs: Decimal
    specialist_hrs: Decimal
    total_delivery_hrs: Decimal
    specialist_var_cost_inr: Decimal
    cloud_tooling_var_cost_inr: Decimal
    total_cash_var_cost_inr: Decimal
    cash_contribution_inr: Decimal
    cash_contribution_margin_pct: Decimal
    founder_imputed_cost_inr: Decimal
    fully_loaded_cost_inr: Decimal
    fully_loaded_margin_inr: Decimal
    fully_loaded_margin_pct: Decimal
    net_rev_per_founder_hr_inr: Decimal
    cash_contrib_per_founder_hr_inr: Decimal


@dataclass(frozen=True)
class ScenarioSpec:
    scenario_id: str
    label: str
    tiers: List[ServiceTierSpec]
    volumes_by_tier: Dict[str, int]
    new_logos_acquired: int
    direct_cash_cac_per_logo_inr: Decimal
    founder_sales_hrs_per_logo: Decimal
    fixed_cash_overhead_inr: Decimal
    additional_ft_engineer_cost_inr: Decimal  # 0 in Conservative/Base; hire in Upside
    founder_annual_draw_inr: Decimal
    pre_revenue_setup_cash_inr: Decimal       # Incorporation, legal, insurance upfront


@dataclass(frozen=True)
class ScenarioResult:
    scenario_id: str
    label: str
    evidence_grade: str
    disclosure_tier: str
    total_net_revenue_inr: Decimal
    total_net_revenue_usd: Decimal
    total_gst_billed_inr: Decimal
    total_tds_locked_inr: Decimal
    total_cash_var_delivery_cost_inr: Decimal
    total_direct_cash_cac_inr: Decimal
    total_cash_contribution_inr: Decimal
    blended_cash_contrib_margin_pct: Decimal
    total_fixed_cash_opex_inr: Decimal
    cash_ebitda_pre_founder_draw_inr: Decimal
    cash_ebitda_margin_pct: Decimal
    founder_annual_draw_inr: Decimal
    economic_profit_post_founder_draw_inr: Decimal
    economic_profit_margin_pct: Decimal
    founder_delivery_hrs: Decimal
    founder_sales_hrs: Decimal
    founder_total_hrs: Decimal
    founder_capacity_utilization_pct: Decimal
    specialist_total_hrs: Decimal
    breakeven_t2_audits_cash_opex: Decimal
    breakeven_t2_audits_full_founder_draw: Decimal
    cac_payback_t2_audits: Decimal
    working_capital_ar_tieup_inr: Decimal
    peak_cash_exposure_estimate_inr: Decimal
    tier_breakdown: List[Dict[str, str]]


def evaluate_tier(spec: ServiceTierSpec, params: TaxAndMacroParams) -> TierUnitEconomics:
    price = spec.price_inr_net_gst
    price_usd = q2(price / params.fx_inr_per_usd)
    gst = q2(price * params.gst_rate)
    gross_inv = q2(price + gst)
    tds = q2(price * params.tds_rate_194j)  # TDS in India applies on base value excl. GST
    net_cash = q2(gross_inv - tds)

    spec_cost = q2(spec.specialist_hrs * params.specialist_rate_inr_hr)
    cash_var = q2(spec_cost + spec.cloud_tooling_var_cost_inr)
    cash_contrib = q2(price - cash_var)
    cash_margin_pct = q2((cash_contrib / price) * D("100")) if price > 0 else D("0.00")

    founder_cost = q2(spec.founder_hrs * params.founder_imputed_rate_inr_hr)
    full_cost = q2(cash_var + founder_cost)
    full_margin = q2(price - full_cost)
    full_margin_pct = q2((full_margin / price) * D("100")) if price > 0 else D("0.00")

    rev_per_fhr = q2(price / spec.founder_hrs) if spec.founder_hrs > 0 else D("0.00")
    cc_per_fhr = q2(cash_contrib / spec.founder_hrs) if spec.founder_hrs > 0 else D("0.00")

    return TierUnitEconomics(
        tier_code=spec.tier_code,
        name=spec.name,
        price_inr_net_gst=q2(price),
        price_usd_ref=price_usd,
        gst_18pct_inr=gst,
        gross_invoice_inr=gross_inv,
        tds_194j_10pct_inr=tds,
        net_cash_collected_inr=net_cash,
        founder_hrs=spec.founder_hrs,
        specialist_hrs=spec.specialist_hrs,
        total_delivery_hrs=spec.founder_hrs + spec.specialist_hrs,
        specialist_var_cost_inr=spec_cost,
        cloud_tooling_var_cost_inr=q2(spec.cloud_tooling_var_cost_inr),
        total_cash_var_cost_inr=cash_var,
        cash_contribution_inr=cash_contrib,
        cash_contribution_margin_pct=cash_margin_pct,
        founder_imputed_cost_inr=founder_cost,
        fully_loaded_cost_inr=full_cost,
        fully_loaded_margin_inr=full_margin,
        fully_loaded_margin_pct=full_margin_pct,
        net_rev_per_founder_hr_inr=rev_per_fhr,
        cash_contrib_per_founder_hr_inr=cc_per_fhr,
    )


def evaluate_scenario(spec: ScenarioSpec, params: TaxAndMacroParams) -> ScenarioResult:
    tier_map = {t.tier_code: evaluate_tier(t, params) for t in spec.tiers}

    total_rev = D("0")
    total_gst = D("0")
    total_tds = D("0")
    total_var_deliv = D("0")
    founder_deliv_hrs = D("0")
    spec_total_hrs = D("0")
    breakdown = []

    for t in spec.tiers:
        qty = D(str(spec.volumes_by_tier.get(t.tier_code, 0)))
        ue = tier_map[t.tier_code]
        rev = q2(ue.price_inr_net_gst * qty)
        var_c = q2(ue.total_cash_var_cost_inr * qty)
        cc = q2(rev - var_c)
        total_rev += rev
        total_gst += q2(ue.gst_18pct_inr * qty)
        total_tds += q2(ue.tds_194j_10pct_inr * qty)
        total_var_deliv += var_c
        founder_deliv_hrs += ue.founder_hrs * qty
        spec_total_hrs += ue.specialist_hrs * qty
        breakdown.append(
            {
                "tier_code": t.tier_code,
                "name": t.name,
                "volume": str(int(qty)),
                "unit_price_inr": str(ue.price_inr_net_gst),
                "revenue_inr": str(rev),
                "cash_var_cost_inr": str(var_c),
                "cash_contribution_inr": str(cc),
                "cash_margin_pct": str(ue.cash_contribution_margin_pct),
            }
        )

    logos = D(str(spec.new_logos_acquired))
    total_cac = q2(logos * spec.direct_cash_cac_per_logo_inr)
    founder_sales_hrs = logos * spec.founder_sales_hrs_per_logo
    founder_total_hrs = founder_deliv_hrs + founder_sales_hrs
    cap_util_pct = q2((founder_total_hrs / params.founder_annual_capacity_hrs) * D("100"))

    # If a full-time engineer is hired in Upside, specialist contractor hours shift in-house
    # for up to 1,400 billable hrs/yr; we keep variable delivery conservative (no double benefit)
    # OR explicitly net out contractor cost already covered by FT hire. Here we keep variable
    # contractor cost explicit as peak overflow / benchmark cloud cost, and note FT salary in fixed opex.
    total_cash_contrib = q2(total_rev - total_var_deliv - total_cac)
    blended_cc_pct = q2((total_cash_contrib / total_rev) * D("100")) if total_rev > 0 else D("0.00")

    total_fixed = q2(spec.fixed_cash_overhead_inr + spec.additional_ft_engineer_cost_inr)
    cash_ebitda = q2(total_cash_contrib - total_fixed)
    cash_ebitda_pct = q2((cash_ebitda / total_rev) * D("100")) if total_rev > 0 else D("0.00")

    econ_profit = q2(cash_ebitda - spec.founder_annual_draw_inr)
    econ_profit_pct = q2((econ_profit / total_rev) * D("100")) if total_rev > 0 else D("0.00")

    t2_ue = tier_map["T2"]
    t2_net_unit_contrib_after_cac = t2_ue.cash_contribution_inr - spec.direct_cash_cac_per_logo_inr
    be_cash = q2(total_fixed / t2_net_unit_contrib_after_cac) if t2_net_unit_contrib_after_cac > 0 else D("999")
    be_full = (
        q2((total_fixed + spec.founder_annual_draw_inr) / t2_net_unit_contrib_after_cac)
        if t2_net_unit_contrib_after_cac > 0
        else D("999")
    )
    cac_payback = (
        q2(spec.direct_cash_cac_per_logo_inr / t2_ue.cash_contribution_inr)
        if t2_ue.cash_contribution_inr > 0
        else D("999")
    )

    # Working Capital Exposure:
    # 1) Pre-revenue setup cash (incorporation, legal MSA/NDA, insurance, 3 months fixed burn)
    # 2) AR tie-up on gross invoices (45/365 of gross billed)
    # 3) 10% TDS cash lockup (refunded post-ITR filing ~6-12 months later)
    ar_tieup = q2((total_rev + total_gst) * (params.ar_days / D("365")))
    # Peak pre-collection cash outlay: setup + 3 months fixed opex + 2 months variable + 1 logo CAC
    peak_cash_exposure = q2(
        spec.pre_revenue_setup_cash_inr
        + (total_fixed / D("4"))
        + (total_var_deliv / D("6"))
        + spec.direct_cash_cac_per_logo_inr
    )

    return ScenarioResult(
        scenario_id=spec.scenario_id,
        label=spec.label,
        evidence_grade="E0_HYPOTHESIS_UNVERIFIED",
        disclosure_tier="L4_CONFIDENTIAL_FOUNDER",
        total_net_revenue_inr=q2(total_rev),
        total_net_revenue_usd=q2(total_rev / params.fx_inr_per_usd),
        total_gst_billed_inr=q2(total_gst),
        total_tds_locked_inr=q2(total_tds),
        total_cash_var_delivery_cost_inr=q2(total_var_deliv),
        total_direct_cash_cac_inr=total_cac,
        total_cash_contribution_inr=total_cash_contrib,
        blended_cash_contrib_margin_pct=blended_cc_pct,
        total_fixed_cash_opex_inr=total_fixed,
        cash_ebitda_pre_founder_draw_inr=cash_ebitda,
        cash_ebitda_margin_pct=cash_ebitda_pct,
        founder_annual_draw_inr=q2(spec.founder_annual_draw_inr),
        economic_profit_post_founder_draw_inr=econ_profit,
        economic_profit_margin_pct=econ_profit_pct,
        founder_delivery_hrs=founder_deliv_hrs,
        founder_sales_hrs=founder_sales_hrs,
        founder_total_hrs=founder_total_hrs,
        founder_capacity_utilization_pct=cap_util_pct,
        specialist_total_hrs=spec_total_hrs,
        breakeven_t2_audits_cash_opex=be_cash,
        breakeven_t2_audits_full_founder_draw=be_full,
        cac_payback_t2_audits=cac_payback,
        working_capital_ar_tieup_inr=ar_tieup,
        peak_cash_exposure_estimate_inr=peak_cash_exposure,
        tier_breakdown=breakdown,
    )


def build_default_scenarios() -> List[ScenarioSpec]:
    def make_tiers(t1: str, t2: str, t3: str, t4: str) -> List[ServiceTierSpec]:
        return [
            ServiceTierSpec("T1", "Quick Diagnostic Snapshot", "E0-E2", D("1"), D(t1), D("12"), D("6"), D("6000")),
            ServiceTierSpec("T2", "Core AI Compute Economics Audit", "E1-E3", D("3"), D(t2), D("28"), D("24"), D("12000")),
            ServiceTierSpec("T3", "Deep Multi-Workload & Lab-Benchmarked Audit", "E3-E4", D("5"), D(t3), D("50"), D("60"), D("45000")),
            ServiceTierSpec("T4", "Quarterly Compute FinOps Retainer (per Qtr)", "E2-E4", D("12"), D(t4), D("10"), D("10"), D("5000")),
        ]

    # Year-1 Asset-Light Cash Fixed Overhead:
    # Incorporation/Legal/CA/ROC amortized: ₹1,80,000 + Tools/Cloud/Domain: ₹96,000
    # + PI/Cyber Insurance: ₹60,000 + Admin/Buffer: ₹84,000 = ₹4,20,000/yr
    base_fixed = D("420000")
    founder_draw = D("1800000")
    setup_cash = D("175000")  # Pvt Ltd incorporation, GST/LUT, MSA/NDA counsel, insurance deposit

    return [
        ScenarioSpec(
            scenario_id="CONSERVATIVE",
            label="Conservative (Slow Adoption / Price Resistance)",
            tiers=make_tiers("60000", "175000", "450000", "75000"),
            volumes_by_tier={"T1": 3, "T2": 4, "T3": 1, "T4": 2},
            new_logos_acquired=6,
            direct_cash_cac_per_logo_inr=D("35000"),
            founder_sales_hrs_per_logo=D("40"),
            fixed_cash_overhead_inr=base_fixed,
            additional_ft_engineer_cost_inr=D("0"),
            founder_annual_draw_inr=founder_draw,
            pre_revenue_setup_cash_inr=setup_cash,
        ),
        ScenarioSpec(
            scenario_id="BASE",
            label="Base (Focused Execution — Top 3 Segments)",
            tiers=make_tiers("75000", "250000", "600000", "100000"),
            volumes_by_tier={"T1": 4, "T2": 8, "T3": 3, "T4": 8},
            new_logos_acquired=12,
            direct_cash_cac_per_logo_inr=D("25000"),
            founder_sales_hrs_per_logo=D("25"),
            fixed_cash_overhead_inr=base_fixed,
            additional_ft_engineer_cost_inr=D("0"),
            founder_annual_draw_inr=founder_draw,
            pre_revenue_setup_cash_inr=setup_cash,
        ),
        ScenarioSpec(
            scenario_id="UPSIDE",
            label="Upside (Strong PMF + VC/Partner Channel Pull + 1 FT Hire)",
            tiers=make_tiers("100000", "325000", "750000", "150000"),
            volumes_by_tier={"T1": 4, "T2": 12, "T3": 5, "T4": 16},
            new_logos_acquired=18,
            direct_cash_cac_per_logo_inr=D("20000"),
            founder_sales_hrs_per_logo=D("18"),
            fixed_cash_overhead_inr=D("540000"),  # Slight tool/audit/travel scale-up
            additional_ft_engineer_cost_inr=D("1800000"),  # 1 FT Senior AI Infra Eng to relieve capacity
            founder_annual_draw_inr=founder_draw,
            pre_revenue_setup_cash_inr=setup_cash,
        ),
    ]


def main() -> None:
    params = TaxAndMacroParams()
    scenarios = build_default_scenarios()
    base_tiers = [asdict(evaluate_tier(t, params)) for t in scenarios[1].tiers]
    results = [asdict(evaluate_scenario(s, params)) for s in scenarios]
    payload = {
        "programme": "TSCL-BIZ-001",
        "evidence_grade": "E0_HYPOTHESIS_UNVERIFIED",
        "disclosure_tier": "L4_CONFIDENTIAL_FOUNDER",
        "params": {k: str(v) for k, v in asdict(params).items()},
        "base_tier_unit_economics": [{k: str(v) for k, v in t.items()} for t in base_tiers],
        "scenarios": results,
    }
    print(json.dumps(payload, indent=2, default=str))


if __name__ == "__main__":
    main()
