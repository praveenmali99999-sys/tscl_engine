"""Deterministic verification tests for TSCL-BIZ-001 unit economics model."""

from decimal import Decimal
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "commercial"))

from biz001_unit_economics import (  # noqa: E402
    TaxAndMacroParams,
    build_default_scenarios,
    evaluate_scenario,
    evaluate_tier,
)


def test_base_t2_unit_economics_exact() -> None:
    params = TaxAndMacroParams()
    base = build_default_scenarios()[1]
    t2 = evaluate_tier(base.tiers[1], params)

    assert t2.price_inr_net_gst == Decimal("250000.00")
    assert t2.gst_18pct_inr == Decimal("45000.00")
    assert t2.gross_invoice_inr == Decimal("295000.00")
    assert t2.tds_194j_10pct_inr == Decimal("25000.00")
    assert t2.net_cash_collected_inr == Decimal("270000.00")
    assert t2.specialist_var_cost_inr == Decimal("36000.00")
    assert t2.cloud_tooling_var_cost_inr == Decimal("12000.00")
    assert t2.total_cash_var_cost_inr == Decimal("48000.00")
    assert t2.cash_contribution_inr == Decimal("202000.00")
    assert t2.cash_contribution_margin_pct == Decimal("80.80")
    assert t2.fully_loaded_cost_inr == Decimal("118000.00")
    assert t2.fully_loaded_margin_pct == Decimal("52.80")


def test_three_scenarios_monotonic_and_honest() -> None:
    params = TaxAndMacroParams()
    results = [evaluate_scenario(s, params) for s in build_default_scenarios()]
    cons, base, upside = results

    # Revenue strictly monotonic
    assert cons.total_net_revenue_inr < base.total_net_revenue_inr < upside.total_net_revenue_inr

    # Honest viability checks:
    # Conservative covers cash fixed overhead, but NOT full ₹18L Founder draw!
    assert cons.cash_ebitda_pre_founder_draw_inr > Decimal("0")
    assert cons.economic_profit_post_founder_draw_inr < Decimal("0")

    # Base is economically profitable after ₹18L Founder draw and within Founder capacity
    assert base.economic_profit_post_founder_draw_inr > Decimal("0")
    assert base.founder_capacity_utilization_pct < Decimal("100")

    # Upside shows realistic capacity pressure (~60-75% Founder util even with FT hire)
    assert upside.economic_profit_post_founder_draw_inr > base.economic_profit_post_founder_draw_inr
    assert upside.total_fixed_cash_opex_inr > base.total_fixed_cash_opex_inr
    assert all(r.evidence_grade == "E0_HYPOTHESIS_UNVERIFIED" for r in results)
