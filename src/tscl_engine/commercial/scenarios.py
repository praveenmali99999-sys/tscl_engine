"""Scenario comparison and 2D sensitivity / downside stress-testing engine."""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field

from tscl_engine.commercial.pricing import (
    PricingInput,
    PricingResult,
    calculate_unit_economics_and_pricing,
)
from tscl_engine.core import (
    AuditRecord,
    CostLineItem,
    Currency,
    DisclosureTier,
    StrictModel,
    build_audit_record,
    quantize_money,
    quantize_ratio,
    to_decimal,
)


class ScenarioComparisonResult(StrictModel):
    """Ranked multi-scenario comparison output."""

    scenarios: list[PricingResult]
    lowest_unit_cost_scenario: str
    highest_savings_scenario: str
    audit: AuditRecord


class SensitivityCell(StrictModel):
    """Single cell in a cost-shock x margin-target sensitivity matrix."""

    cost_multiplier: Decimal
    target_margin_fraction: Decimal
    full_delivery_cost_monthly: Decimal
    selling_price_monthly: Decimal
    selling_unit_price: Decimal
    gross_margin_monthly: Decimal
    customer_savings_monthly: Decimal
    customer_savings_fraction: Decimal
    viable_positive_savings: bool


class SensitivityMatrixResult(StrictModel):
    """Deterministic 2D sensitivity sweep output for downside/upside analysis."""

    base_scenario_name: str
    currency: Currency
    cells: list[SensitivityCell] = Field(default_factory=list)
    viable_cell_count: int
    total_cell_count: int
    audit: AuditRecord


def compare_scenarios(scenarios: list[PricingInput]) -> ScenarioComparisonResult:
    """Evaluate and rank multiple commercial scenarios deterministically."""
    if not scenarios:
        raise ValueError("At least one PricingInput scenario is required for comparison.")

    results = [calculate_unit_economics_and_pricing(s) for s in scenarios]
    best_cost = min(results, key=lambda r: (r.unit_delivery_cost, r.scenario_name))
    best_savings = max(results, key=lambda r: (r.customer_savings_fraction, r.scenario_name))

    grades = [r.audit.lowest_evidence_grade for r in results]
    audit = build_audit_record(
        module="commercial.scenarios.compare_scenarios",
        input_payload=[s.model_dump(mode="json") for s in scenarios],
        evidence_grades=grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    )
    return ScenarioComparisonResult(
        scenarios=results,
        lowest_unit_cost_scenario=best_cost.scenario_name,
        highest_savings_scenario=best_savings.scenario_name,
        audit=audit,
    )


def run_cost_margin_sensitivity(
    base_input: PricingInput,
    *,
    cost_multipliers: list[Decimal | str | float],
    margin_targets: list[Decimal | str | float],
) -> SensitivityMatrixResult:
    """Run a deterministic 2D stress-test across cost multipliers and target margins."""
    if not cost_multipliers or not margin_targets:
        raise ValueError("cost_multipliers and margin_targets must be non-empty.")

    cells: list[SensitivityCell] = []
    for raw_mult in cost_multipliers:
        mult = to_decimal(raw_mult)
        if mult <= 0:
            raise ValueError("All cost_multipliers must be > 0.")
        scaled_items = [
            CostLineItem(
                cost_id=item.cost_id,
                category=item.category,
                description=item.description,
                monthly_amount=quantize_money(item.monthly_amount * mult),
                includes_power=item.includes_power,
                evidence_grade=item.evidence_grade,
                source_id=item.source_id,
            )
            for item in base_input.cost_items
        ]
        for raw_margin in margin_targets:
            margin = to_decimal(raw_margin)
            if margin < 0 or margin >= Decimal("1"):
                raise ValueError("All margin_targets must satisfy 0 <= margin < 1.")
            variant = base_input.model_copy(
                update={
                    "scenario_name": f"{base_input.scenario_name} [cost x{mult}, margin {margin}]",
                    "cost_items": scaled_items,
                    "target_margin_fraction": margin,
                }
            )
            res = calculate_unit_economics_and_pricing(variant)
            cells.append(
                SensitivityCell(
                    cost_multiplier=quantize_ratio(mult),
                    target_margin_fraction=quantize_ratio(margin),
                    full_delivery_cost_monthly=res.full_delivery_cost_monthly,
                    selling_price_monthly=res.selling_price_monthly,
                    selling_unit_price=res.selling_unit_price,
                    gross_margin_monthly=res.gross_margin_monthly,
                    customer_savings_monthly=res.customer_savings_monthly,
                    customer_savings_fraction=res.customer_savings_fraction,
                    viable_positive_savings=res.is_customer_savings_positive,
                )
            )

    viable_count = sum(1 for c in cells if c.viable_positive_savings)
    audit = build_audit_record(
        module="commercial.scenarios.run_cost_margin_sensitivity",
        input_payload={
            "base": base_input.model_dump(mode="json"),
            "cost_multipliers": [str(to_decimal(m)) for m in cost_multipliers],
            "margin_targets": [str(to_decimal(m)) for m in margin_targets],
        },
        evidence_grades=[item.evidence_grade for item in base_input.cost_items]
        + [base_input.customer_baseline.evidence_grade],
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    )

    return SensitivityMatrixResult(
        base_scenario_name=base_input.scenario_name,
        currency=base_input.currency,
        cells=cells,
        viable_cell_count=viable_count,
        total_cell_count=len(cells),
        audit=audit,
    )
