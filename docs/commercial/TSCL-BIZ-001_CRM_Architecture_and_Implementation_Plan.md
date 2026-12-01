# TSCL-BIZ-001 — Deliverable 08: CRM Architecture & Implementation Plan

**Classification:** `L2_INTERNAL_ENGINEERING` (Safe for private GitHub repository & Google Drive)  
**Target Stack Inspected:**
- Live Public Website: `public-web/` on Cloudflare Pages (`tharscale-web-pages.pages.dev`, verified commit `888a81700cc8d3def7c1538ac2401cd8a6502ab9`)
- Private Compute Engine & Persistence Prototype: `src/tscl_engine/` (`develop` @ `98a6c14`, `docs/architecture/TSCL-DEV-005_WS06_Data_Persistence_Architecture.md`)
**GOVERNANCE NOTICE:** **PROPOSAL ONLY.** Do **not** deploy production Workers, enable paid plans, or alter live Cloudflare production configuration without explicit Founder approval.

---

## 1. Current Baseline Audit (Verified from Live Codebase)

1. **Current Public Website Intake (`public-web/src/app/audit/enquiry/page.tsx` & `publicAuditModel.ts`):**
   - Strictly static Next.js export (`output: "export"`).
   - Generates a browser-local Markdown/JSON `AuditEnquiryBrief` (`deliveryStatus: "NOT_SUBMITTED_BROWSER_LOCAL_ONLY"`) and provides copy/download + `mailto:contact@tharscl.in`.
   - Security headers (`public-web/public/_headers`): Strict CSP (`connect-src 'self'; form-action 'self'; frame-ancestors 'none'`) + `X-TSCL-Disclosure-Tier: L1_PUBLIC`.
2. **Strengths & Gaps:**
   - **Strengths:** ₹0 cost, zero attack surface, zero server-side PII retention, 100% honest UX.
   - **Gaps for Commercial Execution:** High user drop-off on desktop `mailto:` (many B2B users on webmail don't have OS mail handlers configured), zero automatic lead capture/timestamping, zero automated lead qualification scoring, and no unified engagement tracker linking leads → NDAs → `tscl_engine` audit runs → invoices.

---

## 2. Phased Zero-Cost / Minimum-Cost Architecture (Aligned with `WS-06` & DPDP Rules 2025)

**Core Architectural Principle:** Never run L3 customer data or L4 Founder financial models inside `public-web/` static assets, and never pay for bloated SaaS CRMs (HubSpot Pro / Salesforce) before closing ≥10 paid clients.

```mermaid
flowchart LR
    WEB["Public Website (/audit/enquiry/)\nCloudflare Pages (L1 Static)\n+ Cloudflare Turnstile (Free)"]
    WRK["Phase 2: Cloudflare Pages Function / Worker\n(Free: 100k req/day)\nValidate + Sanitize + DPDP Consent Stamp"]
    MAIL["Founder Inbox\n(contact@tharscl.in)\nImmediate Alert"]
    CRM["Phase 1/2 CRM Store\nGoogle Sheets Master Pipeline (Free)\n-> Phase 3: India-Pinned PostgreSQL (WS-06)"]
    ENG["Private tscl_engine Decision Lab\n(Local SQLite -> Private India FastAPI)\nL2/L3/L4 Audit Delivery"]

    WEB -- "Phase 1: mailto / brief JSON" --> MAIL
    WEB -- "Phase 2: HTTPS POST (same-origin /api/enquiry)" --> WRK
    WRK --> MAIL
    WRK -- "Appends L3 Lead Record (No raw PII/files)" --> CRM
    CRM -- "Qualified & NDA Signed" --> ENG
```

### Phase 1 — Immediate Zero-Cost Operations (`₹0/month`, 0–50 Leads — Ready Today!)
- **Intake:** Keep existing static `/audit/enquiry/` local brief builder + `mailto:contact@tharscl.in` (zero changes to live production!).
- **CRM & Engagement Tracker:** Tab `05_CRM_Pipeline_Template` inside the private Google Drive Master Workbook (`1eDceM8EY0RGGATtQCIYgfILYwbRtezvtv4H3peTHgaw`) — access strictly restricted to Founder Google account (2FA hardware/app enforced).
- **Audit Workspace Tracking:** Local encrypted SQLite (`src/tscl_engine/persistence/sqlite_prototype.py`) running on Founder's encrypted machine (`0600` perms) per `WS-06` Phase 1.
- **Cost:** **₹0 / month.**

### Phase 2 — Automated Secure Web Intake (`₹0/month` on Verified Free Tiers — Deploy ONLY After Gate 1 Confirms Demand!)
- **Bot & Abuse Protection:** **Cloudflare Turnstile Free** (verified Nov 2026: **unlimited requests**, up to 20 widgets per account, privacy-preserving non-visual challenge).
- **Serverless Intake Endpoint:** **Cloudflare Pages Function** (`public-web/functions/api/audit-enquiry.ts` — same-origin `/api/audit-enquiry`, preserving strict CSP `connect-src 'self'`!) running on **Cloudflare Workers Free** (verified Nov 2026: **100,000 requests/day**, `10 ms` CPU time — more than 1,000× required capacity!).
  - **Strict Validation & Hard Reject Rules:**
    1. Verify Turnstile token server-side (`siteverify`).
    2. Validate schema (organization, contact name, business email, workload domain, monthly volume, SLA, DPDP consent checkbox = `true`).
    3. **Reject attachments / raw logs / PII payloads** (hard payload limit `<= 8 KB`, strip HTML, block Aadhaar/PAN regex patterns!).
    4. Forward structured JSON payload via webhook/API to private Google Apps Script / Sheets CRM (`05_CRM_Pipeline_Template`) AND trigger notification email to `contact@tharscl.in` via Cloudflare Email Routing / transactional free tier (e.g., Resend Free 3,000 emails/mo).
    5. **Store ZERO data in Cloudflare KV/D1** — Worker acts strictly as a stateless, zero-persistence validator & forwarder so L3 lead data never sits on non-India edge storage!
- **Note on Next.js Static Export + Pages Functions:** Adding `public-web/functions/api/audit-enquiry.ts` works natively with Cloudflare Pages static `out/` deployments without switching Next.js to SSR, keeping all existing L1 static security guarantees intact! (CSP only needs `script-src` + `frame-src` allowlist for `https://challenges.cloudflare.com` when Turnstile is enabled.)
- **Cost:** **₹0 / month** (stays well inside Cloudflare Free + Google Workspace/Drive).

### Phase 3 — Scale-Up Integrated CRM + Audit Portal (`₹2,500–₹4,500/month` — Trigger ONLY After ≥10 Paid Audits / Base Run-Rate!)
- Migrate CRM + `tscl_engine` tenant & scenario tables into the **India-pinned PostgreSQL (`ap-south-1` Mumbai + `ap-south-2` Hyderabad DR)** schema already designed in `docs/architecture/TSCL-DEV-005_WS06_Data_Persistence_Architecture.md` with database-enforced Row-Level Security (RLS) on `tenant_id` and `disclosure_tier`.

---

## 3. Deterministic Lead Qualification Scoring Model (0–100 Points)

Implemented via deterministic formula in Tab `05_CRM_Pipeline_Template` (and Phase 2 Worker):

| Criterion | Max Pts | Scoring Rubric |
| :--- | :-: | :--- |
| **Workload Alignment** | 25 | Voice AI (`25`), BFSI RAG/Doc (`25`), Enterprise LLM/BPO (`20`), Vision/Custom (`10`) |
| **Estimated Monthly AI Spend** | 25 | >₹50L/mo (`25`), ₹15L–₹50L/mo (`20`), ₹5L–₹15L/mo (`12`), <₹5L/mo (`5`) |
| **Evidence Readiness** | 20 | `E3_INVOICE_UNDER_NDA` (`20`), `E1_PUBLIC_LIST` (`12`), `E0_ESTIMATE` (`5`) |
| **Data Residency / DPDP / RBI Trigger** | 15 | Mandatory India residency (`15`), Preferred (`10`), None (`5`) |
| **Decision Timeline & Sponsor** | 15 | CTO/CFO sponsor <60 days (`15`), 60–90 days (`10`), Exploratory (`5`) |

- **Routing Rules:** `>=75` = **P1 Hot (24h Founder response, propose T2/T3)**; `50–74` = **P2 Warm (48h response, propose T1 Diagnostic)**; `<50` = **P3 Nurture (send E0 sample report, no manual scoping call)**.

---

## 4. Audit Engagement Stages & Reporting Dashboard KPIs

**7 Controlled Pipeline Stages:** `01_New_Enquiry` → `02_Discovery_Booked` → `03_NDA_and_Inputs_Requested` → `04_Proposal_Sent` → `05_SOW_Signed_50pct_Advance` → `06_Audit_In_Delivery` → `07_Delivered_and_Retainer_Pitch` (+ `08_Closed_Lost`).

**Founder Weekly Reporting Dashboard (Built Directly in Google Sheets Tab `00` & `05` — ₹0):**
- Leads by Source & Segment, Qualification Score distribution, Stage-to-Stage Conversion %, Weighted Pipeline Value (INR), Realized Founder Sales & Delivery Hours vs Budget, Invoices Billed vs Collected (45-day AR aging & 10% TDS tracker), and Evidence Grade progression (`E0` → `E3`/`E4`).

---

## 5. DPDP Act 2023 & DPDP Rules 2025 Privacy & Retention Controls

With MeitY's DPDP Rules 2025 notified (14 Nov 2025; penalties up to ₹250Cr for safeguard failure), TSCL's CRM enforces five mandatory controls from Day 1:
1. **Explicit Unbundled Consent Notice:** Every intake form displays a clear purpose statement (*"Used solely to respond to your TharScale Compute Audit enquiry; never sold or shared with cloud vendors"*), timestamps consent (`consent_timestamp_utc`), and stores proof in the CRM.
2. **Strict Data Minimization:** Collect **business contact details only** (work email, role, company, aggregate workload metrics). Strictly prohibit personal Aadhaar/PAN, home addresses, phone recordings, or end-user PII.
3. **Retention & Automated Erasure Schedule:**
   - Unconverted / inactive prospect leads: **Purge after 24 months** (tracked via `Retention Expiry` column in Tab `05`).
   - Client NDA/invoice telemetry working files: **Purge 90 days post-engagement closure** (unless active T4 retainer), preserving only anonymized benchmark metadata if contractually approved.
   - Tax invoices, GST & TDS records: **Retain 7–8 years** per Indian Companies Act / Income Tax Act statutory requirements.
4. **Data Principal Rights SOP:** Published privacy contact (`privacy@tharscl.in` / `contact@tharscl.in`) with a 7-business-day SLA for access, correction, or erasure requests — isolated from immutable financial/tax logs.
5. **Zero Cross-Border Edge Storage:** Phase 2 Cloudflare Worker is strictly stateless (zero KV/D1 persistence); Phase 3 production DB pins strictly to Mumbai/Hyderabad (`ap-south-1`/`ap-south-2`).
