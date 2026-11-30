"""Variable-driven IT power, ambient thermal derating, PUE, WUE, and electricity cost engine."""

from __future__ import annotations

from decimal import Decimal

from tscl_engine.core import (
    DisclosureTier,
    PowerCalculationInput,
    PowerCalculationResult,
    WATTS_PER_KW,
    build_audit_record,
    evaluate_governance_gates,
    quantize_money,
    quantize_rate,
    quantize_ratio,
)


def calculate_power_and_electricity(
    inp: PowerCalculationInput,
    *,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> PowerCalculationResult:
    """Compute IT load, thermal-derated PUE, cooling load, water usage, and electricity cost.

    All site, temperature, PUE, WUE, and tariff parameters are caller-supplied variables.
    No location, IT load, or electricity rate is hardcoded.
    """
    gpu_it_load_kw = (
        Decimal(inp.allocated_gpus) * inp.gpu_tdp_watts * inp.gpu_load_factor
    ) / WATTS_PER_KW
    host_it_load_kw = (
        Decimal(inp.allocated_servers) * inp.host_overhead_watts_per_server
    ) / WATTS_PER_KW
    total_it_load_kw = gpu_it_load_kw + host_it_load_kw + inp.network_and_storage_kw

    # Thermal derating above reference ambient temperature
    delta_t = max(Decimal("0"), inp.ambient_temp_c - inp.reference_temp_c)
    effective_pue = inp.base_pue + (delta_t * inp.pue_temp_slope_per_c)

    total_facility_load_kw = total_it_load_kw * effective_pue
    cooling_and_aux_load_kw = total_facility_load_kw - total_it_load_kw

    monthly_it_energy_kwh = total_it_load_kw * inp.operating_hours_per_month
    monthly_facility_energy_kwh = total_facility_load_kw * inp.operating_hours_per_month
    monthly_water_liters = monthly_it_energy_kwh * inp.wue_liters_per_kwh

    gross_tariff = sum(
        (c.rate_per_kwh for c in inp.tariff_components),
        Decimal("0"),
    )
    net_tariff = sum(
        (c.rate_per_kwh * (Decimal("1") - c.waiver_fraction) for c in inp.tariff_components),
        Decimal("0"),
    )

    monthly_electricity_cost = quantize_money(monthly_facility_energy_kwh * net_tariff)
    if inp.allocated_gpus > 0:
        total_gpu_hours = Decimal(inp.allocated_gpus) * inp.operating_hours_per_month
        cost_per_gpu_hour = quantize_rate(monthly_electricity_cost / total_gpu_hours)
    else:
        cost_per_gpu_hour = quantize_rate(Decimal("0"))

    eng_grades = [inp.evidence_grade]
    com_grades = [c.evidence_grade for c in inp.tariff_components]
    all_grades = eng_grades + com_grades
    source_ids = [inp.source_id] if inp.source_id else []

    warnings: list[str] = []
    if delta_t > 0 and inp.pue_temp_slope_per_c > 0:
        warnings.append(
            f"Thermal derating active: ambient {inp.ambient_temp_c} C exceeds reference "
            f"{inp.reference_temp_c} C by {delta_t} C; effective PUE increased from "
            f"{inp.base_pue} to {quantize_ratio(effective_pue)}."
        )

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=eng_grades,
        commercial_evidence_grades=com_grades,
    )
    audit = build_audit_record(
        module="power.power_systems.calculate_power_and_electricity",
        input_payload=inp,
        evidence_grades=all_grades,
        disclosure_tier=disclosure_tier,
        source_ids=source_ids,
        warnings=warnings,
    )

    return PowerCalculationResult(
        site_label=inp.site_label,
        currency=inp.currency,
        gpu_it_load_kw=quantize_ratio(gpu_it_load_kw),
        host_it_load_kw=quantize_ratio(host_it_load_kw),
        total_it_load_kw=quantize_ratio(total_it_load_kw),
        effective_pue=quantize_ratio(effective_pue),
        cooling_and_aux_load_kw=quantize_ratio(cooling_and_aux_load_kw),
        total_facility_load_kw=quantize_ratio(total_facility_load_kw),
        monthly_it_energy_kwh=quantize_money(monthly_it_energy_kwh),
        monthly_facility_energy_kwh=quantize_money(monthly_facility_energy_kwh),
        monthly_water_liters=quantize_money(monthly_water_liters),
        gross_tariff_per_kwh=quantize_rate(gross_tariff),
        net_landed_tariff_per_kwh=quantize_rate(net_tariff),
        monthly_electricity_cost=monthly_electricity_cost,
        electricity_cost_per_gpu_hour=cost_per_gpu_hour,
        governance=governance,
        audit=audit,
    )
