"""Integration tests for FastAPI v1 endpoints and L2/L4 disclosure boundaries."""

from decimal import Decimal
from fastapi.testclient import TestClient

from tscl_engine.api import create_app
from tests.fixtures.e0_reference_fixtures import (
    e0_gpu_48g_nomig,
    e0_power_input_colocation,
    e0_voice_ai_pilot_input,
)

TEST_FOUNDER_TOKEN = "test-founder-l4-token-e0-only"

app = create_app(founder_token=TEST_FOUNDER_TOKEN)
client = TestClient(app)
FOUNDER_HEADERS = {"Authorization": f"Bearer {TEST_FOUNDER_TOKEN}"}


def test_health_endpoint() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["engine"] == "tscl_engine"
    assert body["api_version"] == "v1"
    assert body["l4_auth_enforced"] is True


def test_voice_ai_pilot_l4_and_l2_disclosure_separation() -> None:
    payload = e0_voice_ai_pilot_input().model_dump(mode="json")

    resp_l4 = client.post(
        "/api/v1/workflows/voice-ai-pilot",
        json=payload,
        headers=FOUNDER_HEADERS,
    )
    assert resp_l4.status_code == 200
    body_l4 = resp_l4.json()
    assert body_l4["disclosure_tier"] == "L4_CONFIDENTIAL_FOUNDER"
    assert Decimal(body_l4["pricing_l4"]["full_delivery_cost_monthly"]) == Decimal("471600.00")
    assert Decimal(body_l4["pricing_l4"]["selling_price_monthly"]) == Decimal("628800.00")
    assert body_l4["governance"]["founder_approval"] == "PENDING"
    assert body_l4["capex_commitment_authorized"] is False

    resp_l2 = client.post("/api/v1/workflows/voice-ai-pilot/offer-l2", json=payload)
    assert resp_l2.status_code == 200
    body_l2 = resp_l2.json()
    assert body_l2["disclosure_tier"] == "L2_CUSTOMER_AUTHORIZED"
    assert "pricing_l4" not in body_l2
    assert "rental_economics" not in body_l2
    offer = body_l2["customer_offer_l2"]
    assert "full_delivery_cost_monthly" not in offer
    assert "gross_margin_monthly" not in offer
    assert "cost_breakdown" not in offer
    assert Decimal(offer["proposed_monthly_price"]) == Decimal("628800.00")


def test_api_rejects_duplicate_power_cost_with_422() -> None:
    payload = e0_voice_ai_pilot_input().model_dump(mode="json")
    payload["separate_power_input"] = e0_power_input_colocation().model_dump(mode="json")
    payload["rental_includes_power"] = True
    resp = client.post(
        "/api/v1/workflows/voice-ai-pilot",
        json=payload,
        headers=FOUNDER_HEADERS,
    )
    assert resp.status_code == 422
    assert "Duplicate power cost prevented" in resp.json()["detail"]


def test_compute_and_power_api_routes() -> None:
    gpu = e0_gpu_48g_nomig().model_dump(mode="json")
    req = {
        "gpu": gpu,
        "workload": {
            "workload_id": "WL-01",
            "workload_name": "API-Voice-Test",
            "required_precision": "FP8",
            "peak_concurrent_streams": 20,
            "streams_per_gpu_at_sla": "20",
            "model_vram_footprint_gb": "18",
            "kv_cache_gb_per_stream": "0.25",
            "target_utilization_cap": "1.0",
            "gpus_per_server": 4,
        },
    }
    r_cmp = client.post("/api/v1/compute/size", json=req)
    assert r_cmp.status_code == 200
    assert r_cmp.json()["allocated_active_gpus"] == 1

    r_pwr = client.post(
        "/api/v1/power/calculate",
        json=e0_power_input_colocation().model_dump(mode="json"),
    )
    assert r_pwr.status_code == 200
    assert Decimal(r_pwr.json()["monthly_electricity_cost"]) == Decimal("7354.02")
