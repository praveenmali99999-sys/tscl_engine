# Architecture & Engineering Decision Log (`TSCL-DEV-002`)

| Decision ID | Date | Decision | Rationale | Status |
| :--- | :--- | :--- | :--- | :--- |
| ADL-001 | 2026-11-30 | Clean-room `tscl_engine` modular architecture (`core`, `compute`, `power`, `commercial`, `workflows`, `api`) with shared Pydantic v2 contracts in `core/models.py`. | Enables parallel non-overlapping feature branches (`compute`, `power`, `commercial`) with zero file collisions and independent unit testing. | Implemented (`develop`) |
| ADL-002 | 2026-11-30 | Strict `decimal.Decimal` arithmetic with explicit `to_decimal()` guard rejecting NaN, Infinity, and booleans. | Eliminates IEEE-754 floating-point drift in INR/USD financial and unit-economics outputs. | Implemented (`develop`) |
| ADL-003 | 2026-11-30 | Explicit duplicate-cost prevention via unique `cost_id` AND semantic `includes_power` vs `ELECTRICITY_DIRECT` cross-check. | Prevents double-counting electricity in all-inclusive cloud rental or colocation models. | Implemented (`commercial`) |
| ADL-004 | 2026-11-30 | Separate L2 Customer Projection (`CustomerOfferProjection`) vs L4 Confidential Founder Output (`FounderCommercialDossier`). | Enforces `TSCL-DPR-20261127` disclosure matrix so internal delivery costs and margins never leak to customer-facing APIs or UI views. | Implemented (`commercial`, `api`, `frontend`) |
| ADL-005 | 2026-11-30 | Explicit blocking of `TSCL-DEV-001` / `TSCL-TST-001` verbatim recovery due to absence in environment; replaced by independent 45-case executable validation suite (`IND-01..45`). | Adheres strictly to zero-fabrication governance while verifying mathematical correctness immediately. | Recorded in `TSCL-DEV-002-A` & `C` |
