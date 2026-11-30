"""Sourced, versioned evidence schema for TSCL Compute Intelligence (WS-05).

Provides strict provenance tracking, uncertainty bands (low <= base <= high),
missing-evidence flags, E0-E5 evidence grading, and L1-L5 disclosure tiers.
Reuses canonical TSCL core enums and exact Decimal guards to prevent drift.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date
from decimal import Decimal

from pydantic import Field, field_validator, model_validator

from tscl_engine.core import (
    DisclosureTier,
    EVIDENCE_RANK,
    EvidenceGrade,
    StrictModel,
    quantize_ratio,
    to_decimal,
)

EVIDENCE_SCHEMA_VERSION = "1.0.0"


class EvidenceProvenance(StrictModel):
    """Versioned provenance metadata attached to any intelligence metric or record."""

    source_id: str = Field(
        min_length=1,
        description="Unique TSCL source register identifier (e.g. SRC-E0-SYNTH-001).",
    )
    schema_version: str = Field(
        default=EVIDENCE_SCHEMA_VERSION,
        min_length=1,
        description="Semantic version of the evidence schema.",
    )
    source_title: str = Field(
        min_length=1,
        description="Human-readable title of the underlying source or placeholder fixture.",
    )
    publisher: str = Field(
        min_length=1,
        description="Originating agency, utility, vendor, lab, or TSCL fixture author.",
    )
    document_id: str | None = Field(
        default=None,
        description="Regulatory order number, RFP/quote reference, or internal document ID.",
    )
    source_url: str | None = Field(
        default=None,
        description="Canonical http(s) URL to public primary source, if applicable.",
    )
    as_of_date: date = Field(
        description="ISO-8601 date (YYYY-MM-DD) when the evidence was observed or published.",
    )
    evidence_grade: EvidenceGrade = Field(
        description="TSCL DEC-025 evidence quality grade (E0 through E5).",
    )
    disclosure_tier: DisclosureTier = Field(
        default=DisclosureTier.L3_INTERNAL_ENGINEERING,
        description="TSCL-DPR-20261127 information disclosure tier (L1 through L5).",
    )
    is_synthetic_placeholder: bool = Field(
        default=False,
        description="Must be True for synthetic E0 test/illustrative fixtures.",
    )
    notes: str | None = Field(
        default=None,
        description="Optional analyst caveats, methodology notes, or verification blockers.",
    )

    @field_validator("source_url")
    @classmethod
    def _validate_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
            raise ValueError("source_url must begin with 'https://' or 'http://'.")
        return cleaned

    @model_validator(mode="after")
    def _validate_grade_provenance_rules(self) -> EvidenceProvenance:
        if self.is_synthetic_placeholder and self.evidence_grade != EvidenceGrade.E0:
            raise ValueError(
                "Synthetic placeholders must be graded E0; cannot assign "
                f"{self.evidence_grade.value} to a synthetic placeholder."
            )
        if EVIDENCE_RANK[self.evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3]:
            if not self.source_url and not self.document_id:
                raise ValueError(
                    f"Evidence grade {self.evidence_grade.value} requires a traceable "
                    "source_url or document_id."
                )
        return self


class UncertaintyBand(StrictModel):
    """Explicit low/base/high uncertainty range using exact Decimal arithmetic."""

    low: Decimal = Field(description="Conservative / downside bound.")
    base: Decimal = Field(description="Central / base estimate.")
    high: Decimal = Field(description="Optimistic / upside bound.")
    unit: str = Field(min_length=1, description="Physical, financial, or index unit.")
    confidence_note: str | None = Field(
        default=None,
        description="Explanation of uncertainty range derivation (e.g. P10/P50/P90 or E0 band).",
    )

    @field_validator("low", "base", "high", mode="before")
    @classmethod
    def _coerce_dec(cls, value: object) -> Decimal:
        return to_decimal(value)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_ordering(self) -> UncertaintyBand:
        if not (self.low <= self.base <= self.high):
            raise ValueError(
                f"UncertaintyBand requires low <= base <= high; got "
                f"low={self.low}, base={self.base}, high={self.high}."
            )
        return self

    def spread(self) -> Decimal:
        """Return exact high - low spread."""
        return self.high - self.low

    def relative_spread(self) -> Decimal | None:
        """Return (high - low) / |base| rounded to 6 decimal places, or None if base == 0."""
        if self.base == 0:
            return None
        return quantize_ratio((self.high - self.low) / abs(self.base))


class SourcedMetric(StrictModel):
    """A single versioned, provenance-backed metric with explicit missing-evidence handling."""

    metric_id: str = Field(min_length=1, description="Unique metric identifier.")
    metric_name: str = Field(min_length=1, description="Human-readable metric label.")
    unit: str = Field(min_length=1, description="Measurement unit (e.g. ms, MW, score_0_100).")
    value: Decimal | None = Field(
        default=None,
        description="Observed or placeholder numeric value; None when evidence is missing.",
    )
    uncertainty: UncertaintyBand | None = Field(
        default=None,
        description="Optional low/base/high uncertainty envelope for value.",
    )
    provenance: EvidenceProvenance = Field(
        description="Source provenance, date, evidence grade, and disclosure tier.",
    )
    missing_evidence: bool = Field(
        default=False,
        description="True whenever verified data is absent instead of inventing values.",
    )
    missing_evidence_reason: str | None = Field(
        default=None,
        description="Required explanation when missing_evidence is True.",
    )
    qualitative_only: bool = Field(
        default=False,
        description="True for relative qualitative indices (never to be read as vendor quotes).",
    )

    @field_validator("value", mode="before")
    @classmethod
    def _coerce_value(cls, value: object) -> Decimal | None:
        if value is None:
            return None
        return to_decimal(value)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_metric_consistency(self) -> SourcedMetric:
        if self.value is None and not self.missing_evidence:
            raise ValueError(
                f"Metric {self.metric_id!r} has value=None and must set missing_evidence=True."
            )
        if self.missing_evidence:
            if not self.missing_evidence_reason or not self.missing_evidence_reason.strip():
                raise ValueError(
                    f"Metric {self.metric_id!r} sets missing_evidence=True and requires a "
                    "non-empty missing_evidence_reason."
                )
            if EVIDENCE_RANK[self.provenance.evidence_grade] >= EVIDENCE_RANK[EvidenceGrade.E3]:
                raise ValueError(
                    f"Metric {self.metric_id!r} is flagged missing_evidence=True and cannot "
                    f"claim verified grade {self.provenance.evidence_grade.value}."
                )
        if self.value is not None and self.uncertainty is not None:
            if self.uncertainty.unit != self.unit:
                raise ValueError(
                    f"Metric {self.metric_id!r} unit {self.unit!r} does not match "
                    f"uncertainty unit {self.uncertainty.unit!r}."
                )
            if not (self.uncertainty.low <= self.value <= self.uncertainty.high):
                raise ValueError(
                    f"Metric {self.metric_id!r} value {self.value} must lie within "
                    f"uncertainty band [{self.uncertainty.low}, {self.uncertainty.high}]."
                )
        return self


def lowest_evidence_grade(grades: Iterable[EvidenceGrade]) -> EvidenceGrade:
    """Return the conservative minimum EvidenceGrade across an iterable (defaults to E0)."""
    grade_list = list(grades)
    if not grade_list:
        return EvidenceGrade.E0
    return min(grade_list, key=lambda g: EVIDENCE_RANK[g])


def meets_minimum_grade(grade: EvidenceGrade, minimum: EvidenceGrade) -> bool:
    """Return True if grade is at least as strong as minimum."""
    return EVIDENCE_RANK[grade] >= EVIDENCE_RANK[minimum]


def summarize_evidence_gaps(
    metrics: Iterable[SourcedMetric],
    *,
    required_min_grade: EvidenceGrade = EvidenceGrade.E3,
) -> list[str]:
    """Enumerate explicit missing-evidence and below-grade gaps across sourced metrics."""
    gaps: list[str] = []
    for metric in metrics:
        if metric.missing_evidence or metric.value is None:
            gaps.append(
                f"[{metric.metric_id}] MISSING EVIDENCE: "
                f"{metric.missing_evidence_reason or 'No measured data provided.'}"
            )
        elif not meets_minimum_grade(metric.provenance.evidence_grade, required_min_grade):
            gaps.append(
                f"[{metric.metric_id}] Below required grade {required_min_grade.value} "
                f"(current: {metric.provenance.evidence_grade.value}, source: {metric.provenance.source_id})."
            )
    return gaps


__all__ = [
    "DisclosureTier",
    "EVIDENCE_RANK",
    "EVIDENCE_SCHEMA_VERSION",
    "EvidenceGrade",
    "EvidenceProvenance",
    "SourcedMetric",
    "UncertaintyBand",
    "lowest_evidence_grade",
    "meets_minimum_grade",
    "summarize_evidence_gaps",
]
