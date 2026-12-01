"""Unit tests for tscl_engine.power module."""

from decimal import Decimal
import pytest
from pydantic import ValidationError

from tscl_engine.core import Currency, EvidenceGrade, PowerCalculationInput, TariffComponent
from tscl_engine.power import calculate_power_and_electricity


def test_power_thermal_derating_and_landed_tariff_exact() -> None:
    inp = PowerCalculationInput(
        site_label="Candidate-Site-A (Synthetic E0)",
        currency=Currency.INR,
        allocated_gpus=4,
        gpu_tdp_watts=Decimal("350"),
        gpu_load_factor=Decimal("0.80"),  # 4 * 350 * 0.8 = 1120 W = 1.12 kW
        host_overhead_watts_per_server=Decimal("500"),
        allocated_servers=1,  # 0.50 kW
        network_and_storage_kw=Decimal("0.38"),  # Total IT = 2.00 kW
        base_pue=Decimal("1.25"),
        ambient_temp_c=Decimal("45"),
        reference_temp_c=Decimal("35"),
        pue_temp_slope_per_c=Decimal("0.013"),  # delta 10 C -> +0.13 -> PUE 1.38
        wue_liters_per_kwh=Decimal("0"),
        operating_hours_per_month=Decimal("730"),
        tariff_components=[
            TariffComponent(component_id="base_ppa", label="Base PPA", rate_per_kwh=Decimal("2.85")),
            TariffComponent(component_id="wheeling", label="Wheeling", rate_per_kwh=Decimal("0.80")),
            TariffComponent(
                component_id="elec_duty",
                label="Electricity Duty",
                rate_per_kwh=Decimal("0.40"),
                waiver_fraction=Decimal("1.0"),  # 100% exempt
            ),
        ],
        evidence_grade=EvidenceGrade.E0,
    )
    res = calculate_power_and_electricity(inp)
    assert res.total_it_load_kw == Decimal("2.000000")
    assert res.effective_pue == Decimal("1.380000")
    assert res.total_facility_load_kw == Decimal("2.760000")
    assert res.monthly_facility_energy_kwh == Decimal("2014.80")
    assert res.monthly_water_liters == Decimal("0.00")
    assert res.gross_tariff_per_kwh == Decimal("4.0500")
    assert res.net_landed_tariff_per_kwh == Decimal("3.6500")
    # 2014.80 * 3.65 = 7354.02
    assert res.monthly_electricity_cost == Decimal("7354.02")
    # 7354.02 / (4 * 730 = 2920) = 2.5185
    assert res.electricity_cost_per_gpu_hour == Decimal("2.5185")


def test_duplicate_tariff_component_id_rejected() -> None:
    with pytest.raises(ValidationError, match="Duplicate tariff component_id"):
        PowerCalculationInput(
            site_label="Dup-Test",
            currency=Currency.INR,
            allocated_gpus=1,
            gpu_tdp_watts=Decimal("300"),
            gpu_load_factor=Decimal("0.5"),
            host_overhead_watts_per_server=Decimal("200"),
            allocated_servers=1,
            base_pue=Decimal("1.2"),
            ambient_temp_c=Decimal("30"),
            reference_temp_c=Decimal("30"),
            wue_liters_per_kwh=Decimal("0"),
            operating_hours_per_month=Decimal("730"),
            tariff_components=[
                TariffComponent(component_id="base", label="Base", rate_per_kwh=Decimal("3.00")),
                TariffComponent(component_id="base", label="Base Dup", rate_per_kwh=Decimal("3.00")),
            ],
        )


def test_pue_below_one_rejected() -> None:
    with pytest.raises(ValidationError):
        PowerCalculationInput(
            site_label="Bad-PUE",
            currency=Currency.USD,
            allocated_gpus=1,
            gpu_tdp_watts=Decimal("300"),
            gpu_load_factor=Decimal("0.5"),
            host_overhead_watts_per_server=Decimal("200"),
            allocated_servers=1,
            base_pue=Decimal("0.95"),
            ambient_temp_c=Decimal("25"),
            reference_temp_c=Decimal("25"),
            wue_liters_per_kwh=Decimal("0"),
            operating_hours_per_month=Decimal("730"),
            tariff_components=[
                TariffComponent(component_id="grid", label="Grid", rate_per_kwh=Decimal("0.10"))
            ],
        )
