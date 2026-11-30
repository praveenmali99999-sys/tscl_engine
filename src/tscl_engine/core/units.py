"""Units, currency codes, precision types, and deterministic Decimal rounding."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from enum import StrEnum

MONEY_QUANT = Decimal("0.01")
UNIT_RATE_QUANT = Decimal("0.0001")
RATIO_QUANT = Decimal("0.000001")

HOURS_PER_DAY = Decimal("24")
MINUTES_PER_HOUR = Decimal("60")
WATTS_PER_KW = Decimal("1000")
DAYS_PER_STANDARD_MONTH = Decimal("30")
HOURS_PER_STANDARD_MONTH = Decimal("730")


class Currency(StrEnum):
    """Supported currency ISO-4217 codes."""

    INR = "INR"
    USD = "USD"
    EUR = "EUR"


class PrecisionFormat(StrEnum):
    """Numerical precision formats for accelerator feasibility checks."""

    FP64 = "FP64"
    FP32 = "FP32"
    TF32 = "TF32"
    FP16 = "FP16"
    BF16 = "BF16"
    FP8 = "FP8"
    FP4 = "FP4"
    INT8 = "INT8"
    INT4 = "INT4"


class DeploymentModel(StrEnum):
    """Supported infrastructure deployment models (asset-light first)."""

    THIRD_PARTY_RENTAL = "THIRD_PARTY_RENTAL"
    COLOCATION_POD = "COLOCATION_POD"
    OWNED_FACILITY = "OWNED_FACILITY"


def to_decimal(value: Decimal | int | str | float) -> Decimal:
    """Convert numeric input to exact Decimal without binary float drift."""
    if isinstance(value, Decimal):
        if not value.is_finite():
            raise ValueError("Decimal value must be finite (no NaN or Infinity).")
        return value
    if isinstance(value, bool):
        raise ValueError("Boolean value cannot be coerced to Decimal.")
    if isinstance(value, int):
        return Decimal(value)
    if isinstance(value, str):
        try:
            d = Decimal(value.strip())
        except InvalidOperation as exc:
            raise ValueError(f"Invalid Decimal string: {value!r}") from exc
        if not d.is_finite():
            raise ValueError("Decimal value must be finite.")
        return d
    if isinstance(value, float):
        # Convert via str to avoid raw IEEE-754 representational noise where callers pass JSON floats
        d = Decimal(str(value))
        if not d.is_finite():
            raise ValueError("Float value must be finite.")
        return d
    raise TypeError(f"Unsupported type for Decimal conversion: {type(value).__name__}")


def quantize_money(value: Decimal, quantum: Decimal = MONEY_QUANT) -> Decimal:
    """Round monetary totals deterministically using ROUND_HALF_UP."""
    return to_decimal(value).quantize(quantum, rounding=ROUND_HALF_UP)


def quantize_rate(value: Decimal, quantum: Decimal = UNIT_RATE_QUANT) -> Decimal:
    """Round unit rates (e.g. INR/min, USD/GPU-hr) deterministically."""
    return to_decimal(value).quantize(quantum, rounding=ROUND_HALF_UP)


def quantize_ratio(value: Decimal, quantum: Decimal = RATIO_QUANT) -> Decimal:
    """Round ratios/fractions deterministically."""
    return to_decimal(value).quantize(quantum, rounding=ROUND_HALF_UP)
