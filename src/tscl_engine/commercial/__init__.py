"""Commercial rental, unit economics, pricing, financials, and scenario analysis module."""

from tscl_engine.commercial.financials import (
    FinancialFeasibilityInput,
    FinancialFeasibilityResult,
    calculate_financial_feasibility,
)
from tscl_engine.commercial.pricing import (
    CustomerOfferProjection,
    PricingInput,
    PricingResult,
    calculate_unit_economics_and_pricing,
    project_l2_customer_offer,
)
from tscl_engine.commercial.rental import (
    ComputeRentalInput,
    ComputeRentalResult,
    calculate_compute_rental,
)
from tscl_engine.commercial.scenarios import (
    ScenarioComparisonResult,
    SensitivityCell,
    SensitivityMatrixResult,
    compare_scenarios,
    run_cost_margin_sensitivity,
)

__all__ = [
    "ComputeRentalInput",
    "ComputeRentalResult",
    "CustomerOfferProjection",
    "FinancialFeasibilityInput",
    "FinancialFeasibilityResult",
    "PricingInput",
    "PricingResult",
    "ScenarioComparisonResult",
    "SensitivityCell",
    "SensitivityMatrixResult",
    "calculate_compute_rental",
    "calculate_financial_feasibility",
    "calculate_unit_economics_and_pricing",
    "compare_scenarios",
    "project_l2_customer_offer",
    "run_cost_margin_sensitivity",
]
