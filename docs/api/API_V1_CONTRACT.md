# TharScale `tscl_engine` API v1 Contract Documentation

**API Version:** `v1` (`/api/v1`)  
**Engine Version:** `0.2.0`  
**OpenAPI Specification:** [`openapi_v1.json`](./openapi_v1.json)  
**Security Architecture & Threat Model:** [`TSCL-DEV-005_WS04_API_Security_and_Founder_Access.md`](../security/TSCL-DEV-005_WS04_API_Security_and_Founder_Access.md)

## Disclosure Boundary & Server-Side Access Control Policy (TSCL-DPR-20261127 / WS-04)

All confidential L4 endpoints enforce **fail-closed server-side authentication and least-privilege RBAC** via `Authorization: Bearer <token>` or `X-TSCL-API-Key: <token>`. Unconfigured/blank tokens never authenticate. Client-supplied role headers (`X-Role`, `X-Disclosure-Tier`, etc.) are ignored.

| Route Group | Disclosure Tier | Auth Requirement | Exposure Rules |
| :--- | :--- | :--- | :--- |
| `GET /health` | `L1_PUBLIC` | None | Service health, engine semantic version, and `l4_auth_enforced: true` only. Zero secrets. |
| `GET /api/v1/auth/session` | `L1_PUBLIC` | Optional (server-verified) | Returns server-verified `role`, `max_disclosure_tier`, `authenticated`, `actor_id`, `l4_access_granted`. Emits `Cache-Control: no-store`. |
| `POST /api/v1/commercial/offer-l2` | `L2_CUSTOMER_AUTHORIZED` | None (sanitized L2 projection) | Emits proposed price, unit price, comparable baseline, and estimated savings. **Never exposes internal cost breakdown, delivery cost, vendor rates, or gross margin in 200 or 422 responses.** |
| `POST /api/v1/workflows/voice-ai-pilot/offer-l2` | `L2_CUSTOMER_AUTHORIZED` | None (sanitized L2 projection) | Emits demand/concurrency sizing and L2 customer offer only. Zero internal cost/margin fields in 200 or 422 responses. |
| `POST /api/v1/workflows/compute-economics-audit/client-report-l2` | `L2_CUSTOMER_AUTHORIZED` | None (sanitized L2 projection) | Vendor-neutral AI Compute Economics Audit client-safe report + Markdown brief (`markdown_brief_l2`). Zero internal delivery cost, TSCL margin, vendor discount, hourly vendor rate, or cost breakdown in 200 or 422 responses. |
| `POST /api/v1/compute/*`, `POST /api/v1/power/*` | `L3_INTERNAL_ENGINEERING` | Engineering scope (non-confidential physics) | Internal technical sizing and thermal/power physics. |
| `POST /api/v1/commercial/rental`, `/price`, `/financials`, `/scenarios/*`, `/workflows/voice-ai-pilot`, `/workflows/compute-economics-audit` | `L4_CONFIDENTIAL_FOUNDER` | **`FOUNDER_L4` required (`401` anonymous/invalid, `403` lower roles)** | Full delivery cost ledger, internal margins, CAPEX/OPEX/IRR/DSCR, sensitivity stress tests, and full L4 Compute Economics Audit. Emits `Cache-Control: no-store` and `X-Disclosure-Tier: L4_CONFIDENTIAL_FOUNDER`. Private backend deployment only; never published on static public hosting. |

## Endpoints

1. `GET /health` — Health check, version provenance, and `l4_auth_enforced` flag (`L1_PUBLIC`)
2. `GET /api/v1/auth/session` — Server-verified caller role and L4 authorization state (`L1_PUBLIC`, `no-store`)
3. `POST /api/v1/compute/size` — Single-GPU feasibility & integer capacity allocation (`L3_INTERNAL_ENGINEERING`)
4. `POST /api/v1/compute/rank` — Multi-GPU feasibility-first ranking (`L3_INTERNAL_ENGINEERING`)
5. `POST /api/v1/power/calculate` — IT power, ambient thermal derating, PUE, WUE & electricity tariff (`L3_INTERNAL_ENGINEERING`)
6. `POST /api/v1/commercial/offer-l2` — Strict L2 customer offer projection (`L2_CUSTOMER_AUTHORIZED`)
7. `POST /api/v1/workflows/voice-ai-pilot/offer-l2` — End-to-end Voice AI asset-light pilot L2 offer (`L2_CUSTOMER_AUTHORIZED`)
8. `POST /api/v1/workflows/compute-economics-audit/client-report-l2` — Vendor-neutral AI Compute Economics Audit L2 client report & Markdown brief (`L2_CUSTOMER_AUTHORIZED`)
9. `POST /api/v1/commercial/rental` — Asset-light GPU rental economics (**`FOUNDER_L4` required**)
10. `POST /api/v1/commercial/price` — L4 full delivery cost, pricing & gross margin (**`FOUNDER_L4` required**)
11. `POST /api/v1/commercial/financials` — EBITDA, EMI, DSCR, payback, NPV & IRR appraisal (**`FOUNDER_L4` required**)
12. `POST /api/v1/commercial/scenarios/compare` — Multi-scenario comparison & ranking (**`FOUNDER_L4` required**)
13. `POST /api/v1/commercial/scenarios/sensitivity` — 2D cost-shock × target-margin stress test (**`FOUNDER_L4` required**)
14. `POST /api/v1/workflows/voice-ai-pilot` — End-to-end Voice AI asset-light pilot L4 (**`FOUNDER_L4` required**)
15. `POST /api/v1/workflows/compute-economics-audit` — Vendor-neutral AI Compute Economics Audit L4 (**`FOUNDER_L4` required**)

## Hardening & Error Semantics

- **HTTP 401 Unauthorized**: Missing, unconfigured, malformed, or invalid credentials on protected endpoints (includes `WWW-Authenticate: Bearer`).
- **HTTP 403 Forbidden**: Authenticated lower-privilege role (`CUSTOMER_L2`, `ENGINEER_L3`) attempting to access `FOUNDER_L4` routes.
- **HTTP 413 Content Too Large**: Request body exceeds configurable size limit (default `512 KB`).
- **HTTP 422 Unprocessable Entity**: Invalid schema types, unknown fields (`extra="forbid"`), out-of-range bounds, or domain invariant violations. Raw `input` objects are never echoed; on L2 offer routes, confidential commercial field names and values are fully redacted.
- **HTTP 429 Too Many Requests**: Per-client sliding-window rate limit exceeded (default `120 req/min`, returns `Retry-After`).
- **HTTP 500 Internal Server Error**: Generic safe error payload with zero stack traces or internal exception details.
- **Security Headers**: Every response sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Disclosure-Tier`, and `Cache-Control: no-store` on all confidential L4 and session routes.
