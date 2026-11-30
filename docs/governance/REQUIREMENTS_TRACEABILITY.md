# Requirements Traceability Matrix (`TSCL-DEV-002`)

| Req ID | Source Mandate | Description | Implementing Module(s) | Verification Coverage |
| :--- | :--- | :--- | :--- | :--- |
| REQ-01 | Task 3.1 | Core inputs, schemas, units, strict validation | `tscl_engine.core.units`, `tscl_engine.core.models` | `IND-01`..`IND-08` |
| REQ-02 | Task 3.2 | GPU feasibility (VRAM, precision, MIG), integer GPU & server allocation | `tscl_engine.compute.gpu_capacity` | `IND-09`..`IND-16` |
| REQ-03 | Task 3.3 | Asset-light compute rental economics & utilization overhead | `tscl_engine.commercial.rental` | `IND-17`..`IND-21` |
| REQ-04 | Task 3.4 | IT power, ambient thermal derating, PUE, WUE, landed electricity tariff | `tscl_engine.power.power_systems` | `IND-22`..`IND-27` |
| REQ-05 | Task 3.5 | Commercial unit economics, `price = cost/(1-margin)`, `savings = (baseline-price)/baseline`, duplicate cost prevention | `tscl_engine.commercial.pricing` | `IND-28`..`IND-34` |
| REQ-06 | Task 3.6 | Revenue, CAPEX, OPEX, EBITDA, EMI, DSCR, simple payback, NPV, IRR | `tscl_engine.commercial.financials` | `IND-35`..`IND-38` |
| REQ-07 | Task 3.7 | Multi-scenario comparison & sensitivity sweeps | `tscl_engine.commercial.scenarios` | `IND-39`..`IND-40` |
| REQ-08 | Task 3.8 | Audit trail (SHA-256), E0–E5 evidence grading, L1–L5 disclosure tiers, versioning | `tscl_engine.core.audit`, `tscl_engine.core.evidence` | `IND-41`..`IND-42` |
| REQ-09 | Task 6 | Voice AI asset-light pilot E2E chain + 4 separate governance statuses | `tscl_engine.workflows.voice_ai` | `IND-43`..`IND-45` |
| REQ-10 | Task 5C | Versioned FastAPI `/api/v1/` interface + L2/L4 separation | `tscl_engine.api.app` | `tests/test_api_v1.py` |
| REQ-11 | Task 5D | Private TharScale Next.js / React engineering dashboard | `frontend/` | `npm run build` |
