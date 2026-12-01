# TSCL-DEV-005 — WS-05 Evidence-Based Compute Intelligence, GPU Benchmarking & National Site Comparison

| Field | Value |
| :--- | :--- |
| **Document ID** | `TSCL-DEV-005` |
| **Workstream** | WS-05 (GitHub Issue `#13`, Priority `P1`) |
| **Repository & Branch** | `praveenmali99999-sys/tscl_engine` (`feature/compute-intelligence`) |
| **Package Scope** | `src/tscl_engine/intelligence/` (`evidence_schema.py`, `site_matrix.py`, `benchmarks.py`) |
| **Schema Version** | `1.0.0` (Pydantic v2 `StrictModel` + exact `decimal.Decimal` arithmetic) |
| **Evidence Status** | **E0 SYNTHETIC PLACEHOLDERS ONLY** (methodology & software verified; primary sources pending) |
| **Disclosure Tier** | `L3_INTERNAL_ENGINEERING` (not cleared for `L1_PUBLIC` comparative publication) |
| **Founder Approval** | `PENDING` (`release_blocked = True`) |

> [!CAUTION]
> **GOVERNANCE DISCLAIMER — NO PUBLIC COMPARATIVE CLAIMS OR SITE/INVESTMENT APPROVALS**
>
> All site comparison scores, physical gate parameters, and GPU benchmark placeholders bundled in `e0_india_site_fixtures()` and `e0_gpu_benchmark_placeholders()` are **explicitly synthetic `E0` test fixtures**. They do **NOT** represent measured GPU throughput, vendor hardware quotes, verified electricity tariffs, carrier fibre audits, or approved data-centre site feasibility.
>
> **No public comparative claims, external marketing rankings, CAPEX commitments, land acquisitions, or site/investment approvals are authorized** until primary `E3`/`E4`/`E5` source review, independent verification, and explicit Founder sign-off are completed.

---

## 1. Architecture & Zero-Fabrication Design Principles

1. **Exact Decimal Determinism**: Every score, weight, uncertainty bound, latency, power draw, and derived metric uses `decimal.Decimal` via `tscl_engine.core.to_decimal()` with NaN/Infinity/boolean guards and deterministic `ROUND_HALF_UP` quantization.
2. **Zero Fabrication**:
   - Missing measurements MUST set `value=None` with `missing_evidence=True` / `missing=True` and an explicit `missing_evidence_reason` / `missing_reason`.
   - `CAPEX_OPEX_RELATIVE_INDEX` in `e0_india_site_fixtures()` is explicitly flagged `qualitative_only=True` (`E0`) with zero fabricated EPC or hardware quotes.
   - `e0_gpu_benchmark_placeholders()` sets all four required telemetry fields (`ttft_p95_ms`, `tpot_p95_ms`, `sustained_streams_per_gpu`, `measured_active_watts`) to `value=None, missing=True` and computes `streams_per_kw=None`.
3. **Unprivileged Rajasthan Principle**: Rajasthan is evaluated on identical footing alongside Mumbai/Pune, Hyderabad, Chennai, NCR, Gujarat, and Bengaluru with zero hardcoded regional bias.
4. **No Universal Segment Winner**: Four separate customer/infrastructure segments (`NEOCLOUD_INFERENCE`, `NEOCLOUD_TRAINING_BATCH`, `ENTERPRISE_COLOCATION`, `HYPERSCALER_CAMPUS`) maintain independent editable weight profiles and disqualifying hard gates.
5. **Reusable UI/API Contracts**: Every result object (`SegmentEvaluationResult`, `WeightSensitivityReport`, `CounterfactualTestResult`, `BenchmarkComparisonResult`) exposes `.to_json_payload()` returning deterministic JSON-ready payloads with SHA-256 `AuditRecord` and `ValidationGateStatus`.

---

## 2. Data Dictionary

### 2.1 Evidence Quality Grades (`EvidenceGrade`, TSCL DEC-025)

| Grade | Rank | Definition | Permitted for GPU Sizing? | Permitted for Public Claims? |
| :--- | :---: | :--- | :---: | :---: |
| `E0` | 0 | Baseline assumption / theoretical / synthetic test fixture | **NO** | **NO** |
| `E1` | 1 | Vendor marketing datasheet / public unverified claim | **NO** | **NO** |
| `E2` | 2 | Cross-verified independent technical specification | **NO** | **NO** |
| `E3` | 3 | Independent published benchmark (e.g. MLPerf) or written vendor quotation | **NO** (`PUBLISHED_REFERENCE_ONLY`) | Requires source review + Founder approval |
| `E4` | 4 | Measured lab load-test telemetry (`nvidia-smi`, power meter, SLA trace) | **YES** (if zero disqualifying gates fail) | Requires Founder approval |
| `E5` | 5 | Audited production telemetry or binding executed contract | **YES** (if zero disqualifying gates fail) | Requires Founder approval |

### 2.2 Disclosure Tiers (`DisclosureTier`, TSCL-DPR-20261127)

| Tier | Scope | Handling Rule |
| :--- | :--- | :--- |
| `L1_PUBLIC` | Publicly publishable facts | Prohibited for synthetic `E0` fixtures or unapproved comparative claims. |
| `L2_CUSTOMER_AUTHORIZED` | Customer-scoped proposals | Must exclude internal margins and unverified internal working scores. |
| `L3_INTERNAL_ENGINEERING` | Internal TSCL engineering & analyst models | Default tier for WS-05 engine evaluation outputs. |
| `L4_CONFIDENTIAL_FOUNDER` | Founder-only commercial/site dossiers | Restricted from customer/public APIs. |
| `L5_PROHIBITED` | Restricted / non-disclosable inputs | Never emitted externally. |

### 2.3 Evidence Schema (`src/tscl_engine/intelligence/evidence_schema.py`)

| Schema | Field | Type | Unit / Domain | Validation / Invariant |
| :--- | :--- | :--- | :--- | :--- |
| `EvidenceProvenance` | `source_id` | `str` | Unique ID | Non-empty TSCL source register key |
| `EvidenceProvenance` | `schema_version` | `str` | SemVer | Default `"1.0.0"` |
| `EvidenceProvenance` | `source_title` | `str` | Text | Non-empty title |
| `EvidenceProvenance` | `publisher` | `str` | Text | Issuing agency, utility, lab, or fixture author |
| `EvidenceProvenance` | `document_id` | `str \| None` | Ref ID | Required (or `source_url`) when `evidence_grade >= E3` |
| `EvidenceProvenance` | `source_url` | `str \| None` | URL | Must start with `http://` or `https://` if supplied |
| `EvidenceProvenance` | `as_of_date` | `date` | ISO-8601 | Observation or publication date (`YYYY-MM-DD`) |
| `EvidenceProvenance` | `evidence_grade` | `EvidenceGrade` | `E0`–`E5` | Synthetic placeholders MUST be `E0` |
| `EvidenceProvenance` | `disclosure_tier` | `DisclosureTier` | `L1`–`L5` | Default `L3_INTERNAL_ENGINEERING` |
| `EvidenceProvenance` | `is_synthetic_placeholder` | `bool` | Flag | Cannot be `True` for `E1`–`E5` |
| `UncertaintyBand` | `low`, `base`, `high` | `Decimal` | `unit` | Enforces `low <= base <= high`; finite `Decimal` only |
| `UncertaintyBand` | `unit` | `str` | Physical/index | Non-empty unit matching parent metric |
| `SourcedMetric` | `metric_id`, `metric_name`, `unit` | `str` | Identifier/unit | Non-empty |
| `SourcedMetric` | `value` | `Decimal \| None` | `unit` | `None` requires `missing_evidence=True`; if `uncertainty` set, `low <= value <= high` |
| `SourcedMetric` | `missing_evidence` | `bool` | Flag | Requires non-empty `missing_evidence_reason`; cannot combine with `grade >= E3` |
| `SourcedMetric` | `qualitative_only` | `bool` | Flag | Marks relative qualitative indices (non-quote) |

### 2.4 National Site Comparison Schema (`src/tscl_engine/intelligence/site_matrix.py`)

| Schema / Enum | Key Fields / Values | Units / Invariants |
| :--- | :--- | :--- |
| `DeploymentSegment` | `NEOCLOUD_INFERENCE`, `NEOCLOUD_TRAINING_BATCH`, `ENTERPRISE_COLOCATION`, `HYPERSCALER_CAMPUS` | Four independent segments with distinct weight & gate profiles |
| `IndianRegionCode` | `MUMBAI_PUNE`, `HYDERABAD`, `CHENNAI`, `NCR`, `GUJARAT`, `BENGALURU`, `RAJASTHAN` | All 7 candidate regions evaluated equally (unprivileged) |
| `SiteCriterion` | 10 criteria: `DELIVERED_POWER_COST_RELIABILITY`, `FIBRE_LATENCY_DIVERSITY`, `AMBIENT_CLIMATE_COOLING_WATER`, `LAND_EXPANSION_READINESS`, `ENTERPRISE_DEMAND_LIQUIDITY`, `GPU_UTILISATION_OCCUPANCY`, `CAPEX_OPEX_RELATIVE_INDEX`, `STATE_INCENTIVES_POLICY_RISK`, `PERMITTING_COMMISSIONING_RISK`, `RISK_ADJUSTED_VIABILITY` | All 10 required on every `SiteCandidateProfile` and `SegmentWeightProfile` |
| `CoolingArchitecture` | `EVAPORATIVE_OPEN`, `HYBRID_ADIABATIC`, `CLOSED_LOOP_DRY_OR_DLC` | Screened against `max_water_stress_for_evaporative` (`3.5` default) |
| `SiteHardGateMetrics` | `metro_enterprise_rtt_ms` (`ms`), `subsea_landing_diversity_count` (`routes`), `available_grid_capacity_mw` (`MW`), `contiguous_expandable_land_acres` (`acres`), `water_stress_index` (`index_0_5`), `peak_summer_ambient_c` (`deg_c`), `estimated_commissioning_months` (`months`) | Every gate metric is a full `SourcedMetric`; missing evidence conservatively fails the gate |
| `SegmentWeightProfile` | `segment`, `weights: dict[SiteCriterion, Decimal]`, `gate_policy: SegmentGatePolicy` | Weights in `[0, 1]` and must sum to `1.000000` (±`1e-6`) |
| `SiteEvaluationRow` | `eligible_rank` (`int \| None`), `raw_score_rank` (`int`), `disqualified` (`bool`), `disqualification_reasons`, `gate_results`, `weighted_score_low/base/high` (`0–100`), `criterion_contributions` | Disqualified sites receive `eligible_rank = None` and are ordered after eligible sites |

### 2.5 GPU Benchmark Ingestion Schema (`src/tscl_engine/intelligence/benchmarks.py`)

| Schema / Enum | Key Fields / Values | Units / Invariants |
| :--- | :--- | :--- |
| `EvidenceTierBucket` | `E0_E1_UNMEASURED_OR_DATASHEET`, `E2_E3_PUBLISHED_OR_MLPERF`, `E4_E5_MEASURED_TELEMETRY` | Strict tier separation |
| `BenchmarkVerificationStatus` | `UNVERIFIED_PLACEHOLDER`, `PUBLISHED_REFERENCE_ONLY`, `BLOCKED_MISSING_TELEMETRY`, `BLOCKED_DISQUALIFYING_GATE`, `VERIFIED_FOR_SIZING` | `VERIFIED_FOR_SIZING` allowed ONLY when `min_evidence_grade >= E4`, zero missing telemetry, zero failed gates |
| `BenchmarkMetricValue` | `metric_name`, `unit`, `value: Decimal \| None`, `evidence_grade`, `missing`, `missing_reason` | Rejects negative values; enforces `value is None <-> missing is True`; missing metrics cannot claim `>= E3` |
| `GPUHardwareProfile` | `sku_id`, `sku_name`, `vendor`, `architecture`, `vram_gb` (`GB`), `memory_bandwidth_gbps` (`GB/s`), `rated_tdp_watts` (`W`), `supported_precisions`, `interconnect`, `supports_mig` | Zero fabricated quotes or throughput |
| `BenchmarkRunRecord` | Required telemetry: `ttft_p95_ms` (`ms`), `tpot_p95_ms` (`ms`), `sustained_streams_per_gpu` (`streams/gpu`), `measured_active_watts` (`W`, strictly `> 0` when present). Optional: `throughput_tokens_per_sec`, `peak_vram_used_gb`, `sla_error_rate_fraction`, `thermal_throttling_observed` | Explicitly flags missing telemetry fields instead of inventing defaults |
| `BenchmarkGatePolicy` | `max_ttft_p95_ms`, `max_tpot_p95_ms`, `min_sustained_streams_per_gpu`, `max_active_watts`, `max_sla_error_rate_fraction`, `disallow_thermal_throttling`, `require_precision_supported`, `require_vram_within_capacity`, `min_sizing_evidence_grade` | Enforces `min_sizing_evidence_grade >= E4` |

---

## 3. Source Register Template (E0 Fixtures vs Pending Primary Sources)

| Source ID | Scope | Current Grade | Status | Target Primary Source Required for Promotion (`E3`–`E5`) | Disclosure Tier |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `SRC-E0-SITE-*-GATE` | 7-region physical gate metrics (RTT, routes, MW, acres, water stress, temp, RFS) | `E0` | Synthetic Fixture | Live carrier RTT/OTDR probes, STU/PGCIL substation bay letters, WRI Aqueduct basin data, IMD 30-year dry-bulb percentiles | `L3_INTERNAL_ENGINEERING` |
| `SRC-E0-SITE-*-DELIVERED_POWER_COST_RELIABILITY` | Delivered power cost & grid reliability across 7 states | `E0` | Synthetic Fixture | State SERC tariff orders (MERC, TGERC, TANGEDCO, UPERC/HERC, GERC, KERC, RERC) + open-access wheeling/banking schedules + executed PPA quotes | `L3_INTERNAL_ENGINEERING` |
| `SRC-E0-SITE-*-CAPEX_OPEX_RELATIVE_INDEX` | Qualitative CAPEX/OPEX relative index | `E0` (`qualitative_only`) | Synthetic Fixture | Written Tier-1 EPC shell/MEP quotes, dry-chiller/DLC OEM quotes, land allotment pricing (`E3`) | `L4_CONFIDENTIAL_FOUNDER` |
| `SRC-E0-SITE-*-STATE_INCENTIVES_POLICY_RISK` | State DC / IT / renewable incentives | `E0` | Synthetic Fixture | Gazetted state Data Centre Policies + verified incentive disbursement track record (`E2`/`E3`) | `L3_INTERNAL_ENGINEERING` |
| `SRC-E0-HW-GPU-*` | Candidate GPU hardware profiles (L40S, H100, H200) | `E0` | Synthetic Fixture | Cross-verified OEM technical datasheets (`E2`) + lab `nvidia-smi` inventory capture (`E4`) | `L3_INTERNAL_ENGINEERING` |
| `SRC-E0-RUN-BM-E0-*` | Voice/LLM inference GPU telemetry | `E0` (all 4 telemetry fields `missing=True`) | Unmeasured Placeholder | TSCL Benchmark Lab repeatable load-test harness traces (`ttft_p95_ms`, `tpot_p95_ms`, `sustained_streams_per_gpu`, PDU/NVML `measured_active_watts`) (`E4`) | `L3_INTERNAL_ENGINEERING` |

---

## 4. Segment Weight Profiles & Disqualifying Hard Gates

### 4.1 Default Editable Criterion Weights (Sum = `1.00` per Segment)

| Criterion | Neocloud Inference | Neocloud Training / Batch | Enterprise Colocation | Hyperscaler Campus |
| :--- | :---: | :---: | :---: | :---: |
| Delivered Power Cost & Grid Reliability | `0.10` | **`0.26`** | `0.08` | `0.18` |
| Fibre Latency, Routes & Diversity | **`0.22`** | `0.03` | `0.20` | `0.10` |
| Ambient Climate, Cooling & Water | `0.10` | `0.12` | `0.05` | `0.07` |
| Land & Multi-Phase Expansion | `0.03` | `0.14` | `0.02` | **`0.20`** |
| Enterprise Demand & Contract Liquidity | `0.16` | `0.03` | **`0.22`** | `0.05` |
| Expected GPU Utilisation / Occupancy | `0.14` | `0.04` | `0.14` | `0.02` |
| CAPEX / OPEX Relative Index (`E0` Qualitative) | `0.08` | `0.14` | `0.04` | `0.04` |
| State Incentives & Policy Execution Risk | `0.03` | `0.10` | `0.03` | `0.08` |
| Permitting & Commissioning Timeline Risk | `0.08` | `0.08` | `0.10` | `0.14` |
| Risk-Adjusted Viability | `0.06` | `0.06` | `0.12` | `0.12` |
| **Total** | **`1.00`** | **`1.00`** | **`1.00`** | **`1.00`** |

### 4.2 Default Disqualifying Hard Gates

| Hard Gate | Neocloud Inference | Neocloud Training / Batch | Enterprise Colocation | Hyperscaler Campus |
| :--- | :---: | :---: | :---: | :---: |
| `GATE-FIB-RTT`: Max Metro/IXP RTT (`ms`) | `<= 15` | `<= 45` | `<= 12` | `<= 35` |
| `GATE-FIB-DIV`: Min Diverse Fibre Routes | `>= 2` | `>= 2` | `>= 3` | `>= 2` |
| `GATE-PWR-MW`: Min Grid Headroom (`MW`) | `>= 5` | `>= 30` | `>= 10` | `>= 100` |
| `GATE-LND-ACRES`: Min Contiguous Land (`acres`) | `>= 2` | `>= 15` | `>= 3` | `>= 40` |
| `GATE-PRM-RFS`: Max Commissioning (`months`) | `<= 24` | `<= 30` | `<= 24` | `<= 36` |
| `GATE-WTR-COOL`: Max Water Stress for Non-Dry Cooling | `<= 3.5` (else requires `CLOSED_LOOP_DRY_OR_DLC`) | `<= 3.5` (else requires `CLOSED_LOOP_DRY_OR_DLC`) | `<= 3.5` (else requires `CLOSED_LOOP_DRY_OR_DLC`) | `<= 3.5` (else requires `CLOSED_LOOP_DRY_OR_DLC`) |

---

## 5. Executed E0 Segment Matrices & Counterfactual Sensitivity Outputs

> [!NOTE]
> All tables below are **exact executed outputs** from `tscl_engine.intelligence.site_matrix` using `e0_india_site_fixtures(default_cooling=CoolingArchitecture.CLOSED_LOOP_DRY_OR_DLC)` and verified by `tests/test_compute_intelligence.py` (`21 passed`). Values are synthetic `E0` placeholders.

### 5.1 Segment 1 — `NEOCLOUD_INFERENCE` (Top Eligible: **Bengaluru**)

| Eligible Rank | Raw Rank | Region | Low | Base | High | Disqualified | Failed Hard Gates |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | 1 | **Bengaluru (Karnataka)** | `72.6000` | **`79.5900`** | `85.0800` | No | — |
| 2 | 2 | Mumbai / Pune (Maharashtra) | `72.4400` | `79.3000` | `84.6000` | No | — |
| 3 | 3 | Hyderabad (Telangana) | `71.2600` | `78.3800` | `84.3800` | No | — |
| 4 | 4 | Chennai (Tamil Nadu) | `67.9400` | `75.5000` | `81.4400` | No | — |
| 5 | 5 | NCR (UP / Haryana) | `66.9400` | `74.1800` | `80.4400` | No | — |
| 6 | 6 | Gujarat (GIFT City / Dholera) | `64.8600` | `72.8600` | `79.2600` | No | — |
| **DISQ** | 7 | **Rajasthan (Unprivileged)** | `49.7800` | `57.7500` | `64.9800` | **Yes** | `GATE-FIB-RTT` (`18 > 15 ms`), `GATE-PRM-RFS` (`28 > 24 mo`) |

### 5.2 Segment 2 — `NEOCLOUD_TRAINING_BATCH` (Top Eligible: **Gujarat**)

| Eligible Rank | Raw Rank | Region | Low | Base | High | Disqualified | Failed Hard Gates |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | 1 | **Gujarat (GIFT City / Dholera)** | `71.9600` | **`79.9600`** | `85.8200` | No | — |
| 2 | 2 | Hyderabad (Telangana) | `71.2200` | `78.9800` | `84.9800` | No | — |
| 3 | 3 | Rajasthan (Unprivileged, Dry/DLC) | `67.0200` | `74.8800` | `80.6600` | No | — |
| 4 | 4 | Chennai (Tamil Nadu) | `61.7600` | `69.7000` | `76.0700` | No | — |
| 5 | 5 | NCR (UP / Haryana) | `60.3800` | `68.2600` | `74.7800` | No | — |
| 6 | 6 | Bengaluru (Karnataka) | `59.6400` | `67.5800` | `73.8600` | No | — |
| 7 | 7 | Mumbai / Pune (Maharashtra) | `56.3200` | `63.9900` | `70.8800` | No | — |

### 5.3 Segment 3 — `ENTERPRISE_COLOCATION` (Top Eligible: **Mumbai / Pune**)

| Eligible Rank | Raw Rank | Region | Low | Base | High | Disqualified | Failed Hard Gates |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | 1 | **Mumbai / Pune (Maharashtra)** | `75.8700` | **`82.6600`** | `87.7600` | No | — |
| 2 | 2 | Bengaluru (Karnataka) | `74.3400` | `81.2400` | `86.5800` | No | — |
| 3 | 3 | Hyderabad (Telangana) | `72.7200` | `79.6400` | `85.6400` | No | — |
| 4 | 4 | Chennai (Tamil Nadu) | `68.8400` | `76.4400` | `82.3300` | No | — |
| 5 | 5 | NCR (UP / Haryana) | `68.9600` | `76.1200` | `82.2600` | No | — |
| 6 | 6 | Gujarat (GIFT City / Dholera) | `64.6200` | `72.6200` | `79.1500` | No | — |
| **DISQ** | 7 | **Rajasthan (Unprivileged)** | `48.0000` | `55.9800` | `63.4200` | **Yes** | `GATE-FIB-RTT` (`18 > 12 ms`), `GATE-FIB-DIV` (`2 < 3`), `GATE-PRM-RFS` (`28 > 24 mo`) |

### 5.4 Segment 4 — `HYPERSCALER_CAMPUS` (Top Eligible: **Hyderabad**)

| Eligible Rank | Raw Rank | Region | Low | Base | High | Disqualified | Failed Hard Gates |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **1** | 1 | **Hyderabad (Telangana)** | `73.4000` | **`80.8600`** | `86.8600` | No | — |
| 2 | 2 | Gujarat (GIFT City / Dholera) | `71.9400` | `79.9400` | `85.7800` | No | — |
| 3 | 3 | Chennai (Tamil Nadu) | `63.9400` | `71.7400` | `78.1100` | No | — |
| 4 | 4 | Rajasthan (Unprivileged, Dry/DLC) | `63.8800` | `71.6800` | `77.7200` | No | — |
| 5 | 5 | NCR (UP / Haryana) | `62.9600` | `70.6600` | `77.2000` | No | — |
| 6 | 6 | Mumbai / Pune (Maharashtra) | `61.2900` | `68.7000` | `75.1200` | No | — |
| **DISQ** | 7 | **Bengaluru (Karnataka)** | `60.6000` | `68.4600` | `74.9200` | **Yes** | `GATE-PWR-MW` (`60 < 100 MW`), `GATE-LND-ACRES` (`18 < 40 acres`) |

---

### 5.5 Executed Counterfactual & Weight Sensitivity Tests

#### Counterfactual 1 — Training/Batch Power + Land Dominance (`PWR=0.45`, `LND=0.25`, Dry Cooling Mandated)

| Region | Baseline Score (Rank) | Counterfactual Score (Rank) | Score Delta |
| :--- | :---: | :---: | :---: |
| **Rajasthan** | `74.8800` (#3) | **`83.9800` (#1)** | `+9.1000` |
| Gujarat | `79.9600` (#1) | `83.7000` (#2) | `+3.7400` |
| Hyderabad | `78.9800` (#2) | `79.5700` (#3) | `+0.5900` |
| Chennai | `69.7000` (#4) | `68.7700` (#4) | `-0.9300` |
| NCR | `68.2600` (#5) | `67.4900` (#5) | `-0.7700` |
| Bengaluru | `67.5800` (#6) | `61.7300` (#6) | `-5.8500` |
| Mumbai / Pune | `63.9900` (#7) | `59.1950` (#7) | `-4.7950` |

*Analyst takeaway*: Rajasthan becomes competitive for batch training **only** when renewable power (`45%`) and multi-phase land (`25%`) dominate total evaluation weights **and** closed-loop dry/DLC cooling is strictly enforced.

#### Counterfactual 2 — Open Evaporative Cooling Water-Sustainability Gate (`EVAPORATIVE_OPEN` across all 7 regions, Training/Batch)

- **Eligible**: Hyderabad (`water_stress=3.4 <= 3.5`, #1), Mumbai/Pune (`water_stress=3.0 <= 3.5`, #2).
- **Disqualified (`GATE-WTR-COOL`)**: Gujarat (`3.8`), Rajasthan (`4.6`), Chennai (`3.8`), NCR (`4.1`), Bengaluru (`3.9`).
- *Analyst takeaway*: Water-scarcity gating immediately disqualifies Rajasthan (and four other water-stressed corridors) if open evaporative cooling is proposed.

#### Weight Sensitivity Sweep — `NEOCLOUD_INFERENCE` Fibre Latency Weight (`FIB`)

| Weight Delta | Effective `FIB` Weight | Top Eligible Region | Bengaluru | Mumbai / Pune | Chennai | Rajasthan (Disqualified) |
| :---: | :---: | :--- | :---: | :---: | :---: | :---: |
| `-0.10` | `0.120000` | **Bengaluru** | `79.0246` | `77.2872` | `73.6410` | `59.0000` (DISQ) |
| `0.00` | `0.220000` | **Bengaluru** | `79.5900` | `79.3000` | `75.5000` | `57.7500` (DISQ) |
| `+0.10` | `0.320000` | **Mumbai / Pune** | `80.1554` | `81.3128` | `77.3590` | `56.5000` (DISQ) |
| `+0.20` | `0.420000` | **Mumbai / Pune** | `80.7208` | `83.3256` | `79.2179` | `55.2500` (DISQ) |

---

## 6. GPU Benchmark Verification Gate Summary

| Evidence Tier | Required Telemetry Status | Gate Failures | Verification Status | `verified_for_sizing` |
| :--- | :--- | :---: | :--- | :---: |
| `E0` (Synthetic Placeholder) | Missing (`ttft_p95_ms`, `tpot_p95_ms`, `sustained_streams_per_gpu`, `measured_active_watts`) | N/A | `BLOCKED_MISSING_TELEMETRY` | **`False`** |
| `E1` (Vendor Datasheet) | Populated | 0 | `UNVERIFIED_PLACEHOLDER` | **`False`** |
| `E3` (MLPerf / Published) | Populated | 0 | `PUBLISHED_REFERENCE_ONLY` | **`False`** |
| `E4` (Lab Telemetry) | Any required field missing | N/A | `BLOCKED_MISSING_TELEMETRY` | **`False`** |
| `E4` (Lab Telemetry) | Complete | `>= 1` (TTFT/TPOT/VRAM/Precision/Thermal) | `BLOCKED_DISQUALIFYING_GATE` | **`False`** |
| `E4` / `E5` (Measured Lab / Prod) | Complete | `0` | **`VERIFIED_FOR_SIZING`** | **`True`** *(Founder gate still `PENDING`)* |

---

## 7. Next Gate & Blockers Before Promotion

1. **Primary Site Source Ingestion (`E3`/`E4`)**: Replace `SRC-E0-SITE-*` placeholders with cited SERC tariff orders, carrier RTT/diversity measurements, WRI Aqueduct basin audits, IMD ambient climate datasets, and written EPC/utility quotations.
2. **TSCL Benchmark Lab Execution (`E4`)**: Populate `ttft_p95_ms`, `tpot_p95_ms`, `sustained_streams_per_gpu`, and PDU/NVML `measured_active_watts` from controlled load tests before any GPU SKU sizing commitment.
3. **Founder Sign-Off & Disclosure Review**: Obtain formal Founder approval before moving any output from `L3_INTERNAL_ENGINEERING` (`release_blocked = True`) to customer (`L2`) or public (`L1`) publication.
