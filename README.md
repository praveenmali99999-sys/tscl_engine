# `tscl_engine` — TharScale Core Calculation Engine

**Organization:** Thar Sovereign Compute Labs Pvt. Ltd. (TSCL)  
**Platform:** TharScale  
**Visibility:** PRIVATE  
**Mandate:** `TSCL-DEV-002` — Parallel Software Development & GitHub Execution Mandate

> **Compute Economics First:** Every technical, power, rental, pricing, and financial parameter is variable-driven with explicit physical/commercial units, `decimal.Decimal` monetary precision, `E0–E5` evidence classification, and strict `L1–L5` disclosure boundaries.

## Architecture Overview

```text
tscl_engine/
├── src/tscl_engine/
│   ├── core/          # Units, Pydantic v2 schemas, E0-E5 evidence, L1-L5 disclosure, audit trail
│   ├── compute/       # GPU feasibility, MIG validation, integer GPU & server allocation, Voice AI sizing
│   ├── power/         # IT load, thermal derating, PUE, cooling load, WUE, landed power tariff
│   ├── commercial/    # Rental economics, unit economics, pricing, duplicate-cost guard, financials, scenarios
│   ├── workflows/     # End-to-end commercial use cases (Voice AI asset-light pilot)
│   └── api/           # Versioned FastAPI v1 REST interface with L2/L4 disclosure separation
├── frontend/          # Private TharScale Next.js / React engineering dashboard prototype
├── tests/             # Unit tests, API contract tests, and independent validation suite
└── docs/              # Baseline assessment, Git workflow, executed validation register, governance
```

## Governance & Safety Rules

1. **No hardcoded universal defaults:** Location, IT load, GPU count, GPU SKU, tariffs, rental rates, customer demand, and margins are strictly caller-supplied variables.
2. **Exact currency math:** All monetary values use `decimal.Decimal` with explicit rounding rules (`ROUND_HALF_UP`).
3. **Separate validation gates:** Every output reports four independent statuses:
   - `mathematical_validation`
   - `engineering_validation`
   - `commercial_validation`
   - `founder_approval` (always `PENDING` programmatically)
4. **No secrets or confidential quotes:** Synthetic `E0` test fixtures only in source control.
5. **No production/CAPEX commitments** from synthetic scenarios.

## Quickstart (Local Development)

```bash
pip install -e ".[api,dev]"
pytest
```
