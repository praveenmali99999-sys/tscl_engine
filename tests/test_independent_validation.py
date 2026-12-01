"""Pytest integration for all 45 independent validation cases (IND-01..IND-45)."""

import pytest

from tests.validation.run_independent_validation import execute_all_independent_cases

_CASES = execute_all_independent_cases()


@pytest.mark.parametrize("record", _CASES, ids=[c.test_id for c in _CASES])
def test_independent_validation_case(record) -> None:
    assert record.status == "PASS", (
        f"{record.test_id} ({record.description}) FAILED: "
        f"expected={record.expected_result}, actual={record.actual_result}, cause={record.root_cause}"
    )
