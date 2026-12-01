# TSCL-DEV-010: Vendor-Neutral AI Compute Economics Audit Guide

**Aligned Issue:** `#20` ("Compute Economics First")  
**Engine Version:** `0.2.0` (`tscl_engine`)  
**API Version:** `v1`  
**Workflow Module:** `src/tscl_engine/workflows/compute_audit.py`  
**Private UI Studio:** `/audit/` (TharScale Private Decision Lab)

---

## 1. Purpose & End-to-End Methodology

The **AI Compute Economics Audit** is Thar Sovereign Compute Labs' (TSCL) smallest commercially useful, vendor-neutral diagnostic workflow. Rather than pitching dedicated GPU infrastructure by default, every audit follows the deterministic Issue `#20` chain:

1. **Customer Problem & Baseline:** Capture comparable monthly spend, unit rate, billing unit (`audio_minute`, `1M_tokens`, etc.), and explicit invoice confirmation status (`baseline_is_confirmed_invoice`).
2. **AI Workload Specification:** Define `workload_domain` (`VOICE_AI`, `ENTERPRISE_LLM`, `RAG_DOCUMENT_INTELLIGENCE`, `COMPUTER_VISION`, `CUSTOM`), `monthly_billable_units`, `peak_concurrent_streams`, and `required_precision`.
3. **Model & Compute Alternatives (1–8 Options):** Evaluate heterogeneous architectures side-by-side:
   - `EXTERNAL_API`: Pay-per-use external API rate + optional fixed monthly fee + integration/ops costs.
   - `THIRD_PARTY_GPU_RENTAL`: Asset-light rented GPU cluster with optional separate metered power.
   - `COLOCATION_POD`: Dedicated colocation GPU pod with site-specific PUE, ambient thermal derating, WUE, and disaggregated electricity tariffs.
4. **Engineering Feasibility Screening:** Delegates directly to `size_gpu_capacity` — enforcing precision support, MIG hardware validation, VRAM capacity (model weights + per-stream KV cache + safety headroom), tensor-parallel gating, and integer GPU/server/redundancy rounding (`NONE`, `GPU_N_PLUS_K`, `NODE_N_PLUS_1`). Physically infeasible candidates are flagged (`feasible=False`, `rank=None`) and excluded from ranking.
5. **Performance, Reliability & Power Physics:** Delegates directly to `calculate_compute_rental` (FX conversion, committed discounts, uptime availability & occupancy derating) and `calculate_power_and_electricity` (ambient thermal PUE derating, water usage, disaggregated net tariffs, strict duplicate-power prevention).
6. **Total Cost & Commercial Decision:** Delegates directly to `calculate_unit_economics_and_pricing` and `project_l2_customer_offer` using exact `Decimal` arithmetic (`ROUND_HALF_UP`, zero `float()` calls in `src/tscl_engine/`).
7. **Client-Safe Deliverable:** Automatically generates `markdown_brief_l2`, a strictly sanitized `L2_CUSTOMER_AUTHORIZED` Markdown audit brief ready for client review (with mandatory `E0` / `UNVERIFIED` disclaimer whenever `lowest_evidence_grade < E3`).

---

## 2. Strict Vendor-Neutrality Rules

- **Identical Unit-Cost Footing:** Every feasible option is ranked deterministically by `(proposed_client_monthly_cost, cost_per_delivered_unit, option_id)`.
- **Zero Artificial Markup on External APIs:** `EXTERNAL_API` represents direct customer spend and is evaluated with `target_margin_fraction = 0`, whereas TSCL-managed `THIRD_PARTY_GPU_RENTAL` and `COLOCATION_POD` options include TSCL's `tscl_target_margin_fraction`.
- **Mandatory External API Recommendation When Cheaper or Dedicated Options Are Infeasible:**
  - If `EXTERNAL_API` delivers the lowest total client monthly cost (e.g., low/bursty pilot volume where dedicated GPUs are underutilized) OR all dedicated GPU candidates fail engineering feasibility, the engine **MUST** recommend `EXTERNAL_API` and set `vendor_neutral_external_api_preferred = True`.
  - Dedicated GPU migration is recommended **only** when a physically feasible dedicated architecture beats `EXTERNAL_API` on total client monthly/unit cost after including all rental, power, network, SRE/ops, and TSCL target margin terms.
- **Zero-Demand Safety:** When `monthly_billable_units = 0` and `peak_concurrent_streams = 0`, all unit rates resolve cleanly to `0.0000` and GPU allocations resolve to `0` with zero division-by-zero exceptions.

---

## 3. L2 vs L4 Disclosure Contract & WS-04 Security

| Endpoint | Disclosure Tier | Auth / RBAC | Headers | Permitted Output Fields |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/v1/workflows/compute-economics-audit` | `L4_CONFIDENTIAL_FOUNDER` | **`FOUNDER_L4` required** (`401` anonymous/invalid, `403` `CUSTOMER_L2`/`ENGINEER_L3`) | `Cache-Control: no-store`, `X-Disclosure-Tier: L4_CONFIDENTIAL_FOUNDER` | Full sizing, rental economics, metered power economics, `pricing_l4`, `internal_delivery_cost_monthly`, `tscl_target_margin_fraction`, `provider_label`, ranked L4 evaluations, `markdown_brief_l2`, governance gates, audit record. |
| `POST /api/v1/workflows/compute-economics-audit/client-report-l2` | `L2_CUSTOMER_AUTHORIZED` | Public/Customer L2 sanitized projection | `X-Disclosure-Tier: L2_CUSTOMER_AUTHORIZED` | Feasibility, GPU/server count, facility kW (if metered), `client_monthly_cost`, `client_unit_cost`, estimated savings vs baseline, client-safe risk flags, `markdown_brief_l2`, governance gates, sanitized audit record. **Zero internal delivery costs, gross margins, vendor discounts, hourly vendor rates, cost breakdowns, or internal provider labels in `200` OR `422` responses.** |

### Validation & Redaction Invariants
- Both endpoints enforce Pydantic v2 `extra="forbid"` and duplicate power cost prevention (`rental_includes_power=True` with `separate_power_input` returns HTTP `422`).
- On `/client-report-l2`, HTTP `422` validation errors redact confidential commercial field names (`margin`, `hourly_rate`, `discount`, `rental`, `cost`, `provider`, `power_input`) and never echo raw request inputs.
- In the Private Decision Lab `/audit/` UI, there is **zero silent JavaScript fallback** — HTTP `401`, `403`, `422`, and network failures are rendered explicitly via `ApiErrorBanner`.

---

## 4. Commercial & Governance Disclaimers (DEC-025)

- **No Savings Promises or SLAs from E0 Fixtures:** All built-in presets (`WL-01 Voice AI E0`, `WL-02 Enterprise 70B LLM E0`, `Low-Volume External API Wins E0`) are explicitly graded `E0` (synthetic reference assumptions). They are strictly for engineering and commercial sensitivity exploration and **never** represent confirmed vendor quotes, measured latency SLAs, or guaranteed customer savings.
- **Four Independent Governance Gates:**
  1. `mathematical_validation`: `PASSED` only when formulas and at least one feasible option pass deterministic validation (`FAILED` if zero feasible options exist).
  2. `engineering_validation`: `UNVERIFIED` whenever any technical input is `< E3` (`PASSED` only at `>= E3`).
  3. `commercial_validation`: `UNVERIFIED` whenever any commercial/baseline input is `< E3` (`PASSED` only at `>= E3`).
  4. `founder_approval`: **Always `PENDING`** in engine outputs (`release_blocked = True`, `production_commitment_authorized = False`, `capex_commitment_authorized = False`). Code execution cannot self-approve commercial quotes or CAPEX commitments.

---

## 5. Executed Verification Evidence

Verified locally in isolated Python environment (`/tmp/venv-audit`) and Next.js 15 / Headless Chrome against live auth-protected FastAPI:

- **Python Test Suite (`pytest -ra -v`):**
  - All `184` pre-existing engine, reconciliation, intelligence, and WS-04 security tests pass unchanged.
  - `12` new tests in `tests/test_compute_economics_audit.py` pass, proving:
    - Low-volume vendor neutrality (`EXTERNAL_API` recommended, `vendor_neutral_external_api_preferred=True`).
    - High-volume Voice AI exact `Decimal` parity (`471,600.00 INR/mo` internal delivery cost, `628,800.00 INR/mo` client price, `1.0480 INR/audio_minute`, `871,200.00 INR/mo` indicative savings).
    - 70B LLM physical infeasibility screening (48GB GPU without tensor parallel flagged `feasible=False`, `rank=None`, skipped in ranking).
    - Separate metered colocation power calculation (`facility_load_kw` projected to L2).
    - Duplicate power guard & duplicate `option_id` / currency mismatch rejection (`422`).
    - Zero-demand handling (`0` units / `0` streams → zero division-by-zero).
    - WS-04 fail-closed RBAC (`401` anonymous/spoofed, `403` engineer/customer, `200` Founder Bearer & `X-TSCL-API-Key`, `Cache-Control: no-store`).
    - Strict L2 zero-leakage across `200` JSON, `markdown_brief_l2`, and `422` redacted validation responses.
    - AST audit confirming `0` `float()` calls in `src/tscl_engine/` and `__version__ == "0.2.0"`.
- **Frontend Verification (`frontend/`):**
  - `npx tsc --noEmit` — zero TypeScript errors.
  - `npm run build` — clean Next.js production build including `/audit/`.
  - `npm run test:contracts` — `10/10` contract & zero-silent-fallback tests passing.
  - `node scripts/test-e2e-audit.mjs` — live Headless Chrome E2E test against auth-protected FastAPI verifying L2 auto-load, `Low-Volume External API Wins E0` vendor-neutral verdict, `WL-02 Enterprise 70B LLM E0` `INFEASIBLE` screening, unauthenticated L4 `HTTP 401` error banner, and authenticated Founder L4 audit table + SVG chart + screenshot (`dev010_compute_audit_e2e.png`).
