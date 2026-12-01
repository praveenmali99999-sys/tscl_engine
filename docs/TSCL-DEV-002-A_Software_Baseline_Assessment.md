# TSCL-DEV-002-A — Software Baseline Assessment

**Document ID:** `TSCL-DEV-002-A`  
**Revision:** `Rev 00`  
**Date:** 30 November 2026  
**Prepared by:** Antigravity Engineering Execution Environment  
**Controlling Mandate:** `TSCL-DEV-002` — Parallel Software Development & GitHub Execution Mandate  
**Review Authority:** ChatGPT (Independent Assurance Reviewer) | Founder (Final Approval)

---

## 1. Executive Summary

Prior to writing or modifying source code, a full read-only inspection was conducted across:
1. The local Google Antigravity Linux VM workspace (`/home/antigravity`)
2. The connected GitHub account (`praveenmali99999-sys`)
3. The connected Google Drive repository (`Thar Sovereign Compute Labs`, including active folders, historical research folders, recent files, content-indexed search, and trashed items)

**Key Finding:** Neither `TSCL-DEV-001` (Rev 00 Python source-code draft) nor `TSCL-TST-001` (39-case validation specification) nor any executable `.py` files were present in the local workspace, GitHub account, or connected Google Drive. All existing engineering and commercial artifacts in Google Drive are documentation/spreadsheet baselines (e.g., `TSCL-DPR-20261127`, `TSCL-CHE-001 Rev 03`, `TSCL-CUE-001 Rev 04`, `TSCL-TCFS-001 Rev 10`).

Accordingly, `TSCL-DEV-001` recovery and direct execution of the original `TSCL-TST-001` 39-case specification are explicitly logged as **BLOCKED — SOURCE DOCUMENT NOT SUPPLIED IN ENVIRONMENT**, while clean-room implementation of `tscl_engine` proceeds strictly against the documented engineering and commercial baselines in Google Drive and the explicit requirements of `TSCL-DEV-002`.

---

## 2. Local Workspace & Runtime Verification

| Check | Command / Path | Observed Result |
| :--- | :--- | :--- |
| Workspace Root | `ls -la /home/antigravity` | Clean Linux home directory; zero pre-existing Python source or Git repositories. |
| Python Runtime | `python3 --version` | `Python 3.12.16` (meets `Python 3.12+` requirement). |
| Pydantic | `import pydantic` | `2.14.3` (meets `Pydantic v2` requirement). |
| FastAPI / Uvicorn | `import fastapi, uvicorn` | `fastapi 0.163.2`, `uvicorn 0.54.0`. |
| Pytest / HTTPX | `pip install pytest httpx setuptools wheel` | Installed into active environment: `pytest 9.2.0`, `httpx 0.29.0`, `setuptools 84.2.1`. |
| Node.js Toolchain | `which node npm pnpm` | Node.js 22 toolchain available for Workstream D (`frontend/`). |

---

## 3. GitHub Account & Repository Verification

| Check | Command | Observed Result |
| :--- | :--- | :--- |
| Authentication | `gh auth status` | Authenticated as `praveenmali99999-sys` over HTTPS. |
| Existing Repositories | `gh repo list --limit 50` | `[]` — zero repositories visible prior to Task 2 (`public_repos: 0`). |
| Target Repository (`tscl_engine`) | Created under Task 2 | Created as **PRIVATE**: `https://github.com/praveenmali99999-sys/tscl_engine` |

---

## 4. Google Drive Search & Source vs. Executable Distinction

Exhaustive queries were executed via `gdrive readonly search` (name, full-text content, and `--include-trashed`):
- `TSCL-DEV` / `DEV-001` → **0 matches**
- `TSCL-TST` / `TST-001` → **0 matches**
- `tscl_engine` → **0 matches**
- `.py` → **0 matches**
- `pydantic` → **0 matches**
- `03_Cloud_Software_&_Orchestration`, `06_Gemini_Historical_Research`, `07_ChatGPT_Historical_Research` → **empty folders**

### Authoritative Documentation Baselines Located (Non-Executable)

| Document ID | Drive File ID | Format | Relevance to `tscl_engine` |
| :--- | :--- | :--- | :--- |
| `TSCL-DPR-20261127` (Rev 00) | `1p7spGmDqMKvbPzmd2ZSNf0VRXbKXGV0lcz_NVc7UCjY` | Google Doc | Controlling execution directive: M01 Voice AI critical path, `price = cost/(1-margin)`, `savings = (baseline-price)/baseline`, L1–L5 disclosure, DEL-01..07, ENG-01..12, CAL-01..60. |
| `TSCL-CHE-001` (Rev 03 Report) | `1zrJ-JyuX7EJkx9P3Ro7eS-dPK3VBW0aWSUieUoXhFI0` | Google Doc | Disaggregated GPU specs, explicit "No MIG" vs MIG-capable validation (fixing L40S/L4 MIG error), WC-01..WC-08 concurrency sizing, thermal derating physics, E0–E5 evidence grading. |
| `TSCL-CHE-001` (Rev 03 Workbook) | `1TBIwUwIXPj0trp3Bb3IiDG9xgwDWNq4RM3r2xNq2v20` | Google Sheet | Structured hardware and workload database. |
| `TSCL-CUE-001` (Rev 04) | `1qBfTJ_oC48nHVXUAHzmCIH-_di3fiEXX` | `.xlsx` | Commercial unit economics workbook. |
| `TSCL-GEM-MCIE-001` (Rev 03) | `1EFpzt6kf0I0HhMpcOmh0YAYS18u_rScM6ikaQ3WxGQE` | Google Sheet | Master business input inventory & gap assessment. |
| `TSCL-TCFS-001` (Rev 10) | `1Iz93H4hCNLy6HAtNFqElqIvT1yAdmlFN` | `.docx` | Integrated Technical, Commercial & Financial Feasibility Study (Voice AI Programme 01). |

---

## 5. Open Blockers Recorded at Baseline

| Blocker ID | Missing Artifact | Impact | Mitigation / Action Required |
| :--- | :--- | :--- | :--- |
| **BLK-001** | `TSCL-DEV-001 Rev 00` source-code draft | Cannot diff against or recover verbatim prior Python draft. | Implemented clean-room modular `tscl_engine` per `TSCL-DEV-002` + `TSCL-DPR-20261127` + `TSCL-CHE-001 Rev 03`. Upload `TSCL-DEV-001` to Drive or PR to reconcile any legacy signatures. |
| **BLK-002** | `TSCL-TST-001` 39-case validation report | Exact original 39 test vectors cannot be executed verbatim. | Original 39 IDs are marked `BLOCKED (NOT SUPPLIED)` in `TSCL-DEV-002-C`, and an independent **45-case executable validation suite** (`IND-01` through `IND-45`) has been implemented and executed against real engine code covering every required domain and boundary condition. |
