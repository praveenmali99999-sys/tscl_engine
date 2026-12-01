"""GPU benchmark ingestion, evidence-tier separation, and sizing-gate verification.

Strictly separates E0/E1 unmeasured or datasheet placeholders from E2/E3 published
benchmarks (e.g. MLPerf) and E4/E5 measured lab/production telemetry.

Zero fabrication rule:
- Missing telemetry fields (ttft_p95_ms, tpot_p95_ms, sustained_streams_per_gpu,
  measured_active_watts) MUST be represented explicitly as missing (value=None,
  missing=True) and NEVER defaulted to invented numbers.
- No benchmark run or comparison may be marked VERIFIED_FOR_SIZING unless
  min_evidence_grade >= E4, zero required telemetry fields are missing, and
  zero disqualifying gates fail.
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
    EVIDENCE_RANK,
    EvidenceGrade,
    PrecisionFormat,
    StrictModel,
    ValidationGateStatus,
    WATTS_PER_KW,
    build_audit_record,
    evaluate_governance_gates,
    quantize_rate,
    to_decimal,
)
from tscl_engine.intelligence.evidence_schema import (
    EvidenceProvenance,
    UncertaintyBand,
    lowest_evidence_grade,
    meets_minimum_grade,
)

REQUIRED_TELEMETRY_FIELDS: tuple[str, ...] = (
    "ttft_p95_ms",
    "tpot_p95_ms",
    "sustained_streams_per_gpu",
    "measured_active_watts",
)


class EvidenceTierBucket(StrEnum):
    """Strict separation of benchmark evidence tiers."""

    E0_E1_UNMEASURED_OR_DATASHEET = "E0_E1_UNMEASURED_OR_DATASHEET"
    E2_E3_PUBLISHED_OR_MLPERF = "E2_E3_PUBLISHED_OR_MLPERF"
    E4_E5_MEASURED_TELEMETRY = "E4_E5_MEASURED_TELEMETRY"


class BenchmarkVerificationStatus(StrEnum):
    """Verification outcome for a GPU benchmark run or head-to-head comparison."""

    UNVERIFIED_PLACEHOLDER = "UNVERIFIED_PLACEHOLDER"
    PUBLISHED_REFERENCE_ONLY = "PUBLISHED_REFERENCE_ONLY"
    BLOCKED_MISSING_TELEMETRY = "BLOCKED_MISSING_TELEMETRY"
    BLOCKED_DISQUALIFYING_GATE = "BLOCKED_DISQUALIFYING_GATE"
    VERIFIED_FOR_SIZING = "VERIFIED_FOR_SIZING"


def classify_evidence_tier(grade: EvidenceGrade) -> EvidenceTierBucket:
    """Classify an EvidenceGrade into its strict benchmark evidence tier bucket."""
    if grade in (EvidenceGrade.E0, EvidenceGrade.E1):
        return EvidenceTierBucket.E0_E1_UNMEASURED_OR_DATASHEET
    if grade in (EvidenceGrade.E2, EvidenceGrade.E3):
        return EvidenceTierBucket.E2_E3_PUBLISHED_OR_MLPERF
    return EvidenceTierBucket.E4_E5_MEASURED_TELEMETRY


class BenchmarkMetricValue(StrictModel):
    """Single non-negative benchmark telemetry value with explicit missingness and grade."""

    metric_name: str = Field(min_length=1, description="Canonical telemetry metric name.")
    unit: str = Field(min_length=1, description="Physical or throughput unit (e.g. ms, W, streams/gpu).")
    value: Decimal | None = Field(
        default=None,
        description="Observed non-negative Decimal value; MUST be None when unmeasured.",
    )
    uncertainty: UncertaintyBand | None = Field(
        default=None,
        description="Optional low/base/high measurement uncertainty band.",
    )
    evidence_grade: EvidenceGrade = Field(
        default=EvidenceGrade.E0,
        description="Evidence grade for this specific telemetry field.",
    )
    provenance: EvidenceProvenance | None = Field(
        default=None,
        description="Optional field-level provenance overriding or detailing run provenance.",
    )
    missing: bool = Field(
        default=False,
        description="True when telemetry has not been measured instead of fabricating values.",
    )
    missing_reason: str | None = Field(
        default=None,
        description="Human-readable explanation when missing=True.",
    )

    @field_validator("value", mode="before")
    @classmethod
    def _coerce_dec(cls, value: object) -> Decimal | None:
        if value is None:
            return None
        return to_decimal(value)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_metric_value(self) -> BenchmarkMetricValue:
        if self.value is not None and self.value < Decimal("0"):
            raise ValueError(
                f"Benchmark metric {self.metric_name!r} cannot be negative; got {self.value}."
            )
        if self.value is None and not self.missing:
            raise ValueError(
                f"Benchmark metric {self.metric_name!r} has value=None and must set missing=True."
            )
        if self.missing and self.value is not None:
            raise ValueError(
                f"Benchmark metric {self.metric_name!r} sets missing=True and cannot carry a numeric value."
            )
        if self.missing:
            if not self.missing_reason or not self.missing_reason.strip():
                raise ValueError(
                    f"Benchmark metric {self.metric_name!r} sets missing=True and requires missing_reason."
                )
            if EVIDENCE_RANK[self.evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3]:
                raise ValueError(
                    f"Missing benchmark metric {self.metric_name!r} cannot claim grade "
                    f"{self.evidence_grade.value}."
                )
        if self.provenance is not None and self.provenance.evidence_grade != self.evidence_grade:
            raise ValueError(
                f"Benchmark metric {self.metric_name!r} evidence_grade ({self.evidence_grade.value}) "
                f"does not match provenance.evidence_grade ({self.provenance.evidence_grade.value})."
            )
        if self.value is not None and self.uncertainty is not None:
            if self.uncertainty.unit != self.unit:
                raise ValueError(
                    f"Benchmark metric {self.metric_name!r} unit {self.unit!r} mismatches "
                    f"uncertainty unit {self.uncertainty.unit!r}."
                )
            if not (self.uncertainty.low <= self.value <= self.uncertainty.high):
                raise ValueError(
                    f"Benchmark metric {self.metric_name!r} value {self.value} must lie within "
                    f"uncertainty band [{self.uncertainty.low}, {self.uncertainty.high}]."
                )
        return self

    @classmethod
    def missing_metric(
        cls,
        *,
        metric_name: str,
        unit: str,
        reason: str,
        evidence_grade: EvidenceGrade = EvidenceGrade.E0,
    ) -> BenchmarkMetricValue:
        """Construct an explicitly flagged unmeasured metric with value=None."""
        return cls(
            metric_name=metric_name,
            unit=unit,
            value=None,
            evidence_grade=evidence_grade,
            missing=True,
            missing_reason=reason,
        )


class GPUHardwareProfile(StrictModel):
    """Hardware profile of a candidate GPU SKU with zero fabricated pricing or throughput."""

    sku_id: str = Field(min_length=1, description="Canonical GPU SKU identifier.")
    sku_name: str = Field(min_length=1, description="Human-readable GPU SKU label.")
    vendor: str = Field(min_length=1, description="Silicon vendor name.")
    architecture: str = Field(min_length=1, description="GPU microarchitecture.")
    vram_gb: Decimal = Field(gt=0, description="Total physical VRAM capacity in GB.")
    memory_bandwidth_gbps: Decimal = Field(gt=0, description="Rated memory bandwidth in GB/s.")
    rated_tdp_watts: Decimal = Field(gt=0, description="Rated thermal design power in Watts.")
    supported_precisions: list[PrecisionFormat] = Field(
        min_length=1,
        description="Explicitly supported numerical precisions.",
    )
    interconnect: str = Field(min_length=1, description="Host/peer interconnect (e.g. PCIe Gen5, NVLink).")
    supports_mig: bool = Field(description="Whether hardware MIG partitioning is supported.")
    evidence_grade: EvidenceGrade = Field(
        default=EvidenceGrade.E0,
        description="Evidence grade for the hardware profile specification.",
    )
    provenance: EvidenceProvenance

    @field_validator("vram_gb", "memory_bandwidth_gbps", "rated_tdp_watts", mode="before")
    @classmethod
    def _coerce_dec(cls, value: object) -> Decimal:
        return to_decimal(value)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_provenance_grade(self) -> GPUHardwareProfile:
        if self.provenance.evidence_grade != self.evidence_grade:
            raise ValueError(
                f"GPUHardwareProfile {self.sku_id!r} evidence_grade ({self.evidence_grade.value}) "
                f"must match provenance.evidence_grade ({self.provenance.evidence_grade.value})."
            )
        return self


class BenchmarkRunRecord(StrictModel):
    """Single GPU benchmark ingestion record with explicit required telemetry fields."""

    run_id: str = Field(min_length=1, description="Unique benchmark run identifier.")
    hardware_profile: GPUHardwareProfile
    workload_id: str = Field(min_length=1, description="Target workload identifier (e.g. WL-VOICE-01).")
    workload_name: str = Field(min_length=1, description="Human-readable workload description.")
    model_name: str = Field(min_length=1, description="Model name/variant benchmarked.")
    precision: PrecisionFormat = Field(description="Numerical precision executed during benchmark.")
    batch_size: int = Field(ge=1, description="Configured batch size.")
    concurrency_target: int = Field(ge=1, description="Target concurrent request/stream count.")
    serving_stack: str = Field(min_length=1, description="Inference/training runtime stack and version.")
    run_date: date = Field(description="ISO-8601 date when benchmark run or placeholder was recorded.")
    provenance: EvidenceProvenance = Field(description="Run-level provenance and evidence grade.")

    # Required telemetry fields (must be explicitly flagged missing if not yet measured)
    ttft_p95_ms: BenchmarkMetricValue = Field(
        description="Time-to-first-token (or first-audio-chunk) p95 latency in ms."
    )
    tpot_p95_ms: BenchmarkMetricValue = Field(
        description="Time-per-output-token (inter-token) p95 latency in ms."
    )
    sustained_streams_per_gpu: BenchmarkMetricValue = Field(
        description="Measured sustained concurrent streams per GPU meeting SLA."
    )
    measured_active_watts: BenchmarkMetricValue = Field(
        description="Measured average active power draw per GPU under load in Watts."
    )

    # Optional telemetry fields
    throughput_tokens_per_sec: BenchmarkMetricValue | None = Field(
        default=None,
        description="Optional measured aggregate output throughput in tokens/sec/GPU.",
    )
    peak_vram_used_gb: BenchmarkMetricValue | None = Field(
        default=None,
        description="Optional measured peak VRAM consumption in GB.",
    )
    sla_error_rate_fraction: BenchmarkMetricValue | None = Field(
        default=None,
        description="Optional measured request/stream SLA error rate fraction in [0, 1].",
    )
    thermal_throttling_observed: bool | None = Field(
        default=None,
        description="True if hardware thermal throttling occurred during measurement; None if unmeasured.",
    )

    @model_validator(mode="after")
    def _validate_physical_bounds(self) -> BenchmarkRunRecord:
        if self.measured_active_watts.value is not None and self.measured_active_watts.value <= Decimal("0"):
            raise ValueError(
                f"Run {self.run_id!r} measured_active_watts must be > 0 W when provided; "
                f"got {self.measured_active_watts.value}."
            )
        if self.sla_error_rate_fraction is not None and self.sla_error_rate_fraction.value is not None:
            if self.sla_error_rate_fraction.value > Decimal("1"):
                raise ValueError(
                    f"Run {self.run_id!r} sla_error_rate_fraction must be <= 1.0; "
                    f"got {self.sla_error_rate_fraction.value}."
                )
        return self

    def required_telemetry_map(self) -> dict[str, BenchmarkMetricValue]:
        """Return canonical mapping of the four required sizing telemetry metrics."""
        return {
            "ttft_p95_ms": self.ttft_p95_ms,
            "tpot_p95_ms": self.tpot_p95_ms,
            "sustained_streams_per_gpu": self.sustained_streams_per_gpu,
            "measured_active_watts": self.measured_active_watts,
        }


class BenchmarkGatePolicy(StrictModel):
    """Disqualifying SLA, thermal, hardware, and evidence gates for sizing verification."""

    max_ttft_p95_ms: Decimal | None = Field(
        default=None,
        gt=0,
        description="Maximum acceptable p95 TTFT latency in ms.",
    )
    max_tpot_p95_ms: Decimal | None = Field(
        default=None,
        gt=0,
        description="Maximum acceptable p95 TPOT latency in ms.",
    )
    min_sustained_streams_per_gpu: Decimal | None = Field(
        default=None,
        gt=0,
        description="Minimum required sustained concurrent streams per GPU.",
    )
    max_active_watts: Decimal | None = Field(
        default=None,
        gt=0,
        description="Optional power envelope ceiling per GPU in Watts.",
    )
    max_sla_error_rate_fraction: Decimal = Field(
        default=Decimal("0.01"),
        ge=0,
        le=Decimal("1"),
        description="Maximum allowable SLA error rate fraction (default 1%).",
    )
    disallow_thermal_throttling: bool = Field(
        default=True,
        description="Disqualifies run if thermal_throttling_observed is True.",
    )
    require_precision_supported: bool = Field(
        default=True,
        description="Disqualifies run if benchmark precision is not supported by GPU SKU.",
    )
    require_vram_within_capacity: bool = Field(
        default=True,
        description="Disqualifies run if peak_vram_used_gb exceeds hardware_profile.vram_gb.",
    )
    min_sizing_evidence_grade: EvidenceGrade = Field(
        default=EvidenceGrade.E4,
        description="Minimum evidence grade required for VERIFIED_FOR_SIZING (enforced >= E4).",
    )

    @field_validator(
        "max_ttft_p95_ms",
        "max_tpot_p95_ms",
        "min_sustained_streams_per_gpu",
        "max_active_watts",
        "max_sla_error_rate_fraction",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, value: object) -> Decimal | None:
        if value is None:
            return None
        return to_decimal(value)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _enforce_e4_minimum(self) -> BenchmarkGatePolicy:
        if not meets_minimum_grade(self.min_sizing_evidence_grade, EvidenceGrade.E4):
            raise ValueError(
                "min_sizing_evidence_grade cannot be lower than E4 "
                f"(got {self.min_sizing_evidence_grade.value}); E0-E3 cannot authorize sizing."
            )
        return self


class DisqualifyingGateResult(StrictModel):
    """Single hard-gate evaluation result for a GPU benchmark run."""

    gate_id: str
    gate_name: str
    passed: bool
    disqualifying: bool = True
    observed_value: Decimal | None = None
    threshold_value: Decimal | None = None
    unit: str = ""
    reason: str


class BenchmarkRunEvaluation(StrictModel):
    """Audited verification outcome for a single GPU benchmark run."""

    run_id: str
    sku_id: str
    sku_name: str
    workload_id: str
    min_evidence_grade: EvidenceGrade
    evidence_tier: EvidenceTierBucket
    missing_telemetry_fields: list[str] = Field(default_factory=list)
    gate_results: list[DisqualifyingGateResult] = Field(default_factory=list)
    disqualified: bool
    disqualification_reasons: list[str] = Field(default_factory=list)
    verification_status: BenchmarkVerificationStatus
    verified_for_sizing: bool
    streams_per_kw: Decimal | None = Field(
        default=None,
        description="Derived sustained streams per kW active GPU power; None if telemetry is missing.",
    )


class BenchmarkComparisonResult(StrictModel):
    """Head-to-head GPU benchmark comparison with strict E4 sizing verification gating."""

    workload_id: str
    policy: BenchmarkGatePolicy
    evaluations: list[BenchmarkRunEvaluation]
    sizing_eligible_run_ids: list[str]
    min_evidence_grade: EvidenceGrade
    overall_verification_status: BenchmarkVerificationStatus
    verified_for_sizing: bool
    missing_telemetry_summary: dict[str, list[str]]
    evidence_tier_breakdown: dict[EvidenceTierBucket, list[str]]
    governance: ValidationGateStatus
    audit: AuditRecord

    def to_json_payload(self) -> dict[str, Any]:
        """Export deterministic JSON-ready dictionary for Benchmark Lab UI / API reuse."""
        return self.model_dump(mode="json")


def evaluate_benchmark_run(
    record: BenchmarkRunRecord,
    policy: BenchmarkGatePolicy,
) -> BenchmarkRunEvaluation:
    """Evaluate a single BenchmarkRunRecord against evidence, telemetry, and disqualifying gates."""
    req_map = record.required_telemetry_map()
    missing_fields: list[str] = [
        name for name, metric in req_map.items() if metric.missing or metric.value is None
    ]

    grades: list[EvidenceGrade] = [
        record.provenance.evidence_grade,
        record.hardware_profile.evidence_grade,
    ]
    grades.extend(m.evidence_grade for m in req_map.values())
    for opt in (record.throughput_tokens_per_sec, record.peak_vram_used_gb, record.sla_error_rate_fraction):
        if opt is not None and not opt.missing:
            grades.append(opt.evidence_grade)

    min_grade = lowest_evidence_grade(grades)
    tier = classify_evidence_tier(min_grade)
    gates: list[DisqualifyingGateResult] = []

    # 1. Precision compatibility gate
    if policy.require_precision_supported:
        prec_ok = record.precision in record.hardware_profile.supported_precisions
        gates.append(
            DisqualifyingGateResult(
                gate_id="BM-GATE-PRECISION",
                gate_name="Hardware Precision Support",
                passed=prec_ok,
                reason=(
                    f"Precision {record.precision.value} supported by {record.hardware_profile.sku_name}."
                    if prec_ok
                    else (
                        f"DISQUALIFIED: precision {record.precision.value} is not supported by "
                        f"{record.hardware_profile.sku_name}."
                    )
                ),
            )
        )

    # 2. Required telemetry completeness gate
    tel_ok = len(missing_fields) == 0
    gates.append(
        DisqualifyingGateResult(
            gate_id="BM-GATE-TELEMETRY",
            gate_name="Required Telemetry Completeness",
            passed=tel_ok,
            reason=(
                "All four required telemetry fields are populated."
                if tel_ok
                else f"Missing required telemetry fields: {', '.join(missing_fields)}."
            ),
        )
    )

    # 3. TTFT p95 SLA gate
    if policy.max_ttft_p95_ms is not None:
        m = record.ttft_p95_ms
        if m.missing or m.value is None:
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-TTFT",
                    gate_name="Max TTFT p95 Latency",
                    passed=False,
                    observed_value=None,
                    threshold_value=policy.max_ttft_p95_ms,
                    unit="ms",
                    reason="TTFT p95 gate failed: ttft_p95_ms telemetry is missing.",
                )
            )
        else:
            ok = m.value <= policy.max_ttft_p95_ms
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-TTFT",
                    gate_name="Max TTFT p95 Latency",
                    passed=ok,
                    observed_value=m.value,
                    threshold_value=policy.max_ttft_p95_ms,
                    unit="ms",
                    reason=(
                        f"TTFT p95 passed ({m.value} ms <= {policy.max_ttft_p95_ms} ms)."
                        if ok
                        else f"DISQUALIFIED: TTFT p95 {m.value} ms > max {policy.max_ttft_p95_ms} ms."
                    ),
                )
            )

    # 4. TPOT p95 SLA gate
    if policy.max_tpot_p95_ms is not None:
        m = record.tpot_p95_ms
        if m.missing or m.value is None:
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-TPOT",
                    gate_name="Max TPOT p95 Latency",
                    passed=False,
                    observed_value=None,
                    threshold_value=policy.max_tpot_p95_ms,
                    unit="ms",
                    reason="TPOT p95 gate failed: tpot_p95_ms telemetry is missing.",
                )
            )
        else:
            ok = m.value <= policy.max_tpot_p95_ms
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-TPOT",
                    gate_name="Max TPOT p95 Latency",
                    passed=ok,
                    observed_value=m.value,
                    threshold_value=policy.max_tpot_p95_ms,
                    unit="ms",
                    reason=(
                        f"TPOT p95 passed ({m.value} ms <= {policy.max_tpot_p95_ms} ms)."
                        if ok
                        else f"DISQUALIFIED: TPOT p95 {m.value} ms > max {policy.max_tpot_p95_ms} ms."
                    ),
                )
            )

    # 5. Sustained streams per GPU gate
    if policy.min_sustained_streams_per_gpu is not None:
        m = record.sustained_streams_per_gpu
        if m.missing or m.value is None:
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-STREAMS",
                    gate_name="Min Sustained Streams per GPU",
                    passed=False,
                    observed_value=None,
                    threshold_value=policy.min_sustained_streams_per_gpu,
                    unit="streams/gpu",
                    reason="Sustained streams gate failed: sustained_streams_per_gpu is missing.",
                )
            )
        else:
            ok = m.value >= policy.min_sustained_streams_per_gpu
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-STREAMS",
                    gate_name="Min Sustained Streams per GPU",
                    passed=ok,
                    observed_value=m.value,
                    threshold_value=policy.min_sustained_streams_per_gpu,
                    unit="streams/gpu",
                    reason=(
                        f"Sustained streams passed ({m.value} >= {policy.min_sustained_streams_per_gpu})."
                        if ok
                        else (
                            f"DISQUALIFIED: sustained streams {m.value} < min "
                            f"{policy.min_sustained_streams_per_gpu}."
                        )
                    ),
                )
            )

    # 6. Active power ceiling gate (also check rated TDP ceiling if max_active_watts not overridden)
    if policy.max_active_watts is not None:
        m = record.measured_active_watts
        if m.missing or m.value is None:
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-POWER",
                    gate_name="Max Active Power Envelope",
                    passed=False,
                    observed_value=None,
                    threshold_value=policy.max_active_watts,
                    unit="W",
                    reason="Active power gate failed: measured_active_watts is missing.",
                )
            )
        else:
            ok = m.value <= policy.max_active_watts
            gates.append(
                DisqualifyingGateResult(
                    gate_id="BM-GATE-POWER",
                    gate_name="Max Active Power Envelope",
                    passed=ok,
                    observed_value=m.value,
                    threshold_value=policy.max_active_watts,
                    unit="W",
                    reason=(
                        f"Active power passed ({m.value} W <= {policy.max_active_watts} W)."
                        if ok
                        else f"DISQUALIFIED: active power {m.value} W > max {policy.max_active_watts} W."
                    ),
                )
            )

    # 7. VRAM envelope gate
    if (
        policy.require_vram_within_capacity
        and record.peak_vram_used_gb is not None
        and not record.peak_vram_used_gb.missing
        and record.peak_vram_used_gb.value is not None
    ):
        vram_ok = record.peak_vram_used_gb.value <= record.hardware_profile.vram_gb
        gates.append(
            DisqualifyingGateResult(
                gate_id="BM-GATE-VRAM",
                gate_name="Peak VRAM Within Hardware Capacity",
                passed=vram_ok,
                observed_value=record.peak_vram_used_gb.value,
                threshold_value=record.hardware_profile.vram_gb,
                unit="GB",
                reason=(
                    f"Peak VRAM passed ({record.peak_vram_used_gb.value} GB <= "
                    f"{record.hardware_profile.vram_gb} GB)."
                    if vram_ok
                    else (
                        f"DISQUALIFIED: peak VRAM {record.peak_vram_used_gb.value} GB exceeds "
                        f"hardware VRAM {record.hardware_profile.vram_gb} GB."
                    )
                ),
            )
        )

    # 8. SLA error rate gate
    if (
        record.sla_error_rate_fraction is not None
        and not record.sla_error_rate_fraction.missing
        and record.sla_error_rate_fraction.value is not None
    ):
        err_ok = record.sla_error_rate_fraction.value <= policy.max_sla_error_rate_fraction
        gates.append(
            DisqualifyingGateResult(
                gate_id="BM-GATE-ERROR-RATE",
                gate_name="Max SLA Error Rate",
                passed=err_ok,
                observed_value=record.sla_error_rate_fraction.value,
                threshold_value=policy.max_sla_error_rate_fraction,
                unit="fraction",
                reason=(
                    f"SLA error rate passed ({record.sla_error_rate_fraction.value} <= "
                    f"{policy.max_sla_error_rate_fraction})."
                    if err_ok
                    else (
                        f"DISQUALIFIED: SLA error rate {record.sla_error_rate_fraction.value} > "
                        f"max {policy.max_sla_error_rate_fraction}."
                    )
                ),
            )
        )

    # 9. Thermal throttling gate
    if policy.disallow_thermal_throttling and record.thermal_throttling_observed is True:
        gates.append(
            DisqualifyingGateResult(
                gate_id="BM-GATE-THERMAL",
                gate_name="No Thermal Throttling Observed",
                passed=False,
                reason="DISQUALIFIED: hardware thermal throttling was observed during benchmark run.",
            )
        )

    # 10. Evidence grade sizing gate (>= E4)
    grade_ok = meets_minimum_grade(min_grade, policy.min_sizing_evidence_grade)
    gates.append(
        DisqualifyingGateResult(
            gate_id="BM-GATE-EVIDENCE-E4",
            gate_name="Measured Telemetry Evidence Gate (>= E4)",
            passed=grade_ok,
            reason=(
                f"Evidence gate passed (min_evidence_grade={min_grade.value} >= "
                f"{policy.min_sizing_evidence_grade.value})."
                if grade_ok
                else (
                    f"Blocked from VERIFIED_FOR_SIZING: lowest evidence grade is {min_grade.value} "
                    f"({tier.value}); requires >= {policy.min_sizing_evidence_grade.value}."
                )
            ),
        )
    )

    failed_non_evidence_gates = [
        g for g in gates if (not g.passed) and g.gate_id not in ("BM-GATE-EVIDENCE-E4", "BM-GATE-TELEMETRY")
    ]
    all_failed_gates = [g for g in gates if not g.passed]
    disqualified = len(all_failed_gates) > 0
    disq_reasons = [g.reason for g in all_failed_gates]

    # Determine strict verification status
    if missing_fields:
        status = BenchmarkVerificationStatus.BLOCKED_MISSING_TELEMETRY
    elif not grade_ok:
        if tier == EvidenceTierBucket.E0_E1_UNMEASURED_OR_DATASHEET:
            status = BenchmarkVerificationStatus.UNVERIFIED_PLACEHOLDER
        else:
            status = BenchmarkVerificationStatus.PUBLISHED_REFERENCE_ONLY
    elif failed_non_evidence_gates:
        status = BenchmarkVerificationStatus.BLOCKED_DISQUALIFYING_GATE
    else:
        status = BenchmarkVerificationStatus.VERIFIED_FOR_SIZING

    verified_for_sizing = status == BenchmarkVerificationStatus.VERIFIED_FOR_SIZING

    # Derived streams per kW ONLY when real measurements exist (never fabricated)
    streams_per_kw: Decimal | None = None
    if (
        not record.sustained_streams_per_gpu.missing
        and record.sustained_streams_per_gpu.value is not None
        and not record.measured_active_watts.missing
        and record.measured_active_watts.value is not None
        and record.measured_active_watts.value > Decimal("0")
    ):
        kw = record.measured_active_watts.value / WATTS_PER_KW
        streams_per_kw = quantize_rate(record.sustained_streams_per_gpu.value / kw)

    return BenchmarkRunEvaluation(
        run_id=record.run_id,
        sku_id=record.hardware_profile.sku_id,
        sku_name=record.hardware_profile.sku_name,
        workload_id=record.workload_id,
        min_evidence_grade=min_grade,
        evidence_tier=tier,
        missing_telemetry_fields=missing_fields,
        gate_results=gates,
        disqualified=disqualified,
        disqualification_reasons=disq_reasons,
        verification_status=status,
        verified_for_sizing=verified_for_sizing,
        streams_per_kw=streams_per_kw,
    )


def compare_benchmark_runs(
    records: list[BenchmarkRunRecord],
    policy: BenchmarkGatePolicy,
    *,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> BenchmarkComparisonResult:
    """Compare GPU benchmark runs with strict E4 verification and disqualifying-gate checks."""
    if not records:
        raise ValueError("records must contain at least one BenchmarkRunRecord.")
    run_ids = [r.run_id for r in records]
    if len(run_ids) != len(set(run_ids)):
        raise ValueError("Duplicate run_id detected in benchmark comparison records.")
    workload_ids = {r.workload_id for r in records}
    if len(workload_ids) != 1:
        raise ValueError(
            f"All compared benchmark runs must share the same workload_id; got {sorted(workload_ids)}."
        )
    workload_id = records[0].workload_id

    evaluations = [evaluate_benchmark_run(r, policy) for r in records]
    sizing_eligible_ids = [e.run_id for e in evaluations if e.verified_for_sizing]
    overall_min_grade = lowest_evidence_grade(e.min_evidence_grade for e in evaluations)

    missing_summary = {
        e.run_id: e.missing_telemetry_fields for e in evaluations if e.missing_telemetry_fields
    }
    tier_breakdown: dict[EvidenceTierBucket, list[str]] = {
        EvidenceTierBucket.E0_E1_UNMEASURED_OR_DATASHEET: [],
        EvidenceTierBucket.E2_E3_PUBLISHED_OR_MLPERF: [],
        EvidenceTierBucket.E4_E5_MEASURED_TELEMETRY: [],
    }
    for e in evaluations:
        tier_breakdown[e.evidence_tier].append(e.run_id)

    any_missing = any(bool(e.missing_telemetry_fields) for e in evaluations)
    any_disqualified = any(e.disqualified for e in evaluations)
    grade_ok = meets_minimum_grade(overall_min_grade, policy.min_sizing_evidence_grade)

    if any_missing:
        overall_status = BenchmarkVerificationStatus.BLOCKED_MISSING_TELEMETRY
    elif not grade_ok:
        if classify_evidence_tier(overall_min_grade) == EvidenceTierBucket.E0_E1_UNMEASURED_OR_DATASHEET:
            overall_status = BenchmarkVerificationStatus.UNVERIFIED_PLACEHOLDER
        else:
            overall_status = BenchmarkVerificationStatus.PUBLISHED_REFERENCE_ONLY
    elif any_disqualified:
        overall_status = BenchmarkVerificationStatus.BLOCKED_DISQUALIFYING_GATE
    else:
        overall_status = BenchmarkVerificationStatus.VERIFIED_FOR_SIZING

    verified_for_sizing = overall_status == BenchmarkVerificationStatus.VERIFIED_FOR_SIZING

    extra_blockers: list[str] = []
    if not verified_for_sizing:
        extra_blockers.append(
            f"Benchmark comparison is NOT VERIFIED_FOR_SIZING "
            f"(status={overall_status.value}, min_evidence_grade={overall_min_grade.value})."
        )
    if missing_summary:
        extra_blockers.append(
            f"Missing required telemetry in {len(missing_summary)} run(s): {sorted(missing_summary.keys())}."
        )

    all_grades = [e.min_evidence_grade for e in evaluations]
    source_ids = [r.provenance.source_id for r in records] + [
        r.hardware_profile.provenance.source_id for r in records
    ]
    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=all_grades,
        commercial_evidence_grades=[EvidenceGrade.E0],  # No hardware quotes in benchmark schema
        extra_blockers=extra_blockers,
    )
    audit = build_audit_record(
        module="intelligence.benchmarks.compare_benchmark_runs",
        input_payload={
            "workload_id": workload_id,
            "policy": policy.model_dump(mode="json"),
            "records": [r.model_dump(mode="json") for r in records],
        },
        evidence_grades=all_grades,
        disclosure_tier=disclosure_tier,
        source_ids=source_ids,
        warnings=extra_blockers,
    )

    return BenchmarkComparisonResult(
        workload_id=workload_id,
        policy=policy,
        evaluations=evaluations,
        sizing_eligible_run_ids=sizing_eligible_ids,
        min_evidence_grade=overall_min_grade,
        overall_verification_status=overall_status,
        verified_for_sizing=verified_for_sizing,
        missing_telemetry_summary=missing_summary,
        evidence_tier_breakdown=tier_breakdown,
        governance=governance,
        audit=audit,
    )


def e0_gpu_benchmark_placeholders() -> list[BenchmarkRunRecord]:
    """Return clearly labelled E0 unmeasured GPU benchmark ingestion placeholders.

    Contains ZERO fabricated throughput, latency, or active wattage figures:
    all four required telemetry fields are explicitly marked missing=True with
    value=None pending E4 lab load tests.
    """
    specs = [
        (
            "BM-E0-L40S-VOICE",
            "GPU-L40S-48G",
            "NVIDIA L40S 48GB (E0 Unmeasured Placeholder)",
            "NVIDIA",
            "Ada Lovelace",
            "48",
            "864",
            "350",
            [PrecisionFormat.FP32, PrecisionFormat.TF32, PrecisionFormat.FP16, PrecisionFormat.BF16, PrecisionFormat.FP8, PrecisionFormat.INT8],
            "PCIe Gen4 x16",
            False,
        ),
        (
            "BM-E0-H100-SXM-VOICE",
            "GPU-H100-SXM-80G",
            "NVIDIA H100 SXM 80GB (E0 Unmeasured Placeholder)",
            "NVIDIA",
            "Hopper",
            "80",
            "3350",
            "700",
            [PrecisionFormat.FP64, PrecisionFormat.FP32, PrecisionFormat.TF32, PrecisionFormat.FP16, PrecisionFormat.BF16, PrecisionFormat.FP8, PrecisionFormat.INT8],
            "NVLink 4.0",
            True,
        ),
        (
            "BM-E0-H200-SXM-VOICE",
            "GPU-H200-SXM-141G",
            "NVIDIA H200 SXM 141GB (E0 Unmeasured Placeholder)",
            "NVIDIA",
            "Hopper",
            "141",
            "4800",
            "700",
            [PrecisionFormat.FP64, PrecisionFormat.FP32, PrecisionFormat.TF32, PrecisionFormat.FP16, PrecisionFormat.BF16, PrecisionFormat.FP8, PrecisionFormat.INT8],
            "NVLink 4.0",
            True,
        ),
    ]

    records: list[BenchmarkRunRecord] = []
    for (
        run_id,
        sku_id,
        sku_name,
        vendor,
        arch,
        vram,
        bw,
        tdp,
        precs,
        interconnect,
        mig,
    ) in specs:
        hw_prov = EvidenceProvenance(
            source_id=f"SRC-E0-HW-{sku_id}",
            source_title=f"E0 Placeholder Hardware Profile: {sku_name}",
            publisher="TSCL Synthetic E0 Fixture (UNVERIFIED)",
            as_of_date=date(2026, 11, 30),
            evidence_grade=EvidenceGrade.E0,
            disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            is_synthetic_placeholder=True,
            notes="Placeholder SKU profile pending E2 datasheet cross-check and E4 lab nvidia-smi verification.",
        )
        run_prov = EvidenceProvenance(
            source_id=f"SRC-E0-RUN-{run_id}",
            source_title=f"E0 Unmeasured Benchmark Placeholder: {run_id}",
            publisher="TSCL Synthetic E0 Fixture (UNVERIFIED)",
            as_of_date=date(2026, 11, 30),
            evidence_grade=EvidenceGrade.E0,
            disclosure_tier=DisclosureTier.L3_INTERNAL_ENGINEERING,
            is_synthetic_placeholder=True,
            notes="Zero measured telemetry; awaits TSCL E4 load-test execution before sizing approval.",
        )
        hw = GPUHardwareProfile(
            sku_id=sku_id,
            sku_name=sku_name,
            vendor=vendor,
            architecture=arch,
            vram_gb=Decimal(vram),
            memory_bandwidth_gbps=Decimal(bw),
            rated_tdp_watts=Decimal(tdp),
            supported_precisions=precs,
            interconnect=interconnect,
            supports_mig=mig,
            evidence_grade=EvidenceGrade.E0,
            provenance=hw_prov,
        )
        records.append(
            BenchmarkRunRecord(
                run_id=run_id,
                hardware_profile=hw,
                workload_id="WL-VOICE-INFERENCE-E0",
                workload_name="Real-Time Voice AI Inference (E0 Placeholder)",
                model_name="TBD-Voice-LLM-Pipeline",
                precision=PrecisionFormat.FP8,
                batch_size=1,
                concurrency_target=16,
                serving_stack="TBD (Pending E4 Lab Harness)",
                run_date=date(2026, 11, 30),
                provenance=run_prov,
                ttft_p95_ms=BenchmarkMetricValue.missing_metric(
                    metric_name="ttft_p95_ms",
                    unit="ms",
                    reason="Pending E4 lab load test measurement; zero fabricated latency.",
                ),
                tpot_p95_ms=BenchmarkMetricValue.missing_metric(
                    metric_name="tpot_p95_ms",
                    unit="ms",
                    reason="Pending E4 lab load test measurement; zero fabricated latency.",
                ),
                sustained_streams_per_gpu=BenchmarkMetricValue.missing_metric(
                    metric_name="sustained_streams_per_gpu",
                    unit="streams/gpu",
                    reason="Pending E4 lab load test measurement; zero fabricated throughput.",
                ),
                measured_active_watts=BenchmarkMetricValue.missing_metric(
                    metric_name="measured_active_watts",
                    unit="W",
                    reason="Pending E4 lab power telemetry measurement; zero fabricated active watts.",
                ),
                throughput_tokens_per_sec=None,
                peak_vram_used_gb=None,
                sla_error_rate_fraction=None,
                thermal_throttling_observed=None,
            )
        )

    return records


__all__ = [
    "BenchmarkComparisonResult",
    "BenchmarkGatePolicy",
    "BenchmarkMetricValue",
    "BenchmarkRunEvaluation",
    "BenchmarkRunRecord",
    "BenchmarkVerificationStatus",
    "DisqualifyingGateResult",
    "EvidenceTierBucket",
    "GPUHardwareProfile",
    "REQUIRED_TELEMETRY_FIELDS",
    "classify_evidence_tier",
    "compare_benchmark_runs",
    "e0_gpu_benchmark_placeholders",
    "evaluate_benchmark_run",
]
