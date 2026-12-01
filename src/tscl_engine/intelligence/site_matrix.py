"""National multi-segment site comparison, hard gates, and counterfactual sensitivity engine.

Evaluates candidate Indian data-centre regions across four distinct infrastructure
segments without treating any single segment's requirements as universal and without
granting any region (including Rajasthan) hardcoded preference.

All bundled fixtures are strictly labelled E0 synthetic placeholders for schema and
sensitivity testing only; they MUST NOT be used for public comparative claims or
site/investment approvals without primary source review and Founder approval.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import Any

from pydantic import Field, field_validator, model_validator

from tscl_engine.core import (
    AuditRecord,
    DisclosureTier,
    EvidenceGrade,
    StrictModel,
    ValidationGateStatus,
    build_audit_record,
    evaluate_governance_gates,
    quantize_rate,
    quantize_ratio,
    to_decimal,
)
from tscl_engine.intelligence.evidence_schema import (
    EvidenceProvenance,
    SourcedMetric,
    UncertaintyBand,
    summarize_evidence_gaps,
)

SCORE_MIN = Decimal("0")
SCORE_MAX = Decimal("100")
WEIGHT_SUM_TOLERANCE = Decimal("0.000001")


class DeploymentSegment(StrEnum):
    """Four distinct compute / data-centre customer segments with non-universal needs."""

    NEOCLOUD_INFERENCE = "NEOCLOUD_INFERENCE"
    NEOCLOUD_TRAINING_BATCH = "NEOCLOUD_TRAINING_BATCH"
    ENTERPRISE_COLOCATION = "ENTERPRISE_COLOCATION"
    HYPERSCALER_CAMPUS = "HYPERSCALER_CAMPUS"


class SiteCriterion(StrEnum):
    """Ten canonical evaluation criteria for national Indian site comparison."""

    DELIVERED_POWER_COST_RELIABILITY = "DELIVERED_POWER_COST_RELIABILITY"
    FIBRE_LATENCY_DIVERSITY = "FIBRE_LATENCY_DIVERSITY"
    AMBIENT_CLIMATE_COOLING_WATER = "AMBIENT_CLIMATE_COOLING_WATER"
    LAND_EXPANSION_READINESS = "LAND_EXPANSION_READINESS"
    ENTERPRISE_DEMAND_LIQUIDITY = "ENTERPRISE_DEMAND_LIQUIDITY"
    GPU_UTILISATION_OCCUPANCY = "GPU_UTILISATION_OCCUPANCY"
    CAPEX_OPEX_RELATIVE_INDEX = "CAPEX_OPEX_RELATIVE_INDEX"
    STATE_INCENTIVES_POLICY_RISK = "STATE_INCENTIVES_POLICY_RISK"
    PERMITTING_COMMISSIONING_RISK = "PERMITTING_COMMISSIONING_RISK"
    RISK_ADJUSTED_VIABILITY = "RISK_ADJUSTED_VIABILITY"


class IndianRegionCode(StrEnum):
    """Seven candidate Indian regions evaluated on an equal, unprivileged footing."""

    MUMBAI_PUNE = "MUMBAI_PUNE"
    HYDERABAD = "HYDERABAD"
    CHENNAI = "CHENNAI"
    NCR = "NCR"
    GUJARAT = "GUJARAT"
    BENGALURU = "BENGALURU"
    RAJASTHAN = "RAJASTHAN"


class CoolingArchitecture(StrEnum):
    """Facility cooling design class evaluated against regional water-stress gates."""

    EVAPORATIVE_OPEN = "EVAPORATIVE_OPEN"
    HYBRID_ADIABATIC = "HYBRID_ADIABATIC"
    CLOSED_LOOP_DRY_OR_DLC = "CLOSED_LOOP_DRY_OR_DLC"


class SiteHardGateMetrics(StrictModel):
    """Physical and operational metrics checked against disqualifying segment hard gates."""

    metro_enterprise_rtt_ms: SourcedMetric = Field(
        description="Round-trip fibre latency (ms) to primary metro/coastal enterprise IXP."
    )
    subsea_landing_diversity_count: SourcedMetric = Field(
        description="Count of independent diverse domestic/subsea fibre paths."
    )
    available_grid_capacity_mw: SourcedMetric = Field(
        description="Indicative substation / grid evacuation headroom in MW."
    )
    contiguous_expandable_land_acres: SourcedMetric = Field(
        description="Indicative contiguous multi-phase expandable land parcel size in acres."
    )
    water_stress_index: SourcedMetric = Field(
        description="Regional baseline water stress index on a 0-5 scale (>=4.0 extremely high)."
    )
    peak_summer_ambient_c: SourcedMetric = Field(
        description="Indicative peak dry-bulb summer ambient temperature in deg C."
    )
    estimated_commissioning_months: SourcedMetric = Field(
        description="Indicative months from land/grid lock to Ready-for-Service (RFS)."
    )

    def all_metrics(self) -> list[SourcedMetric]:
        """Return all hard-gate sourced metrics for evidence auditing."""
        return [
            self.metro_enterprise_rtt_ms,
            self.subsea_landing_diversity_count,
            self.available_grid_capacity_mw,
            self.contiguous_expandable_land_acres,
            self.water_stress_index,
            self.peak_summer_ambient_c,
            self.estimated_commissioning_months,
        ]


class CriterionAssessment(StrictModel):
    """Single criterion score (0-100) with uncertainty band, provenance, and risk notes."""

    criterion: SiteCriterion
    score: SourcedMetric = Field(
        description="Normalized 0-100 criterion score (with uncertainty band and provenance)."
    )
    rationale: str = Field(min_length=1)
    key_risks: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _validate_score_bounds(self) -> CriterionAssessment:
        if self.score.value is not None:
            if not (SCORE_MIN <= self.score.value <= SCORE_MAX):
                raise ValueError(
                    f"Criterion {self.criterion.value} score {self.score.value} must be in [0, 100]."
                )
        if self.score.uncertainty is not None:
            if not (SCORE_MIN <= self.score.uncertainty.low and self.score.uncertainty.high <= SCORE_MAX):
                raise ValueError(
                    f"Criterion {self.criterion.value} uncertainty band must lie within [0, 100]."
                )
        return self


class SiteCandidateProfile(StrictModel):
    """Complete candidate region profile for multi-segment national comparison."""

    site_id: str = Field(min_length=1, description="Unique candidate site identifier.")
    region_code: IndianRegionCode
    display_name: str = Field(min_length=1)
    state_or_ut: str = Field(min_length=1)
    cooling_architecture: CoolingArchitecture = Field(
        default=CoolingArchitecture.CLOSED_LOOP_DRY_OR_DLC,
        description="Facility cooling design assumed for water-sustainability gate screening.",
    )
    is_synthetic_e0_fixture: bool = Field(
        default=False,
        description="True when populated with synthetic E0 placeholder inputs.",
    )
    gate_metrics: SiteHardGateMetrics
    criterion_scores: dict[SiteCriterion, CriterionAssessment]

    @model_validator(mode="after")
    def _validate_all_criteria_present(self) -> SiteCandidateProfile:
        expected = set(SiteCriterion)
        present = set(self.criterion_scores.keys())
        missing = expected - present
        if missing:
            missing_names = sorted(c.value for c in missing)
            raise ValueError(
                f"Site {self.site_id!r} is missing required criterion assessments: {missing_names}."
            )
        for key, assessment in self.criterion_scores.items():
            if assessment.criterion != key:
                raise ValueError(
                    f"Site {self.site_id!r} criterion key {key.value} mismatches "
                    f"assessment.criterion {assessment.criterion.value}."
                )
        return self

    def all_sourced_metrics(self) -> list[SourcedMetric]:
        """Return every SourcedMetric attached to this site profile."""
        metrics = self.gate_metrics.all_metrics()
        metrics.extend(self.criterion_scores[c].score for c in SiteCriterion)
        return metrics


class SegmentGatePolicy(StrictModel):
    """Editable hard disqualifying gate thresholds for a deployment segment."""

    max_metro_rtt_ms: Decimal | None = Field(
        default=None,
        gt=0,
        description="Maximum acceptable round-trip fibre latency to metro/IXP (ms).",
    )
    min_route_diversity_count: Decimal | None = Field(
        default=None,
        ge=1,
        description="Minimum required independent domestic/subsea fibre route diversity count.",
    )
    min_grid_capacity_mw: Decimal | None = Field(
        default=None,
        gt=0,
        description="Minimum required substation/grid capacity headroom (MW).",
    )
    min_contiguous_land_acres: Decimal | None = Field(
        default=None,
        gt=0,
        description="Minimum required contiguous expandable land parcel (acres).",
    )
    max_water_stress_for_evaporative: Decimal = Field(
        default=Decimal("3.5"),
        ge=0,
        le=Decimal("5.0"),
        description=(
            "Water-stress threshold above which open evaporative or hybrid adiabatic "
            "cooling is disqualified unless CLOSED_LOOP_DRY_OR_DLC is mandated."
        ),
    )
    max_commissioning_months: Decimal | None = Field(
        default=None,
        gt=0,
        description="Maximum acceptable commissioning timeline to Ready-for-Service (months).",
    )
    min_criterion_score_floor: Decimal | None = Field(
        default=None,
        ge=0,
        le=Decimal("100"),
        description="Optional minimum criterion score floor across all 10 criteria.",
    )

    @field_validator(
        "max_metro_rtt_ms",
        "min_route_diversity_count",
        "min_grid_capacity_mw",
        "min_contiguous_land_acres",
        "max_water_stress_for_evaporative",
        "max_commissioning_months",
        "min_criterion_score_floor",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, value: object) -> Decimal | None:
        if value is None:
            return None
        return to_decimal(value)  # type: ignore[arg-type]


class SegmentWeightProfile(StrictModel):
    """Transparent, editable criterion weights and gate policy for one segment."""

    segment: DeploymentSegment
    profile_name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    weights: dict[SiteCriterion, Decimal]
    gate_policy: SegmentGatePolicy

    @field_validator("weights", mode="before")
    @classmethod
    def _coerce_weights(cls, value: object) -> object:
        if isinstance(value, dict):
            return {k: to_decimal(v) for k, v in value.items()}
        return value

    @model_validator(mode="after")
    def _validate_weights(self) -> SegmentWeightProfile:
        expected = set(SiteCriterion)
        present = set(self.weights.keys())
        if present != expected:
            missing = sorted(c.value for c in (expected - present))
            raise ValueError(
                f"SegmentWeightProfile for {self.segment.value} must specify all 10 criteria; "
                f"missing: {missing}."
            )
        for criterion, weight in self.weights.items():
            if weight < Decimal("0") or weight > Decimal("1"):
                raise ValueError(
                    f"Weight for {criterion.value} must be in [0, 1]; got {weight}."
                )
        total = sum(self.weights.values(), Decimal("0"))
        if abs(total - Decimal("1")) > WEIGHT_SUM_TOLERANCE:
            raise ValueError(
                f"Criterion weights for {self.segment.value} must sum to 1.00; got {total}."
            )
        return self


class HardGateEvaluation(StrictModel):
    """Result of evaluating a single disqualifying hard gate on a candidate site."""

    gate_id: str
    gate_name: str
    passed: bool
    observed_value: Decimal | None = None
    threshold_value: Decimal | None = None
    unit: str = ""
    reason: str


class SiteEvaluationRow(StrictModel):
    """Scored, gate-screened evaluation output for one candidate region."""

    site_id: str
    region_code: IndianRegionCode
    display_name: str
    state_or_ut: str
    cooling_architecture: CoolingArchitecture
    is_synthetic_e0_fixture: bool
    eligible_rank: int | None = Field(
        default=None,
        description="Rank among non-disqualified sites (1 = highest); None if disqualified.",
    )
    raw_score_rank: int = Field(
        ge=1,
        description="Unconstrained rank strictly by weighted_score_base (ignoring hard gates).",
    )
    disqualified: bool
    disqualification_reasons: list[str] = Field(default_factory=list)
    gate_results: list[HardGateEvaluation]
    weighted_score_low: Decimal
    weighted_score_base: Decimal
    weighted_score_high: Decimal
    criterion_contributions: dict[SiteCriterion, Decimal]
    lowest_evidence_grade: EvidenceGrade
    missing_evidence_count: int


class SegmentEvaluationResult(StrictModel):
    """Complete segment-specific comparison matrix with governance gates and audit trail."""

    segment: DeploymentSegment
    weight_profile: SegmentWeightProfile
    top_eligible_site_id: str | None
    top_eligible_region: IndianRegionCode | None
    ranked_sites: list[SiteEvaluationRow]
    evidence_gaps: list[str]
    governance: ValidationGateStatus
    audit: AuditRecord

    def to_json_payload(self) -> dict[str, Any]:
        """Export deterministic JSON-ready dictionary for UI / API reuse."""
        return self.model_dump(mode="json")


class WeightShockStep(StrictModel):
    """Single step in a one-way criterion weight sensitivity sweep."""

    target_criterion: SiteCriterion
    weight_delta: Decimal
    effective_target_weight: Decimal
    normalized_weights: dict[SiteCriterion, Decimal]
    top_eligible_site_id: str | None
    top_eligible_region: IndianRegionCode | None
    eligible_order: list[IndianRegionCode]
    scores_by_region: dict[IndianRegionCode, Decimal]


class WeightSensitivityReport(StrictModel):
    """Deterministic weight sensitivity analysis for one segment and criterion."""

    segment: DeploymentSegment
    target_criterion: SiteCriterion
    baseline_top_region: IndianRegionCode | None
    leader_changed: bool
    steps: list[WeightShockStep]
    audit: AuditRecord

    def to_json_payload(self) -> dict[str, Any]:
        """Export deterministic JSON-ready dictionary for UI / API reuse."""
        return self.model_dump(mode="json")


class SiteCounterfactualDelta(StrictModel):
    """Per-site ranking and score delta between baseline and counterfactual scenario."""

    region_code: IndianRegionCode
    display_name: str
    baseline_score: Decimal
    counterfactual_score: Decimal
    score_delta: Decimal
    baseline_eligible_rank: int | None
    counterfactual_eligible_rank: int | None
    baseline_disqualified: bool
    counterfactual_disqualified: bool
    disqualification_changed: bool


class CounterfactualTestResult(StrictModel):
    """Side-by-side comparison of baseline vs counterfactual weight/gate/cooling assumptions."""

    scenario_name: str
    description: str
    segment: DeploymentSegment
    baseline_top_region: IndianRegionCode | None
    counterfactual_top_region: IndianRegionCode | None
    leader_changed: bool
    baseline: SegmentEvaluationResult
    counterfactual: SegmentEvaluationResult
    site_deltas: list[SiteCounterfactualDelta]
    audit: AuditRecord

    def to_json_payload(self) -> dict[str, Any]:
        """Export deterministic JSON-ready dictionary for UI / API reuse."""
        return self.model_dump(mode="json")


def default_segment_weight_profiles() -> dict[DeploymentSegment, SegmentWeightProfile]:
    """Return transparent, editable default criterion weights and gates for all 4 segments."""
    return {
        DeploymentSegment.NEOCLOUD_INFERENCE: SegmentWeightProfile(
            segment=DeploymentSegment.NEOCLOUD_INFERENCE,
            profile_name="Neocloud Real-Time / Interactive Inference",
            description=(
                "Prioritises low metro/IXP fibre latency, enterprise/developer demand liquidity, "
                "high GPU occupancy, cooling stability, and rapid commissioning."
            ),
            weights={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: Decimal("0.10"),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: Decimal("0.22"),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: Decimal("0.10"),
                SiteCriterion.LAND_EXPANSION_READINESS: Decimal("0.03"),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: Decimal("0.16"),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: Decimal("0.14"),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: Decimal("0.08"),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: Decimal("0.03"),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: Decimal("0.08"),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: Decimal("0.06"),
            },
            gate_policy=SegmentGatePolicy(
                max_metro_rtt_ms=Decimal("15"),
                min_route_diversity_count=Decimal("2"),
                min_grid_capacity_mw=Decimal("5"),
                min_contiguous_land_acres=Decimal("2"),
                max_water_stress_for_evaporative=Decimal("3.5"),
                max_commissioning_months=Decimal("24"),
            ),
        ),
        DeploymentSegment.NEOCLOUD_TRAINING_BATCH: SegmentWeightProfile(
            segment=DeploymentSegment.NEOCLOUD_TRAINING_BATCH,
            profile_name="Neocloud Training & Latency-Tolerant Batch Compute",
            description=(
                "Prioritises low-cost reliable/renewable delivered power, multi-phase land "
                "expansion, qualitative CAPEX/OPEX efficiency, dry/DLC cooling sustainability, "
                "and state energy incentives; tolerates higher inland RTT."
            ),
            weights={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: Decimal("0.26"),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: Decimal("0.03"),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: Decimal("0.12"),
                SiteCriterion.LAND_EXPANSION_READINESS: Decimal("0.14"),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: Decimal("0.03"),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: Decimal("0.04"),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: Decimal("0.14"),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: Decimal("0.10"),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: Decimal("0.08"),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: Decimal("0.06"),
            },
            gate_policy=SegmentGatePolicy(
                max_metro_rtt_ms=Decimal("45"),
                min_route_diversity_count=Decimal("2"),
                min_grid_capacity_mw=Decimal("30"),
                min_contiguous_land_acres=Decimal("15"),
                max_water_stress_for_evaporative=Decimal("3.5"),
                max_commissioning_months=Decimal("30"),
            ),
        ),
        DeploymentSegment.ENTERPRISE_COLOCATION: SegmentWeightProfile(
            segment=DeploymentSegment.ENTERPRISE_COLOCATION,
            profile_name="Enterprise & Sovereign Colocation",
            description=(
                "Prioritises enterprise/BFSI contract liquidity, multi-carrier subsea/IXP "
                "interconnection, fast lease-up occupancy, and low execution/permitting risk."
            ),
            weights={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: Decimal("0.08"),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: Decimal("0.20"),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: Decimal("0.05"),
                SiteCriterion.LAND_EXPANSION_READINESS: Decimal("0.02"),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: Decimal("0.22"),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: Decimal("0.14"),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: Decimal("0.04"),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: Decimal("0.03"),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: Decimal("0.10"),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: Decimal("0.12"),
            },
            gate_policy=SegmentGatePolicy(
                max_metro_rtt_ms=Decimal("12"),
                min_route_diversity_count=Decimal("3"),
                min_grid_capacity_mw=Decimal("10"),
                min_contiguous_land_acres=Decimal("3"),
                max_water_stress_for_evaporative=Decimal("3.5"),
                max_commissioning_months=Decimal("24"),
            ),
        ),
        DeploymentSegment.HYPERSCALER_CAMPUS: SegmentWeightProfile(
            segment=DeploymentSegment.HYPERSCALER_CAMPUS,
            profile_name="Hyperscaler Multi-Phase Campus (100+ MW)",
            description=(
                "Prioritises contiguous multi-phase land, >=100 MW substation headroom, "
                "permitting predictability, policy execution track record, and backbone diversity."
            ),
            weights={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: Decimal("0.18"),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: Decimal("0.10"),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: Decimal("0.07"),
                SiteCriterion.LAND_EXPANSION_READINESS: Decimal("0.20"),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: Decimal("0.05"),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: Decimal("0.02"),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: Decimal("0.04"),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: Decimal("0.08"),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: Decimal("0.14"),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: Decimal("0.12"),
            },
            gate_policy=SegmentGatePolicy(
                max_metro_rtt_ms=Decimal("35"),
                min_route_diversity_count=Decimal("2"),
                min_grid_capacity_mw=Decimal("100"),
                min_contiguous_land_acres=Decimal("40"),
                max_water_stress_for_evaporative=Decimal("3.5"),
                max_commissioning_months=Decimal("36"),
            ),
        ),
    }


def _evaluate_hard_gates(
    site: SiteCandidateProfile,
    policy: SegmentGatePolicy,
) -> list[HardGateEvaluation]:
    """Evaluate all segment hard gates deterministically for a candidate site."""
    results: list[HardGateEvaluation] = []
    gm = site.gate_metrics

    def _check_max(
        gate_id: str,
        gate_name: str,
        metric: SourcedMetric,
        threshold: Decimal | None,
    ) -> None:
        if threshold is None:
            return
        if metric.missing_evidence or metric.value is None:
            results.append(
                HardGateEvaluation(
                    gate_id=gate_id,
                    gate_name=gate_name,
                    passed=False,
                    observed_value=None,
                    threshold_value=threshold,
                    unit=metric.unit,
                    reason=(
                        f"{gate_name} failed: missing evidence for {metric.metric_id} "
                        f"({metric.missing_evidence_reason or 'unmeasured'})."
                    ),
                )
            )
            return
        passed = metric.value <= threshold
        results.append(
            HardGateEvaluation(
                gate_id=gate_id,
                gate_name=gate_name,
                passed=passed,
                observed_value=metric.value,
                threshold_value=threshold,
                unit=metric.unit,
                reason=(
                    f"{gate_name} passed ({metric.value} {metric.unit} <= {threshold} {metric.unit})."
                    if passed
                    else f"{gate_name} FAILED ({metric.value} {metric.unit} > max {threshold} {metric.unit})."
                ),
            )
        )

    def _check_min(
        gate_id: str,
        gate_name: str,
        metric: SourcedMetric,
        threshold: Decimal | None,
    ) -> None:
        if threshold is None:
            return
        if metric.missing_evidence or metric.value is None:
            results.append(
                HardGateEvaluation(
                    gate_id=gate_id,
                    gate_name=gate_name,
                    passed=False,
                    observed_value=None,
                    threshold_value=threshold,
                    unit=metric.unit,
                    reason=(
                        f"{gate_name} failed: missing evidence for {metric.metric_id} "
                        f"({metric.missing_evidence_reason or 'unmeasured'})."
                    ),
                )
            )
            return
        passed = metric.value >= threshold
        results.append(
            HardGateEvaluation(
                gate_id=gate_id,
                gate_name=gate_name,
                passed=passed,
                observed_value=metric.value,
                threshold_value=threshold,
                unit=metric.unit,
                reason=(
                    f"{gate_name} passed ({metric.value} {metric.unit} >= {threshold} {metric.unit})."
                    if passed
                    else f"{gate_name} FAILED ({metric.value} {metric.unit} < min {threshold} {metric.unit})."
                ),
            )
        )

    _check_max("GATE-FIB-RTT", "Max Metro/IXP Fibre RTT", gm.metro_enterprise_rtt_ms, policy.max_metro_rtt_ms)
    _check_min(
        "GATE-FIB-DIV",
        "Min Fibre Route Diversity",
        gm.subsea_landing_diversity_count,
        policy.min_route_diversity_count,
    )
    _check_min("GATE-PWR-MW", "Min Grid Capacity Headroom", gm.available_grid_capacity_mw, policy.min_grid_capacity_mw)
    _check_min(
        "GATE-LND-ACRES",
        "Min Contiguous Expandable Land",
        gm.contiguous_expandable_land_acres,
        policy.min_contiguous_land_acres,
    )
    _check_max(
        "GATE-PRM-RFS",
        "Max Commissioning Timeline",
        gm.estimated_commissioning_months,
        policy.max_commissioning_months,
    )

    # Water sustainability / dry-cooling gate
    ws = gm.water_stress_index
    if ws.missing_evidence or ws.value is None:
        results.append(
            HardGateEvaluation(
                gate_id="GATE-WTR-COOL",
                gate_name="Water Sustainability / Dry-Cooling Mandate",
                passed=False,
                observed_value=None,
                threshold_value=policy.max_water_stress_for_evaporative,
                unit=ws.unit,
                reason="Water sustainability gate failed: missing water_stress_index evidence.",
            )
        )
    elif (
        ws.value > policy.max_water_stress_for_evaporative
        and site.cooling_architecture != CoolingArchitecture.CLOSED_LOOP_DRY_OR_DLC
    ):
        results.append(
            HardGateEvaluation(
                gate_id="GATE-WTR-COOL",
                gate_name="Water Sustainability / Dry-Cooling Mandate",
                passed=False,
                observed_value=ws.value,
                threshold_value=policy.max_water_stress_for_evaporative,
                unit=ws.unit,
                reason=(
                    f"Water sustainability gate FAILED: water stress {ws.value} > "
                    f"{policy.max_water_stress_for_evaporative} prohibits "
                    f"{site.cooling_architecture.value}; requires CLOSED_LOOP_DRY_OR_DLC."
                ),
            )
        )
    else:
        results.append(
            HardGateEvaluation(
                gate_id="GATE-WTR-COOL",
                gate_name="Water Sustainability / Dry-Cooling Mandate",
                passed=True,
                observed_value=ws.value,
                threshold_value=policy.max_water_stress_for_evaporative,
                unit=ws.unit,
                reason=(
                    f"Water sustainability gate passed (water stress {ws.value}, "
                    f"cooling={site.cooling_architecture.value})."
                ),
            )
        )

    # Optional criterion score floor gate
    if policy.min_criterion_score_floor is not None:
        breached: list[str] = []
        lowest_val: Decimal | None = None
        for criterion in SiteCriterion:
            score_metric = site.criterion_scores[criterion].score
            if score_metric.missing_evidence or score_metric.value is None:
                breached.append(f"{criterion.value}=MISSING")
            else:
                if lowest_val is None or score_metric.value < lowest_val:
                    lowest_val = score_metric.value
                if score_metric.value < policy.min_criterion_score_floor:
                    breached.append(f"{criterion.value}={score_metric.value}")
        passed = len(breached) == 0
        results.append(
            HardGateEvaluation(
                gate_id="GATE-SCORE-FLOOR",
                gate_name="Min Criterion Score Floor",
                passed=passed,
                observed_value=lowest_val,
                threshold_value=policy.min_criterion_score_floor,
                unit="score_0_100",
                reason=(
                    f"All criteria meet floor >= {policy.min_criterion_score_floor}."
                    if passed
                    else f"Min criterion score floor FAILED: {', '.join(breached)} < {policy.min_criterion_score_floor}."
                ),
            )
        )

    return results


def evaluate_sites_for_segment(
    sites: list[SiteCandidateProfile],
    segment: DeploymentSegment,
    *,
    weight_profile: SegmentWeightProfile | None = None,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> SegmentEvaluationResult:
    """Score, gate-screen, and rank candidate sites for a specific deployment segment.

    Applies zero hardcoded regional preference: every region is evaluated purely by
    the supplied criterion scores, uncertainty envelopes, weights, and hard gates.
    """
    if not sites:
        raise ValueError("sites must contain at least one SiteCandidateProfile.")
    site_ids = [s.site_id for s in sites]
    if len(site_ids) != len(set(site_ids)):
        raise ValueError("Duplicate site_id detected in candidate site list.")

    profile = weight_profile or default_segment_weight_profiles()[segment]
    if profile.segment != segment:
        raise ValueError(
            f"weight_profile.segment ({profile.segment.value}) does not match requested "
            f"segment ({segment.value})."
        )

    preliminary_rows: list[dict[str, Any]] = []
    all_metrics: list[SourcedMetric] = []
    all_source_ids: list[str] = []

    for site in sites:
        gate_results = _evaluate_hard_gates(site, profile.gate_policy)
        failed_gates = [g for g in gate_results if not g.passed]
        disqualified = len(failed_gates) > 0
        disq_reasons = [g.reason for g in failed_gates]

        low_sum = Decimal("0")
        base_sum = Decimal("0")
        high_sum = Decimal("0")
        contributions: dict[SiteCriterion, Decimal] = {}
        missing_count = 0

        site_metrics = site.all_sourced_metrics()
        all_metrics.extend(site_metrics)
        all_source_ids.extend(m.provenance.source_id for m in site_metrics)

        for m in site_metrics:
            if m.missing_evidence or m.value is None:
                missing_count += 1

        for criterion in SiteCriterion:
            w = profile.weights[criterion]
            score_metric = site.criterion_scores[criterion].score
            if score_metric.missing_evidence or score_metric.value is None:
                # Missing score contributes 0 conservatively and triggers explicit disqualification
                low_val = Decimal("0")
                base_val = Decimal("0")
                high_val = Decimal("0")
                if not disqualified:
                    disqualified = True
                disq_reasons.append(
                    f"Criterion {criterion.value} is missing evidence and cannot be scored."
                )
            else:
                base_val = score_metric.value
                if score_metric.uncertainty is not None:
                    low_val = score_metric.uncertainty.low
                    high_val = score_metric.uncertainty.high
                else:
                    low_val = base_val
                    high_val = base_val

            contrib_base = w * base_val
            contributions[criterion] = quantize_rate(contrib_base)
            low_sum += w * low_val
            base_sum += contrib_base
            high_sum += w * high_val

        site_grades = [m.provenance.evidence_grade for m in site_metrics]
        lowest_grade = min(site_grades, key=lambda g: list(EvidenceGrade).index(g))

        preliminary_rows.append(
            {
                "site": site,
                "gate_results": gate_results,
                "disqualified": disqualified,
                "disq_reasons": disq_reasons,
                "low": quantize_rate(low_sum),
                "base": quantize_rate(base_sum),
                "high": quantize_rate(high_sum),
                "contributions": contributions,
                "lowest_grade": lowest_grade,
                "missing_count": missing_count,
            }
        )

    # Unconstrained raw score rank (deterministic tie-break on site_id)
    raw_sorted = sorted(
        preliminary_rows,
        key=lambda r: (-r["base"], r["site"].site_id),
    )
    raw_rank_by_id = {r["site"].site_id: idx for idx, r in enumerate(raw_sorted, start=1)}

    # Eligible sites ranked first, then disqualified sites by descending raw score
    final_sorted = sorted(
        preliminary_rows,
        key=lambda r: (r["disqualified"], -r["base"], r["site"].site_id),
    )

    ranked_rows: list[SiteEvaluationRow] = []
    eligible_counter = 0
    for row in final_sorted:
        if not row["disqualified"]:
            eligible_counter += 1
            eligible_rank: int | None = eligible_counter
        else:
            eligible_rank = None

        site = row["site"]
        ranked_rows.append(
            SiteEvaluationRow(
                site_id=site.site_id,
                region_code=site.region_code,
                display_name=site.display_name,
                state_or_ut=site.state_or_ut,
                cooling_architecture=site.cooling_architecture,
                is_synthetic_e0_fixture=site.is_synthetic_e0_fixture,
                eligible_rank=eligible_rank,
                raw_score_rank=raw_rank_by_id[site.site_id],
                disqualified=row["disqualified"],
                disqualification_reasons=row["disq_reasons"],
                gate_results=row["gate_results"],
                weighted_score_low=row["low"],
                weighted_score_base=row["base"],
                weighted_score_high=row["high"],
                criterion_contributions=row["contributions"],
                lowest_evidence_grade=row["lowest_grade"],
                missing_evidence_count=row["missing_count"],
            )
        )

    top_eligible = next((r for r in ranked_rows if not r.disqualified), None)
    evidence_gaps = summarize_evidence_gaps(all_metrics, required_min_grade=EvidenceGrade.E3)

    all_grades = [m.provenance.evidence_grade for m in all_metrics]
    extra_blockers: list[str] = []
    if any(s.is_synthetic_e0_fixture for s in sites):
        extra_blockers.append(
            "Dataset contains synthetic E0 placeholder fixtures; prohibited for public comparative claims or site approval."
        )
    if top_eligible is None:
        extra_blockers.append(
            f"All candidate sites were disqualified under segment {segment.value} hard gates."
        )

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=all_grades,
        commercial_evidence_grades=all_grades,
        extra_blockers=extra_blockers,
    )
    audit = build_audit_record(
        module="intelligence.site_matrix.evaluate_sites_for_segment",
        input_payload={
            "segment": segment.value,
            "weight_profile": profile.model_dump(mode="json"),
            "sites": [s.model_dump(mode="json") for s in sites],
        },
        evidence_grades=all_grades,
        disclosure_tier=disclosure_tier,
        source_ids=all_source_ids,
        warnings=(
            [f"{len(evidence_gaps)} metric evidence gap(s) flagged below E3 or missing."]
            if evidence_gaps
            else []
        ),
    )

    return SegmentEvaluationResult(
        segment=segment,
        weight_profile=profile,
        top_eligible_site_id=top_eligible.site_id if top_eligible else None,
        top_eligible_region=top_eligible.region_code if top_eligible else None,
        ranked_sites=ranked_rows,
        evidence_gaps=evidence_gaps,
        governance=governance,
        audit=audit,
    )


def _normalize_weights_with_target(
    base_weights: dict[SiteCriterion, Decimal],
    target_criterion: SiteCriterion,
    new_target_weight: Decimal,
) -> dict[SiteCriterion, Decimal]:
    """Set target_criterion weight and proportionally re-normalize remaining criteria to exact 1.0."""
    clamped_target = max(Decimal("0"), min(Decimal("1"), to_decimal(new_target_weight)))
    others = [c for c in SiteCriterion if c != target_criterion]
    remaining_budget = Decimal("1") - clamped_target
    other_base_sum = sum((base_weights[c] for c in others), Decimal("0"))

    normalized: dict[SiteCriterion, Decimal] = {
        target_criterion: quantize_ratio(clamped_target),
    }

    if remaining_budget == Decimal("0"):
        for c in others:
            normalized[c] = quantize_ratio(Decimal("0"))
    elif other_base_sum == Decimal("0"):
        equal_share = remaining_budget / Decimal(len(others))
        for c in others:
            normalized[c] = quantize_ratio(equal_share)
    else:
        for c in others:
            normalized[c] = quantize_ratio(remaining_budget * (base_weights[c] / other_base_sum))

    # Reconcile any 1e-6 rounding residual deterministically onto the largest non-target weight
    residual = Decimal("1") - sum(normalized.values(), Decimal("0"))
    if residual != Decimal("0"):
        adjust_key = max(others, key=lambda c: (normalized[c], c.value))
        normalized[adjust_key] = normalized[adjust_key] + residual

    return normalized


def run_weight_sensitivity(
    sites: list[SiteCandidateProfile],
    segment: DeploymentSegment,
    *,
    target_criterion: SiteCriterion,
    weight_deltas: list[Decimal],
    base_profile: SegmentWeightProfile | None = None,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> WeightSensitivityReport:
    """Sweep weights on target_criterion and record exact ranking & leader shifts."""
    if not weight_deltas:
        raise ValueError("weight_deltas must contain at least one Decimal shock value.")

    profile = base_profile or default_segment_weight_profiles()[segment]
    baseline_eval = evaluate_sites_for_segment(
        sites, segment, weight_profile=profile, disclosure_tier=disclosure_tier
    )
    baseline_top = baseline_eval.top_eligible_region

    steps: list[WeightShockStep] = []
    leader_changed = False

    for raw_delta in weight_deltas:
        delta = to_decimal(raw_delta)
        shifted_target = profile.weights[target_criterion] + delta
        norm_weights = _normalize_weights_with_target(
            profile.weights, target_criterion, shifted_target
        )
        shocked_profile = SegmentWeightProfile(
            segment=segment,
            profile_name=f"{profile.profile_name} [shock {target_criterion.value} {delta:+}]",
            description=profile.description,
            weights=norm_weights,
            gate_policy=profile.gate_policy,
        )
        step_eval = evaluate_sites_for_segment(
            sites, segment, weight_profile=shocked_profile, disclosure_tier=disclosure_tier
        )
        if step_eval.top_eligible_region != baseline_top:
            leader_changed = True
        steps.append(
            WeightShockStep(
                target_criterion=target_criterion,
                weight_delta=delta,
                effective_target_weight=norm_weights[target_criterion],
                normalized_weights=norm_weights,
                top_eligible_site_id=step_eval.top_eligible_site_id,
                top_eligible_region=step_eval.top_eligible_region,
                eligible_order=[r.region_code for r in step_eval.ranked_sites if not r.disqualified],
                scores_by_region={r.region_code: r.weighted_score_base for r in step_eval.ranked_sites},
            )
        )

    all_grades = [m.provenance.evidence_grade for s in sites for m in s.all_sourced_metrics()]
    audit = build_audit_record(
        module="intelligence.site_matrix.run_weight_sensitivity",
        input_payload={
            "segment": segment.value,
            "target_criterion": target_criterion.value,
            "weight_deltas": [str(to_decimal(d)) for d in weight_deltas],
            "base_profile": profile.model_dump(mode="json"),
        },
        evidence_grades=all_grades,
        disclosure_tier=disclosure_tier,
    )

    return WeightSensitivityReport(
        segment=segment,
        target_criterion=target_criterion,
        baseline_top_region=baseline_top,
        leader_changed=leader_changed,
        steps=steps,
        audit=audit,
    )


def run_counterfactual_test(
    sites: list[SiteCandidateProfile],
    segment: DeploymentSegment,
    *,
    scenario_name: str,
    description: str,
    base_profile: SegmentWeightProfile | None = None,
    weight_overrides: dict[SiteCriterion, Decimal] | None = None,
    gate_policy_override: SegmentGatePolicy | None = None,
    site_cooling_overrides: dict[IndianRegionCode, CoolingArchitecture] | None = None,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> CounterfactualTestResult:
    """Compare baseline segment evaluation against an explicit counterfactual scenario."""
    profile = base_profile or default_segment_weight_profiles()[segment]
    baseline_eval = evaluate_sites_for_segment(
        sites, segment, weight_profile=profile, disclosure_tier=disclosure_tier
    )

    # Build counterfactual weight profile
    if weight_overrides:
        merged_weights = dict(profile.weights)
        for criterion, raw_w in weight_overrides.items():
            merged_weights[criterion] = to_decimal(raw_w)
        total_w = sum(merged_weights.values(), Decimal("0"))
        if abs(total_w - Decimal("1")) > WEIGHT_SUM_TOLERANCE:
            # Auto-normalize non-overridden criteria if overridden weights sum <= 1
            override_sum = sum((to_decimal(v) for v in weight_overrides.values()), Decimal("0"))
            if override_sum > Decimal("1"):
                raise ValueError(
                    f"Counterfactual weight_overrides sum to {override_sum} > 1.00."
                )
            untouched = [c for c in SiteCriterion if c not in weight_overrides]
            remaining = Decimal("1") - override_sum
            untouched_base = sum((profile.weights[c] for c in untouched), Decimal("0"))
            normalized: dict[SiteCriterion, Decimal] = {
                c: quantize_ratio(to_decimal(v)) for c, v in weight_overrides.items()
            }
            if untouched:
                if untouched_base == Decimal("0"):
                    share = remaining / Decimal(len(untouched))
                    for c in untouched:
                        normalized[c] = quantize_ratio(share)
                else:
                    for c in untouched:
                        normalized[c] = quantize_ratio(remaining * (profile.weights[c] / untouched_base))
                residual = Decimal("1") - sum(normalized.values(), Decimal("0"))
                if residual != Decimal("0"):
                    adjust_key = max(untouched, key=lambda c: (normalized[c], c.value))
                    normalized[adjust_key] = normalized[adjust_key] + residual
            merged_weights = normalized
    else:
        merged_weights = dict(profile.weights)

    cf_profile = SegmentWeightProfile(
        segment=segment,
        profile_name=f"{profile.profile_name} [Counterfactual: {scenario_name}]",
        description=description,
        weights=merged_weights,
        gate_policy=gate_policy_override or profile.gate_policy,
    )

    # Apply cooling overrides cleanly without mutating caller objects
    cf_sites: list[SiteCandidateProfile] = []
    cooling_map = site_cooling_overrides or {}
    for site in sites:
        if site.region_code in cooling_map:
            cf_sites.append(
                site.model_copy(update={"cooling_architecture": cooling_map[site.region_code]})
            )
        else:
            cf_sites.append(site)

    cf_eval = evaluate_sites_for_segment(
        cf_sites, segment, weight_profile=cf_profile, disclosure_tier=disclosure_tier
    )

    base_by_region = {r.region_code: r for r in baseline_eval.ranked_sites}
    cf_by_region = {r.region_code: r for r in cf_eval.ranked_sites}

    deltas: list[SiteCounterfactualDelta] = []
    for row in cf_eval.ranked_sites:
        b = base_by_region[row.region_code]
        c = cf_by_region[row.region_code]
        deltas.append(
            SiteCounterfactualDelta(
                region_code=row.region_code,
                display_name=row.display_name,
                baseline_score=b.weighted_score_base,
                counterfactual_score=c.weighted_score_base,
                score_delta=quantize_rate(c.weighted_score_base - b.weighted_score_base),
                baseline_eligible_rank=b.eligible_rank,
                counterfactual_eligible_rank=c.eligible_rank,
                baseline_disqualified=b.disqualified,
                counterfactual_disqualified=c.disqualified,
                disqualification_changed=(b.disqualified != c.disqualified),
            )
        )

    all_grades = [m.provenance.evidence_grade for s in cf_sites for m in s.all_sourced_metrics()]
    audit = build_audit_record(
        module="intelligence.site_matrix.run_counterfactual_test",
        input_payload={
            "scenario_name": scenario_name,
            "segment": segment.value,
            "baseline_sha256": baseline_eval.audit.input_sha256,
            "counterfactual_sha256": cf_eval.audit.input_sha256,
        },
        evidence_grades=all_grades,
        disclosure_tier=disclosure_tier,
    )

    return CounterfactualTestResult(
        scenario_name=scenario_name,
        description=description,
        segment=segment,
        baseline_top_region=baseline_eval.top_eligible_region,
        counterfactual_top_region=cf_eval.top_eligible_region,
        leader_changed=(baseline_eval.top_eligible_region != cf_eval.top_eligible_region),
        baseline=baseline_eval,
        counterfactual=cf_eval,
        site_deltas=deltas,
        audit=audit,
    )


# ---------------------------------------------------------------------------
# E0 Synthetic National Site Comparison Fixtures (Clearly Labelled E0 Only)
# ---------------------------------------------------------------------------


def _e0_provenance(source_id: str, title: str, notes: str) -> EvidenceProvenance:
    return EvidenceProvenance(
        source_id=source_id,
        source_title=title,
        publisher="TSCL Synthetic E0 Fixture (UNVERIFIED)",
        as_of_date=date(2026, 11, 30),
        evidence_grade=EvidenceGrade.E0,
        disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
        is_synthetic_placeholder=True,
        notes=notes,
    )


def _e0_metric(
    *,
    metric_id: str,
    metric_name: str,
    unit: str,
    low: str,
    base: str,
    high: str,
    source_id: str,
    qualitative_only: bool = False,
    notes: str = "Synthetic E0 placeholder for methodology and sensitivity testing only.",
) -> SourcedMetric:
    prov = _e0_provenance(source_id, f"E0 Placeholder: {metric_name}", notes)
    band = UncertaintyBand(
        low=Decimal(low),
        base=Decimal(base),
        high=Decimal(high),
        unit=unit,
        confidence_note="Synthetic E0 illustrative uncertainty band (pending E3/E4 primary sources).",
    )
    return SourcedMetric(
        metric_id=metric_id,
        metric_name=metric_name,
        unit=unit,
        value=Decimal(base),
        uncertainty=band,
        provenance=prov,
        missing_evidence=False,
        qualitative_only=qualitative_only,
    )


def _build_e0_site(
    *,
    site_id: str,
    region_code: IndianRegionCode,
    display_name: str,
    state_or_ut: str,
    cooling_architecture: CoolingArchitecture,
    rtt_ms: tuple[str, str, str],
    routes: tuple[str, str, str],
    grid_mw: tuple[str, str, str],
    land_acres: tuple[str, str, str],
    water_stress: tuple[str, str, str],
    peak_temp_c: tuple[str, str, str],
    comm_months: tuple[str, str, str],
    scores: dict[SiteCriterion, tuple[str, str, str, str, list[str]]],
) -> SiteCandidateProfile:
    prefix = region_code.value.lower()
    src_gate = f"SRC-E0-SITE-{region_code.value}-GATE"
    gate_metrics = SiteHardGateMetrics(
        metro_enterprise_rtt_ms=_e0_metric(
            metric_id=f"{prefix}_metro_rtt_ms",
            metric_name="Metro/IXP Round-Trip Fibre Latency (E0)",
            unit="ms",
            low=rtt_ms[0],
            base=rtt_ms[1],
            high=rtt_ms[2],
            source_id=src_gate,
        ),
        subsea_landing_diversity_count=_e0_metric(
            metric_id=f"{prefix}_route_diversity",
            metric_name="Diverse Domestic/Subsea Fibre Routes (E0)",
            unit="routes",
            low=routes[0],
            base=routes[1],
            high=routes[2],
            source_id=src_gate,
        ),
        available_grid_capacity_mw=_e0_metric(
            metric_id=f"{prefix}_grid_mw",
            metric_name="Indicative Grid Substation Headroom (E0)",
            unit="MW",
            low=grid_mw[0],
            base=grid_mw[1],
            high=grid_mw[2],
            source_id=src_gate,
        ),
        contiguous_expandable_land_acres=_e0_metric(
            metric_id=f"{prefix}_land_acres",
            metric_name="Indicative Contiguous Expandable Land (E0)",
            unit="acres",
            low=land_acres[0],
            base=land_acres[1],
            high=land_acres[2],
            source_id=src_gate,
        ),
        water_stress_index=_e0_metric(
            metric_id=f"{prefix}_water_stress",
            metric_name="Regional Baseline Water Stress Index (E0)",
            unit="index_0_5",
            low=water_stress[0],
            base=water_stress[1],
            high=water_stress[2],
            source_id=src_gate,
        ),
        peak_summer_ambient_c=_e0_metric(
            metric_id=f"{prefix}_peak_ambient_c",
            metric_name="Indicative Peak Summer Dry-Bulb Ambient (E0)",
            unit="deg_c",
            low=peak_temp_c[0],
            base=peak_temp_c[1],
            high=peak_temp_c[2],
            source_id=src_gate,
        ),
        estimated_commissioning_months=_e0_metric(
            metric_id=f"{prefix}_commissioning_months",
            metric_name="Indicative Commissioning Timeline to RFS (E0)",
            unit="months",
            low=comm_months[0],
            base=comm_months[1],
            high=comm_months[2],
            source_id=src_gate,
        ),
    )

    assessments: dict[SiteCriterion, CriterionAssessment] = {}
    for criterion in SiteCriterion:
        low, base, high, rationale, risks = scores[criterion]
        is_qualitative = criterion == SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX
        notes = (
            "Qualitative E0 relative index placeholder ONLY; zero vendor CAPEX/OPEX quotes fabricated."
            if is_qualitative
            else "Synthetic E0 illustrative score placeholder pending primary E3/E4 source verification."
        )
        assessments[criterion] = CriterionAssessment(
            criterion=criterion,
            score=_e0_metric(
                metric_id=f"{prefix}_{criterion.value.lower()}",
                metric_name=f"{criterion.value} (E0)",
                unit="score_0_100",
                low=low,
                base=base,
                high=high,
                source_id=f"SRC-E0-SITE-{region_code.value}-{criterion.value}",
                qualitative_only=is_qualitative,
                notes=notes,
            ),
            rationale=rationale,
            key_risks=risks,
        )

    return SiteCandidateProfile(
        site_id=site_id,
        region_code=region_code,
        display_name=display_name,
        state_or_ut=state_or_ut,
        cooling_architecture=cooling_architecture,
        is_synthetic_e0_fixture=True,
        gate_metrics=gate_metrics,
        criterion_scores=assessments,
    )


def e0_india_site_fixtures(
    *,
    default_cooling: CoolingArchitecture = CoolingArchitecture.CLOSED_LOOP_DRY_OR_DLC,
) -> list[SiteCandidateProfile]:
    """Return clearly labelled E0 synthetic placeholder profiles for 7 Indian regions.

    Rajasthan is modelled strictly as an unprivileged candidate alongside Mumbai/Pune,
    Hyderabad, Chennai, NCR, Gujarat, and Bengaluru. All values are synthetic E0
    placeholders for schema, gate, and counterfactual sensitivity validation only.
    """
    return [
        _build_e0_site(
            site_id="IN-MH-MUMBAI-PUNE-E0",
            region_code=IndianRegionCode.MUMBAI_PUNE,
            display_name="Mumbai / Pune (Maharashtra) [E0 Placeholder]",
            state_or_ut="Maharashtra",
            cooling_architecture=default_cooling,
            rtt_ms=("1.5", "2.0", "3.5"),
            routes=("5", "6", "7"),
            grid_mw=("80", "120", "160"),
            land_acres=("25", "42", "55"),
            water_stress=("2.6", "3.0", "3.5"),
            peak_temp_c=("36", "39", "42"),
            comm_months=("18", "21", "26"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "50", "58", "66",
                    "High grid reliability offset by elevated industrial electricity tariffs in Maharashtra.",
                    ["High open-access cross-subsidy / tariff volatility"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "90", "95", "98",
                    "Primary Indian west-coast subsea cable landing and IXP interconnection hub.",
                    ["Metro duct congestion in core Mumbai corridors"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "55", "62", "68",
                    "Moderate peak dry-bulb temperatures offset by coastal humidity and corrosion.",
                    ["High coastal wet-bulb humidity in monsoon"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "40", "48", "56",
                    "Constrained and costly contiguous land in Navi Mumbai; better expansion in Pune.",
                    ["Severe land scarcity for 100+ MW single-campus builds"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "88", "94", "98",
                    "Deepest BFSI, enterprise, and cloud interconnection demand pool in India.",
                    ["Competitive supply from established colocation incumbents"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "82", "90", "95",
                    "Strongest inference and multi-tenant lease-up velocity potential.",
                    ["Price competition on standard enterprise colo"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "44", "52", "60",
                    "Qualitative E0 relative index: elevated land/construction and power OPEX.",
                    ["Unverified without E3 EPC and utility quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "64", "72", "78",
                    "Established IT/DC policy framework with moderate disbursement lag risk.",
                    ["Subsidy realization timelines vary by industrial zone"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "68", "76", "82",
                    "Mature permitting ecosystem and deep contractor/EPC vendor bench.",
                    ["High-voltage bay allocation queues in Navi Mumbai"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "75", "82", "88",
                    "Low execution risk for colo and inference; constrained for low-cost mega-training.",
                    ["Margin compression under high landed power cost"],
                ),
            },
        ),
        _build_e0_site(
            site_id="IN-TG-HYDERABAD-E0",
            region_code=IndianRegionCode.HYDERABAD,
            display_name="Hyderabad (Telangana) [E0 Placeholder]",
            state_or_ut="Telangana",
            cooling_architecture=default_cooling,
            rtt_ms=("8", "10", "13"),
            routes=("3", "4", "5"),
            grid_mw=("110", "150", "200"),
            land_acres=("55", "75", "100"),
            water_stress=("3.0", "3.4", "3.9"),
            peak_temp_c=("40", "42", "45"),
            comm_months=("19", "22", "26"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "70", "78", "84",
                    "Balanced industrial power tariff and strong grid stability across IT/DC corridors.",
                    ["Peak summer demand growth across hyperscaler zones"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "72", "78", "84",
                    "Strong domestic fibre backbone to Mumbai and Chennai subsea stations; inland hub.",
                    ["No direct subsea landing; depends on terrestrial diversity"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "58", "66", "72",
                    "Hot dry summers with moderate-high water stress; dry/hybrid cooling recommended.",
                    ["Summer PUE penalty during April-May peaks"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "76", "84", "90",
                    "Strong availability of contiguous industrial/IT park parcels for multi-phase campuses.",
                    ["Rising land pricing in established hyperscaler clusters"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "74", "80", "86",
                    "Major GCC, pharma, SaaS, and hyperscaler cloud region hub.",
                    ["Secondary to Mumbai for BFSI ultra-low-latency trading"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "70", "78", "84",
                    "Healthy mix of hyperscaler anchor demand and enterprise AI workloads.",
                    ["Dependent on anchor tenant contracting for large builds"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "68", "76", "82",
                    "Qualitative E0 relative index: balanced land, EPC, and power operating profile.",
                    ["Unverified without E3 EPC and utility quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "78", "86", "92",
                    "Proven single-window state DC policy execution track record.",
                    ["Policy continuity across state electoral cycles"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "78", "86", "92",
                    "Streamlined TS-iPASS style approvals and experienced hyperscaler EPC ecosystem.",
                    ["Substation lead times for >100 MW expansions"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "78", "84", "90",
                    "Strong all-round risk-adjusted profile, particularly for hyperscaler campuses.",
                    ["Inland subsea backhaul dependency"],
                ),
            },
        ),
        _build_e0_site(
            site_id="IN-TN-CHENNAI-E0",
            region_code=IndianRegionCode.CHENNAI,
            display_name="Chennai (Tamil Nadu) [E0 Placeholder]",
            state_or_ut="Tamil Nadu",
            cooling_architecture=default_cooling,
            rtt_ms=("3", "4", "6"),
            routes=("4", "5", "6"),
            grid_mw=("80", "110", "140"),
            land_acres=("30", "45", "60"),
            water_stress=("3.4", "3.8", "4.3"),
            peak_temp_c=("39", "41", "44"),
            comm_months=("19", "22", "27"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "62", "70", "76",
                    "Competitive renewable wind/solar access tempered by state DISCOM reliability variance.",
                    ["Open-access banking and wheeling regulatory changes"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "84", "90", "95",
                    "Premier east-coast subsea cable landing station serving Singapore/APAC routes.",
                    ["Cyclone resilience required for coastal cable landing stations"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "50", "58", "65",
                    "High year-round coastal heat/humidity, flood risk, and municipal water stress.",
                    ["Flooding/cyclone drainage and salt-air corrosion"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "56", "64", "72",
                    "Available industrial corridors (Ambattur/SIPCOT) with flood-elevation screening required.",
                    ["Flood-plain constraints limit prime contiguous parcels"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "68", "76", "82",
                    "Strong manufacturing, SaaS, and APAC cloud/CDN demand.",
                    ["Smaller domestic BFSI hub than Mumbai/NCR"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "68", "76", "82",
                    "Solid subsea-driven cloud/inference occupancy potential.",
                    ["Needs anchor agreements for multi-MW GPU halls"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "62", "70", "76",
                    "Qualitative E0 relative index: moderate land/build cost with coastal hardening CAPEX.",
                    ["Unverified without E3 EPC and utility quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "66", "74", "80",
                    "Supportive TN data-centre policy with moderate execution track record.",
                    ["Incentive processing timelines"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "66", "74", "80",
                    "Established industrial permitting; coastal/flood environmental clearances add scrutiny.",
                    ["Monsoon construction disruption risk"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "66", "74", "80",
                    "Strong subsea inference and regional hub; physical climate risk must be engineered.",
                    ["Cyclone and flooding tail risk"],
                ),
            },
        ),
        _build_e0_site(
            site_id="IN-NCR-UP-HR-E0",
            region_code=IndianRegionCode.NCR,
            display_name="NCR (Uttar Pradesh / Haryana) [E0 Placeholder]",
            state_or_ut="Uttar Pradesh / Haryana",
            cooling_architecture=default_cooling,
            rtt_ms=("4", "6", "9"),
            routes=("3", "4", "5"),
            grid_mw=("90", "120", "160"),
            land_acres=("35", "50", "70"),
            water_stress=("3.7", "4.1", "4.5"),
            peak_temp_c=("44", "46", "48"),
            comm_months=("20", "23", "28"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "58", "66", "72",
                    "Improving bulk substation capacity in Greater Noida; high summer peak grid stress.",
                    ["Extreme summer grid peak tariffs and diesel backup hours"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "76", "82", "88",
                    "Major northern domestic IXP and government/enterprise fibre aggregation point.",
                    ["Inland; relies on terrestrial backhaul to Mumbai/Chennai subsea"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "42", "50", "58",
                    "Extreme summer heat, severe seasonal air quality/particulates, and high water stress.",
                    ["Air-filtration fouling, summer thermal derating, groundwater limits"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "60", "68", "76",
                    "Dedicated data-centre park allocations in Greater Noida / YEIDA.",
                    ["Land allotment compliance milestones"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "78", "84", "90",
                    "High sovereign, public-sector, and north-India enterprise demand.",
                    ["Longer public-sector procurement cycles"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "72", "80", "86",
                    "Strong sovereign/enterprise AI and colocation absorption.",
                    ["Seasonality and contract ramp timing"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "60", "68", "74",
                    "Qualitative E0 relative index: moderate land cost offset by cooling/power OPEX.",
                    ["Unverified without E3 EPC and utility quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "70", "78", "84",
                    "Aggressive UP Data Centre Policy capital and interest subsidies.",
                    ["Subsidy disbursement lag and compliance audits"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "64", "72", "78",
                    "Established Noida/Greater Noida DC parks; GRAP pollution construction bans can delay works.",
                    ["Seasonal NCR construction halts under air-quality restrictions"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "64", "72", "78",
                    "Strong northern enterprise/sovereign market with climate/water engineering obligations.",
                    ["Air quality, summer heat, and water-stress exposure"],
                ),
            },
        ),
        _build_e0_site(
            site_id="IN-GJ-GIFT-DHOLERA-E0",
            region_code=IndianRegionCode.GUJARAT,
            display_name="Gujarat (GIFT City / Dholera) [E0 Placeholder]",
            state_or_ut="Gujarat",
            cooling_architecture=default_cooling,
            rtt_ms=("9", "11", "15"),
            routes=("2", "3", "4"),
            grid_mw=("140", "200", "260"),
            land_acres=("75", "110", "150"),
            water_stress=("3.4", "3.8", "4.2"),
            peak_temp_c=("43", "45", "47"),
            comm_months=("20", "24", "30"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "78", "86", "92",
                    "Strong industrial grid reliability and competitive hybrid wind-solar open-access power.",
                    ["Greenfield transmission phasing in Dholera SIR"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "64", "72", "78",
                    "Good terrestrial proximity to Mumbai subsea cables; GIFT City IFSC international links.",
                    ["Lower native carrier hotel density than Mumbai/Chennai"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "50", "58", "64",
                    "Hot summers and elevated water stress require closed-loop dry or DLC cooling.",
                    ["Peak summer ambient thermal PUE penalty"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "82", "90", "95",
                    "Large contiguous greenfield industrial land availability in Dholera and Sanand corridors.",
                    ["Supporting ecosystem still maturing in greenfield SIR"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "56", "64", "72",
                    "Growing IFSC/fintech and industrial demand, but smaller native AI/colo base than Mumbai/Bengaluru.",
                    ["Requires remote/national customer acquisition for GPU clouds"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "60", "68", "75",
                    "Well suited to contracted training/batch clusters; slower walk-in retail inference.",
                    ["Occupancy risk without pre-committed compute anchor"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "74", "82", "88",
                    "Qualitative E0 relative index: favourable power and greenfield land economics.",
                    ["Unverified without E3 EPC and utility quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "80", "88", "93",
                    "Strong industrial execution track record and Gujarat IT/ITeS & renewable policies.",
                    ["Zone-specific eligibility conditions (GIFT vs Dholera)"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "72", "80", "86",
                    "Predictable industrial permitting; greenfield civil infra lead times in Dholera.",
                    ["Greenfield utility completion schedules"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "68", "76", "82",
                    "Strong contender for training/batch and hyperscaler campuses; lower native inference liquidity.",
                    ["Demand concentration risk without anchor off-take"],
                ),
            },
        ),
        _build_e0_site(
            site_id="IN-KA-BENGALURU-E0",
            region_code=IndianRegionCode.BENGALURU,
            display_name="Bengaluru (Karnataka) [E0 Placeholder]",
            state_or_ut="Karnataka",
            cooling_architecture=default_cooling,
            rtt_ms=("4", "5", "8"),
            routes=("3", "4", "5"),
            grid_mw=("40", "60", "85"),
            land_acres=("10", "18", "28"),
            water_stress=("3.5", "3.9", "4.4"),
            peak_temp_c=("34", "36", "39"),
            comm_months=("17", "20", "24"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "54", "62", "68",
                    "Higher industrial tariff and metro substation congestion in prime IT corridors.",
                    ["BESCOM feeder congestion and high open-access charges"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "78", "84", "90",
                    "Dense enterprise/cloud IXP interconnectivity with strong links to Chennai and Mumbai.",
                    ["Inland metro; relies on coastal subsea backhaul"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "74", "82", "88",
                    "Mildest year-round ambient climate among major Indian hubs (strong free-cooling potential), "
                    "though municipal water scarcity mandates dry/closed-loop cooling.",
                    ["Acute urban water stress prohibits open evaporative cooling"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "36", "45", "54",
                    "Tight, expensive metro land restricts >40-acre single-campus hyperscaler builds.",
                    ["Constrained contiguous land for mega-campuses"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "86", "92", "96",
                    "Deepest AI startup, SaaS, GCC, and ML developer ecosystem in India.",
                    ["Competitive cloud availability-zone presence"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "86", "92", "96",
                    "Highest potential GPU inference and developer workload demand density.",
                    ["Price sensitivity among early-stage AI startups"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "56", "64", "70",
                    "Qualitative E0 relative index: favourable cooling PUE offset by metro land/power cost.",
                    ["Unverified without E3 EPC and utility quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "60", "68", "74",
                    "Established IT/DC policy framework with moderate incentive differentiation.",
                    ["Lower capital subsidy intensity outside Tier-2 Karnataka"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "66", "74", "80",
                    "Strong local technical/EPC talent; metro utility and traffic/civil bottlenecks.",
                    ["Substation upgrade delays in core tech parks"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "70", "78", "84",
                    "Top-tier for Neocloud inference pods; physically constrained for 100+ MW hyperscaler campuses.",
                    ["Grid and land scaling ceiling in metro core"],
                ),
            },
        ),
        _build_e0_site(
            site_id="IN-RJ-CORRIDOR-E0",
            region_code=IndianRegionCode.RAJASTHAN,
            display_name="Rajasthan (Jaipur / Jodhpur / Barmer Corridor) [E0 Placeholder - Unprivileged]",
            state_or_ut="Rajasthan",
            cooling_architecture=default_cooling,
            rtt_ms=("15.5", "18.0", "24.0"),
            routes=("2", "2", "3"),
            grid_mw=("160", "250", "350"),
            land_acres=("90", "130", "200"),
            water_stress=("4.3", "4.6", "4.9"),
            peak_temp_c=("46", "48", "50"),
            comm_months=("24", "28", "36"),
            scores={
                SiteCriterion.DELIVERED_POWER_COST_RELIABILITY: (
                    "84", "92", "96",
                    "India's strongest solar/hybrid renewable resource and lowest indicative energy cost; "
                    "requires firming/BESS or grid banking verification.",
                    ["Intermittency/firming cost and ISTS/RVPNL evacuation curtailment risk"],
                ),
                SiteCriterion.FIBRE_LATENCY_DIVERSITY: (
                    "40", "48", "56",
                    "Inland corridor with higher RTT to coastal subsea landing stations and thinner carrier hotel density.",
                    ["Fails ultra-low-latency inference and enterprise colo latency gates"],
                ),
                SiteCriterion.AMBIENT_CLIMATE_COOLING_WATER: (
                    "30", "38", "46",
                    "Extreme desert summer ambient heat (46-50 C), dust/sandstorms, and acute water scarcity "
                    "(water stress 4.6/5.0); strictly mandates closed-loop dry cooling or DLC.",
                    ["High summer PUE derating; hard-disqualified if evaporative cooling is used"],
                ),
                SiteCriterion.LAND_EXPANSION_READINESS: (
                    "88", "95", "98",
                    "Abundant low-cost contiguous land for multi-hundred-MW renewable-coupled campuses.",
                    ["Greenfield site development and utility access road/substation works"],
                ),
                SiteCriterion.ENTERPRISE_DEMAND_LIQUIDITY: (
                    "34", "42", "50",
                    "Limited native enterprise, BFSI, and hyperscaler interconnection demand compared to Tier-1 hubs.",
                    ["Cannot rely on local walk-in enterprise colo demand"],
                ),
                SiteCriterion.GPU_UTILISATION_OCCUPANCY: (
                    "42", "50", "58",
                    "High occupancy risk without long-term anchor training/batch off-take contracts.",
                    ["Stranded-capacity risk if built speculatively without pre-commitments"],
                ),
                SiteCriterion.CAPEX_OPEX_RELATIVE_INDEX: (
                    "76", "84", "90",
                    "Qualitative E0 relative index: low land/energy cost partially offset by high-ambient dry-cooling CAPEX.",
                    ["Unverified without E3 EPC, dry-chiller/DLC, and PPA quotes"],
                ),
                SiteCriterion.STATE_INCENTIVES_POLICY_RISK: (
                    "74", "82", "88",
                    "Attractive renewable and state industrial/DC incentives subject to policy execution.",
                    ["Open-access/banking policy changes and subsidy disbursement lag"],
                ),
                SiteCriterion.PERMITTING_COMMISSIONING_RISK: (
                    "54", "62", "70",
                    "Longer greenfield commissioning timeline, sparse local DC EPC bench, and transmission lead times.",
                    ["Commissioning delays and specialized O&M talent attraction"],
                ),
                SiteCriterion.RISK_ADJUSTED_VIABILITY: (
                    "50", "58", "66",
                    "Unprivileged candidate: unviable for low-latency inference/enterprise colo; "
                    "viable ONLY for contracted, latency-tolerant training/batch with mandated dry/DLC cooling.",
                    ["High execution, cooling, latency, and demand-origination risk"],
                ),
            },
        ),
    ]


__all__ = [
    "CoolingArchitecture",
    "CounterfactualTestResult",
    "CriterionAssessment",
    "DeploymentSegment",
    "HardGateEvaluation",
    "IndianRegionCode",
    "SegmentEvaluationResult",
    "SegmentGatePolicy",
    "SegmentWeightProfile",
    "SiteCandidateProfile",
    "SiteCounterfactualDelta",
    "SiteCriterion",
    "SiteEvaluationRow",
    "SiteHardGateMetrics",
    "WeightSensitivityReport",
    "WeightShockStep",
    "default_segment_weight_profiles",
    "e0_india_site_fixtures",
    "evaluate_sites_for_segment",
    "run_counterfactual_test",
    "run_weight_sensitivity",
]
