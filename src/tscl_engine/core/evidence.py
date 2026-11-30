"""TSCL evidence classification (E0-E5), disclosure tiers (L1-L5), and validation gates."""

from __future__ import annotations

from enum import StrEnum
from pydantic import BaseModel, ConfigDict, Field


class EvidenceGrade(StrEnum):
    """Per TSCL DEC-025 evidence grading hierarchy."""

    E0 = "E0"  # Baseline assumption / theoretical / synthetic test fixture
    E1 = "E1"  # Vendor marketing datasheet / public claim
    E2 = "E2"  # Cross-verified independent technical specification
    E3 = "E3"  # Independent benchmark (e.g., MLPerf) or written vendor quotation
    E4 = "E4"  # Measured lab load test telemetry
    E5 = "E5"  # Audited production telemetry or binding executed contract


EVIDENCE_RANK: dict[EvidenceGrade, int] = {
    EvidenceGrade.E0: 0,
    EvidenceGrade.E1: 1,
    EvidenceGrade.E2: 2,
    EvidenceGrade.E3: 3,
    EvidenceGrade.E4: 4,
    EvidenceGrade.E5: 5,
}


class DisclosureTier(StrEnum):
    """Per TSCL-DPR-20261127 information disclosure classification."""

    L1_PUBLIC = "L1_PUBLIC"
    L2_CUSTOMER_AUTHORIZED = "L2_CUSTOMER_AUTHORIZED"
    L3_INTERNAL_ENGINEERING = "L3_INTERNAL_ENGINEERING"
    L4_CONFIDENTIAL_FOUNDER = "L4_CONFIDENTIAL_FOUNDER"
    L5_PROHIBITED = "L5_PROHIBITED"


class GateState(StrEnum):
    """Status of an independent governance gate."""

    PASSED = "PASSED"
    FAILED = "FAILED"
    UNVERIFIED = "UNVERIFIED"
    PENDING = "PENDING"
    BLOCKED = "BLOCKED"


class ValidationGateStatus(BaseModel):
    """Four independent governance statuses required by TSCL-DEV-002 Task 6.

    The engine may evaluate mathematical validity and derive engineering/commercial
    verification states strictly from input evidence grades, but Founder approval
    is ALWAYS PENDING unless explicitly authorized outside code execution.
    """

    model_config = ConfigDict(frozen=True)

    mathematical_validation: GateState = Field(
        description="Status of deterministic formula and invariant checks."
    )
    engineering_validation: GateState = Field(
        default=GateState.UNVERIFIED,
        description="Requires >= E3/E4 verified hardware, concurrency, and thermal inputs.",
    )
    commercial_validation: GateState = Field(
        default=GateState.UNVERIFIED,
        description="Requires >= E3/E5 verified vendor quotes and confirmed customer baselines.",
    )
    founder_approval: GateState = Field(
        default=GateState.PENDING,
        description="Final Founder sign-off; engine outputs cannot self-approve.",
    )
    release_blocked: bool = Field(
        default=True,
        description="True whenever any gate is not PASSED/approved for production commitment.",
    )
    blocking_reasons: list[str] = Field(
        default_factory=list,
        description="Explicit human-readable reasons preventing commercial/production release.",
    )


def evaluate_governance_gates(
    *,
    math_ok: bool,
    engineering_evidence_grades: list[EvidenceGrade],
    commercial_evidence_grades: list[EvidenceGrade],
    extra_blockers: list[str] | None = None,
) -> ValidationGateStatus:
    """Derive the four governance gates conservatively from input evidence grades."""
    blockers: list[str] = list(extra_blockers or [])

    math_state = GateState.PASSED if math_ok else GateState.FAILED
    if not math_ok:
        blockers.append("Mathematical or physical feasibility validation failed.")

    if not engineering_evidence_grades:
        eng_state = GateState.UNVERIFIED
        blockers.append("Engineering inputs lack evidence classification (treated as UNVERIFIED).")
    elif min(EVIDENCE_RANK[g] for g in engineering_evidence_grades) >= EVIDENCE_RANK[EvidenceGrade.E3]:
        eng_state = GateState.PASSED
    else:
        eng_state = GateState.UNVERIFIED
        min_eng = min(engineering_evidence_grades, key=lambda g: EVIDENCE_RANK[g])
        blockers.append(
            f"Engineering validation remains UNVERIFIED (lowest technical evidence grade: {min_eng.value}; requires >= E3)."
        )

    if not commercial_evidence_grades:
        com_state = GateState.UNVERIFIED
        blockers.append("Commercial inputs lack evidence classification (treated as UNVERIFIED).")
    elif min(EVIDENCE_RANK[g] for g in commercial_evidence_grades) >= EVIDENCE_RANK[EvidenceGrade.E3]:
        com_state = GateState.PASSED
    else:
        com_state = GateState.UNVERIFIED
        min_com = min(commercial_evidence_grades, key=lambda g: EVIDENCE_RANK[g])
        blockers.append(
            f"Commercial validation remains UNVERIFIED (lowest commercial evidence grade: {min_com.value}; requires >= E3)."
        )

    blockers.append("Founder approval is PENDING; no production or CAPEX commitment authorized.")

    return ValidationGateStatus(
        mathematical_validation=math_state,
        engineering_validation=eng_state,
        commercial_validation=com_state,
        founder_approval=GateState.PENDING,
        release_blocked=True,
        blocking_reasons=blockers,
    )
