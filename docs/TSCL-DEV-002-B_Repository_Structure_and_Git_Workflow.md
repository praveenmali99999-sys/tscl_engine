# TSCL-DEV-002-B — Repository Structure & Git Workflow

**Document ID:** `TSCL-DEV-002-B`  
**Revision:** `Rev 00`  
**Date:** 30 November 2026  
**Repository:** `https://github.com/praveenmali99999-sys/tscl_engine`  
**Visibility:** **PRIVATE** (Founder authorization required before any visibility change or destructive operation)

---

## 1. Branch Strategy

| Branch | Purpose | Protection / Merge Policy |
| :--- | :--- | :--- |
| `main` | Approved, Founder-authorized release code only. | Never pushed to directly; receives audited PRs from `develop` after independent ChatGPT review & Founder sign-off. |
| `develop` | Integration branch for shared core schemas, CI, and governance baselines. | Receives feature/test PRs after CI passes (`pytest`). |
| `feature/compute-engine` | Workstream A1: GPU feasibility, MIG validation, integer GPU & server sizing, concurrency capacity. | Separate PR into `develop`. |
| `feature/power-engine` | Workstream A2: IT power, seasonal thermal derating, PUE, cooling load, WUE, landed electricity tariffs. | Separate PR into `develop`. |
| `feature/commercial-engine` | Workstream A3: Rental economics, unit economics, pricing, duplicate-cost prevention, financials (EBITDA/DSCR/NPV/IRR/Payback), scenarios & sensitivity. | Separate PR into `develop`. |
| `test/independent-validation` | Workstream B: Voice AI E2E orchestrator, E0 fixtures, 45-case independent test suite, and auto-generated `TSCL-DEV-002-C`. | Separate PR into `develop`. |
| `feature/api-architecture` | Workstream C: FastAPI `/api/v1/` versioned REST API, L2/L4 disclosure separation, OpenAPI v1 spec, and `TestClient` suite. | Separate PR into `develop`. |
| `feature/website-frontend` | Workstream D: Private TharScale Next.js/React engineering dashboard prototype. | Separate PR into `develop`. |

---

## 2. Repository Directory Layout

```text
tscl_engine/
├── .github/workflows/ci.yml              # Automated pytest CI on pull requests
├── .gitignore                            # Blocks secrets, tokens, quotes, invoices, build artifacts
├── pyproject.toml                        # Python 3.12+, Pydantic v2, FastAPI, pytest packaging
├── README.md
├── src/tscl_engine/
│   ├── __init__.py                       # Semantic version metadata
│   ├── core/                             # Units, Decimal rounding, E0-E5 evidence, L1-L5 disclosure, audit trail, Pydantic models
│   ├── compute/                          # GPU feasibility & integer capacity allocation
│   ├── power/                            # Power, thermal derating, PUE, WUE & electricity tariffs
│   ├── commercial/                       # Rental, unit economics, pricing, financials, scenarios
│   ├── workflows/                        # First commercial use case: Voice AI asset-light pilot E2E
│   └── api/                              # FastAPI v1 versioned REST API
├── frontend/                             # Next.js / React private TharScale engineering dashboard
├── tests/                                # Unit tests, API tests, E0 fixtures, independent validation suite
└── docs/                                 # TSCL-DEV-002-A/B/C deliverables, OpenAPI schema, governance registers
```

---

## 3. Security, Confidentiality & Hygiene Rules

1. **Zero secrets in Git:** No `.env`, API tokens, private keys, or credentials.
2. **Zero confidential commercial documents in Git:** No actual customer invoices, vendor quotations, or signed commercial terms.
3. **Synthetic `E0` fixtures only:** All test values live in `tests/fixtures/` with explicit `EvidenceGrade.E0` labels.
4. **Independent Review Gate:** Every feature/test workstream is submitted via a dedicated Pull Request with commit SHAs, executed commands, and verbatim test outputs attached for ChatGPT independent review and Founder approval.
