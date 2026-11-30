"""Unit tests for tscl_engine.core schemas, Decimal rounding, evidence, and audit trail."""

from decimal import Decimal
import pytest
from pydantic import ValidationError

from tscl_engine.core import (
    Currency,
    DisclosureTier,
    EvidenceGrade,
    GPUSpec,
    GateState,
    PrecisionFormat,
    build_audit_record,
    evaluate_governance_gates,
    quantize_money,
    to_decimal,
)


def test_to_decimal_rejects_invalid_values() -> None:
    assert to_decimal("123.45") == Decimal("123.45")
    assert to_decimal(10) == Decimal("10")
    assert quantize_money(Decimal("10.005")) == Decimal("10.01")
    with pytest.raises(ValueError):
        to_decimal(True)
    with pytest.raises(ValueError):
        to_decimal("NaN")
    with pytest.raises(ValueError):
        to_decimal(float("inf"))


def test_gpu_spec_blocks_mig_profiles_when_unsupported() -> None:
    with pytest.raises(ValidationError, match="supports_mig=False"):
        GPUSpec(
            sku_name="Synthetic-NoMIG-48G",
            architecture="TestArch",
            vram_gb=Decimal("48"),
            memory_bandwidth_gbps=Decimal("864"),
            tdp_watts=Decimal("350"),
            supported_precisions=[PrecisionFormat.FP16, PrecisionFormat.FP8],
            supports_mig=False,
            mig_profiles={"1g.12gb": Decimal("12")},
        )


def test_governance_gates_never_self_approve_founder() -> None:
    gates = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=[EvidenceGrade.E4],
        commercial_evidence_grades=[EvidenceGrade.E5],
    )
    assert gates.mathematical_validation == GateState.PASSED
    assert gates.engineering_validation == GateState.PASSED
    assert gates.commercial_validation == GateState.PASSED
    assert gates.founder_approval == GateState.PENDING
    assert gates.release_blocked is True


def test_audit_record_hash_is_deterministic() -> None:
    payload = {"currency": Currency.INR, "amount": "100.50"}
    a1 = build_audit_record(
        module="core.test",
        input_payload=payload,
        evidence_grades=[EvidenceGrade.E0, EvidenceGrade.E3],
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    )
    a2 = build_audit_record(
        module="core.test",
        input_payload=payload,
        evidence_grades=[EvidenceGrade.E3, EvidenceGrade.E0],
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    )
    assert a1.input_sha256 == a2.input_sha256
    assert a1.lowest_evidence_grade == EvidenceGrade.E0
    assert len(a1.warnings) >= 1
