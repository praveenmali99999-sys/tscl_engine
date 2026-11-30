# TharScale `tscl_engine` API v1 Contract Documentation

**API Version:** `v1` (`/api/v1`)  
**Engine Version:** `0.2.0`  
**OpenAPI Specification:** [`openapi_v1.json`](./openapi_v1.json)

## Disclosure Boundary Policy (TSCL-DPR-20261127)

| Route Group | Disclosure Tier | Exposure Rules |
| :--- | :--- | :--- |
| `GET /health` | `L1_PUBLIC` | Service health & engine semantic version only. |
| `POST /api/v1/commercial/offer-l2` | `L2_CUSTOMER_AUTHORIZED` | Emits proposed price, unit price, comparable baseline, and estimated savings. **Never exposes internal cost breakdown, delivery cost, vendor rates, or gross margin.** |
| `POST /api/v1/workflows/voice-ai-pilot/offer-l2` | `L2_CUSTOMER_AUTHORIZED` | Emits demand/concurrency sizing and L2 customer offer only. Zero internal cost/margin fields. |
| `POST /api/v1/compute/*`, `POST /api/v1/power/*` | `L3_INTERNAL_ENGINEERING` | Internal technical sizing and thermal/power physics. |
| `POST /api/v1/commercial/rental`, `/price`, `/financials`, `/scenarios/*`, `/workflows/voice-ai-pilot` | `L4_CONFIDENTIAL_FOUNDER` | Full delivery cost ledger, internal margins, CAPEX/OPEX/IRR/DSCR, and sensitivity stress tests. Requires private/authenticated internal deployment before production use. |

## Endpoints

1. `GET /health` — Health check & version provenance
2. `POST /api/v1/compute/size` — Single-GPU feasibility & integer capacity allocation
3. `POST /api/v1/compute/rank` — Multi-GPU feasibility-first ranking
4. `POST /api/v1/power/calculate` — IT power, ambient thermal derating, PUE, WUE & electricity tariff
5. `POST /api/v1/commercial/rental` — Asset-light GPU rental economics
6. `POST /api/v1/commercial/price` — L4 full delivery cost, pricing & gross margin
7. `POST /api/v1/commercial/offer-l2` — Strict L2 customer offer projection
8. `POST /api/v1/commercial/financials` — EBITDA, EMI, DSCR, payback, NPV & IRR appraisal
9. `POST /api/v1/commercial/scenarios/compare` — Multi-scenario comparison & ranking
10. `POST /api/v1/commercial/scenarios/sensitivity` — 2D cost-shock × target-margin stress test
11. `POST /api/v1/workflows/voice-ai-pilot` — End-to-end Voice AI asset-light pilot (L4)
12. `POST /api/v1/workflows/voice-ai-pilot/offer-l2` — End-to-end Voice AI asset-light pilot (L2)

## Error Semantics

- Invalid schema types, unknown fields (`extra="forbid"`), out-of-range bounds, duplicate `cost_id`, or duplicate power costs return **HTTP 422 Unprocessable Entity** with structured JSON detail.
