# TSCL-DEV-005 — WS-06 Minimal Secure Scenario Persistence Architecture & Database Decision Gate

> **STATUS: DESIGN ONLY — NO PRODUCTION DATABASE PROVISIONED**  
> No cloud database, Cloudflare D1 instance, managed PostgreSQL cluster, or paid service has been provisioned or authorized by this workstream. The Python package `src/tscl_engine/persistence/` is strictly a **local/test-only prototype** backed by Python stdlib `sqlite3` (`:memory:` or local test file paths only) with hard rejection of remote database URIs.

- **Document ID:** `TSCL-DEV-005` (WS-06)
- **GitHub Issue:** `#14` (`[WS-06][P1] Design minimal secure scenario persistence and database decision gate`)
- **Branch:** `feature/data-persistence-design` (Draft PR targeting `develop`)
- **Authoritative Engine Contract:** `tscl_engine v0.2.0`
- **Governance References:** `TSCL-DPR-20261127` (L1–L5 Disclosure Policy), `DEC-025` (E0–E5 Evidence Grading), WS-03 (`#11`), WS-04 (`#12`)
- **Credential Hygiene Statement:** Zero production secrets, real vendor quotes, or real customer PII/invoices exist in code, tests, schemas, or this document. All fixtures are synthetic `E0` test data.

---

## 1. Executive Summary & Architectural Recommendation

The TharScale static public website (`public-web/`) serves strictly **L1 Public** content and requires **zero** database storage. Persistence is needed only for the private **TharScale Decision Lab** (`frontend/` + `tscl_engine.api`) to store repeatable scenario inputs/results, versioned calculation provenance, E0–E5 evidence trails, multi-scenario comparisons, and compliance audit events without compromising `L4_CONFIDENTIAL_FOUNDER` margins or tenant isolation.

### Recommended Phased Decision (ADR-WS06-001)

1. **Phase 0 (Current Public & Demo State):** **`NO_DATABASE_BROWSER_ONLY`** — Public site (`public-web/`) stays permanently static and DB-free. Decision Lab E0 sandbox uses ephemeral browser `localStorage` with zero secrets or L4 production customer data.
2. **Phase 1 (Immediate Local Founder Dev & CI Verification):** **`LOCAL_SQLITE_JSON`** — Implemented as a local/test-only prototype in [`src/tscl_engine/persistence/`](../../src/tscl_engine/persistence/) using Python stdlib `sqlite3` + Pydantic v2 `StrictModel`, forward-only migrations (`v1 -> v2`), immutability triggers, tenant isolation, disclosure-tier guards, and append-only audit logging. **Zero cloud cost.**
3. **Phase 2 (Production Private Founder Control Centre & Multi-Tenant Customer Pilot — GATED):** **`MANAGED_POSTGRESQL` (or Self-Hosted Private VPC PostgreSQL in India Region)** — Recommended production target due to native Python/FastAPI/SQLAlchemy/psycopg3 interoperability, database-enforced **Row-Level Security (RLS)** for multi-tenant and disclosure isolation, deterministic Indian region pinning (`ap-south-1` Mumbai / `ap-south-2` Hyderabad / `asia-south1` Mumbai) for DPDP Act readiness, native PITR backups, and zero vendor lock-in.
4. **Cloudflare D1 Not Selected:** Although `public-web/` deploys on Cloudflare Pages, Cloudflare D1 is **explicitly not recommended** for TharScale's Python FastAPI backend (detailed neutral comparison in Section 4).

---

## 2. Entity & Data Flow Inventory (Issue #14 Task 1)

### 2.1 Logical Data Entities

| Entity | Logical Table / Artifact | Description & Key Fields | Primary Producers / Consumers |
| :--- | :--- | :--- | :--- |
| **Tenant Boundary** | `tenants` | Customer/organization isolation anchor (`tenant_id`, `display_name`, `isolation_mode`, `data_residency_region`, `created_at_utc`). | Admin / Founder onboarding (Phase 2); local test harness (Phase 1). |
| **Scenario Container** | `scenarios` | Named workload/commercial study scoped to a single `tenant_id` (`scenario_id`, `scenario_name`, `workflow_type`, `disclosure_tier`, `retention_class`, `tags_json`, `archived_at_utc`, `archive_reason`). | Decision Lab UI -> FastAPI v1 -> Persistence layer. |
| **Immutable Scenario Version** | `scenario_versions` | Append-only calculation snapshot (`version_number`, `engine_version`, `module`, `calculated_at_utc`, `input_sha256`, `lowest_evidence_grade`, `source_ids_json`, `governance_json`, `input_payload_json`, `l2_result_json`, `l4_result_json`). | `tscl_engine` (`compute`, `power`, `commercial`, `workflows`). |
| **Evidence & Source Provenance** | Embedded in `scenario_versions` (`lowest_evidence_grade`, `source_ids_json`, `governance_json`) | E0–E5 evidence grade per input, TSCL source register IDs, and 4-gate `ValidationGateStatus` (`mathematical`, `engineering`, `commercial`, `founder_approval=PENDING`, `release_blocked=true`). | `tscl_engine.core.evidence`, `tscl_engine.core.audit`. |
| **Customer Baseline & Commercial Context** | Part of `input_payload_json` / `l2_result_json` | Customer demand profile, historic invoice baselines (kept distinct from projected equivalents), L2 proposed monthly/unit pricing, estimated customer savings. | `CUSTOMER_L2` / `FOUNDER_L4` workflows (`/offer-l2`). |
| **Founder Confidential Financial Inputs & Ledger** | Isolated in `l4_result_json` & L4 `input_payload_json` | Vendor GPU hourly rates, internal delivery cost breakdown, electricity tariff components, target gross margin, CAPEX/OPEX schedules, EBITDA/EMI/DSCR/NPV/IRR, sensitivity matrices. | Exclusively `FOUNDER_L4` routes (`/commercial/*`, `/workflows/voice-ai-pilot`). |
| **Security & Persistence Audit Trail** | `audit_events` | Append-only access ledger (`event_id`, `occurred_at_utc`, `tenant_id`, `actor_id`, `caller_max_tier`, `action`, `resource_type`, `resource_id`, `decision`=`ALLOW`/`DENY`, `reason`). **Never stores raw tokens, credentials, or request payloads.** | WS-04 auth middleware + WS-06 repository guards. |
| **Schema Migration Ledger** | `schema_migrations` | Forward-only DDL history (`version`, `name`, `checksum_sha256`, `applied_at_utc`) preventing drift or partial upgrades. | Migration runner (`apply_migrations()` / Alembic). |

### 2.2 End-to-End Data Flow (L1 Static vs Private L2/L3/L4 Persistence)

```text
[ Public Internet ]
        |
        +---> [ Cloudflare Pages: public-web/ ] (L1_PUBLIC Static HTML/CSS/JS)
        |       * ZERO database connection
        |       * ZERO API tokens, ZERO L2/L4 payloads
        |
        +---> [ Blocked at Edge — Private Zero-Trust Access Only (WS-04) ]
                        |
                        v (OIDC + Hardware MFA + Private Tunnel/VPC)
              [ Decision Lab Frontend (Private BFF) ]
                        |
                        v (Server-Verified Principal: Role + tenant_id + max_disclosure_tier)
              [ tscl_engine FastAPI v1 (Python 3.12) ]
                  |                       |
                  | (Deterministic Math)  | (Authorized Persistence Calls)
                  v                       v
         [ tscl_engine core ]    [ Scenario Repository Layer ]
          * Decimal math           * Enforces tenant_id boundary
          * SHA-256 input hash     * Enforces caller_max_tier >= record_tier
          * E0-E5 governance       * Logs ALLOW / DENY to audit_events
                                   * Strips l4_result_payload on L2 exports
                                          |
                          +---------------+---------------+
                          |                               |
                 (Phase 1: Local/CI)            (Phase 2: Gated Production)
                 [ Local SQLite File ]          [ Private VPC PostgreSQL (India) ]
                  * Local paths ONLY             * Row-Level Security (RLS)
                  * Immutability triggers        * KMS CMEK + TLS 1.3 + PITR
```

---

## 3. Classification, Retention, Indian Data Residency, Access Control & Recovery Matrix (Issue #14 Task 2)

> **Policy Invariant:** `L5_PROHIBITED` data (e.g., raw unredacted credentials, prohibited third-party leaks, unauthorized personal identifiers) is **strictly banned** from persistence and rejected by Pydantic validators, repository guards, and SQL `CHECK` constraints.

| Entity / Data Class | Disclosure Tier (`TSCL-DPR-20261127`) | Retention Class (`RetentionClass`) | Tenant Isolation Mode | India Data Residency / DPDP Act Readiness | Allowed RBAC Roles (`WS-04`) | Encryption & Audit Controls | Recovery Obligations (RPO / RTO) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Public L1 Reference Catalog** (Static site / synthetic E0 demo defaults) | `L1_PUBLIC` | `STANDARD_90D` (Git-versioned) | `SINGLE_TENANT_FOUNDER` | Not required (no personal/customer data) | `ANONYMOUS`, `CUSTOMER_L2`, `ENGINEER_L3`, `FOUNDER_L4` | TLS in transit; write audit via Git PR history | RPO: `24h` (Git), RTO: `4h` |
| **Transient UI Drafts / Unsaved Sliders** | `L1_PUBLIC` / `L2_CUSTOMER_AUTHORIZED` | `EPHEMERAL_SESSION` (cleared on logout/close) | Browser local only | Local client device only; zero server PII storage | Local browser user | Never persist tokens or L4 production costs in `localStorage` | RPO: N/A (ephemeral), RTO: N/A |
| **Customer L2 Offer Scenarios & Baselines** | `L2_CUSTOMER_AUTHORIZED` | `STANDARD_90D` (configurable per contract; erasable on DPDP request subject to statutory carve-out) | `MULTI_TENANT_ROW_ISOLATED` (`tenant_id` FK + PG RLS) | **Required (`IN` region pinned)** — DPDP Act 2023 purpose limitation, explicit consent/notice, access & erasure support | `CUSTOMER_L2` (own tenant only), `ENGINEER_L3` (authorized support), `FOUNDER_L4` | AES-256 at rest (CMEK), TLS 1.3 in transit; read + write audit logged; **zero L4 columns stored or returned** | RPO: `60 min`, RTO: `120 min` |
| **Engineering L3 Compute/Power/Thermal Scenarios** | `L3_INTERNAL_ENGINEERING` | `STANDARD_90D` | `MULTI_TENANT_ROW_ISOLATED` | **Required (`IN` region pinned)** — sovereign infrastructure designs | `ENGINEER_L3`, `FOUNDER_L4` | AES-256 at rest, TLS 1.3 in transit; read + write audit logged | RPO: `60 min`, RTO: `120 min` |
| **Founder L4 Commercial, Margin, CAPEX/IRR/DSCR Scenarios** | `L4_CONFIDENTIAL_FOUNDER` | `AUDIT_7Y_INDIA_COMPLIANCE` (Indian Companies Act / Income Tax 8-FY record alignment, min 7 years) | `MULTI_TENANT_ROW_ISOLATED` (Founder-only tenant or strictly scoped L4 column/table separation) | **Mandatory (`IN` region pinned)** — sovereign financial records; zero offshore replication | **`FOUNDER_L4` ONLY** (`401`/`403` + `DENY` audit for all lower tiers) | AES-256 CMEK + application-level envelope encryption option; TLS 1.3 + mTLS; `Cache-Control: no-store`; mandatory read + write audit | RPO: `15 min` (WAL/PITR), RTO: `60 min` |
| **Security & Persistence Audit Events (`audit_events`)** | `L4_CONFIDENTIAL_FOUNDER` | `AUDIT_7Y_INDIA_COMPLIANCE` (append-only WORM) | `MULTI_TENANT_ROW_ISOLATED` | **Mandatory (`IN` region pinned)** — CERT-In / DPDP incident traceability | **`FOUNDER_L4`** (read-only); system service writer (INSERT-only; UPDATE/DELETE blocked by trigger & DB role) | Immutable append-only triggers + WORM SIEM sink; zero secrets or request bodies logged | RPO: `15 min`, RTO: `60 min` |

### Indian DPDP Act (2023) Readiness Controls (Pre-Customer-Data Gate)
1. **Data Minimization:** Store only business-entity tenant IDs and scenario parameters; avoid personal PII (phone numbers, personal Aadhaar/PAN, residential addresses) in scenario tables.
2. **India Region Pinning:** Production Phase 2 database and automated backups MUST reside exclusively inside Indian sovereign cloud regions (e.g., Mumbai `ap-south-1` / `asia-south1`, Hyderabad `ap-south-2` DR) with cross-border replication disabled.
3. **Right to Correction & Erasure vs. Audit Immutability:** Customer contact metadata (if collected in a future CRM/tenant table) is isolated from immutable `scenario_versions` and `audit_events` so personal data can be pseudonymized/erased under DPDP without breaking cryptographic SHA-256 provenance chains or statutory financial records.

---

## 4. Equivalent-Criteria Database Evaluation Matrix (Issue #14 Task 3)

> **COST & FREE-TIER VERIFICATION NOTICE:** All indicative pricing and free-tier quotas listed below are **E1/unverified planning estimates** and are subject to vendor changes. **LIVE VENDOR PRICING, FREE-TIER CAPS, EGRESS FEES, AND INDIA-REGION AVAILABILITY MUST BE INDEPENDENTLY VERIFIED BEFORE PROVISIONING ANY CLOUD RESOURCE.**

| Evaluation Criterion | **No-Database Browser Prototype (`localStorage`)** | **Local SQLite / JSON (`LocalScenarioRepository`)** | **Cloudflare D1 (SQLite at Edge)** | **PostgreSQL (Managed or Self-Hosted, India Region)** |
| :--- | :--- | :--- | :--- | :--- |
| **Cost & Free-Tier Limits** *(Verify live pricing before provisioning)* | **\$0 / month** (client browser storage). Limited to ~5–10 MB per origin; zero infrastructure cost. | **\$0 / month** (Python stdlib `sqlite3`, local encrypted disk). Zero cloud spend. | Free tier historically ~5 GB storage & daily read/write row quotas; paid Workers plan + per-row read/write & storage billing. *Verify current Cloudflare D1 limits & overage pricing before provisioning.* | Managed (RDS/Cloud SQL/Neon/Supabase India): ~\$15–\$50+/mo small private instance (free tiers often lack private VPC/India pinning or pause on idle). Self-hosted PG on private India VM: included in app host cost (~\$10–\$30/mo). *Verify live quotes before provisioning.* |
| **Security & Encryption** | Weak for L4: readable by browser extensions/XSS; zero server RBAC or cross-device audit trail. Suitable for E0 demos only. | Good for single-founder encrypted laptop (FileVault/LUKS + OS file perms `0600`). No network exposure; not multi-user. | Managed TLS/at-rest encryption, **but NO private VPC peering to Python backend**, NO PostgreSQL-style Row-Level Security (RLS), and relies on Cloudflare API tokens over public HTTPS. | **Strongest:** Private VPC-only ingress (no public IP), TLS 1.3 + mTLS, KMS CMEK at rest, **database-enforced Row-Level Security (RLS)** on `tenant_id` + `disclosure_tier`, granular `INSERT`-only DB roles for audit tables. |
| **Backup & PITR** | None (lost if browser cache cleared; manual JSON export only). | Manual file snapshots / encrypted local backup (`sqlite3 .backup`). No automated cloud PITR. | Time Travel PITR (historically up to 30 days on paid plans; verify current retention). No customer-controlled India-only encrypted snapshot vault. | **Industry standard:** Continuous WAL archiving with 15-min or sub-minute PITR, automated daily snapshots pinned to India DR region, standard `pg_dump` / `pg_basebackup`. |
| **Portability & Lock-in** | High portability via JSON export, zero SQL querying. | **Very high:** Single standard `.sqlite3` file + ANSI SQL DDL + JSON/CSV exports. | Medium-Low: SQLite SQL syntax is portable, **but runtime access (Workers D1 binding / Cloudflare HTTP API) and Time Travel are Cloudflare-proprietary.** | **Highest for production:** Open-source ANSI SQL + `JSONB`; portable across AWS Mumbai, GCP Mumbai, Azure Central India, Indian sovereign clouds, or TSCL's own bare-metal/colocation infrastructure. |
| **Transactional Integrity & Concurrency** | None (non-atomic key-value overwrites; multi-tab race conditions). | Full ACID (`WAL` mode), FK, `CHECK`, immutability triggers. Single-writer lock limits multi-worker concurrency. | Single-primary SQLite serialized writes. **Critical Python limitation:** D1 REST HTTP API executes single/batched statements without stateful interactive multi-step SQL transactions. | **Gold standard:** MVCC concurrent readers/writers, strict ACID, composite FKs, `CHECK` constraints, immutability triggers, advisory locks, and full interactive transactions. |
| **Python / FastAPI Interoperability** | N/A (browser-only JS). | **Native:** Built into Python 3.12 stdlib `sqlite3` (zero extra deps) and supported by SQLAlchemy/Alembic. | **Poor:** Designed natively for JS/TS Cloudflare Workers bindings. Python FastAPI has no native D1 DBAPI/SQLAlchemy/asyncpg driver; must wrap Cloudflare HTTP API with manual serialization and higher latency. | **First-class:** Native `psycopg` (v3) / `asyncpg` + SQLAlchemy 2.0 + Alembic migrations + connection pooling (`pgbouncer`). Zero friction with `tscl_engine` FastAPI. |
| **Data Volume & Querying** | < 5 MB; no server-side search, indexing, or cross-scenario analytics. | Up to tens of GBs comfortably for single-node dev; great for < 100k scenarios. | Per-database size cap (historically 10 GB per DB on paid tier; verify current limits). No native `JSONB` GIN indexing. | Scales seamlessly from MBs to TBs; native `JSONB` GIN indexes for searching scenario parameters, evidence grades, and audit logs. |
| **Compliance & Indian Residency** | Client-device only; no centralized DPDP audit or 7-year statutory retention. | Local founder machine only; insufficient for multi-tenant enterprise SLAs or 7-year WORM compliance. | **Gap:** Cloudflare D1 location hints are best-effort jurisdiction/region placement rather than contractual sovereign VPC pinning inside Mumbai/Hyderabad with private network isolation. | **Full compliance:** Contractual India region pinning (`ap-south-1` / `ap-south-2` / `asia-south1`), VPC isolation, WORM audit export, and enterprise DPDP/ISO-27001/SOC-2 posture. |

### 4.1 Why Cloudflare D1 Is NOT Automatically Selected Despite `public-web/` Using Cloudflare Pages

1. **Architectural Separation (WS-04 Mandate):** `public-web/` is a static `L1_PUBLIC` site hosted on Cloudflare Pages. Per WS-04 (`TSCL-DEV-005_WS04`), the private `tscl_engine` FastAPI L4 backend and Founder Control Centre MUST **never** be hosted on Cloudflare Pages or any public static CDN origin. Therefore, frontend hosting choice does not dictate backend database choice.
2. **Python/FastAPI Impedance Mismatch:** D1 is built for JavaScript/TypeScript Workers with in-process V8 bindings. Accessing D1 from a Python 3.12 FastAPI service forces traffic over Cloudflare's public HTTP REST API, losing native DBAPI pooling, SQLAlchemy/Alembic ergonomics, and stateful interactive transactions.
3. **Security & Sovereignty Gaps for L4 Data:** D1 lacks PostgreSQL Row-Level Security (RLS), private VPC peering to TSCL's backend, and strict sovereign Indian cloud region pinning with customer-managed KMS encryption keys required for `L4_CONFIDENTIAL_FOUNDER` financial models and DPDP-governed customer data.

---

## 5. Schema, Migrations & Versioned REST API Contract Design (Issue #14 Task 4)

### 5.1 Relational Schema & Forward-Only Migrations (`src/tscl_engine/persistence/schema.py`)

Implemented and tested in `MIGRATIONS`:

- **Migration `v1` (`001_initial_persistence_schema`):**
  - `schema_migrations (version PK, name, checksum_sha256, applied_at_utc)` — tracks applied migrations and rejects checksum drift.
  - `tenants (tenant_id PK, display_name, isolation_mode CHECK, data_residency_region DEFAULT 'IN', created_at_utc)` — explicit tenant isolation root.
  - `scenarios (scenario_id PK, tenant_id FK -> tenants, scenario_name, workflow_type, disclosure_tier CHECK IN L1..L4, retention_class CHECK, tags_json, created_by, created_at_utc, updated_at_utc, UNIQUE(tenant_id, scenario_id))`.
  - `scenario_versions (version_id PK, scenario_id, tenant_id, version_number >= 1, disclosure_tier CHECK IN L1..L4, engine_version, module, calculated_at_utc, input_sha256 CHAR(64), lowest_evidence_grade CHECK IN E0..E5, source_ids_json, governance_json, input_payload_json, l2_result_json, l4_result_json, notes, created_by, created_at_utc)` with:
    - Composite `FOREIGN KEY (tenant_id, scenario_id) REFERENCES scenarios(tenant_id, scenario_id) ON DELETE RESTRICT` (guarantees a version can never attach across tenants).
    - `UNIQUE (tenant_id, scenario_id, version_number)` (enforces deterministic monotonic version history).
    - `CHECK (l4_result_json IS NULL OR disclosure_tier = 'L4_CONFIDENTIAL_FOUNDER')` (database-enforced ban on storing L4 payloads in non-L4 records).
    - `BEFORE UPDATE` and `BEFORE DELETE` immutability triggers (`trg_scenario_versions_no_update`, `trg_scenario_versions_no_delete`).
  - `audit_events (event_id PK, occurred_at_utc, tenant_id, actor_id, caller_max_tier, action, resource_type, resource_id, decision CHECK IN ('ALLOW','DENY'), reason)` with append-only `BEFORE UPDATE` / `BEFORE DELETE` triggers.
- **Migration `v2` (`002_indexes_and_soft_archive`):**
  - Adds `archived_at_utc TEXT` and `archive_reason TEXT` to `scenarios` (soft-archive preserves immutable version history & auditability).
  - Creates tenant-scoped indexes: `idx_scenarios_tenant_archived`, `idx_scenario_versions_tenant_scenario`, `idx_scenario_versions_input_hash`, `idx_audit_events_tenant_time`, `idx_audit_events_decision`.

### 5.2 Phase 2 PostgreSQL RLS Defense-in-Depth Sketch (Not Provisioned)

When promoted to Phase 2 PostgreSQL, the exact same schema maps 1:1 (`TEXT` JSON columns become `JSONB`, `TEXT` timestamps become `TIMESTAMPTZ`) plus database-enforced RLS:

```sql
-- DESIGN ONLY (Phase 2 PostgreSQL Target — NOT executed in WS-06)
ALTER TABLE scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE scenario_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_and_tier_isolation ON scenarios
  USING (
    tenant_id = current_setting('app.tenant_id', true)
    AND disclosure_tier_rank(disclosure_tier) <= current_setting('app.caller_max_tier_rank', true)::int
  );
```

### 5.3 Future Versioned REST API Contract (`/api/v1/scenarios` — DESIGN ONLY)

> These endpoints are **design contracts only** and are NOT wired into `src/tscl_engine/api/app.py` during WS-06 (preserving WS-04 ownership boundaries). Every route requires server-verified identity (`WS-04` principal + server-resolved `tenant_id`; client-supplied `X-Tenant-Id` or `X-Disclosure-Tier` headers are ignored).

| Method & Path | Minimum Role (`WS-04`) | Disclosure Tier Semantics | Request / Response Summary | Security Headers & Error Codes |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/v1/scenarios` | `CUSTOMER_L2` (L2 only), `ENGINEER_L3` (<=L3), `FOUNDER_L4` (<=L4) | Fails closed if requested `disclosure_tier > principal.max_disclosure_tier` or `L5_PROHIBITED`. | Creates `ScenarioEntityRecord` under server-verified `tenant_id`. Returns `201 Created`. | `Cache-Control: no-store`, `X-Disclosure-Tier`; `401`, `403`, `422` (sanitized on L2). |
| `GET /api/v1/scenarios` | `CUSTOMER_L2`+ | Automatically filtered to `tenant_id = principal.tenant_id` AND `disclosure_tier <= principal.max_disclosure_tier`. | Lists `ScenarioEntityRecord[]` (`?include_archived=false`, pagination cursor). | `Cache-Control: no-store`, `X-Disclosure-Tier`; `401`. |
| `GET /api/v1/scenarios/{scenario_id}` | `CUSTOMER_L2`+ | Denies cross-tenant (`404`/`403` + `DENY` audit) and denies `record_tier > principal.max_disclosure_tier` (`403` + `DENY` audit). | Returns `ScenarioDetail` (`scenario` + provenance-verified `versions`). Never returns `l4_result_payload` to `< L4`. | `Cache-Control: no-store`, `X-Disclosure-Tier`; `401`, `403`, `404`. |
| `POST /api/v1/scenarios/{scenario_id}/versions` | `CUSTOMER_L2`+ | Version `disclosure_tier` must satisfy `<= scenario.disclosure_tier` and `<= principal.max_disclosure_tier`. | Appends immutable `ScenarioVersionRecord` computed directly from `tscl_engine` output with `input_sha256` & `governance`. Returns `201 Created`. | `Cache-Control: no-store`; `401`, `403`, `409`, `422`. |
| `POST /api/v1/scenarios/{scenario_id}/compare` | `CUSTOMER_L2`+ | Compares `base_version` vs `target_version`; `l4_result_diffs` populated **exclusively** for `FOUNDER_L4`. | Returns `ScenarioVersionDiff` (`engine_version_changed`, `input_hash_changed`, `input_diffs`, `l2_result_diffs`, `l4_result_diffs`). | `Cache-Control: no-store`; `401`, `403`, `404`. |
| `GET /api/v1/scenarios/{scenario_id}/export` | `CUSTOMER_L2`+ | Query `?format=json\|csv&export_tier=L2_CUSTOMER_AUTHORIZED\|L4_CONFIDENTIAL_FOUNDER`. Rejects `export_tier > principal.max_disclosure_tier` (`403`). | Streams canonical JSON or RFC-4180 CSV; strips `l4_result_payload` / `l4_result_json` whenever `export_tier != L4_CONFIDENTIAL_FOUNDER`. | `Cache-Control: no-store`, `Content-Disposition: attachment`; `401`, `403`, `404`. |
| `POST /api/v1/scenarios/{scenario_id}/archive` | `ENGINEER_L3` / `FOUNDER_L4` (or tenant owner for L2) | Soft-archives scenario with mandatory `reason`; immutable versions remain auditable. | Returns updated `ScenarioEntityRecord` with `archived_at_utc`. | `Cache-Control: no-store`; `401`, `403`, `404`. |

---

## 6. Zero-Downtime Phased Migration Path (Issue #14 Task 5)

| Phase | Storage Engine | Permitted Data Scope | Cutover & Verification Procedure | L4 Confidentiality Safeguards |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0 -> Phase 1** *(Browser `localStorage` -> Local SQLite)* | `NO_DATABASE_BROWSER_ONLY` -> `LOCAL_SQLITE_JSON` | Synthetic `E0` fixtures + single-founder local engineering studies (`127.0.0.1` only). | 1. Export saved scenarios from Decision Lab UI as canonical JSON.<br>2. Initialize local SQLite DB via `LocalScenarioRepository(local_path).apply_migrations()`.<br>3. Import JSON bundles via deterministic validator that re-computes `input_sha256` via `tscl_engine` and tags `lowest_evidence_grade`.<br>4. Verify 100% hash parity before clearing browser `localStorage`. | Local DB stored outside Git repo on encrypted disk (`chmod 600`); `LocalScenarioRepository` hard-rejects remote URIs; zero credentials persisted in SQLite. |
| **Phase 1 -> Phase 2** *(Local SQLite -> Private VPC PostgreSQL India)* | `LOCAL_SQLITE_JSON` -> `MANAGED_POSTGRESQL` (India Region) | Authenticated multi-tenant L2 customer pilots & Founder L4 production dossiers (**GATED**). | 1. Satisfy all Pre-Provisioning Gate items (Section 8).<br>2. Provision private VPC PostgreSQL (Mumbai/Hyderabad) with KMS CMEK, TLS 1.3, RLS policies, and Alembic migrations matching `v1`/`v2`.<br>3. Run automated offline export from Phase 1 SQLite -> encrypted staging bundle -> PostgreSQL loader inside private VPC.<br>4. Verify row counts, `input_sha256` digests, `governance_json` validity, and run automated cross-tenant & L2->L4 denial smoke tests.<br>5. Enable FastAPI read/write repository binding behind WS-04 OIDC+MFA Zero-Trust gateway (zero downtime via read-only freeze during final delta sync of <1 minute). | L4 rows never touch public internet, Cloudflare Pages, or browser storage; L2 export path structurally omits L4 columns; WORM audit sink activated prior to first production write. |

---

## 7. Threat Model (STRIDE), Backup/Recovery Review & Local Prototype Verification (Issue #14 Tasks 6 & 7)

### 7.1 Persistence STRIDE Threat Model

| STRIDE Threat | Attack / Failure Scenario | Enforced Control (WS-06 Prototype) | Phase 2 Production Control |
| :--- | :--- | :--- | :--- |
| **Spoofing (S)** | Caller spoofs `tenant_id` or `caller_max_tier` to read another tenant's or Founder's scenarios. | Repository requires explicit server-resolved `tenant_id` and `caller_max_tier`; never parses client HTTP headers. | FastAPI resolves `tenant_id` and `role` strictly from signed OIDC JWT / WS-04 auth principal; bound into PG RLS session variables. |
| **Tampering (T)** | Attacker or rogue script edits historical `scenario_versions` inputs, evidence grades (`E0 -> E5`), or deletes `audit_events`. | SQLite `BEFORE UPDATE` / `BEFORE DELETE` triggers abort all mutations; read path recomputes `compute_canonical_hash(input_payload)` and rejects any `input_sha256` mismatch (`ValueError`); migration checksum drift raises `RuntimeError`. | PostgreSQL `INSERT`-only DB role grants on `scenario_versions` & `audit_events` + immutability triggers + external WORM SIEM replication. |
| **Repudiation (R)** | Unauthorized read/write attempts or L4 exports occur without forensic proof. | Every `ALLOW` and `DENY` decision writes an append-only `audit_events` record (timestamp, `tenant_id`, `actor_id`, `caller_max_tier`, `action`, `resource_id`, `decision`, `reason`) with zero secret/payload leakage. | Immutable 7-year India-region WORM audit bucket + real-time alerting on repeated `DENY` bursts. |
| **Information Disclosure (I)** | (1) `L2` caller reads `L4` scenario; (2) `L2` JSON/CSV export accidentally includes `l4_result_payload`; (3) Cross-tenant listing leaks Tenant A rows to Tenant B; (4) `L5_PROHIBITED` stored. | (1) `is_disclosure_tier_allowed()` raises `PermissionError` + logs `DENY`; (2) `export_scenario_json` & `export_scenarios_csv` strip `l4_result_payload`/`l4_result_json` for all `< L4` exports; (3) `WHERE tenant_id = ?` + cross-tenant `PermissionError`; (4) `L5_PROHIBITED` blocked in Pydantic & SQL `CHECK`. | PostgreSQL RLS enforces `tenant_id` & `disclosure_tier` even if application SQL has a bug; separate KMS CMEK encryption + `Cache-Control: no-store`. |
| **Denial of Service (D)** | Runaway scenario payload size or unindexed queries exhaust disk/CPU. | WS-04 enforces `512 KB` request limit & `120 req/min` rate limit; WS-06 v2 adds composite tenant/archive/hash/audit indexes. | PostgreSQL connection pooling (`pgbouncer`), per-tenant storage/version quotas, statement timeouts, and storage alerts. |
| **Elevation of Privilege (E)** | `L2` user appends an `L4` version to an `L2` scenario or requests `export_tier=L4` on an `L2` scenario; or local prototype pointed at a live remote DB URI. | Version tier cannot exceed parent scenario tier or `caller_max_tier`; `export_tier > caller_max_tier` raises `PermissionError` + `DENY`; `_validate_local_db_path()` rejects all remote/network URIs. | Least-privilege separate DB roles (`app_writer`, `migrator`, `readonly_audit`) with quarterly access review. |

### 7.2 Backup, Recovery & Drill Obligations (Phase 2 Target)

- **L4 & Audit Tier (`RPO <= 15 min`, `RTO <= 60 min`):** Continuous WAL archiving for Point-in-Time Recovery (PITR) + automated encrypted daily snapshots replicated strictly within India (e.g., Mumbai primary -> Hyderabad DR).
- **L2 / L3 Tier (`RPO <= 60 min`, `RTO <= 120 min`):** Hourly WAL archival + encrypted daily snapshots in India.
- **Quarterly Restore Drill:** Restore latest encrypted snapshot into an isolated staging VPC, run checksum verification (`input_sha256` & `schema_migrations`), verify RLS policies and `DENY` audit logging, and record drill sign-off.
- **Key Rotation:** Annual KMS CMEK rotation + immediate rotation on suspected compromise; backups encrypted with KMS keys that never leave India region.

### 7.3 Local Prototype Verification Summary (`tests/test_persistence_schema.py`)

All persistence invariants are verified deterministically against local in-memory and temporary-file SQLite databases (zero network calls, zero cloud resources):
- Forward-only `v1 -> v2` migration upgrade, schema/index verification, idempotency, and migration checksum drift detection.
- Strict rejection of 12 remote/non-local database URI patterns (`postgresql://`, `d1://`, `libsql://`, `https://`, `file:...`, etc.).
- Strict cross-tenant isolation (`tenant-alpha` vs `tenant-beta`) across reads, writes, lists, archives, and exports with `DENY` audit records.
- Full `L1 -> L2 -> L3 -> L4` disclosure-tier enforcement, `L5_PROHIBITED` rejection, and SQLite `CHECK` constraint blocking L4 payloads on non-L4 rows.
- Database-trigger immutability on `scenario_versions` and `audit_events` plus read-time SHA-256 tamper detection.
- Round-trip JSON & CSV exports verifying L2 exports completely strip `l4_result_payload` and `l4_result_json`.

```text
Command: /tmp/venv-ws06/bin/pytest -ra -v
Environment: Python 3.12.16, pytest-9.2.0, Pydantic v2, isolated venv /tmp/venv-ws06
Verified module path: /home/antigravity/worktrees/ws06-persistence/src/tscl_engine/__init__.py (v0.2.0)

Result:
  tests/test_persistence_schema.py ->  26 passed (0 failed, 0 skipped)
  Full repository test suite       -> 210 passed (184 existing + 26 new WS-06 tests)
```

---

## 8. Explicit Pre-Provisioning Decision Gate Checklist (BLOCKERS)

No cloud database, paid storage service, or customer-data persistence may be provisioned until **ALL** of the following gates are explicitly satisfied and recorded in `docs/governance/DECISION_LOG.md`:

- [ ] **GATE-01 (WS-04 Production Security Dependency):** Private Zero-Trust access gateway (OIDC + hardware MFA + private VPC/tunnel), secret vault runtime injection, and immutable WORM audit log sink are deployed and independently reviewed (Issue `#12`).
- [ ] **GATE-02 (WS-02 Evidence & Calculation Promotion):** Production customer-facing calculations promoted from synthetic `E0` fixtures to verified `>= E3` benchmarks/quotations where applicable.
- [ ] **GATE-03 (Live Cost & Free-Tier Verification):** Live vendor quotes, India-region pricing, backup storage fees, and SLA terms verified for Managed vs Self-Hosted India-region PostgreSQL (zero surprise spend).
- [ ] **GATE-04 (DPDP Act 2023 & Indian Residency Sign-Off):** Written privacy notice, data retention schedule, erasure runbook (pseudonymization of tenant PII without breaking financial audit trails), and contractual India-only residency confirmation approved.
- [ ] **GATE-05 (Independent Security & Engineering Review):** Formal review of WS-06 schema, RLS design, migration scripts, and STRIDE threat model completed.
- [ ] **GATE-06 (Explicit Founder Written Approval):** Founder sign-off authorizing database provisioning, operating budget, and transition from `DESIGN ONLY` to Phase 2 implementation.
