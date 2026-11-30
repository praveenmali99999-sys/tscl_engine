# TSCL-DEV-002-C — Executed Validation Register

**Document ID:** `TSCL-DEV-002-C`  
**Engine Version:** `tscl_engine v0.2.0`  
**Executed At (UTC):** `2026-11-30T20:59:07.301990+00:00`  
**Execution Command:** `python3 -m tests.validation.run_independent_validation`  

---

## 1. Original `TSCL-TST-001` (39-Case Reference Specification) Status

> **STATUS: BLOCKED — NOT SUPPLIED IN ENVIRONMENT (`BLK-002`)**  
> Exhaustive searches across `/home/antigravity`, connected GitHub (`praveenmali99999-sys`), and connected Google Drive (`Thar Sovereign Compute Labs`, including content-indexed and trashed files) confirmed `TSCL-TST-001` is not available in this workspace. Per `TSCL-DEV-002` governance, no original `TST-01..TST-39` results have been fabricated. Once `TSCL-TST-001` is uploaded, those exact 39 vectors will be added and executed verbatim.

---

## 2. Executed Independent Verification & Validation Suite (`IND-01` to `IND-45`)

- **Total Independent Cases Executed Against Real Engine:** `45`
- **PASS:** `45`
- **FAIL:** `0`
- **Original `TSCL-TST-001` Cases (`TST-01..TST-39`):** `39 BLOCKED (NOT SUPPLIED)`

| Test ID | Category | Inputs | Expected | Actual | Abs Err | Rel Err | Status | Source File & Function | Root Cause |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `IND-01` | Core Precision | amount=10.005 | `10.01` | `10.01` | `0.00000000` | `0.00000000` | **PASS** | `core/units.py::quantize_money` | - |
| `IND-02` | Core Precision | 0.1 + 0.2 via to_decimal | `0.30` | `0.30` | `0.00000000` | `0.00000000` | **PASS** | `core/units.py::to_decimal` | - |
| `IND-03` | Core Precision | 1 / 3 -> 0.3333 | `0.3333` | `0.3333` | `0.00000000` | `0.00000000` | **PASS** | `core/units.py::quantize_rate` | - |
| `IND-04` | Invalid Input | to_decimal('NaN') | `Raises ValueError` | `Raised ValueError: Decimal value must be finite.` | `0` | `0` | **PASS** | `core/units.py::to_decimal` | - |
| `IND-05` | Invalid Input | to_decimal(float('inf')) | `Raises ValueError` | `Raised ValueError: Float value must be finite.` | `0` | `0` | **PASS** | `core/units.py::to_decimal` | - |
| `IND-06` | Invalid Input | to_decimal(True) | `Raises ValueError` | `Raised ValueError: Boolean value cannot be coerced to Decimal.` | `0` | `0` | **PASS** | `core/units.py::to_decimal` | - |
| `IND-07` | Schema Guard | GPUSpec(..., unknown_flag=123) | `Raises ValidationError (extra_forbidden)` | `Raised ValidationError: 1 validation error for GPUSpec` | `0` | `0` | **PASS** | `core/models.py::StrictModel` | - |
| `IND-08` | Physical Feasibility | supports_mig=False, mig_profiles={'1g.12gb': 12} | `Raises ValidationError` | `Raised ValidationError: 1 validation error for GPUSpec` | `0` | `0` | **PASS** | `core/models.py::GPUSpec` | - |
| `IND-09` | Integer GPU Allocation | streams=50, sla=20, util_cap=0.85, red=1 | `4` | `4` | `0.00000000` | `0.00000000` | **PASS** | `compute/gpu_capacity.py::size_gpu_capacity` | - |
| `IND-10` | Boundary Condition | streams=1, sla=20, gpus_per_server=4 | `1` | `1` | `0.00000000` | `0.00000000` | **PASS** | `compute/gpu_capacity.py::size_gpu_capacity` | - |
| `IND-11` | Boundary Condition | streams=0, red=0 | `0` | `0` | `0.00000000` | `0.00000000` | **PASS** | `compute/gpu_capacity.py::size_gpu_capacity` | - |
| `IND-12` | Integer Server Rounding | streams=85, eff=17 -> 5 GPUs, gpus_per_server=4 -> 2 servers | `2` | `2` | `0.00000000` | `0.00000000` | **PASS** | `compute/gpu_capacity.py::size_gpu_capacity` | - |
| `IND-13` | Physical Feasibility | gpu48 (supports_mig=False), require_mig_profile='1g.18gb' | `feasible=False, allocated=0` | `feasible=False, gpus=0` | `0` | `0` | **PASS** | `compute/gpu_capacity.py::size_gpu_capacity` | - |
| `IND-14` | Physical Feasibility | candidates=[gpu48, gpu141], required_precision=FP64 | `Rank 0=gpu141(feasible=True), Rank 1=gpu48(feasible=False)` | `top=E0-GPU-141G-MIG(True), second=E0-GPU-48G-NoMIG(False)` | `0` | `0` | **PASS** | `compute/gpu_capacity.py::rank_candidate_gpus` | - |
| `IND-15` | VRAM Constraint | usable=43.2GB, model=33.2GB, kv=2.0GB/stream -> max 5 streams/GPU -> 12 streams => 3 GPUs | `3` | `3` | `0.00000000` | `0.00000000` | **PASS** | `compute/gpu_capacity.py::size_gpu_capacity` | - |
| `IND-16` | Demand Conversion | minutes=600000, hours=730, peak_ratio=3.0 | `42` | `42` | `0.00000000` | `0.00000000` | **PASS** | `compute/gpu_capacity.py::demand_to_peak_concurrency` | - |
| `IND-17` | Rental Economics | 4 GPUs, $1.25/hr, 20% disc, FX=84, 730h + 10k + 5k | `260280.00` | `260280.00` | `0.00000000` | `0.00000000` | **PASS** | `commercial/rental.py::calculate_compute_rental` | - |
| `IND-18` | Rental Economics | 0 GPUs, platform_fee=5000 | `5000.00` | `5000.00` | `0.00000000` | `0.00000000` | **PASS** | `commercial/rental.py::calculate_compute_rental` | - |
| `IND-19` | Invalid Input | source=USD, target=INR, fx_rate=None | `Raises ValidationError` | `Raised ValidationError: 1 validation error for ComputeRentalInput` | `0` | `0` | **PASS** | `commercial/rental.py::ComputeRentalInput` | - |
| `IND-20` | Invalid Input | billed_hours_per_month=745 | `Raises ValidationError` | `Raised ValidationError: 1 validation error for ComputeRentalInput` | `0` | `0` | **PASS** | `commercial/rental.py::ComputeRentalInput` | - |
| `IND-21` | Invalid Input | committed_discount_fraction=1.0 | `Raises ValidationError` | `Raised ValidationError: 1 validation error for ComputeRentalInput` | `0` | `0` | **PASS** | `commercial/rental.py::ComputeRentalInput` | - |
| `IND-22` | Power Engine | 4*350W*0.8 + 500W + 0.38kW = 2.00 kW | `2.000000` | `2.000000` | `0.00000000` | `0.00000000` | **PASS** | `power/power_systems.py::calculate_power_and_electricity` | - |
| `IND-23` | Thermal Derating | base_pue=1.25, T=45C, T_ref=35C, slope=0.013 -> 1.38 | `1.380000` | `1.380000` | `0.00000000` | `0.00000000` | **PASS** | `power/power_systems.py::calculate_power_and_electricity` | - |
| `IND-24` | Power Engine | base=2.85, wheeling=0.80 | `3.6500` | `3.6500` | `0.00000000` | `0.00000000` | **PASS** | `power/power_systems.py::calculate_power_and_electricity` | - |
| `IND-25` | Power Engine | 2014.80 kWh * 3.65 INR/kWh | `7354.02` | `7354.02` | `0.00000000` | `0.00000000` | **PASS** | `power/power_systems.py::calculate_power_and_electricity` | - |
| `IND-26` | Boundary Condition | wue=0.0 L/kWh | `0.00` | `0.00` | `0.00000000` | `0.00000000` | **PASS** | `power/power_systems.py::calculate_power_and_electricity` | - |
| `IND-27` | Duplicate Cost Guard | two tariff components with id='base' | `Raises ValidationError` | `Raised ValidationError: 1 validation error for PowerCalculationInput` | `0` | `0` | **PASS** | `core/models.py::PowerCalculationInput` | - |
| `IND-28` | Commercial Pricing | cost=600000, margin=0.25 | `800000.00` | `800000.00` | `0.00000000` | `0.00000000` | **PASS** | `commercial/pricing.py::calculate_unit_economics_and_pricing` | - |
| `IND-29` | Commercial Pricing | baseline=1000000, price=800000 | `0.200000` | `0.200000` | `0.00000000` | `0.00000000` | **PASS** | `commercial/pricing.py::calculate_unit_economics_and_pricing` | - |
| `IND-30` | Boundary Condition | cost=600000, margin=0.0 | `600000.00` | `600000.00` | `0.00000000` | `0.00000000` | **PASS** | `commercial/pricing.py::calculate_unit_economics_and_pricing` | - |
| `IND-31` | Invalid Input | target_margin_fraction=1.0 | `Raises ValidationError` | `Raised ValidationError: 1 validation error for PricingInput` | `0` | `0` | **PASS** | `commercial/pricing.py::PricingInput` | - |
| `IND-32` | Duplicate Cost Guard | GPU_RENTAL_ALL_IN(includes_power=True) + ELECTRICITY_DIRECT(25000) | `Raises ValidationError (Duplicate power cost detected)` | `Raised ValidationError: 1 validation error for PricingInput` | `0` | `0` | **PASS** | `commercial/pricing.py::PricingInput` | - |
| `IND-33` | Duplicate Cost Guard | two CostLineItem entries with cost_id='ops' | `Raises ValidationError (Duplicate cost_id)` | `Raised ValidationError: 1 validation error for PricingInput` | `0` | `0` | **PASS** | `commercial/pricing.py::PricingInput` | - |
| `IND-34` | Disclosure Governance | project_l2_customer_offer(base_pricing_res) | `No internal cost/margin fields; historic=950000 != comparable=1000000` | `tier=L2_CUSTOMER_AUTHORIZED, historic=950000.00, comparable=1000000.00` | `0` | `0` | **PASS** | `commercial/pricing.py::project_l2_customer_offer` | - |
| `IND-35` | Financial Reconciliation | P=7,000,000, r=12% p.a. (1%/mo), n=36 | `232500.17` | `232500.17` | `0.00000000` | `0.00000000` | **PASS** | `commercial/financials.py::calculate_financial_feasibility` | - |
| `IND-36` | Financial Reconciliation | EBITDA=1,000,000 / EMI=232,500.17 | `4.301072123947264210602512678` | `4.301072` | `0.00000012` | `0.00000003` | **PASS** | `commercial/financials.py::calculate_financial_feasibility` | - |
| `IND-37` | Financial Reconciliation | CAPEX=10M, EBITDA=1M/mo | `10.000000` | `10.000000` | `0.00000000` | `0.00000000` | **PASS** | `commercial/financials.py::calculate_financial_feasibility` | - |
| `IND-38` | Financial Governance | total_capex=0, rev=800k, opex=600k | `dscr=None, payback=None, irr=None, capex_auth=False` | `dscr=None, payback=None, irr=None, capex_auth=False` | `0` | `0` | **PASS** | `commercial/financials.py::calculate_financial_feasibility` | - |
| `IND-39` | Scenario Comparison | Base (600k cost) vs Optimized (500k cost) | `lowest_unit_cost=Optimized, highest_savings=Optimized` | `best_cost=Optimized, best_sav=Optimized` | `0` | `0` | **PASS** | `commercial/scenarios.py::compare_scenarios` | - |
| `IND-40` | Sensitivity Analysis | cost_mult=[0.9,1.0,1.3], margins=[0.20,0.30] vs 1M baseline | `5` | `5` | `0.00000000` | `0.00000000` | **PASS** | `commercial/scenarios.py::run_cost_margin_sensitivity` | - |
| `IND-41` | Audit & Versioning | grades=[E4, E0, E3], same payload twice | `identical sha256, lowest=E0, engine_version matches` | `hash_eq=True, lowest=E0, ver=0.2.0` | `0` | `0` | **PASS** | `core/audit.py::build_audit_record` | - |
| `IND-42` | Governance Gates | math_ok=True, eng=[E4], com=[E5] | `math=PASSED, eng=PASSED, com=PASSED, founder=PENDING, blocked=True` | `math=PASSED, eng=PASSED, com=PASSED, founder=PENDING` | `0` | `0` | **PASS** | `core/evidence.py::evaluate_governance_gates` | - |
| `IND-43` | Voice AI E2E Pilot | 600k min/mo, peak 3x -> 42 streams -> 4 GPUs @ $1.25*84 + 25k + 140k | `471600.00` | `471600.00` | `0.00000000` | `0.00000000` | **PASS** | `workflows/voice_ai.py::run_voice_ai_pilot_workflow` | - |
| `IND-44` | Voice AI E2E Pilot | delivery_cost=471,600, target_margin=0.25 | `628800.00` | `628800.00` | `0.00000000` | `0.00000000` | **PASS** | `workflows/voice_ai.py::run_voice_ai_pilot_workflow` | - |
| `IND-45` | Voice AI Governance | e0_voice_ai_pilot_input() | `math=PASSED, eng=UNVERIFIED, com=UNVERIFIED, founder=PENDING, capex_auth=False` | `math=PASSED, eng=UNVERIFIED, com=UNVERIFIED, founder=PENDING` | `0` | `0` | **PASS** | `workflows/voice_ai.py::run_voice_ai_pilot_workflow` | - |
