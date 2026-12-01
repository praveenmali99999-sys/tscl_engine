# TSCL-BIZ-001 — Integrated Commercial Validation & First Customer Programme (Code & Architecture Index)

**Company:** Thar Sovereign Compute Labs Pvt. Ltd. (Proposed; Brand: **TharScale**)  
**Programme ID:** `TSCL-BIZ-001`  
**Confidentiality Boundary:** This GitHub branch stores **code, unit tests, and technical CRM architecture only**. All `L4_CONFIDENTIAL_FOUNDER` business registers (pricing hypotheses, prospect register, interview toolkit, risk/decision memos) reside exclusively in the company's private Google Drive folder to preserve L1–L4 confidentiality and avoid duplicate registers.

---

## Single Source of Truth Locations

### 1. Company Google Drive (Business Records — `L4_CONFIDENTIAL_FOUNDER`)
- **Folder:** `02_Market_&_Commercial_Development / TSCL-BIZ-001 — Commercial Validation & First Customer Programme` (`ID: 1K2vJ4UuzSROaNE18-Nll4XeoPQ8DoFCK`)
  - URL: https://drive.google.com/drive/folders/1K2vJ4UuzSROaNE18-Nll4XeoPQ8DoFCK
- **Integrated Master Workbook (8 Formula-Driven Tabs, Zero Errors Verified):**
  - `TSCL-BIZ-001 — Master Commercial Validation & Decision Workbook` (`ID: 1eDceM8EY0RGGATtQCIYgfILYwbRtezvtv4H3peTHgaw`)
  - URL: https://docs.google.com/spreadsheets/d/1eDceM8EY0RGGATtQCIYgfILYwbRtezvtv4H3peTHgaw/edit
- **All 10 Structured Deliverables Uploaded:**
  1. `01_Executive_Commercial_Validation_Report.md`
  2. `02_Customer_Segmentation_and_Market_Assessment.md`
  3. `03_Competitor_Intelligence_Register.md`
  4. `04_Compute_Audit_Service_Catalogue.md`
  5. `05_Pricing_and_Unit_Economics_Model.md`
  6. `06_Verified_Prospect_Register.md`
  7. `07_Customer_Interview_and_Outreach_Toolkit.md`
  8. `08_CRM_Architecture_and_Implementation_Plan.md`
  9. `09_Evidence_Assumptions_and_Risk_Register.md`
  10. `10_Provisional_Founder_Decision_Memo.md`

### 2. GitHub Repository (Deterministic Financial Code & CRM Architecture — Branch `feature/biz-001-commercial-validation`)
- `scripts/commercial/biz001_unit_economics.py` — Deterministic `Decimal` (`ROUND_HALF_UP`) unit-economics & 3-scenario financial engine reconciled bit-for-bit against Workbook Tab `03_Pricing_Unit_Economics`.
- `tests/test_biz001_unit_economics.py` — Automated `pytest` verification suite asserting exact tax (18% GST / 10% TDS u/s 194J), margin, break-even, and scenario monotonicity invariants.
- `docs/commercial/TSCL-BIZ-001_CRM_Architecture_and_Implementation_Plan.md` — Phased ₹0-cost Cloudflare Pages + Turnstile + stateless Worker + Google Sheets → India-pinned PostgreSQL (`WS-06`) CRM architecture & DPDP Rules 2025 compliance plan.

---

## Governance Compliance
- Zero external emails, outreach, or form submissions executed.
- Zero subscriptions purchased, zero paid cloud resources provisioned, zero production Cloudflare deployments modified.
- Zero merges into `main`, `develop`, or `feature/cloudflare-public-web`.
