# TSCL-DEV-005 — WS-02 Engine Reconciliation & Independent Validation Report

**Document ID:** `TSCL-DEV-005`  
**Workstream / Issue:** `WS-02` / GitHub Issue `#10` (`[WS-02][P0] Reconcile and independently validate tscl_engine GPU/power/commercial calculations`)  
**Branch:** `feature/engine-validation` (branched from `origin/develop` `8d1892a` + merged `origin/feature/api-architecture` `0280316`)  
**Engine Version:** `tscl_engine v0.2.0` *(explicitly preserved — NO silent bump to `v1.1.0`)*  
**Executed At (UTC):** `2026-11-30T20:58:16Z`  
**Python Runtime:** `Python 3.12.16` (isolated venv `/tmp/venv-ws02`, editable install verified at `/home/antigravity/worktrees/ws02-engine/src/tscl_engine/__init__.py`)

---

## 1. Executive Summary & Honest Accounting of Source Baselines

An independent audit and mathematical reconciliation of `tscl_engine` was performed against GitHub Issue `#10`, `origin/develop`, `origin/feature/api-architecture` (`v0.2.0`), `origin/test/independent-validation`, and the claimed `v1.1.0` corrective material referenced in issue tracking.

### Key Baseline Findings (Verified Against Git & Google Drive)

| Artifact / Suite | Claimed / Referenced Count | Actual Verified Status in Repo & Drive | Action Taken |
| :--- | :--- | :--- | :--- |
| **`tscl_engine` Version** | Claimed `v1.1.0` in external notes vs `v0.2.0` on GitHub | Confirmed `v0.2.0` in `pyproject.toml` and `src/tscl_engine/__init__.py` across `develop` and `feature/api-architecture`. No `v1.1.0` tag, branch, commit, or Drive file exists. | **Preserved `__version__ = "0.2.0"`** everywhere. No silent version bump. |
| **Original `TSCL-TST-001` Spec** | 39 reference test cases (`TST-01..TST-39`) | **BLOCKED (`BLK-002`)** — Confirmed absent across local workspace, all GitHub branches, and Google Drive (`gdrive readonly search` for `TST`, `TSCL-TST-001`, and `1.1.0`, including trashed files, returned 0 matches). | **Not fabricated.** Logged honestly as blocked pending upload of source specification. |
| **Claimed `v1.1.0` Corrective Tests** | 12 claimed corrective tests (vs 4 observed API tests / 22 baseline unit tests) | No external `v1.1.0` test file exists in Git or Drive. Baseline `feature/api-architecture` had `4` API tests (`test_api_v1.py`), `18` unit tests (`test_core.py`, `test_compute_engine.py`, `test_power_engine.py`, `test_commercial_engine.py`), and `45` independent validation cases (`IND-01..IND-45`) = `67` total pytest items. | Did **not** fabricate missing external test definitions. Implemented `41` new independent reconciliation test items in `tests/test_ws02_reconciliation.py` covering every Issue `#10` requirement (`108` total pytest items, 100% PASS). |
| **Independent Suite (`IND-01..IND-45`)** | 45 executable cases | Present and executable via `tests/validation/run_independent_validation.py` and `tests/test_independent_validation.py`. | Re-executed against reconciled `v0.2.0` engine: **45/45 PASS (0 FAIL)**. |

---

## 2. Branch Diff & Compatibility Matrix

| Module / Capability | `origin/develop` (`8d1892a`) | `origin/test/independent-validation` (`0d4cb97`) | `origin/feature/api-architecture` (`0280316`, `v0.2.0`) | Claimed `v1.1.0` Corrective Requirement | Reconciled `feature/engine-validation` (`v0.2.0`) | Backward Compatibility |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Core Units & Models** (`core/units.py`, `core/models.py`) | Present (`Decimal`, `ROUND_HALF_UP`, `StrictModel`, `GPUSpec`, `PowerCalculationInput`) | Same + used by compute/commercial/workflows | Same (`v0.2.0`) | Explicit failure-domain redundancy enum; strict finite `Decimal` validation | Added `RedundancyMode` (`NONE`, `GPU_N_PLUS_K`, `NODE_N_PLUS_1`); added `redundancy_mode` to `WorkloadRequirement`; added `redundancy_mode`, `active_servers`, `redundancy_servers` to `ComputeSizingResult` | **100% backward compatible** (defaults to `GPU_N_PLUS_K`) |
| **Compute Sizing** (`compute/gpu_capacity.py`) | Not yet merged on `develop` | Present (`size_gpu_capacity`, `rank_candidate_gpus`, `demand_to_peak_concurrency`) | Present — **defect found**: `peak_concurrent_streams == 0` still allocated `redundancy_extra_gpus` & servers; used `math.ceil(a / b)` float division | Zero demand must allocate 0 active + 0 redundancy GPUs/servers/TDP with audit warning; Node N+1 full failover server domain | Fixed zero-demand branch (`0` active, `0` redundancy, `0` servers, `0` TDP + explicit audit warning); implemented `NONE` / `GPU_N_PLUS_K` / `NODE_N_PLUS_1` (adds `gpus_per_server` redundancy GPUs when `active_servers > 0`); replaced `math.ceil` with exact integer `_ceil_div` | **100% backward compatible** for positive demand and default `GPU_N_PLUS_K` |
| **Power & Thermal** (`power/power_systems.py`) | Present | Present | Present (`ROUND_HALF_UP`, thermal derating, duplicate tariff guard) | Verify thermal derating below/above `reference_temp_c`, zero-GPU guard, and `ROUND_HALF_UP` boundaries | Audited & verified exact Decimal math with zero `float()` usage; added boundary tests for `ambient < reference`, `.005 -> .01` rounding, and `0`-GPU division guard | **Unchanged contract** |
| **Compute Rental** (`commercial/rental.py`) | Not yet merged on `develop` | Present (`ComputeRentalInput/Result`) | Present (no availability vs occupancy distinction) | Distinguish uptime availability vs productive occupancy and expose `cost_per_occupied_gpu_hour` | Added optional `availability_fraction=1.0`, `occupancy_fraction=1.0` to `ComputeRentalInput`; output `availability_fraction`, `occupancy_fraction`, `effective_available_gpu_hours`, `effective_occupied_gpu_hours`, `cost_per_occupied_gpu_hour` (0-safe) | **100% backward compatible** (defaults `1.0`, `1.0`) |
| **Unit Economics & Pricing** (`commercial/pricing.py`) | Not yet merged on `develop` | Present (`billable_units_monthly > 0`) | Present — **defect found**: `billable_units_monthly == 0` rejected / unguarded division | Allow `billable_units_monthly >= 0` without `ZeroDivisionError` | Updated to `ge=0`; guarded all unit-rate divisions (`0.0000` when volume is 0) with explicit audit warning; preserved duplicate-power & L2/L4 guards | **100% backward compatible** (strictly widens valid domain to `>= 0`) |
| **Financial Feasibility** (`commercial/financials.py`) | Not yet merged on `develop` | Present — **defect found**: line 178 used `float()` for `monthly_disc` | Present — same `float()` contamination; no gross vs operating margin split or AR/AP cash-flow aging | Exact Decimal NPV discount rate; Gross vs Operating Margin (`monthly_direct_cogs <= monthly_opex`); AR/AP collection lags & monthly working capital | Replaced line 178 with exact Decimal `((1 + r).ln() / 12).exp() - 1` (0 when `r == 0`); added optional `monthly_direct_cogs`, `ar_collection_days=0`, `ap_payment_days=0`; output gross/operating profit & margin, steady-state AR/AP & working capital; incorporated 30-day-month AR/AP accrual-to-cash lag into cashflows when `> 0` | **100% backward compatible** (exact identical NPV/IRR when `ar=0, ap=0` and `monthly_direct_cogs=None`) |
| **Voice AI Workflow** (`workflows/voice_ai.py`) | Not yet merged on `develop` | Present (`monthly_audio_minutes > 0`) | Present (`monthly_audio_minutes > 0`, no `redundancy_mode`) | Allow `monthly_audio_minutes >= 0` without `ZeroDivisionError`; expose `RedundancyMode` | Updated `monthly_audio_minutes` to `ge=0`; added `redundancy_mode` (default `GPU_N_PLUS_K`) forwarded to `WorkloadRequirement`; verified zero-demand E2E & L2 isolation | **100% backward compatible** |
| **FastAPI v1 & OpenAPI** (`api/app.py`, `docs/api/openapi_v1.json`) | Not on `develop` | Not on validation branch | Present (12 routes, L2/L4 separation, `v0.2.0`) | Contract-tested schemas supplied to WS-03; do not modify WS-04 auth/security middleware | `src/tscl_engine/api/app.py` untouched; synchronized `docs/api/openapi_v1.json` from live `app.openapi()` (`version: 0.2.0`); contract-tested all updated endpoints via `TestClient` | **100% backward compatible** |

---

## 3. Independent Expected vs Actual Verification Vectors (`tscl_engine v0.2.0`)

All actual values below were executed directly against `tscl_engine v0.2.0` in `/tmp/venv-ws02` at `2026-11-30T20:58:16Z` and compared against independent closed-form / 50-digit `Decimal` reference calculations.

| Vector ID | Verification Domain | Scenario / Input Summary | Independent Expected | Actual Engine Output | Abs Error | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `REC-01` | GPU N+k Redundancy | `50` streams, `20` SLA, `0.85` cap, `4` GPUs/srv, `GPU_N_PLUS_K` (`k=1`) | `active=3, red=1, total=4, act_srv=1, red_srv=0, alloc_srv=1, TDP=1.400000 kW` | `active=3, red=1, total=4, act_srv=1, red_srv=0, alloc_srv=1, TDP=1.400000 kW` | `0` | **PASS** |
| `REC-02` | Node N+1 Failure Domain | Same `50` streams, `4` GPUs/srv, `redundancy_mode=NODE_N_PLUS_1` | `active=3, red=4, total=7, act_srv=1, red_srv=1, alloc_srv=2, TDP=2.450000 kW` | `active=3, red=4, total=7, act_srv=1, red_srv=1, alloc_srv=2, TDP=2.450000 kW` | `0` | **PASS** |
| `REC-03` | Zero-Demand Compute | `peak_concurrent_streams=0` with `NODE_N_PLUS_1` & `redundancy_extra_gpus=1` | `active=0, red=0, total=0, servers=0, TDP=0.000000 kW` + audit warning | `active=0, red=0, total=0, servers=0, TDP=0.000000 kW` + zero-demand warning | `0` | **PASS** |
| `REC-04` | Availability vs Occupancy | `4` GPUs × `730h` (`2920h`), `100 INR/hr`, `avail=0.95`, `occ=0.50` | `avail=2774.00h, occ=1387.00h, cost/occ_hr=210.5263 INR` | `avail=2774.00h, occ=1387.00h, cost/occ_hr=210.5263 INR` | `0.0000` | **PASS** |
| `REC-05` | Exact Decimal NPV (`0` float) | `CAPEX=50M`, `EBITDA=1.8M/mo`, `60 mo`, `r_annual=13.75%` vs 50-digit Decimal ref | `29194456.48 INR` | `29194456.48 INR` | `0.00` | **PASS** |
| `REC-06` | Gross vs Operating Margin | `Rev=1,000,000`, `OPEX=700,000`, `Direct COGS=500,000` | `GP=500,000.00 (0.500000)`, `OP=300,000.00 (0.300000)` | `GP=500,000.00 (0.500000)`, `OP=300,000.00 (0.300000)` | `0.00` | **PASS** |
| `REC-07` | AR/AP Balances & NWC | `Rev=1,000,000`, `OPEX=700,000`, `AR=45d`, `AP=30d` (30-day std month) | `AR=1,500,000.00`, `AP=700,000.00`, `NWC=800,000.00` | `AR=1,500,000.00`, `AP=700,000.00`, `NWC=800,000.00` | `0.00` | **PASS** |
| `REC-08` | AR/AP Cash-Flow Impact | Same `Rev=1M, OPEX=700k, 12m, r=12%`: `AR=45d/AP=30d` vs `0d/0d` | Lag NPV `<` No-Lag NPV (`2,599,630.10` vs `3,387,454.80`, Δ `-787,824.70`); at `r=0%`, exact Δ `= -NWC` | `2599630.10` vs `3387454.80` (Δ `-787824.70`); at `r=0%`, Δ `= -900000.00` (`OPEX=600k`) | `0.00` | **PASS** |
| `REC-09` | Zero-Demand Voice AI E2E | `monthly_audio_minutes=0`, `NODE_N_PLUS_1`, fixed fees `165,000 INR`, `25%` margin | `GPUs=0`, `cost=165,000.00`, `price=220,000.00`, `unit_price=0.0000`, no `ZeroDivisionError` | `GPUs=0`, `cost=165000.00`, `price=220000.00`, `unit_price=0.0000` | `0.00` | **PASS** |
| `REC-10` | Power `ROUND_HALF_UP` & Cool Temp | `1 kW * 1h * 10.005 INR/kWh`; and `T_amb=20C < T_ref=35C` (`base_pue=1.25`) | `cost=10.01 INR`, `cost/gpu_hr=10.0100`; `effective_pue=1.250000` | `cost=10.01`, `cost/gpu_hr=10.0100`; `effective_pue=1.250000` | `0.00` | **PASS** |

*For the full 45-case baseline validation register (`IND-01` through `IND-45`), see [`TSCL-DEV-002-C_Executed_Validation_Register.md`](./TSCL-DEV-002-C_Executed_Validation_Register.md) and [`validation_results.json`](./validation_results.json).*

---

## 4. Executed Commands & Reproducible Test Output

### Environment Verification
```bash
python3 -m venv /tmp/venv-ws02
/tmp/venv-ws02/bin/pip install -e "/home/antigravity/worktrees/ws02-engine[api,dev]"
/tmp/venv-ws02/bin/python -c "import tscl_engine; print(tscl_engine.__file__, tscl_engine.__version__)"
# Output: /home/antigravity/worktrees/ws02-engine/src/tscl_engine/__init__.py 0.2.0
```

### Float Audit Across Calculation Engine
```bash
rg -n "float\(" src/tscl_engine/
# Output: (0 matches — zero float() calls anywhere in src/tscl_engine/)
```

### Independent Validation Harness (`IND-01..IND-45`)
```bash
/tmp/venv-ws02/bin/python -m tests.validation.run_independent_validation
# Output: Executed 45 independent validation cases: 45 PASS, 0 FAIL.
```

### Full Pytest Suite
```bash
/tmp/venv-ws02/bin/pytest -ra -v
# Summary: 108 passed, 1 warning in 1.11s
# Breakdown:
#   - tests/test_core.py:                    4 passed
#   - tests/test_compute_engine.py:          6 passed
#   - tests/test_power_engine.py:            3 passed
#   - tests/test_commercial_engine.py:       5 passed
#   - tests/test_api_v1.py:                  4 passed
#   - tests/test_independent_validation.py: 45 passed (IND-01..IND-45)
#   - tests/test_ws02_reconciliation.py:    41 passed (WS-02 reconciliation vectors)
```
*(The single non-blocking warning is `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated` from Starlette 1.10.0.)*

---

## 5. Residual Findings, Open Blockers & Governance Gates

1. **`BLK-002` — Original `TSCL-TST-001` (39-Case Reference Specification) Remains Missing:** Confirmed unavailable in local workspace, GitHub, and Google Drive. Cannot execute `TST-01..TST-39` verbatim until the Founder or QA owner uploads the authoritative document.
2. **Claimed `v1.1.0` Source / 12 Corrective Test Definitions Not Present in Environment:** All 5 substantive technical/financial reconciliation areas identified for WS-02 have been implemented, verified, and contract-tested cleanly on `v0.2.0` without inventing unverified specifications or bumping the version silently.
3. **E0 Synthetic Fixtures Only:** All validation fixtures remain explicitly tagged `EvidenceGrade.E0`. Engineering (`E3/E4`) and commercial (`E3/E5`) validation gates remain `UNVERIFIED`, `founder_approval` remains `PENDING`, and `capex_commitment_authorized` / `production_commitment_authorized` remain `False`.
4. **Next Gate (WS-03 / QA Review):**
   - Supply the contract-tested Pydantic models and synchronized [`docs/api/openapi_v1.json`](./api/openapi_v1.json) (`v0.2.0`) to **WS-03**.
   - Keep this workstream as a **Draft PR to `develop`** pending independent QA review and WS-04 API security integration. Do **not** merge to `main`.
