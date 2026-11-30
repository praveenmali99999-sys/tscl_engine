"""Asset-light compute rental economics module (cloud rental / colocation pod)."""

from __future__ import annotations

from decimal import Decimal

from pydantic import Field, field_validator, model_validator

from tscl_engine.core import (
    AuditRecord,
    CostCategory,
    CostLineItem,
    Currency,
    DeploymentModel,
    DisclosureTier,
    EvidenceGrade,
    StrictModel,
    ValidationGateStatus,
    build_audit_record,
    evaluate_governance_gates,
    quantize_money,
    quantize_rate,
    quantize_ratio,
    to_decimal,
)


class ComputeRentalInput(StrictModel):
    """Variable-driven input for third-party GPU rental or colocation compute cost."""

    provider_label: str = Field(min_length=1, description="Cloud or colocation vendor scenario label.")
    deployment_model: DeploymentModel = Field(default=DeploymentModel.THIRD_PARTY_RENTAL)
    allocated_gpus: int = Field(ge=0, description="Physical integer GPU count rented.")
    hourly_rate_per_gpu: Decimal = Field(ge=0, description="Quoted or assumed hourly rate per GPU.")
    source_currency: Currency
    target_currency: Currency
    fx_rate_to_target: Decimal | None = Field(
        default=None,
        gt=0,
        description="Explicit FX conversion rate (1 unit of source_currency in target_currency).",
    )
    billed_hours_per_month: Decimal = Field(
        gt=0, le=Decimal("744"), description="Billed GPU hours per month (<= 744)."
    )
    availability_fraction: Decimal = Field(
        gt=0,
        le=Decimal("1"),
        default=Decimal("1.0"),
        description="Hardware/service uptime availability fraction of billed hours (0 < a <= 1.0).",
    )
    occupancy_fraction: Decimal = Field(
        gt=0,
        le=Decimal("1"),
        default=Decimal("1.0"),
        description="Billable/utilized occupancy fraction of available GPU hours (0 < o <= 1.0).",
    )
    committed_discount_fraction: Decimal = Field(
        ge=0,
        lt=Decimal("1"),
        default=Decimal("0"),
        description="Negotiated commitment/reserved discount fraction (0 <= d < 1).",
    )
    egress_and_storage_monthly: Decimal = Field(
        ge=0, default=Decimal("0"), description="Monthly network egress + storage in target_currency."
    )
    platform_fee_monthly: Decimal = Field(
        ge=0, default=Decimal("0"), description="Monthly vendor management/cluster fee in target_currency."
    )
    includes_power: bool = Field(
        default=True,
        description="True for all-inclusive cloud rental; False if electricity is metered separately.",
    )
    evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    source_id: str | None = Field(default=None)

    @field_validator(
        "hourly_rate_per_gpu",
        "fx_rate_to_target",
        "billed_hours_per_month",
        "availability_fraction",
        "occupancy_fraction",
        "committed_discount_fraction",
        "egress_and_storage_monthly",
        "platform_fee_monthly",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _check_fx_consistency(self) -> ComputeRentalInput:
        if self.source_currency == self.target_currency:
            if self.fx_rate_to_target is None:
                object.__setattr__(self, "fx_rate_to_target", Decimal("1"))
            elif self.fx_rate_to_target != Decimal("1"):
                raise ValueError("fx_rate_to_target must be 1 when source_currency == target_currency.")
        else:
            if self.fx_rate_to_target is None:
                raise ValueError(
                    "fx_rate_to_target is required when source_currency differs from target_currency."
                )
        return self


class ComputeRentalResult(StrictModel):
    """Deterministic output of monthly compute rental economics."""

    provider_label: str
    deployment_model: DeploymentModel
    currency: Currency
    allocated_gpus: int
    total_billed_gpu_hours: Decimal
    availability_fraction: Decimal
    occupancy_fraction: Decimal
    effective_available_gpu_hours: Decimal
    effective_occupied_gpu_hours: Decimal
    effective_hourly_rate_target: Decimal
    cost_per_occupied_gpu_hour: Decimal
    gpu_rental_monthly_target: Decimal
    egress_and_storage_monthly: Decimal
    platform_fee_monthly: Decimal
    total_monthly_rental_cost: Decimal
    includes_power: bool
    cost_line_item: CostLineItem
    governance: ValidationGateStatus
    audit: AuditRecord


def calculate_compute_rental(
    inp: ComputeRentalInput,
    *,
    cost_id: str = "compute_rental",
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
) -> ComputeRentalResult:
    """Calculate monthly GPU rental cost with explicit FX, availability/occupancy, and power-inclusion flag."""
    fx = inp.fx_rate_to_target or Decimal("1")
    net_hourly_source = inp.hourly_rate_per_gpu * (Decimal("1") - inp.committed_discount_fraction)
    net_hourly_target = net_hourly_source * fx

    total_gpu_hours = Decimal(inp.allocated_gpus) * inp.billed_hours_per_month
    effective_available_hours = total_gpu_hours * inp.availability_fraction
    effective_occupied_hours = effective_available_hours * inp.occupancy_fraction

    gpu_rental_monthly = quantize_money(total_gpu_hours * net_hourly_target)
    total_monthly = quantize_money(
        gpu_rental_monthly + inp.egress_and_storage_monthly + inp.platform_fee_monthly
    )
    if effective_occupied_hours > 0:
        cost_per_occupied_gpu_hour = quantize_rate(total_monthly / effective_occupied_hours)
    else:
        cost_per_occupied_gpu_hour = quantize_rate(Decimal("0"))

    warnings: list[str] = []
    if inp.availability_fraction < Decimal("1") or inp.occupancy_fraction < Decimal("1"):
        warnings.append(
            f"Availability ({inp.availability_fraction}) and occupancy ({inp.occupancy_fraction}) "
            f"reduce effective occupied GPU-hours from {quantize_money(total_gpu_hours)} to "
            f"{quantize_money(effective_occupied_hours)}."
        )

    category = (
        CostCategory.GPU_RENTAL_ALL_IN
        if inp.deployment_model == DeploymentModel.THIRD_PARTY_RENTAL
        else CostCategory.COLOCATION_SPACE_POWER
    )
    line_item = CostLineItem(
        cost_id=cost_id,
        category=category,
        description=f"{inp.provider_label} ({inp.deployment_model.value}, {inp.allocated_gpus} GPUs)",
        monthly_amount=total_monthly,
        includes_power=inp.includes_power,
        evidence_grade=inp.evidence_grade,
        source_id=inp.source_id,
    )

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=[],
        commercial_evidence_grades=[inp.evidence_grade],
    )
    audit = build_audit_record(
        module="commercial.rental.calculate_compute_rental",
        input_payload=inp,
        evidence_grades=[inp.evidence_grade],
        disclosure_tier=disclosure_tier,
        source_ids=[inp.source_id] if inp.source_id else [],
        warnings=warnings,
    )

    return ComputeRentalResult(
        provider_label=inp.provider_label,
        deployment_model=inp.deployment_model,
        currency=inp.target_currency,
        allocated_gpus=inp.allocated_gpus,
        total_billed_gpu_hours=quantize_money(total_gpu_hours),
        availability_fraction=quantize_ratio(inp.availability_fraction),
        occupancy_fraction=quantize_ratio(inp.occupancy_fraction),
        effective_available_gpu_hours=quantize_money(effective_available_hours),
        effective_occupied_gpu_hours=quantize_money(effective_occupied_hours),
        effective_hourly_rate_target=quantize_rate(net_hourly_target),
        cost_per_occupied_gpu_hour=cost_per_occupied_gpu_hour,
        gpu_rental_monthly_target=gpu_rental_monthly,
        egress_and_storage_monthly=quantize_money(inp.egress_and_storage_monthly),
        platform_fee_monthly=quantize_money(inp.platform_fee_monthly),
        total_monthly_rental_cost=total_monthly,
        includes_power=inp.includes_power,
        cost_line_item=line_item,
        governance=governance,
        audit=audit,
    )
