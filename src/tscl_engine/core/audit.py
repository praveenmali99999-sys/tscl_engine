"""Deterministic audit trail, input hashing, and version provenance."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from tscl_engine import __version__
from tscl_engine.core.evidence import DisclosureTier, EvidenceGrade, EVIDENCE_RANK


def compute_canonical_hash(payload: Any) -> str:
    """Compute a deterministic SHA-256 fingerprint for any Pydantic model or dict."""
    if isinstance(payload, BaseModel):
        serialized = payload.model_dump(mode="json")
    else:
        serialized = payload
    canonical = json.dumps(serialized, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class AuditRecord(BaseModel):
    """Immutable provenance record attached to every engine calculation output."""

    model_config = ConfigDict(frozen=True)

    engine_version: str = Field(default=__version__)
    module: str = Field(description="Originating calculation module and function.")
    calculated_at_utc: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    input_sha256: str = Field(description="Deterministic SHA-256 digest of input payload.")
    lowest_evidence_grade: EvidenceGrade = Field(
        description="Conservative minimum evidence grade across all supplied inputs."
    )
    disclosure_tier: DisclosureTier = Field(
        description="Disclosure classification of the emitted output."
    )
    source_ids: list[str] = Field(
        default_factory=list,
        description="Referenced TSCL source register IDs, if supplied.",
    )
    warnings: list[str] = Field(
        default_factory=list,
        description="Non-fatal engineering or commercial caveats.",
    )


def build_audit_record(
    *,
    module: str,
    input_payload: Any,
    evidence_grades: list[EvidenceGrade],
    disclosure_tier: DisclosureTier,
    source_ids: list[str] | None = None,
    warnings: list[str] | None = None,
) -> AuditRecord:
    """Create an AuditRecord with conservative lowest evidence grade and SHA-256 digest."""
    lowest = (
        min(evidence_grades, key=lambda g: EVIDENCE_RANK[g])
        if evidence_grades
        else EvidenceGrade.E0
    )
    computed_warnings = list(warnings or [])
    if lowest in (EvidenceGrade.E0, EvidenceGrade.E1):
        computed_warnings.append(
            f"Contains unverified inputs (lowest evidence grade: {lowest.value}). "
            "Indicative only; do not issue firm commercial or CAPEX commitments."
        )
    return AuditRecord(
        module=module,
        input_sha256=compute_canonical_hash(input_payload),
        lowest_evidence_grade=lowest,
        disclosure_tier=disclosure_tier,
        source_ids=sorted(set(source_ids or [])),
        warnings=computed_warnings,
    )
