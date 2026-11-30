# Assumption Register (`tscl_engine`)

| Assumption ID | Scope | Governance Rule | Evidence Status |
| :--- | :--- | :--- | :--- |
| ASM-001 | Core Engine | **Zero universal hardcoded physical or commercial assumptions.** Site, IT load, GPU SKU, GPU count, PUE, tariffs, rental rates, demand, margins, and baselines MUST be caller-supplied variables. | Enforced by Pydantic v2 required fields |
| ASM-002 | Monetary Precision | All monetary calculations use `decimal.Decimal` with `ROUND_HALF_UP` (2 dp totals, 4 dp unit rates, 6 dp ratios). | Enforced in `core/units.py` |
| ASM-003 | Voice AI Throughput & Pricing | Concurrency per GPU, hourly rental rates, customer demand, and incumbent baselines are treated as **UNVERIFIED (`E0`)** until replaced by lab load tests (`E4`) and confirmed customer invoices / written vendor quotes (`E3`/`E5`). | Enforced by `ValidationGateStatus` |
| ASM-004 | Capital Expenditure | Synthetic pilot scenarios do NOT authorize CAPEX, land purchase, or production contracts (`founder_approval = PENDING`, `release_blocked = True`). | Enforced in `core/evidence.py` |
