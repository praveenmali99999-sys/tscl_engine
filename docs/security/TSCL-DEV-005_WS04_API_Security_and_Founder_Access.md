# TSCL-DEV-005: WS-04 FastAPI Security Hardening & Private Founder Control Centre Architecture

- **Document ID:** `TSCL-DEV-005`
- **Workstream:** WS-04 (`feature/api-security`) — GitHub Issue `#12` (`[WS-04][P0] Protect FastAPI confidential endpoints and design Founder access control`)
- **Governance Policy Reference:** `TSCL-DPR-20261127` (L1–L5 Information Disclosure Policy)
- **Target Package:** `tscl_engine.api` (`src/tscl_engine/api/auth.py`, `src/tscl_engine/api/app.py`, `src/tscl_engine/api/__init__.py`)
- **Status:** Implemented & Verified (Draft PR pending independent security review and Founder production approval)
- **Credential Hygiene Statement:** Zero production secrets, vendor quotes, or customer invoices exist in code, tests, logs, or this document. All automated test tokens are synthetic E0 test credentials.

---

## 1. Executive Summary

Prior to WS-04, the FastAPI v1 surface in `src/tscl_engine/api/app.py` exposed six `L4_CONFIDENTIAL_FOUNDER` endpoints (rental economics, unit-cost/margin pricing, CAPEX/OPEX/IRR/DSCR financials, scenario comparison, sensitivity matrices, and end-to-end Voice AI L4 workflow) without server-side authentication or authorization. Client-side L2/L4 UI toggles and L2 response filtering are **not** access controls.

WS-04 resolves this P0 risk by implementing:
1. **Server-enforced, fail-closed authentication and least-privilege RBAC** (`src/tscl_engine/api/auth.py`) protecting all six L4 Founder routes with constant-time credential verification (`hmac.compare_digest`), ignoring client-supplied role headers, and rejecting unconfigured/blank tokens by default (`401 Unauthorized`).
2. **Strict L2 validation-error sanitization** so confidential inputs (`target_margin_fraction`, `cost_items`, `gpu_hourly_rate`, `monthly_amount`, duplicate-power messages, etc.) are never echoed in `422` error responses on customer-facing L2 routes.
3. **Defense-in-depth ASGI middleware** enforcing security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Disclosure-Tier`, and `Cache-Control: no-store` on confidential/session routes), request payload byte limits (`413`, default `512 KB`), per-client sliding-window rate limiting (`429`, default `120 req/min`), tightened local-only CORS (`http://localhost:3000`, `http://127.0.0.1:3000`), safe generic `500` handling, and structured JSON security audit logging (`tscl_engine.api.security_audit`) that never logs tokens or request payloads.
4. **Private Founder Control Centre target architecture** specifying Zero-Trust private access, short-lived OIDC + MFA sessions for production, secret management, and an explicit ban on hosting the private backend on Cloudflare Pages or any static public web origin.

---

## 2. Least-Privilege Access & Disclosure Tier Scope Model

| Role (`Role`) | Max Disclosure Tier | Allowed Routes | Denied Routes & HTTP Status |
| :--- | :--- | :--- | :--- |
| `ANONYMOUS` | `L1_PUBLIC` | `GET /health`, `GET /api/v1/auth/session`, L2 offer routes, non-confidential L3 compute/power physics routes | All 6 L4 Founder routes (`401 Unauthorized` + `WWW-Authenticate: Bearer`) |
| `CUSTOMER_L2` | `L2_CUSTOMER_AUTHORIZED` | L1 + L2 customer offer routes (`/commercial/offer-l2`, `/workflows/voice-ai-pilot/offer-l2`) | All 6 L4 Founder routes (`403 Forbidden`), `require_engineer_or_founder` L3 routes (`403 Forbidden`) |
| `ENGINEER_L3` | `L3_INTERNAL_ENGINEERING` | L1 + L2 + L3 engineering routes (`/compute/*`, `/power/*`, `require_engineer_or_founder`) | All 6 L4 Founder routes (`403 Forbidden`) |
| `FOUNDER_L4` | `L4_CONFIDENTIAL_FOUNDER` | Full API surface including all 6 confidential L4 routes | None (governance gates still block self-approval of CAPEX/production commitments) |

### Protected L4 Founder Endpoints (`Depends(require_founder_l4)`)
1. `POST /api/v1/commercial/rental`
2. `POST /api/v1/commercial/price`
3. `POST /api/v1/commercial/financials`
4. `POST /api/v1/commercial/scenarios/compare`
5. `POST /api/v1/commercial/scenarios/sensitivity`
6. `POST /api/v1/workflows/voice-ai-pilot`

---

## 3. STRIDE Threat Model (L1 / L2 / L3 / L4 Surfaces)

| STRIDE Category | Threat Scenario | Affected Surface | Implemented Control (WS-04) | Residual Risk / Next Gate |
| :--- | :--- | :--- | :--- | :--- |
| **Spoofing (S)** | Attacker sends spoofed headers (`X-Role: FOUNDER_L4`, `X-Disclosure-Tier: L4_CONFIDENTIAL_FOUNDER`) or guesses/brute-forces tokens via timing side-channel. | L4 routes, `/api/v1/auth/session` | Server ignores all client role/tier headers; verifies credentials strictly from `Authorization: Bearer` or `X-TSCL-API-Key` using constant-time `hmac.compare_digest` across all role slots; fails closed when tokens are unset/blank or dual headers conflict. | Production deployment must upgrade static bearer tokens to short-lived IdP-signed OIDC tokens with hardware MFA. |
| **Tampering (T)** | Attacker injects extra fields, malformed JSON, negative costs, or duplicate power charges to manipulate pricing/margin math or probe L4 schemas. | L2, L3, L4 POST routes | Pydantic v2 `StrictModel` (`extra="forbid"`), domain invariants, and L4 auth enforced before both Pydantic validation and malformed-JSON `422` responses (unauthorized callers receive `401`/`403`, never `422`). | Enforce TLS 1.3 end-to-end and signed WAF/Zero-Trust headers in production. |
| **Repudiation (R)** | Unauthorized access attempts or Founder L4 invocations occur without an audit trail, or audit logs inadvertently expose credentials/costs. | All protected routes, 413/429/500 events | Structured JSON logger `tscl_engine.api.security_audit` records UTC `timestamp`, `method`, `route`, `role`, `decision` (`ALLOW`/`DENY`), `status_code`, and `reason`. Never logs tokens, credential headers, or request bodies. | Ship audit logs to immutable, append-only SIEM / WORM log sink in production. |
| **Information Disclosure (I)** | (1) Internal costs/margins/IRR leak via unauthenticated L4 endpoints. (2) L2 `422` validation errors echo `input` objects containing `target_margin_fraction`, `cost_items`, or `gpu_hourly_rate`. (3) Browser/proxy caches store L4 responses. (4) Stack traces leak on `500` errors. (5) Cross-origin sites read responses via permissive CORS. | L1 `/health`, L2 offers, L4 routes, error handlers | (1) Fail-closed L4 RBAC (`401`/`403`). (2) Custom `RequestValidationError` & `ValueError` handlers strip `input`/`ctx` globally and redact confidential field names/messages on L2 routes. (3) `Cache-Control: no-store`, `X-Disclosure-Tier`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`. (4) Generic `500` handler with zero stack trace. (5) Local-only CORS (`localhost:3000`, `127.0.0.1:3000`); wildcard `*` raises `ValueError`. | Review any future L2 endpoints to ensure L2 inputs never require confidential parameters from external customer browsers (server-side pricing lookup recommended for customer self-serve). |
| **Denial of Service (D)** | Attacker floods endpoints with request bursts or multi-megabyte JSON payloads to exhaust CPU/memory. | All API routes | Pure ASGI `RequestSizeLimitMiddleware` (`413`, default `512 KB`, checking both `Content-Length` and streamed body bytes) and thread-safe sliding-window `RateLimitMiddleware` (`429` + `Retry-After`, default `120 req/min` per client IP). | Add distributed edge/proxy rate limiting (Redis or Zero-Trust gateway) for multi-worker deployments. |
| **Elevation of Privilege (E)** | Authenticated `CUSTOMER_L2` or `ENGINEER_L3` user invokes L4 confidential commercial/financial routes; or misconfigured deployment assigns identical tokens to two roles. | L4 routes, `AuthConfig` | Explicit role check (`principal.role != Role.FOUNDER_L4` -> `403 Forbidden`); `AuthConfig` rejects duplicate tokens across roles (`ValueError`); governance gates never self-approve CAPEX or production commitments. | Formal quarterly access review and short-lived role claims via enterprise IdP. |

---

## 4. Security Test Matrix & Executed Pytest Evidence

### 4.1 Security Test Matrix (`tests/test_api_security.py` & `tests/test_api_v1.py`)

| Control ID | Security Requirement | Test Function(s) | Cases | Result |
| :--- | :--- | :--- | :---: | :---: |
| `SEC-01` | Fail-closed default when env vars/tokens unset or blank | `test_fail_closed_default_rejects_all_l4_routes_when_no_tokens_configured`, `test_blank_and_whitespace_tokens_fail_closed`, `test_duplicate_tokens_across_roles_are_rejected` | 8 | PASS |
| `SEC-02` | Anonymous denial (`401`) on all 6 L4 routes (valid & malformed JSON) | `test_anonymous_request_to_every_l4_route_returns_401`, `test_malformed_json_on_l4_route_still_returns_401_for_anonymous` | 12 | PASS |
| `SEC-03` | Invalid/malformed Bearer & API key credentials rejected (`401`) | `test_invalid_or_malformed_credentials_return_401` | 7 | PASS |
| `SEC-04` | Cross-role denial (`403`) for `ENGINEER_L3` & `CUSTOMER_L2` on all 6 L4 routes + L3 dependency check | `test_cross_role_denial_on_every_l4_route_returns_403`, `test_require_engineer_or_founder_dependency_enforces_l3_and_l4_only` | 13 | PASS |
| `SEC-05` | Client-spoofed role/disclosure headers ignored (`401`/`403`) | `test_spoofed_role_and_disclosure_headers_rejected` | 6 | PASS |
| `SEC-06` | Valid `FOUNDER_L4` access (`200 OK`) via Bearer & `X-TSCL-API-Key` + `Cache-Control: no-store` & `X-Disclosure-Tier` | `test_valid_founder_l4_bearer_succeeds_with_security_headers`, `test_valid_founder_l4_via_api_key_header_and_env_vars` | 7 | PASS |
| `SEC-07` | Zero confidential leakage on L2 offer routes (`200 OK` and `422` validation/domain errors) | `test_l2_offer_routes_zero_leakage_on_200_ok`, `test_l2_offer_routes_sanitize_422_validation_and_domain_errors` | 2 | PASS |
| `SEC-08` | Accurate server-verified `/api/v1/auth/session` & secret-free `/health` | `test_auth_session_reports_server_verified_roles_accurately`, `test_health_exposes_l4_auth_enforced_and_zero_secrets` | 2 | PASS |
| `SEC-09` | Body size limit (`413`), rate-limit burst (`429`), local-only CORS, generic `500` handler | `test_oversized_payload_returns_413_with_security_headers`, `test_rate_limit_burst_returns_429_with_retry_after`, `test_cors_allows_localhost_only_and_rejects_untrusted_origin`, `test_unhandled_exception_returns_generic_500_without_stack_trace` | 4 | PASS |
| `SEC-10` | Structured security audit logs capture `ALLOW`/`DENY` with zero secret/cost leakage | `test_security_audit_logs_allow_and_deny_without_leaking_tokens_or_costs` | 1 | PASS |
| `API-V1` | End-to-end API v1 functional & L2/L4 separation tests | `tests/test_api_v1.py` | 4 | PASS |
| `CORE` | Core, compute, power, commercial & 45-case independent validation suites | `tests/test_core.py`, `test_compute_engine.py`, `test_power_engine.py`, `test_commercial_engine.py`, `test_independent_validation.py` | 63 | PASS |
| **TOTAL** | **Full Repository Suite** | `/tmp/venv-ws04/bin/pytest -ra -v` | **129** | **129 PASSED (100%)** |

### 4.2 Executed Pytest Summary Log

```text
Command: /tmp/venv-ws04/bin/pytest -ra -v
Environment: Python 3.12.16, pytest-9.2.0, FastAPI 0.165.0, isolated venv /tmp/venv-ws04
Verified module path: /home/antigravity/worktrees/ws04-security/src/tscl_engine/__init__.py

Result (API security + API v1 subset):
  tests/test_api_security.py  -> 62 passed
  tests/test_api_v1.py        ->  4 passed
  Subtotal: 66 passed in 4.24s

Result (Full repository test suite):
  129 passed, 1 warning in 4.46s (0 failed, 0 skipped)
```

---

## 5. Private Founder Control Centre Architecture

### 5.1 Explicit Ban on Static-Site Hosting of the L4 Backend

> **MANDATORY POLICY:** The private FastAPI L4 backend (`tscl_engine.api`) and the Founder Control Centre MUST **NEVER** be published on Cloudflare Pages, GitHub Pages, or any public static CDN origin.
> - Public marketing/brochure websites (`public-web/`) serve **L1 public content only** and hold **zero** API tokens, **zero** internal cost models, and **zero** direct routes to L4 endpoints.
> - Frontend bundles must NEVER embed `TSCL_FOUNDER_API_TOKEN`, `TSCL_ENGINEER_API_TOKEN`, or hardcoded commercial cost tables.

### 5.2 Target Private Deployment Topology (Zero-Trust & Reverse Proxy)

```text
                       [ Public Internet ]
                               |
         +---------------------+---------------------+
         |                                           |
  (L1 Public Web Only)                     (Blocked at Network Edge)
  Cloudflare Pages                         NO public direct ingress to
  tharscale.in (static L1)                 Founder Control Centre or API
                                                     |
                                                     v
                                   [ Zero-Trust Access Gateway ]
                                   Cloudflare Access / WireGuard /
                                   Tailscale Private Tailnet
                                   - Device posture + Hardware MFA (FIDO2)
                                   - OIDC IdP (Google Workspace / Entra / Okta)
                                   - Short-lived signed JWT (15-min TTL)
                                                     |
                                            (Private Tunnel / mTLS)
                                                     v
                                   [ Private Reverse Proxy / BFF ]
                                   (Nginx / Caddy / Envoy inside Private VPC)
                                   - Terminates TLS 1.3 + verifies IdP JWT
                                   - Issues HttpOnly, Secure, SameSite=Strict
                                     short-lived session cookie to Founder UI
                                   - Enforces edge rate-limit & IP allowlist
                                   - Injects verified identity / scoped token
                                                     |
                                          (Loopback / Private Net)
                                                     v
                                   [ tscl_engine FastAPI v1 Service ]
                                   - Bound strictly to 127.0.0.1 / private NIC
                                   - Fail-closed L4 RBAC (require_founder_l4)
                                   - Cache-Control: no-store, X-Disclosure-Tier
                                   - Structured Audit Logs -> Immutable SIEM
```

### 5.3 Production Identity & Short-Lived Session Design (OIDC + MFA)

The current bearer/API-key token mechanism (`AuthConfig` via environment variables) provides immediate fail-closed server-side protection for local development, automated testing, and private tunnel service-to-service hops. Before any multi-user or remote production rollout of the Founder Control Centre, TSCL will layer an **OIDC + MFA session control plane**:

1. **Identity Provider (IdP) Authentication:** Founder accounts authenticate via enterprise OIDC with mandatory **phishing-resistant MFA** (WebAuthn / FIDO2 hardware security key).
2. **Short-Lived Session & Token Lifetimes:**
   - Access JWT TTL: **15 minutes** (RS256/ES256, verified via JWKS with `iss`, `aud`, `exp`, `nbf`, and group/role claim checks).
   - Idle session timeout: **30 minutes**; absolute session lifetime: **8 hours** (re-authentication with MFA required).
   - Session storage: **Backend-for-Frontend (BFF)** issues `HttpOnly; Secure; SameSite=Strict` cookies; no bearer tokens stored in `localStorage` or `sessionStorage`.
3. **Break-Glass & Revocation:** Immediate token revocation via IdP session termination + rotating signing keys and service-to-service secret rotation without code redeployment.

### 5.4 Secret Management Policy

- **Zero Secrets in Git / Artifacts:** Never commit `.env` files, real tokens, vendor quotes, or private keys to GitHub or frontend build artifacts. Enforce pre-commit secret scanning in CI.
- **Runtime Injection Only:** Production secrets (`TSCL_FOUNDER_API_TOKEN`, OIDC client secrets, mTLS certificates) are stored in a dedicated KMS-backed Secret Manager (e.g., HashiCorp Vault, AWS Secrets Manager, or GCP Secret Manager) and injected into memory-only process environments at container startup.
- **Fail-Closed Startup Posture:** If secret injection fails or yields blank values, `AuthConfig` fails closed and all L4 endpoints refuse every request with `401 Unauthorized`.
- **Rotation Cadence:** Service-to-service API tokens rotated at least every **30 days** (or immediately upon suspected exposure); distinct credentials per environment (`dev`, `staging`, `prod`) and per role (`FOUNDER_L4`, `ENGINEER_L3`, `CUSTOMER_L2`).

---

## 6. Governance Gate & Residual Blockers

Per GitHub Issue `#12`, all public access to confidential L4 endpoints remains **BLOCKED** pending:
1. **Independent Security Review** of this PR (`feature/api-security` -> `develop`), verifying code diff, STRIDE mitigations, and test logs.
2. **Zero-Trust Private Deployment Provisioning** (private VPC / Cloudflare Tunnel + OIDC/MFA gateway + immutable audit log sink + secret vault integration) prior to hosting any live L4 backend outside `localhost`.
3. **Explicit Founder Production Sign-Off** (all engine outputs retain `founder_approval: PENDING` and `release_blocked: true` until externally authorized).
