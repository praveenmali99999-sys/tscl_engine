# TharScale Private Decision Lab (`frontend/`)

**Workstream WS-03 (Issue #11)** — Private-stage Next.js 15 / React 19 / TypeScript engineering and commercial Decision Lab integrated with validated Python `tscl_engine` FastAPI v1 contracts.

## Routes

- `/` — **Private Decision Lab**: Full editable Demand, GPU & Workload, Power & Cooling (with optional separate metered power toggle & disaggregated tariffs), Network & Ops, and Commercial workspace calling `POST /api/v1/workflows/voice-ai-pilot` (L4), `POST /api/v1/workflows/voice-ai-pilot/offer-l2` (L2), and `POST /api/v1/commercial/scenarios/sensitivity`.
- `/scenarios/` — **Scenarios & 2D Sensitivity**: Browser-local scenario comparison (`POST /api/v1/commercial/scenarios/compare`) and interactive 2D cost-shock × margin-target matrix (`POST /api/v1/commercial/scenarios/sensitivity`).
- `/power-cooling/` — **Power & Cooling Workbench**: Ambient thermal PUE derating, WUE water usage, disaggregated electricity tariff builder, and multi-ambient sweep via `POST /api/v1/power/calculate`.
- `/status/` — **Integration & Readiness Matrix**: Live `GET /health` diagnostics, explicit connected vs opt-in demo vs planned module inventory, and WS-02/WS-04 governance gates.

## Calculation Integrity & Security Boundaries

- **Zero Silent Fallback**: Authoritative calculations run exclusively in Python FastAPI (`/api/v1/...`). Network failures and HTTP 4xx/5xx responses surface an explicit error banner and never silently substitute JavaScript preview math.
- **Opt-In Local Sandbox**: Any browser-side sandbox preview must be explicitly invoked by the user and is clearly badged `UNVERIFIED DEMONSTRATION (E0 LOCAL JS)`.
- **Display Projection vs Security**: The L2/L4 toggle is a display projection selector only (not a security control). Optional Bearer token entry is held strictly in volatile React memory (never persisted to `localStorage`) in preparation for server-enforced WS-04 middleware.
- **Synthetic E0 Defaults Only**: Pre-loaded inputs are explicitly synthetic `E0` fixtures with neutral site labels and `Founder Approval: PENDING` (`release_blocked: true`).

## Local Development & Verification

```bash
npm install --no-audit --no-fund
npx tsc --noEmit
npm run build
npm run test:contracts
npm run test:e2e
```

Start locally against FastAPI (`NEXT_PUBLIC_TSCL_API_URL`, default `http://localhost:8000`):

```bash
NEXT_PUBLIC_TSCL_API_URL=http://localhost:8000 npm run dev
```
