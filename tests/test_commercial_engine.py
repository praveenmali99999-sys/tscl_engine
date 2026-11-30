"""Unit tests for tscl_engine.commercial module (rental, pricing, financials, scenarios)."""

from decimal import Decimal
import pytest
from pydantic import ValidationError

from tscl_engine.commercial import (
    ComputeRentalInput,
    FinancialFeasibilityInput,
    PricingInput,
    calculate_compute_rental,
    calculate_financial_feasibility,
    calculate_unit_economics_and_pricing,
    compare_scenarios,
    project_l2_customer_offer,
    run_cost_margin_sensitivity,
)
from tscl_engine.core import (
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DeploymentModel,
    DisclosureTier,
    EvidenceGrade,
)


def test_compute_rental_fx_conversion_and_discount() -> None:
    inp = ComputeRentalInput(
        provider_label="Synthetic-Cloud-A",
        deployment_model=DeploymentModel.THIRD_PARTY_RENTAL,
        allocated_gpus=4,
        hourly_rate_per_gpu=Decimal("1.25"),
        source_currency=Currency.USD,
        target_currency=Currency.INR,
        fx_rate_to_target=Decimal("84.0"),
        billed_hours_per_month=Decimal("730"),
        committed_discount_fraction=Decimal("0.20"),  # net = 1.00 USD = 84 INR/hr
        egress_and_storage_monthly=Decimal("10000"),
        platform_fee_monthly=Decimal("5000"),
        includes_power=True,
        evidence_grade=EvidenceGrade.E0,
    )
    res = calculate_compute_rental(inp)
    # 4 * 730 = 2920 GPU-hrs * 84 INR = 245,280 + 10,000 + 5,000 = 260,280
    assert res.gpu_rental_monthly_target == Decimal("245280.00")
    assert res.total_monthly_rental_cost == Decimal("260280.00")
    assert res.cost_line_item.includes_power is True


def test_pricing_formula_exact_and_l2_hides_internal_costs() -> None:
    inp = PricingInput(
        scenario_name="VoiceAI-Pilot-E0",
        currency=Currency.INR,
        billing_unit_label="audio_minute",
        billable_units_monthly=Decimal("500000"),
        cost_items=[
            CostLineItem(
                cost_id="gpu_rent",
                category=CostCategory.GPU_RENTAL_ALL_IN,
                description="Rented GPUs",
                monthly_amount=Decimal("450000"),
                includes_power=True,
            ),
            CostLineItem(
                cost_id="ops",
                category=CostCategory.OPERATIONS_SUPPORT,
                description="Ops & telecom",
                monthly_amount=Decimal("150000"),
                includes_power=False,
            ),
        ],
        target_margin_fraction=Decimal("0.25"),  # 600,000 / 0.75 = 800,000
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            historic_invoice_monthly=Decimal("1000000"),
            historic_invoice_unit_rate=Decimal("2.00"),
            projected_equivalent_monthly=Decimal("1000000"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
    )
    res = calculate_unit_economics_and_pricing(inp)
    assert res.full_delivery_cost_monthly == Decimal("600000.00")
    assert res.selling_price_monthly == Decimal("800000.00")
    assert res.selling_unit_price == Decimal("1.6000")
    assert res.gross_margin_monthly == Decimal("200000.00")
    assert res.achieved_gross_margin_fraction == Decimal("0.250000")
    assert res.customer_savings_monthly == Decimal("200000.00")
    assert res.customer_savings_fraction == Decimal("0.200000")

    l2 = project_l2_customer_offer(res)
    assert l2.disclosure_tier == DisclosureTier.L2_CUSTOMER_AUTHORIZED
    dumped = l2.model_dump()
    assert "full_delivery_cost_monthly" not in dumped
    assert "gross_margin_monthly" not in dumped
    assert "cost_breakdown" not in dumped
    assert l2.proposed_monthly_price == Decimal("800000.00")


def test_duplicate_power_cost_is_blocked() -> None:
    with pytest.raises(ValidationError, match="Duplicate power cost detected"):
        PricingInput(
            scenario_name="Double-Count-Power",
            currency=Currency.INR,
            billing_unit_label="audio_minute",
            billable_units_monthly=Decimal("100000"),
            cost_items=[
                CostLineItem(
                    cost_id="cloud_gpu",
                    category=CostCategory.GPU_RENTAL_ALL_IN,
                    description="All-inclusive cloud GPU",
                    monthly_amount=Decimal("200000"),
                    includes_power=True,
                ),
                CostLineItem(
                    cost_id="elec",
                    category=CostCategory.ELECTRICITY_DIRECT,
                    description="Separate electricity bill",
                    monthly_amount=Decimal("25000"),
                    includes_power=False,
                ),
            ],
            target_margin_fraction=Decimal("0.25"),
            customer_baseline=CustomerBaseline(
                currency=Currency.INR,
                projected_equivalent_monthly=Decimal("400000"),
            ),
        )


def test_financial_feasibility_zero_capex_and_levered_capex() -> None:
    # Asset-light pilot (CAPEX = 0)
    pilot = calculate_financial_feasibility(
        FinancialFeasibilityInput(
            project_label="Asset-Light-Pilot",
            currency=Currency.INR,
            total_capex=Decimal("0"),
            equity_fraction=Decimal("1.0"),
            monthly_revenue=Decimal("800000"),
            monthly_opex=Decimal("600000"),
            project_horizon_months=12,
            discount_rate_annual=Decimal("0.12"),
        )
    )
    assert pilot.monthly_ebitda == Decimal("200000.00")
    assert pilot.dscr is None
    assert pilot.simple_payback_months is None
    assert pilot.unlevered_irr_annual is None
    assert pilot.capex_commitment_authorized is False

    # Levered scenario check
    levered = calculate_financial_feasibility(
        FinancialFeasibilityInput(
            project_label="Synthetic-Levered-Check",
            currency=Currency.INR,
            total_capex=Decimal("10000000"),
            equity_fraction=Decimal("0.30"),
            debt_annual_interest_rate=Decimal("0.10"),
            debt_tenor_months=36,
            monthly_revenue=Decimal("2000000"),
            monthly_opex=Decimal("1000000"),
            project_horizon_months=60,
            discount_rate_annual=Decimal("0.12"),
        )
    )
    assert levered.promoter_equity == Decimal("3000000.00")
    assert levered.debt_principal == Decimal("7000000.00")
    assert levered.monthly_ebitda == Decimal("1000000.00")
    assert levered.simple_payback_months == Decimal("10.000000")
    assert levered.dscr is not None and levered.dscr > Decimal("4.0")
    assert levered.unlevered_irr_annual is not None and levered.unlevered_irr_annual > Decimal("1.0")
    assert levered.capex_commitment_authorized is False


def test_scenarios_and_sensitivity_matrix() -> None:
    base = PricingInput(
        scenario_name="Base-E0",
        currency=Currency.INR,
        billing_unit_label="audio_minute",
        billable_units_monthly=Decimal("500000"),
        cost_items=[
            CostLineItem(
                cost_id="c1",
                category=CostCategory.GPU_RENTAL_ALL_IN,
                description="Compute",
                monthly_amount=Decimal("600000"),
                includes_power=True,
            )
        ],
        target_margin_fraction=Decimal("0.25"),
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            projected_equivalent_monthly=Decimal("1000000"),
        ),
    )
    alt = base.model_copy(
        update={
            "scenario_name": "LowerCost-E0",
            "cost_items": [
                CostLineItem(
                    cost_id="c1",
                    category=CostCategory.GPU_RENTAL_ALL_IN,
                    description="Compute",
                    monthly_amount=Decimal("500000"),
                    includes_power=True,
                )
            ],
        }
    )
    cmp = compare_scenarios([base, alt])
    assert cmp.lowest_unit_cost_scenario == "LowerCost-E0"
    assert cmp.highest_savings_scenario == "LowerCost-E0"

    sens = run_cost_margin_sensitivity(
        base,
        cost_multipliers=[Decimal("0.9"), Decimal("1.0"), Decimal("1.3")],
        margin_targets=[Decimal("0.20"), Decimal("0.30")],
    )
    assert sens.total_cell_count == 6
    # At 1.3x cost (780,000) and 30% margin -> price 1,114,285.71 > 1,000,000 -> non-viable
    assert sens.viable_cell_count == 5
