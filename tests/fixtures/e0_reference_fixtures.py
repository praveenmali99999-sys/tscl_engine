"""Explicitly E0-labelled synthetic test fixtures for independent verification.

WARNING: Every fixture in this module is synthetic (EvidenceGrade.E0).
No confidential vendor quotations, customer invoices, or production commitments exist here.
"""

from __future__ import annotations

from decimal import Decimal

from tscl_engine.core import (
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DeploymentModel,
    EvidenceGrade,
    GPUSpec,
    PowerCalculationInput,
    PrecisionFormat,
    TariffComponent,
)
from tscl_engine.workflows import VoiceAIPilotInput


def e0_gpu_48g_nomig() -> GPUSpec:
    return GPUSpec(
        sku_name="E0-GPU-48G-NoMIG",
        architecture="Synthetic-Ada",
        vram_gb=Decimal("48"),
        memory_bandwidth_gbps=Decimal("864"),
        tdp_watts=Decimal("350"),
        supported_precisions=[PrecisionFormat.FP32, PrecisionFormat.FP16, PrecisionFormat.BF16, PrecisionFormat.FP8, PrecisionFormat.INT8],
        supports_mig=False,
        evidence_grade=EvidenceGrade.E0,
        source_id="E0-FIXTURE-HW-01",
    )


def e0_gpu_141g_mig() -> GPUSpec:
    return GPUSpec(
        sku_name="E0-GPU-141G-MIG",
        architecture="Synthetic-Hopper",
        vram_gb=Decimal("141"),
        memory_bandwidth_gbps=Decimal("4800"),
        tdp_watts=Decimal("700"),
        supported_precisions=[
            PrecisionFormat.FP64,
            PrecisionFormat.FP32,
            PrecisionFormat.TF32,
            PrecisionFormat.FP16,
            PrecisionFormat.BF16,
            PrecisionFormat.FP8,
            PrecisionFormat.INT8,
        ],
        supports_mig=True,
        mig_profiles={
            "1g.18gb": Decimal("18"),
            "2g.36gb": Decimal("36"),
            "3g.54gb": Decimal("54"),
            "7g.141gb": Decimal("141"),
        },
        evidence_grade=EvidenceGrade.E0,
        source_id="E0-FIXTURE-HW-02",
    )


def e0_voice_ai_pilot_input() -> VoiceAIPilotInput:
    """Synthetic E0 Voice AI pilot fixture (asset-light cloud rental, zero CAPEX)."""
    return VoiceAIPilotInput(
        scenario_name="E0-VoiceAI-AssetLight-Pilot",
        currency=Currency.INR,
        deployment_model=DeploymentModel.THIRD_PARTY_RENTAL,
        monthly_audio_minutes=Decimal("600000"),
        operating_hours_per_month=Decimal("730"),
        peak_to_average_ratio=Decimal("3.0"),  # avg = 13.69863 -> peak = ceil(41.09589) = 42 streams
        demand_evidence_grade=EvidenceGrade.E0,
        candidate_gpu=e0_gpu_48g_nomig(),
        required_precision=PrecisionFormat.FP8,
        streams_per_gpu_at_sla=Decimal("20"),
        model_vram_footprint_gb=Decimal("18"),
        kv_cache_gb_per_stream=Decimal("0.25"),
        vram_safety_headroom_fraction=Decimal("0.10"),
        target_utilization_cap=Decimal("0.85"),  # eff = 17 -> ceil(42/17) = 3 GPUs
        gpus_per_server=4,
        redundancy_extra_gpus=1,  # total = 4 GPUs, 1 server
        workload_evidence_grade=EvidenceGrade.E0,
        provider_label="E0-Cloud-Provider-A",
        gpu_hourly_rate=Decimal("1.25"),
        rate_currency=Currency.USD,
        fx_rate_to_target=Decimal("84.0"),
        billed_hours_per_month=Decimal("730"),
        committed_discount_fraction=Decimal("0.0"),
        egress_and_storage_monthly=Decimal("15000"),
        platform_fee_monthly=Decimal("10000"),
        rental_includes_power=True,
        rental_evidence_grade=EvidenceGrade.E0,
        additional_cost_items=[
            CostLineItem(
                cost_id="telecom_sip",
                category=CostCategory.BANDWIDTH_TELECOM,
                description="E0 SIP trunking & telemetry bandwidth",
                monthly_amount=Decimal("60000"),
                includes_power=False,
                evidence_grade=EvidenceGrade.E0,
            ),
            CostLineItem(
                cost_id="ops_sre",
                category=CostCategory.OPERATIONS_SUPPORT,
                description="E0 Engineering & monitoring allocation",
                monthly_amount=Decimal("80000"),
                includes_power=False,
                evidence_grade=EvidenceGrade.E0,
            ),
        ],
        target_margin_fraction=Decimal("0.25"),
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            historic_invoice_monthly=None,
            historic_invoice_unit_rate=None,
            projected_equivalent_monthly=Decimal("1500000"),
            projected_equivalent_unit_rate=Decimal("2.50"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
    )


def e0_power_input_colocation() -> PowerCalculationInput:
    """Synthetic E0 colocation power fixture (non-hardcoded site label)."""
    return PowerCalculationInput(
        site_label="E0-Candidate-Site-Reference",
        currency=Currency.INR,
        allocated_gpus=4,
        gpu_tdp_watts=Decimal("350"),
        gpu_load_factor=Decimal("0.80"),
        host_overhead_watts_per_server=Decimal("500"),
        allocated_servers=1,
        network_and_storage_kw=Decimal("0.38"),
        base_pue=Decimal("1.25"),
        ambient_temp_c=Decimal("45"),
        reference_temp_c=Decimal("35"),
        pue_temp_slope_per_c=Decimal("0.013"),
        wue_liters_per_kwh=Decimal("0"),
        operating_hours_per_month=Decimal("730"),
        tariff_components=[
            TariffComponent(component_id="base", label="Base Generation", rate_per_kwh=Decimal("2.85")),
            TariffComponent(component_id="wheeling", label="Wheeling", rate_per_kwh=Decimal("0.80")),
        ],
        evidence_grade=EvidenceGrade.E0,
    )
