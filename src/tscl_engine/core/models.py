"""Shared Pydantic v2 domain models for compute, power, commercial, and workflow modules.

All parameters are explicitly variable-driven with physical/commercial units.
No universal location, GPU count, IT load, tariff, or pricing assumptions are hardcoded.
"""

from __future__ import annotations

from decimal import Decimal
from enum import StrEnum
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from tscl_engine.core.audit import AuditRecord
from tscl_engine.core.evidence import EvidenceGrade, ValidationGateStatus
from tscl_engine.core.units import (
    Currency,
    DeploymentModel,
    PrecisionFormat,
    to_decimal,
)

StrictDecimal = Annotated[Decimal, Field()]


class StrictModel(BaseModel):
    """Base Pydantic v2 model forbidding unknown fields and silently coerced bad types."""

    model_config = ConfigDict(extra="forbid", validate_assignment=True)


# ---------------------------------------------------------------------------
# Compute & GPU Domain Schemas
# ---------------------------------------------------------------------------


class GPUSpec(StrictModel):
    """Variable-driven technical specification of a single candidate GPU SKU."""

    sku_name: str = Field(min_length=1, description="Accelerator SKU identifier.")
    architecture: str = Field(min_length=1, description="Hardware microarchitecture.")
    vram_gb: Decimal = Field(gt=0, description="Total GPU VRAM in GB.")
    memory_bandwidth_gbps: Decimal = Field(gt=0, description="Memory bandwidth in GB/s.")
    tdp_watts: Decimal = Field(gt=0, description="Maximum thermal design power per GPU in Watts.")
    supported_precisions: list[PrecisionFormat] = Field(
        min_length=1, description="Explicitly supported compute precision formats."
    )
    peak_tflops_by_precision: dict[PrecisionFormat, Decimal] = Field(
        default_factory=dict,
        description="Optional dense peak TFLOPS per precision format.",
    )
    supports_mig: bool = Field(
        description="Whether hardware Multi-Instance GPU (MIG) partitioning is supported."
    )
    mig_profiles: dict[str, Decimal] = Field(
        default_factory=dict,
        description="Supported MIG profiles mapped to VRAM per slice in GB (e.g. '1g.18gb': 18).",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator("vram_gb", "memory_bandwidth_gbps", "tdp_watts", mode="before")
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_mig_consistency(self) -> GPUSpec:
        if not self.supports_mig and self.mig_profiles:
            raise ValueError(
                f"GPU {self.sku_name!r} has supports_mig=False and cannot declare MIG profiles."
            )
        for profile, mem_gb in self.mig_profiles.items():
            if mem_gb <= 0 or mem_gb > self.vram_gb:
                raise ValueError(
                    f"MIG profile {profile!r} VRAM ({mem_gb} GB) must be > 0 and <= GPU VRAM ({self.vram_gb} GB)."
                )
        return self


class RedundancyMode(StrEnum):
    """Explicit failure-domain redundancy mode for GPU/server capacity sizing."""

    NONE = "NONE"
    GPU_N_PLUS_K = "GPU_N_PLUS_K"
    NODE_N_PLUS_1 = "NODE_N_PLUS_1"


class WorkloadRequirement(StrictModel):
    """Variable-driven workload demand and per-GPU throughput specification."""

    workload_id: str = Field(min_length=1, description="Workload category identifier (e.g. WL-01).")
    workload_name: str = Field(min_length=1, description="Human-readable workload label.")
    required_precision: PrecisionFormat = Field(description="Required numerical precision.")
    peak_concurrent_streams: int = Field(
        ge=0, description="Peak simultaneous active streams/sessions to serve."
    )
    streams_per_gpu_at_sla: Decimal = Field(
        gt=0,
        description="Verified or assumed sustainable concurrent streams per single GPU meeting SLA.",
    )
    model_vram_footprint_gb: Decimal = Field(
        gt=0,
        description="Static model weights + runtime framework VRAM footprint per replica in GB.",
    )
    kv_cache_gb_per_stream: Decimal = Field(
        ge=0,
        default=Decimal("0"),
        description="Incremental KV-cache / audio buffer VRAM per concurrent stream in GB.",
    )
    vram_safety_headroom_fraction: Decimal = Field(
        ge=0,
        lt=Decimal("0.9"),
        default=Decimal("0.10"),
        description="Reserved VRAM safety margin fraction (0 <= headroom < 0.90).",
    )
    target_utilization_cap: Decimal = Field(
        gt=0,
        le=Decimal("1"),
        default=Decimal("0.85"),
        description="Maximum design utilization cap per GPU (0 < cap <= 1.0).",
    )
    gpus_per_server: int = Field(
        ge=1,
        le=16,
        default=4,
        description="Physical GPUs per server chassis for integer node rounding.",
    )
    redundancy_mode: RedundancyMode = Field(
        default=RedundancyMode.GPU_N_PLUS_K,
        description="Failure-domain redundancy mode: NONE, GPU_N_PLUS_K (default), or NODE_N_PLUS_1.",
    )
    redundancy_extra_gpus: int = Field(
        ge=0,
        default=0,
        description="Explicit N+k failover redundancy GPUs (integer >= 0; used under GPU_N_PLUS_K).",
    )
    require_mig_profile: str | None = Field(
        default=None,
        description="Optional required MIG profile name; rejected if GPU does not support it.",
    )
    allow_tensor_parallel: bool = Field(
        default=False,
        description="If True, allows splitting static model footprint across multiple GPUs.",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator(
        "streams_per_gpu_at_sla",
        "model_vram_footprint_gb",
        "kv_cache_gb_per_stream",
        "vram_safety_headroom_fraction",
        "target_utilization_cap",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]


class ComputeSizingResult(StrictModel):
    """Deterministic output of GPU feasibility screening and integer capacity allocation."""

    sku_name: str
    workload_id: str
    feasible: bool
    infeasibility_reasons: list[str] = Field(default_factory=list)
    peak_concurrent_streams: int
    effective_streams_per_gpu: Decimal
    usable_vram_per_gpu_gb: Decimal
    total_vram_required_gb: Decimal
    raw_gpus_by_concurrency: Decimal
    raw_gpus_by_vram: Decimal
    raw_gpus_required: Decimal
    redundancy_mode: RedundancyMode = Field(default=RedundancyMode.GPU_N_PLUS_K)
    allocated_active_gpus: int
    redundancy_gpus: int
    total_allocated_gpus: int
    active_servers: int
    redundancy_servers: int
    allocated_servers: int
    achieved_utilization_fraction: Decimal
    total_gpu_tdp_kw: Decimal
    governance: ValidationGateStatus
    audit: AuditRecord


# ---------------------------------------------------------------------------
# Power & Thermal Infrastructure Domain Schemas
# ---------------------------------------------------------------------------


class TariffComponent(StrictModel):
    """Single electricity tariff component with duplicate-charge protection."""

    component_id: str = Field(min_length=1, description="Unique tariff component identifier.")
    label: str = Field(min_length=1)
    rate_per_kwh: Decimal = Field(ge=0, description="Charge per kWh in specified currency.")
    waiver_fraction: Decimal = Field(
        ge=0,
        le=Decimal("1"),
        default=Decimal("0"),
        description="Statutory/policy waiver fraction (0 = none, 1 = 100% exempt).",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    @field_validator("rate_per_kwh", "waiver_fraction", mode="before")
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]


class PowerCalculationInput(StrictModel):
    """Variable-driven IT power, thermal derating, PUE, WUE, and electricity cost inputs."""

    site_label: str = Field(min_length=1, description="Candidate location or scenario label.")
    currency: Currency
    allocated_gpus: int = Field(ge=0, description="Allocated physical GPU count.")
    gpu_tdp_watts: Decimal = Field(gt=0, description="Max TDP per GPU in Watts.")
    gpu_load_factor: Decimal = Field(
        gt=0,
        le=Decimal("1"),
        description="Average active GPU power draw fraction of TDP (0 < lf <= 1).",
    )
    host_overhead_watts_per_server: Decimal = Field(
        ge=0,
        description="CPU, RAM, NVMe, NIC, and chassis power draw per server in Watts.",
    )
    allocated_servers: int = Field(ge=0, description="Physical server count.")
    network_and_storage_kw: Decimal = Field(
        ge=0, default=Decimal("0"), description="Shared network/storage IT load in kW."
    )
    base_pue: Decimal = Field(ge=Decimal("1.0"), description="Facility PUE at reference ambient temperature.")
    ambient_temp_c: Decimal = Field(
        ge=Decimal("-50"), le=Decimal("65"), description="Operating ambient temperature in deg C."
    )
    reference_temp_c: Decimal = Field(
        ge=Decimal("-50"), le=Decimal("65"), description="Reference design ambient temperature in deg C."
    )
    pue_temp_slope_per_c: Decimal = Field(
        ge=0,
        default=Decimal("0"),
        description="Incremental PUE penalty per deg C above reference_temp_c.",
    )
    wue_liters_per_kwh: Decimal = Field(
        ge=0, description="Water Usage Effectiveness in L/kWh (0 for closed-loop dry cooling)."
    )
    operating_hours_per_month: Decimal = Field(
        gt=0, le=Decimal("744"), description="Operating hours in the modelled month (<= 744)."
    )
    tariff_components: list[TariffComponent] = Field(
        min_length=1, description="Explicit disaggregated electricity tariff components."
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator(
        "gpu_tdp_watts",
        "gpu_load_factor",
        "host_overhead_watts_per_server",
        "network_and_storage_kw",
        "base_pue",
        "ambient_temp_c",
        "reference_temp_c",
        "pue_temp_slope_per_c",
        "wue_liters_per_kwh",
        "operating_hours_per_month",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_unique_tariff_ids(self) -> PowerCalculationInput:
        ids = [c.component_id for c in self.tariff_components]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate tariff component_id detected; double-counting is prohibited.")
        if self.allocated_gpus > 0 and self.allocated_servers == 0:
            raise ValueError("allocated_servers must be >= 1 when allocated_gpus > 0.")
        return self


class PowerCalculationResult(StrictModel):
    """Deterministic output of facility power, thermal derating, water, and electricity cost."""

    site_label: str
    currency: Currency
    gpu_it_load_kw: Decimal
    host_it_load_kw: Decimal
    total_it_load_kw: Decimal
    effective_pue: Decimal
    cooling_and_aux_load_kw: Decimal
    total_facility_load_kw: Decimal
    monthly_it_energy_kwh: Decimal
    monthly_facility_energy_kwh: Decimal
    monthly_water_liters: Decimal
    gross_tariff_per_kwh: Decimal
    net_landed_tariff_per_kwh: Decimal
    monthly_electricity_cost: Decimal
    electricity_cost_per_gpu_hour: Decimal
    governance: ValidationGateStatus
    audit: AuditRecord


# ---------------------------------------------------------------------------
# Commercial, Rental, Pricing & Financial Domain Schemas
# ---------------------------------------------------------------------------


class CostCategory(StrEnum):
    """Canonical cost categories enabling duplicate-cost validation."""

    GPU_RENTAL_ALL_IN = "GPU_RENTAL_ALL_IN"
    COLOCATION_SPACE_POWER = "COLOCATION_SPACE_POWER"
    ELECTRICITY_DIRECT = "ELECTRICITY_DIRECT"
    BANDWIDTH_TELECOM = "BANDWIDTH_TELECOM"
    EXTERNAL_API_FEES = "EXTERNAL_API_FEES"
    SOFTWARE_LICENSING = "SOFTWARE_LICENSING"
    OPERATIONS_SUPPORT = "OPERATIONS_SUPPORT"
    FACILITY_MAINTENANCE = "FACILITY_MAINTENANCE"
    DEPRECIATION_AMORTIZATION = "DEPRECIATION_AMORTIZATION"
    OVERHEAD_GNA = "OVERHEAD_GNA"
    OTHER = "OTHER"


class CostLineItem(StrictModel):
    """Single audited monthly cost element with unique ID and scope."""

    cost_id: str = Field(min_length=1, description="Unique cost line identifier.")
    category: CostCategory
    description: str = Field(min_length=1)
    monthly_amount: Decimal = Field(ge=0, description="Monthly cost in scenario currency.")
    includes_power: bool = Field(
        default=False,
        description="True if this line already includes electricity (blocks duplicate ELECTRICITY_DIRECT).",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator("monthly_amount", mode="before")
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]


class CustomerBaseline(StrictModel):
    """Customer baseline preserving historic invoices separately from projected estimates."""

    currency: Currency
    historic_invoice_monthly: Decimal | None = Field(
        default=None,
        ge=0,
        description="Confirmed historic monthly invoice expenditure (kept separate from projections).",
    )
    historic_invoice_unit_rate: Decimal | None = Field(
        default=None,
        ge=0,
        description="Confirmed historic unit rate (e.g. INR/audio minute).",
    )
    projected_equivalent_monthly: Decimal = Field(
        gt=0,
        description="Comparable equivalent monthly baseline cost at modelled demand volume.",
    )
    projected_equivalent_unit_rate: Decimal | None = Field(
        default=None,
        ge=0,
        description="Comparable equivalent unit rate at modelled demand volume.",
    )
    baseline_is_confirmed_invoice: bool = Field(
        default=False,
        description="True only if backed by verified customer invoices (not published list rates).",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator(
        "historic_invoice_monthly",
        "historic_invoice_unit_rate",
        "projected_equivalent_monthly",
        "projected_equivalent_unit_rate",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]
