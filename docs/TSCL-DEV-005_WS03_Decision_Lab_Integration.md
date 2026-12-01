# TSCL-DEV-005 — WS-03 Private Decision Lab Frontend Integration

**Workstream:** WS-03 (GitHub Issue #11)  
**Branch:** `feature/decision-lab`  
**Target Integration Base:** `develop` (Draft PR)  
**Authoritative Engine Contract:** `tscl_engine v0.2.0` (`FastAPI /api/v1`)  
**Classification:** Private Stage (`L2` / `L3` / `L4` Internal Decision Lab — NOT Public Site)

---

## 1. Executive Summary

`frontend/` has been upgraded from a single-page prototype with silent client-side fallback into a multi-route **TharScale Private Decision Lab** directly integrated with validated Python `tscl_engine` FastAPI v1 contracts:

- **Zero Silent Fallback:** All authoritative calculations run in Python FastAPI (`/api/v1/...`). Network failures, HTTP 422 Pydantic/domain validation errors, and HTTP 5xx responses surface a structured `ApiErrorBanner` and **never** silently substitute local JavaScript math.
- **Explicit Opt-In Local Sandbox Only:** An optional browser-side preview (`computeUnverifiedLocalDemo`) is available solely via an explicit opt-in button and is permanently badged `UNVERIFIED DEMONSTRATION (E0 LOCAL JS)` with `Math Gate: UNVERIFIED` and `Release: BLOCKED`.
- **Security Boundary Honesty (WS-04 Alignment):** The L2/L4 switcher is explicitly labelled **"Display Projection Selector (Not a Security Control; Server-Enforced Auth Required per WS-04)"**. An optional Bearer token input is held strictly in volatile React memory (`useState`) — never persisted to `localStorage`/`sessionStorage`, never hardcoded, and only attached as an `Authorization` header when non-empty.
- **Zero Hardcoded Specs or Site-Winner Assumptions:** All pre-populated defaults are neutral synthetic `E0` fixtures (`E0-Synthetic-Pilot-Base`, `E0-Synthetic-Site-Alpha`, `E0-Synthetic-GPU-48G`) with explicit `E0`–`E5` evidence selectors, 4 governance gate badges, and `production_commitment_authorized: false` / `capex_commitment_authorized: false`.

---

## 2. Explicit Connected vs Opt-In Demo vs Planned / Mock Page Matrix

| Route / View | FastAPI Endpoint / Mode | Disclosure Tier | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `/` (`Decision Lab — L4`) | `POST /api/v1/workflows/voice-ai-pilot` | `L4_CONFIDENTIAL_FOUNDER` | **API-Connected (Live)** | Editable Demand, GPU/Workload, optional Separate Metered Power & Disaggregated Tariff, Network/Ops, and Commercial/FX/Baseline inputs; full L4 delivery ledger, governance gates, SHA-256 audit hash, `localStorage` saved scenarios, SVG bar chart, JSON & CSV export. |
| `/` (`Decision Lab — L2 Projection`) | `POST /api/v1/workflows/voice-ai-pilot/offer-l2` | `L2_CUSTOMER_AUTHORIZED` | **API-Connected (Live)** | Calls server-projected L2 endpoint returning zero internal cost/margin fields; UI switcher is explicitly marked non-security display projection only. |
| `/` (`Decision Lab — 2D Sensitivity`) | `POST /api/v1/commercial/scenarios/sensitivity` | `L4_CONFIDENTIAL_FOUNDER` | **API-Connected (Live)** | Automatically executes Python 2D cost-shock × target-margin stress test after verified L4 runs. |
| `/` (`Decision Lab — Opt-In Sandbox`) | `OPT_IN_LOCAL_JS_SANDBOX` | `E0 Sandbox` | **Opt-In Unverified Demo** | Invoked only on explicit user click; clearly badged `UNVERIFIED DEMONSTRATION (E0 LOCAL JS)`. Never substituted on API failure. |
| `/scenarios/` | `POST /api/v1/commercial/scenarios/compare` & `POST /api/v1/commercial/scenarios/sensitivity` | `L4_CONFIDENTIAL_FOUNDER` | **API-Connected (Live)** | Multi-scenario ranking (`lowest_unit_cost_scenario`, `highest_savings_scenario`), SVG comparison chart, custom cost-multiplier × margin-target matrix, and JSON/CSV export. |
| `/power-cooling/` | `POST /api/v1/power/calculate` | `L3_INTERNAL_ENGINEERING` | **API-Connected (Live)** | Editable GPU/server IT loads, ambient/reference °C, base PUE, thermal slope, WUE, dynamic disaggregated tariff builder with duplicate-ID validation, live 5-point ambient thermal sweep (`20°C`→`48°C`) SVG chart, and JSON/CSV export. |
| `/status/` & Topbar | `GET /health` | `L1_PUBLIC` | **API-Connected (Live)** | Live backend health, engine version, API version, integration readiness table, and WS-02/WS-04 dependency tracker. |
| Planned Multi-GPU Ranker | `POST /api/v1/compute/rank` | `L3_INTERNAL_ENGINEERING` | **Planned / Not Wired** | Backend endpoint exists; multi-SKU tournament UI deferred post-WS-02. |
| Planned CAPEX / IRR / DSCR | `POST /api/v1/commercial/financials` | `L4_CONFIDENTIAL_FOUNDER` | **Planned / Not Wired** | Backend endpoint exists; long-term financing appraisal UI gated behind WS-02 and WS-04. |

---

## 3. Contract Mapping (`frontend/src/lib/contracts.ts` & `engineClient.ts`)

| Frontend Client Function | FastAPI Route | Schema Enforcement Highlights |
| :--- | :--- | :--- |
| `checkApiHealth()` | `GET /health` | Validates service availability, `api_version`, and `engine_version`. |
| `runVoiceAIPilotL4()` | `POST /api/v1/workflows/voice-ai-pilot` | Sends strict Pydantic v2 Decimal strings; enforces `fx_rate_to_target: "1"` when `rate_currency === currency`; sends `separate_power_input: null` when `rental_includes_power: true` (preserving Python duplicate-power protection). |
| `runVoiceAIPilotL2()` | `POST /api/v1/workflows/voice-ai-pilot/offer-l2` | Parses `VoiceAICustomerOfferResponse`; sets `fullDeliveryCostMonthly` and `grossMarginMonthly` to `null`. |
| `calculatePowerAndElectricity()` | `POST /api/v1/power/calculate` | Sends disaggregated `tariff_components` with unique `component_id` validation, `waiver_fraction`, and `evidence_grade`. |
| `compareCommercialScenarios()` | `POST /api/v1/commercial/scenarios/compare` | Sends array of `PricingInput` payloads constructed from verified `cost_breakdown` items. |
| `runSensitivityMatrix()` | `POST /api/v1/commercial/scenarios/sensitivity` | Sends `{ base_input, cost_multipliers, margin_targets }` with stringified Decimals. |

All functions throw `EngineApiError` (capturing `status`, `endpoint`, `errorType`, `detail`, `validationErrors`, `isNetworkError`) on any network failure or non-2xx status.

---

## 4. Reproducible Verification Logs

### 4.1 TypeScript & Production Build
```bash
cd frontend
npm install --no-audit --no-fund
npx tsc --noEmit
npm run build
```
- **Result:** Exit code `0`. Compiled all 4 App Router routes cleanly (`/`, `/scenarios`, `/power-cooling`, `/status`) with Next.js `15.5.29` and TypeScript `5.7.3` (`strict: true`).

### 4.2 Automated Contract & Integrity Tests (`npm run test:contracts`)
```text
=== WS-03 Frontend Contract & Integrity Tests ===

  PASS  1. Zero silent fallback on network failure (throws EngineApiError)
  PASS  2. Zero silent fallback on HTTP 422 Pydantic validation error
  PASS  3. Zero silent fallback on HTTP 500 for L2, Power, Compare & Sensitivity
  PASS  4. Bearer header omitted when blank; attached only when supplied in memory
  PASS  5. VoiceAI FastAPI request payload formatting (bundled & separate metered power)
  PASS  6. Client-side validation catches bounds violations & duplicate tariff IDs
  PASS  7. Opt-in local JS demo is explicitly tagged UNVERIFIED_E0_LOCAL_JS_DEMO
  PASS  8. CSV & JSON export formatters respect RFC-4180 escaping and L2/L4 columns
  PASS  9. Static source audit: no silent fallback, no persisted tokens, no Rajasthan-winner assumption

Summary: 9/9 contract tests passed.
```

### 4.3 Real End-to-End FastAPI → Python → Next.js UI Verification (`npm run test:e2e`)
Executed against live Python FastAPI (`uvicorn tscl_engine.api.app:app` from `/tmp/venv-ws03`) + built Next.js server (`next start`) + Headless Google Chrome CDP:
- `GET /health` → `tscl_engine v0.2.0 (v1)`
- `POST /api/v1/workflows/voice-ai-pilot` (E0 base fixture) → `peak=42 streams`, `gpus=4`, `selling_price=₹6,28,800.00`, `delivery_cost=₹4,71,600.00`, `gross_margin=₹1,57,200.00`, `sha256=b375dad3c62a…`
- `POST /api/v1/workflows/voice-ai-pilot` (separate metered power) → `effective_pue=1.408000`, `monthly_electricity_cost=23818.75`
- `POST /api/v1/workflows/voice-ai-pilot/offer-l2` → `proposed_monthly_price=628800` with zero L4 fields in payload
- `POST /api/v1/power/calculate` → `total_it_load_kw=10.092000`, `effective_pue=1.424000`, `monthly_electricity_cost=87073.94`
- `POST /api/v1/commercial/scenarios/compare` → 3 synthetic E0 scenarios ranked (`lowest_unit_cost_scenario=E0-Synthetic-Committed-20pct`)
- `POST /api/v1/commercial/scenarios/sensitivity` → `12/12` cells verified
- Intentional HTTP 422 test (`monthlyAudioMinutes: -100`) → rejected with `EngineApiError(422)` and zero silent fallback
- Headless Chrome verified live DOM rendering across `/`, `/power-cooling/`, `/scenarios/`, and `/status/`

### 4.4 E2E Screenshot Artifact
- `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e24cef0-33dd-4d25-96a5-0d7353fb0a3e/ws03_decision_lab_e2e.png`

---

## 5. Integration Gates & Next Steps (WS-02 / WS-04)

1. **WS-02 Calculation & Evidence Gate:** Frontend consumes documented FastAPI v1 schemas immediately using synthetic `E0` fixtures. Promotion to real customer pricing requires WS-02 independent numerical validation plus `E3`/`E4` hardware load tests and `E3`/`E5` vendor quotes & confirmed customer invoices.
2. **WS-04 Access Protection & Security Middleware Gate:** Frontend does not rely on any client-side toggle for security and supports volatile in-memory Bearer token entry (never persisted). Before deploying the Decision Lab beyond local/private dev environments, WS-04 must enforce server-side authentication, RBAC for `L2`/`L3`/`L4` routes, and `Authorization` header CORS allowance on FastAPI.
3. **Founder Approval Gate:** Remains `PENDING` (`release_blocked: true`) on all outputs until explicit Founder sign-off outside software execution.
