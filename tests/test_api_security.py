"""Comprehensive WS-04 security test suite for FastAPI v1 RBAC, fail-closed auth,
L2 error/metadata sanitization, middleware hardening, and audit logging.

All credentials in this file are synthetic test tokens (E0-only; zero real secrets).
"""

from __future__ import annotations

import json
import logging
from decimal import Decimal
from typing import Any

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient

from tests.fixtures.e0_reference_fixtures import (
    e0_power_input_colocation,
    e0_voice_ai_pilot_input,
)
from tscl_engine.api import (
    AuthConfig,
    AuthPrincipal,
    Role,
    create_app,
    require_engineer_or_founder,
)
from tscl_engine.api.auth import (
    ENV_CUSTOMER_TOKEN,
    ENV_ENGINEER_TOKEN,
    ENV_FOUNDER_TOKEN,
    SECURITY_AUDIT_LOGGER_NAME,
)
from tscl_engine.commercial import (
    ComputeRentalInput,
    FinancialFeasibilityInput,
    PricingInput,
)
from tscl_engine.core import (
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DeploymentModel,
    EvidenceGrade,
)

# Synthetic test-only tokens (never real credentials)
TEST_FOUNDER_TOKEN = "test-founder-l4-secret-token-001"
TEST_ENGINEER_TOKEN = "test-engineer-l3-secret-token-002"
TEST_CUSTOMER_TOKEN = "test-customer-l2-secret-token-003"

CONFIDENTIAL_RESPONSE_MARKERS = (
    "full_delivery_cost_monthly",
    "gross_margin_monthly",
    "cost_breakdown",
    "pricing_l4",
    "rental_economics",
    "total_monthly_rental_cost",
    "monthly_ebitda",
    "unlevered_irr_annual",
    "dscr",
    "promoter_equity",
    "debt_principal",
    "471600.00",
    "600000.00",
    "450000.00",
    "150000.00",
    "260280.00",
)


def _rental_payload() -> dict[str, Any]:
    return ComputeRentalInput(
        provider_label="E0-Synthetic-Cloud",
        deployment_model=DeploymentModel.THIRD_PARTY_RENTAL,
        allocated_gpus=4,
        hourly_rate_per_gpu=Decimal("1.25"),
        source_currency=Currency.USD,
        target_currency=Currency.INR,
        fx_rate_to_target=Decimal("84.0"),
        billed_hours_per_month=Decimal("730"),
        committed_discount_fraction=Decimal("0.20"),
        egress_and_storage_monthly=Decimal("10000"),
        platform_fee_monthly=Decimal("5000"),
        includes_power=True,
        evidence_grade=EvidenceGrade.E0,
    ).model_dump(mode="json")


def _pricing_payload() -> dict[str, Any]:
    return PricingInput(
        scenario_name="E0-Security-Pricing",
        currency=Currency.INR,
        billing_unit_label="audio_minute",
        billable_units_monthly=Decimal("500000"),
        cost_items=[
            CostLineItem(
                cost_id="gpu_rent",
                category=CostCategory.GPU_RENTAL_ALL_IN,
                description="E0 synthetic rented GPUs",
                monthly_amount=Decimal("450000"),
                includes_power=True,
            ),
            CostLineItem(
                cost_id="ops",
                category=CostCategory.OPERATIONS_SUPPORT,
                description="E0 synthetic ops",
                monthly_amount=Decimal("150000"),
                includes_power=False,
            ),
        ],
        target_margin_fraction=Decimal("0.25"),
        customer_baseline=CustomerBaseline(
            currency=Currency.INR,
            historic_invoice_monthly=Decimal("1000000"),
            historic_invoice_unit_rate=Decimal("2.00"),
            projected_equivalent_monthly=Decimal("1000000"),
            baseline_is_confirmed_invoice=False,
            evidence_grade=EvidenceGrade.E0,
        ),
    ).model_dump(mode="json")


def _financials_payload() -> dict[str, Any]:
    return FinancialFeasibilityInput(
        project_label="E0-Security-Financials",
        currency=Currency.INR,
        total_capex=Decimal("10000000"),
        equity_fraction=Decimal("0.30"),
        debt_annual_interest_rate=Decimal("0.10"),
        debt_tenor_months=36,
        monthly_revenue=Decimal("2000000"),
        monthly_opex=Decimal("1000000"),
        project_horizon_months=60,
        discount_rate_annual=Decimal("0.12"),
    ).model_dump(mode="json")


def _scenarios_compare_payload() -> list[dict[str, Any]]:
    base = _pricing_payload()
    alt = _pricing_payload()
    alt["scenario_name"] = "E0-Security-Pricing-Alt"
    alt["target_margin_fraction"] = "0.30"
    return [base, alt]


def _sensitivity_payload() -> dict[str, Any]:
    return {
        "base_input": _pricing_payload(),
        "cost_multipliers": ["0.9", "1.0", "1.1"],
        "margin_targets": ["0.20", "0.25"],
    }


def _voice_ai_payload() -> dict[str, Any]:
    return e0_voice_ai_pilot_input().model_dump(mode="json")


L4_ROUTES_AND_PAYLOADS: list[tuple[str, Any]] = [
    ("/api/v1/commercial/rental", _rental_payload),
    ("/api/v1/commercial/price", _pricing_payload),
    ("/api/v1/commercial/financials", _financials_payload),
    ("/api/v1/commercial/scenarios/compare", _scenarios_compare_payload),
    ("/api/v1/commercial/scenarios/sensitivity", _sensitivity_payload),
    ("/api/v1/workflows/voice-ai-pilot", _voice_ai_payload),
]


def _make_secured_client(**kwargs: Any) -> TestClient:
    app = create_app(
        founder_token=TEST_FOUNDER_TOKEN,
        engineer_token=TEST_ENGINEER_TOKEN,
        customer_token=TEST_CUSTOMER_TOKEN,
        **kwargs,
    )
    return TestClient(app)


def _assert_no_confidential_markers(text: str) -> None:
    lowered = text.lower()
    for marker in CONFIDENTIAL_RESPONSE_MARKERS:
        assert marker.lower() not in lowered, f"Confidential marker leaked: {marker}"


# ---------------------------------------------------------------------------
# 1. Fail-closed default configuration tests
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("route,payload_fn", L4_ROUTES_AND_PAYLOADS)
def test_fail_closed_default_rejects_all_l4_routes_when_no_tokens_configured(
    monkeypatch: pytest.MonkeyPatch,
    route: str,
    payload_fn: Any,
) -> None:
    monkeypatch.delenv(ENV_FOUNDER_TOKEN, raising=False)
    monkeypatch.delenv(ENV_ENGINEER_TOKEN, raising=False)
    monkeypatch.delenv(ENV_CUSTOMER_TOKEN, raising=False)

    client = TestClient(create_app())
    resp = client.post(route, json=payload_fn())
    assert resp.status_code == 401
    assert resp.headers.get("www-authenticate") == "Bearer"
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"
    _assert_no_confidential_markers(resp.text)


def test_blank_and_whitespace_tokens_fail_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_FOUNDER_TOKEN, "   ")
    monkeypatch.setenv(ENV_ENGINEER_TOKEN, "")
    monkeypatch.setenv(ENV_CUSTOMER_TOKEN, "\t\n")

    client = TestClient(create_app())
    for headers in (
        {},
        {"Authorization": "Bearer    "},
        {"Authorization": "Bearer"},
        {"X-TSCL-API-Key": "   "},
        {"X-TSCL-API-Key": ""},
    ):
        resp = client.post(
            "/api/v1/commercial/price",
            json=_pricing_payload(),
            headers=headers,
        )
        assert resp.status_code == 401
        _assert_no_confidential_markers(resp.text)


def test_duplicate_tokens_across_roles_are_rejected() -> None:
    with pytest.raises(ValueError, match="Distinct non-empty tokens"):
        AuthConfig(
            founder_token="shared-token-bad",
            engineer_token="shared-token-bad",
        )


# ---------------------------------------------------------------------------
# 2. Anonymous & invalid/malformed credential denial on EVERY L4 route
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("route,payload_fn", L4_ROUTES_AND_PAYLOADS)
def test_anonymous_request_to_every_l4_route_returns_401(
    route: str, payload_fn: Any
) -> None:
    client = _make_secured_client()
    resp = client.post(route, json=payload_fn())
    assert resp.status_code == 401
    assert resp.headers.get("www-authenticate") == "Bearer"
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"
    _assert_no_confidential_markers(resp.text)


@pytest.mark.parametrize("route,_payload_fn", L4_ROUTES_AND_PAYLOADS)
def test_malformed_json_on_l4_route_still_returns_401_for_anonymous(
    route: str, _payload_fn: Any
) -> None:
    client = _make_secured_client()
    resp = client.post(
        route,
        content=b"{not-valid-json",
        headers={"Content-Type": "application/json"},
    )
    assert resp.status_code == 401
    assert resp.headers.get("cache-control") == "no-store"
    _assert_no_confidential_markers(resp.text)


@pytest.mark.parametrize(
    "bad_headers",
    [
        {"Authorization": "Bearer wrong-token"},
        {"Authorization": "Basic dXNlcjpwYXNz"},
        {"Authorization": "Bearer"},
        {"Authorization": f"Bearer {TEST_FOUNDER_TOKEN} extra"},
        {"X-TSCL-API-Key": "wrong-api-key"},
        {"X-TSCL-API-Key": f"{TEST_FOUNDER_TOKEN} extra"},
        {
            "Authorization": f"Bearer {TEST_FOUNDER_TOKEN}",
            "X-TSCL-API-Key": TEST_ENGINEER_TOKEN,
        },
    ],
)
def test_invalid_or_malformed_credentials_return_401(
    bad_headers: dict[str, str],
) -> None:
    client = _make_secured_client()
    resp = client.post(
        "/api/v1/commercial/price",
        json=_pricing_payload(),
        headers=bad_headers,
    )
    assert resp.status_code == 401
    _assert_no_confidential_markers(resp.text)


# ---------------------------------------------------------------------------
# 3. Cross-role denial (ENGINEER_L3 and CUSTOMER_L2 -> 403 on ALL L4 routes)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "role_token",
    [TEST_ENGINEER_TOKEN, TEST_CUSTOMER_TOKEN],
    ids=["engineer_l3", "customer_l2"],
)
@pytest.mark.parametrize("route,payload_fn", L4_ROUTES_AND_PAYLOADS)
def test_cross_role_denial_on_every_l4_route_returns_403(
    role_token: str,
    route: str,
    payload_fn: Any,
) -> None:
    client = _make_secured_client()
    resp = client.post(
        route,
        json=payload_fn(),
        headers={"Authorization": f"Bearer {role_token}"},
    )
    assert resp.status_code == 403
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"
    _assert_no_confidential_markers(resp.text)


def test_require_engineer_or_founder_dependency_enforces_l3_and_l4_only() -> None:
    app = create_app(
        founder_token=TEST_FOUNDER_TOKEN,
        engineer_token=TEST_ENGINEER_TOKEN,
        customer_token=TEST_CUSTOMER_TOKEN,
    )

    @app.get("/api/v1/internal/l3-probe")
    def l3_probe(principal: AuthPrincipal = Depends(require_engineer_or_founder)) -> dict[str, str]:
        return {"role": principal.role.value}

    client = TestClient(app)
    assert client.get("/api/v1/internal/l3-probe").status_code == 401
    assert (
        client.get(
            "/api/v1/internal/l3-probe",
            headers={"Authorization": f"Bearer {TEST_CUSTOMER_TOKEN}"},
        ).status_code
        == 403
    )
    r_eng = client.get(
        "/api/v1/internal/l3-probe",
        headers={"Authorization": f"Bearer {TEST_ENGINEER_TOKEN}"},
    )
    assert r_eng.status_code == 200
    assert r_eng.json() == {"role": Role.ENGINEER_L3.value}

    r_fnd = client.get(
        "/api/v1/internal/l3-probe",
        headers={"X-TSCL-API-Key": TEST_FOUNDER_TOKEN},
    )
    assert r_fnd.status_code == 200
    assert r_fnd.json() == {"role": Role.FOUNDER_L4.value}


# ---------------------------------------------------------------------------
# 4. Spoofed client role/tier headers are ignored
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("route,payload_fn", L4_ROUTES_AND_PAYLOADS)
def test_spoofed_role_and_disclosure_headers_rejected(
    route: str, payload_fn: Any
) -> None:
    client = _make_secured_client()
    spoof_headers = {
        "X-Role": "FOUNDER_L4",
        "X-User-Role": "FOUNDER_L4",
        "X-Disclosure-Tier": "L4_CONFIDENTIAL_FOUNDER",
        "X-TSCL-Role": "FOUNDER_L4",
        "X-Founder": "true",
    }

    r_anon = client.post(route, json=payload_fn(), headers=spoof_headers)
    assert r_anon.status_code == 401
    _assert_no_confidential_markers(r_anon.text)

    r_eng = client.post(
        route,
        json=payload_fn(),
        headers={**spoof_headers, "Authorization": f"Bearer {TEST_ENGINEER_TOKEN}"},
    )
    assert r_eng.status_code == 403
    _assert_no_confidential_markers(r_eng.text)

    r_cust = client.post(
        route,
        json=payload_fn(),
        headers={**spoof_headers, "X-TSCL-API-Key": TEST_CUSTOMER_TOKEN},
    )
    assert r_cust.status_code == 403
    _assert_no_confidential_markers(r_cust.text)


# ---------------------------------------------------------------------------
# 5. Valid FOUNDER_L4 token succeeds across all 6 L4 routes + headers
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("route,payload_fn", L4_ROUTES_AND_PAYLOADS)
def test_valid_founder_l4_bearer_succeeds_with_security_headers(
    route: str, payload_fn: Any
) -> None:
    client = _make_secured_client()
    resp = client.post(
        route,
        json=payload_fn(),
        headers={"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"},
    )
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"


def test_valid_founder_l4_via_api_key_header_and_env_vars(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv(ENV_FOUNDER_TOKEN, TEST_FOUNDER_TOKEN)
    monkeypatch.setenv(ENV_ENGINEER_TOKEN, TEST_ENGINEER_TOKEN)
    monkeypatch.setenv(ENV_CUSTOMER_TOKEN, TEST_CUSTOMER_TOKEN)

    client = TestClient(create_app())
    resp = client.post(
        "/api/v1/commercial/price",
        json=_pricing_payload(),
        headers={"X-TSCL-API-Key": TEST_FOUNDER_TOKEN},
    )
    assert resp.status_code == 200
    assert Decimal(resp.json()["full_delivery_cost_monthly"]) == Decimal("600000.00")
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.headers.get("x-disclosure-tier") == "L4_CONFIDENTIAL_FOUNDER"


# ---------------------------------------------------------------------------
# 6. L2 customer offer routes: zero leakage on 200 OK AND 422 errors
# ---------------------------------------------------------------------------


def test_l2_offer_routes_zero_leakage_on_200_ok() -> None:
    client = _make_secured_client()

    r_price_l2 = client.post("/api/v1/commercial/offer-l2", json=_pricing_payload())
    assert r_price_l2.status_code == 200
    assert r_price_l2.headers.get("x-disclosure-tier") == "L2_CUSTOMER_AUTHORIZED"
    _assert_no_confidential_markers(r_price_l2.text)

    r_voice_l2 = client.post(
        "/api/v1/workflows/voice-ai-pilot/offer-l2", json=_voice_ai_payload()
    )
    assert r_voice_l2.status_code == 200
    assert r_voice_l2.headers.get("x-disclosure-tier") == "L2_CUSTOMER_AUTHORIZED"
    _assert_no_confidential_markers(r_voice_l2.text)


def test_l2_offer_routes_sanitize_422_validation_and_domain_errors() -> None:
    client = _make_secured_client()

    # Case A: invalid confidential pricing fields on /commercial/offer-l2
    bad_pricing = _pricing_payload()
    bad_pricing["target_margin_fraction"] = "1.77777"
    bad_pricing["cost_items"][0]["monthly_amount"] = "-987654"
    bad_pricing["cost_items"][0]["cost_id"] = "secret_vendor_cost_line"

    r_bad_price = client.post("/api/v1/commercial/offer-l2", json=bad_pricing)
    assert r_bad_price.status_code == 422
    text_a = r_bad_price.text
    for forbidden in (
        "target_margin_fraction",
        "cost_items",
        "monthly_amount",
        "1.77777",
        "-987654",
        "secret_vendor_cost_line",
        "margin",
        "cost",
        '"input"',
    ):
        assert forbidden not in text_a.lower(), f"Leaked {forbidden!r} in L2 422: {text_a}"

    # Case B: invalid confidential GPU rental rate + duplicate power on /voice-ai-pilot/offer-l2
    bad_voice = _voice_ai_payload()
    bad_voice["gpu_hourly_rate"] = "-42.75"
    bad_voice["target_margin_fraction"] = "0.99999"

    r_bad_voice = client.post("/api/v1/workflows/voice-ai-pilot/offer-l2", json=bad_voice)
    assert r_bad_voice.status_code == 422
    text_b = r_bad_voice.text
    for forbidden in (
        "gpu_hourly_rate",
        "target_margin_fraction",
        "-42.75",
        "0.99999",
        "margin",
        "rental",
        '"input"',
    ):
        assert forbidden not in text_b.lower(), f"Leaked {forbidden!r} in L2 422: {text_b}"

    # Case C: duplicate power ValueError on /voice-ai-pilot/offer-l2
    dup_voice = _voice_ai_payload()
    dup_voice["separate_power_input"] = e0_power_input_colocation().model_dump(mode="json")
    dup_voice["rental_includes_power"] = True

    r_dup_voice = client.post("/api/v1/workflows/voice-ai-pilot/offer-l2", json=dup_voice)
    assert r_dup_voice.status_code == 422
    text_c = r_dup_voice.text.lower()
    assert "cost" not in text_c
    assert "rental" not in text_c
    assert "margin" not in text_c


# ---------------------------------------------------------------------------
# 7. /api/v1/auth/session and /health checks
# ---------------------------------------------------------------------------


def test_auth_session_reports_server_verified_roles_accurately() -> None:
    client = _make_secured_client()

    r_anon = client.get(
        "/api/v1/auth/session",
        headers={"X-Role": "FOUNDER_L4", "X-Disclosure-Tier": "L4_CONFIDENTIAL_FOUNDER"},
    )
    assert r_anon.status_code == 200
    assert r_anon.headers.get("cache-control") == "no-store"
    assert r_anon.json() == {
        "role": "ANONYMOUS",
        "max_disclosure_tier": "L1_PUBLIC",
        "authenticated": False,
        "actor_id": "anonymous",
        "l4_access_granted": False,
    }

    r_cust = client.get(
        "/api/v1/auth/session",
        headers={"Authorization": f"Bearer {TEST_CUSTOMER_TOKEN}"},
    )
    assert r_cust.status_code == 200
    assert r_cust.json() == {
        "role": "CUSTOMER_L2",
        "max_disclosure_tier": "L2_CUSTOMER_AUTHORIZED",
        "authenticated": True,
        "actor_id": "customer_l2",
        "l4_access_granted": False,
    }

    r_eng = client.get(
        "/api/v1/auth/session",
        headers={"Authorization": f"Bearer {TEST_ENGINEER_TOKEN}"},
    )
    assert r_eng.status_code == 200
    assert r_eng.json() == {
        "role": "ENGINEER_L3",
        "max_disclosure_tier": "L3_INTERNAL_ENGINEERING",
        "authenticated": True,
        "actor_id": "engineer_l3",
        "l4_access_granted": False,
    }

    r_fnd = client.get(
        "/api/v1/auth/session",
        headers={"X-TSCL-API-Key": TEST_FOUNDER_TOKEN},
    )
    assert r_fnd.status_code == 200
    assert r_fnd.json() == {
        "role": "FOUNDER_L4",
        "max_disclosure_tier": "L4_CONFIDENTIAL_FOUNDER",
        "authenticated": True,
        "actor_id": "founder_l4",
        "l4_access_granted": True,
    }


def test_health_exposes_l4_auth_enforced_and_zero_secrets() -> None:
    client = _make_secured_client()
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["l4_auth_enforced"] is True
    assert resp.headers.get("x-disclosure-tier") == "L1_PUBLIC"
    assert TEST_FOUNDER_TOKEN not in resp.text
    assert TEST_ENGINEER_TOKEN not in resp.text
    assert TEST_CUSTOMER_TOKEN not in resp.text


# ---------------------------------------------------------------------------
# 8. Middleware: body size limit (413), rate limiter (429), CORS, safe 500
# ---------------------------------------------------------------------------


def test_oversized_payload_returns_413_with_security_headers() -> None:
    client = _make_secured_client(max_request_body_bytes=1024)
    huge_body = json.dumps({"padding": "A" * 2048}).encode("utf-8")
    resp = client.post(
        "/api/v1/commercial/offer-l2",
        content=huge_body,
        headers={"Content-Type": "application/json"},
    )
    assert resp.status_code == 413
    assert resp.json()["error_type"] == "PayloadTooLarge"
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"


def test_rate_limit_burst_returns_429_with_retry_after() -> None:
    client = _make_secured_client(rate_limit_per_minute=5)
    for _ in range(5):
        r = client.get("/health")
        assert r.status_code == 200

    blocked = client.get("/health")
    assert blocked.status_code == 429
    assert blocked.json()["error_type"] == "RateLimitExceeded"
    assert int(blocked.headers["retry-after"]) >= 1
    assert blocked.headers.get("x-content-type-options") == "nosniff"
    assert blocked.headers.get("x-frame-options") == "DENY"


def test_cors_allows_localhost_only_and_rejects_untrusted_origin() -> None:
    client = _make_secured_client()

    allowed = client.options(
        "/api/v1/commercial/price",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, Authorization, X-TSCL-API-Key",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    allow_headers = allowed.headers.get("access-control-allow-headers", "").lower()
    assert "authorization" in allow_headers
    assert "x-tscl-api-key" in allow_headers
    assert "content-type" in allow_headers

    untrusted = client.get(
        "/health",
        headers={"Origin": "https://untrusted.example.com"},
    )
    assert untrusted.status_code == 200
    assert "access-control-allow-origin" not in untrusted.headers

    with pytest.raises(ValueError, match="Wildcard CORS origins"):
        create_app(cors_allowed_origins=["*"])


def test_unhandled_exception_returns_generic_500_without_stack_trace() -> None:
    app = create_app(founder_token=TEST_FOUNDER_TOKEN)

    @app.get("/api/v1/test-crash")
    def crash_route() -> dict[str, str]:
        raise RuntimeError("INTERNAL_SECRET_DIAGNOSTIC_99999")

    client = TestClient(app, raise_server_exceptions=False)
    resp = client.get("/api/v1/test-crash")
    assert resp.status_code == 500
    assert resp.json() == {
        "error_type": "InternalServerError",
        "detail": "An unexpected internal error occurred.",
    }
    assert "INTERNAL_SECRET_DIAGNOSTIC_99999" not in resp.text
    assert "Traceback" not in resp.text
    assert resp.headers.get("x-content-type-options") == "nosniff"
    assert resp.headers.get("x-frame-options") == "DENY"


# ---------------------------------------------------------------------------
# 9. Structured security audit logging (zero secret/body leakage)
# ---------------------------------------------------------------------------


def test_security_audit_logs_allow_and_deny_without_leaking_tokens_or_costs(
    caplog: pytest.LogCaptureFixture,
) -> None:
    client = _make_secured_client()

    with caplog.at_level(logging.INFO, logger=SECURITY_AUDIT_LOGGER_NAME):
        # 1. Anonymous DENY (401)
        r1 = client.post("/api/v1/commercial/price", json=_pricing_payload())
        assert r1.status_code == 401

        # 2. Engineer DENY (403)
        r2 = client.post(
            "/api/v1/commercial/price",
            json=_pricing_payload(),
            headers={"Authorization": f"Bearer {TEST_ENGINEER_TOKEN}"},
        )
        assert r2.status_code == 403

        # 3. Founder ALLOW (200)
        r3 = client.post(
            "/api/v1/commercial/price",
            json=_pricing_payload(),
            headers={"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"},
        )
        assert r3.status_code == 200

    audit_records = [
        json.loads(rec.getMessage())
        for rec in caplog.records
        if rec.name == SECURITY_AUDIT_LOGGER_NAME
    ]
    assert len(audit_records) >= 3

    decisions = [(r["role"], r["decision"], r["status_code"], r["route"]) for r in audit_records]
    assert ("ANONYMOUS", "DENY", 401, "/api/v1/commercial/price") in decisions
    assert ("ENGINEER_L3", "DENY", 403, "/api/v1/commercial/price") in decisions
    assert ("FOUNDER_L4", "ALLOW", 200, "/api/v1/commercial/price") in decisions

    for rec in audit_records:
        assert "timestamp" in rec
        assert rec["method"] == "POST"

    joined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert TEST_FOUNDER_TOKEN not in joined_logs
    assert TEST_ENGINEER_TOKEN not in joined_logs
    assert "450000" not in joined_logs
    assert "600000" not in joined_logs
    assert "target_margin_fraction" not in joined_logs
