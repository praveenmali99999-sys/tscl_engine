# TSCL-DEV-005 — WS-01 Public Website Launch Acceptance & Cloudflare Release QA Findings Register

| Field | Value |
| :--- | :--- |
| **Document ID** | `TSCL-DEV-005` |
| **Workstream / Issue** | WS-01 (`[WS-01][P0]` — GitHub Issue #9) |
| **Target Live URL** | `https://tharscale-web-pages.pages.dev` |
| **Hosting Tier** | Cloudflare Pages Free (static export only; zero backend / zero paid add-ons) |
| **Baseline Deployed Branch / Commit** | `feature/cloudflare-public-web` @ `ca29b0e3abf08729aff4ad1bb930972789cbf255` |
| **QA & Fix Branch** | `fix/public-web-release-qa` |
| **Live Audit Timestamp (UTC)** | `2026-11-30T20:49:20Z` (HTTP/Headers) · `2026-11-30T20:51:04Z` (Chrome CDP & L4 Asset Scan) |
| **Disclosure Tier Audited** | `L1_PUBLIC` (strict exclusion of L4 Founder / commercial pricing modules) |
| **QA Verdict** | **CONDITIONAL PASS — 3 Medium public-web defects identified on live deployment and fixed in `fix/public-web-release-qa`; Cloudflare Pages redeploy + post-deploy smoke check required before final WS-01 closure** |

---

## 1. Executive Summary

An independent end-to-end launch acceptance QA audit was executed directly against the live Cloudflare Pages deployment (`https://tharscale-web-pages.pages.dev`) covering all nine public routes, canonical redirects, error handling, HTTP security headers, real headless Google Chrome rendering (Desktop `1440x900` and Mobile `390x844`), interactive engineering sandbox flows, static-only network boundaries, and live HTML/JS/CSS L4 confidentiality scanning.

### Key Outcomes
- **Live Routing & Redirects:** All 9 live public routes return HTTP `200`, all 8 non-trailing-slash paths return HTTP `308` permanent redirects to canonical trailing-slash URLs, and unknown routes return HTTP `404` with the static 404 page.
- **Interactive Functionality:** All 5 interactive workflows (Solutions → Compute Explorer handoff, Compute Explorer filtering/sizing, Decision Lab thermal/PUE calculation & `localStorage` persistence, India Compute Intelligence neutral multi-criteria ranking where Rajasthan ranks `#6`, and zero-tracking Contact scoping brief generation) plus the mobile navigation drawer passed on live.
- **L1/L4 Boundary & Static Integrity:** Zero L4 confidential strings or secrets were found across all **27 live fetched assets** (9 HTML, 17 JS, 1 CSS; **798,096 bytes** total) scanned against 11 forbidden patterns. Zero third-party or backend API requests were observed during browser execution.
- **Deployed Commit Cross-Check:** Shared Next.js 15.5.29 / React 19 chunk hashes served live (`chunks/255-0e5ac6cd71b0e266.js` and `chunks/4bd1b696-c023c6e3521b1417.js`) match the local build of commit `ca29b0e3abf08729aff4ad1bb930972789cbf255` byte-for-byte. Direct Cloudflare Pages dashboard build logs could not be retrieved because Cloudflare API credentials (`CLOUDFLARE_API_TOKEN`) are not provisioned in the QA environment (logged as external blocker `F-05`).
- **Real Defects Discovered & Remediated on `fix/public-web-release-qa`:**
  1. **`F-01` (Medium):** Missing `/favicon.ico` and SVG app icon caused HTTP `404` and a browser console error on initial page load.
  2. **`F-02` (Medium):** Missing `Content-Security-Policy` (CSP) and `Strict-Transport-Security` (HSTS) response headers, plus `max-age=0, must-revalidate` on hashed `/_next/static/*` bundles.
  3. **`F-03` (Medium):** Mobile CSS Grid overflow on 4 workspace routes (`/compute-explorer/`, `/decision-lab/`, `/optimization-studio/`, `/india-compute-intelligence/`) where `grid-template-columns: 1fr` expanded mobile layout viewports from `390px` to `528px–751px` around wide data tables.

All three defects (`F-01`, `F-02`, `F-03`) were fixed strictly inside `public-web/`, preserving the V0.9.2 design system and Cloudflare Pages Free static export, and verified locally via `npm run typecheck`, `npm run test:models`, `npm run build`, `npm run verify`, and headless Chrome under the new CSP + 390px mobile viewport (`0` errors, `0` failed requests, exact `390px` width across all 9 routes).

---

## 2. Live HTTP Route, Redirect & Static Probe Results

**Executed at:** `2026-11-30T20:49:20Z` via `curl` against `https://tharscale-web-pages.pages.dev`.

### 2.1 Nine Canonical Public Routes

| Route | HTTP Status | Content-Type | Payload Size (bytes) | Response Time | Result |
| :--- | :---: | :--- | :---: | :---: | :---: |
| `/` | `200` | `text/html; charset=utf-8` | `38,593` | `0.238s` | PASS |
| `/solutions/` | `200` | `text/html; charset=utf-8` | `24,033` | `0.274s` | PASS |
| `/compute-explorer/` | `200` | `text/html; charset=utf-8` | `16,130` | `0.376s` | PASS |
| `/decision-lab/` | `200` | `text/html; charset=utf-8` | `16,204` | `0.238s` | PASS |
| `/benchmark-lab/` | `200` | `text/html; charset=utf-8` | `23,312` | `0.347s` | PASS |
| `/optimization-studio/` | `200` | `text/html; charset=utf-8` | `22,996` | `0.281s` | PASS |
| `/india-compute-intelligence/` | `200` | `text/html; charset=utf-8` | `27,855` | `0.288s` | PASS |
| `/about/` | `200` | `text/html; charset=utf-8` | `27,267` | `0.317s` | PASS |
| `/contact/` | `200` | `text/html; charset=utf-8` | `19,055` | `0.265s` | PASS |

### 2.2 Non-Trailing-Slash Canonical Redirects

| Requested Path | HTTP Status | `Location` Target | Result |
| :--- | :---: | :--- | :---: |
| `/solutions` | `308` | `https://tharscale-web-pages.pages.dev/solutions/` | PASS |
| `/compute-explorer` | `308` | `https://tharscale-web-pages.pages.dev/compute-explorer/` | PASS |
| `/decision-lab` | `308` | `https://tharscale-web-pages.pages.dev/decision-lab/` | PASS |
| `/benchmark-lab` | `308` | `https://tharscale-web-pages.pages.dev/benchmark-lab/` | PASS |
| `/optimization-studio` | `308` | `https://tharscale-web-pages.pages.dev/optimization-studio/` | PASS |
| `/india-compute-intelligence` | `308` | `https://tharscale-web-pages.pages.dev/india-compute-intelligence/` | PASS |
| `/about` | `308` | `https://tharscale-web-pages.pages.dev/about/` | PASS |
| `/contact` | `308` | `https://tharscale-web-pages.pages.dev/contact/` | PASS |

### 2.3 Error & Static File Probes

| Requested Path | HTTP Status | Content-Type | Size (bytes) | Observation |
| :--- | :---: | :--- | :---: | :--- |
| `/404-nonexistent-route` | `404` | `text/html; charset=utf-8` | `16,582` | PASS — renders Next.js static `404.html` |
| `/favicon.ico` | `404` | `text/html; charset=utf-8` | `16,582` | **DEFECT (`F-01`)** — missing favicon triggers console 404 |
| `/favicon.svg` | `404` | `text/html; charset=utf-8` | `16,582` | Missing SVG icon (addressed via `src/app/icon.svg` + `public/favicon.ico`) |
| `/robots.txt` | `200` | `text/plain; charset=utf-8` | `1,248` | Served via Cloudflare managed AI content-signals policy |
| `/sitemap.xml` | `404` | `text/html; charset=utf-8` | `16,582` | Informational (optional post-cutover SEO item) |

---

## 3. HTTP Security & Caching Header Audit

Inspected live via `curl -sSI` on `/` (`cf-ray: a62cb7fa1be4dadc-ORD`), `/solutions/` (`cf-ray: a62cb7fb3bf58721-ORD`), and `/_next/static/chunks/webpack-2eb758dea75faf50.js` (`cf-ray: a62cb8486b32cc3a-ORD`) at `2026-11-30T20:49:26Z–20:49:38Z`.

| Header | Live Observed Value (`ca29b0e`) | Audit Status | Remediation in `fix/public-web-release-qa` |
| :--- | :--- | :---: | :--- |
| `x-frame-options` | `DENY` | PASS | Retained |
| `x-content-type-options` | `nosniff` | PASS | Retained |
| `referrer-policy` | `strict-origin-when-cross-origin` | PASS | Retained |
| `permissions-policy` | `camera=(), microphone=(), geolocation=()` | PASS | Retained |
| `x-tscl-disclosure-tier` | `L1_PUBLIC` | PASS | Retained |
| `strict-transport-security` | *(Absent)* | **FAIL (`F-02`)** | Added `max-age=31536000; includeSubDomains` |
| `content-security-policy` | *(Absent)* | **FAIL (`F-02`)** | Added strict self-contained static CSP (`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`) |
| `cache-control` on `/_next/static/*` | `public, max-age=0, must-revalidate` | **WARN (`F-02`)** | Added `public, max-age=31536000, immutable` for hashed static chunks |

---

## 4. Live Headless Google Chrome E2E & Accessibility Audit

**Browser:** `/usr/bin/google-chrome --headless=new` driven over native Node.js v22.23.5 WebSocket CDP (`2026-11-30T20:51:04Z`).

### 4.1 All 9 Live Routes — Desktop (`1440x900`) & Mobile (`390x844`)

| Route | `<h1>` Count & Text | A11y (`lang="en"`, `#main-content`, skip link) | Desktop `1440x900` Width (`inner` / `scroll`) | Mobile `390x844` Width (`inner` / `scroll`) | Live Console / HTTP 4xx Errors |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `/` | `1` — *Sovereign AI Compute, Engineered from First Principles.* | PASS | `1440 / 1425` (0 overflow) | `390 / 390` (PASS) | **1 (`F-01`)**: `404 /favicon.ico` |
| `/solutions/` | `1` — *Workload-Driven Infrastructure Solutions* | PASS | `1440 / 1425` (0 overflow) | `390 / 390` (PASS) | `0` |
| `/compute-explorer/` | `1` — *Compute Explorer* | PASS | `1440 / 1425` (0 overflow) | **`657 / 657` (`F-03`)** | `0` |
| `/decision-lab/` | `1` — *Decision Lab — Public Engineering Sandbox* | PASS | `1440 / 1425` (0 overflow) | **`655 / 655` (`F-03`)** | `0` |
| `/benchmark-lab/` | `1` — *Benchmark Lab* | PASS | `1440 / 1425` (0 overflow) | `390 / 390` (PASS) | `0` |
| `/optimization-studio/` | `1` — *Optimization Studio* | PASS | `1440 / 1425` (0 overflow) | **`528 / 528` (`F-03`)** | `0` |
| `/india-compute-intelligence/` | `1` — *India Compute Intelligence* | PASS | `1440 / 1425` (0 overflow) | **`751 / 751` (`F-03`)** | `0` |
| `/about/` | `1` — *About Thar Sovereign Compute Labs (TSCL)* | PASS | `1440 / 1425` (0 overflow) | `390 / 390` (PASS) | `0` |
| `/contact/` | `1` — *Contact TSCL* | PASS | `1440 / 1425` (0 overflow) | `390 / 390` (PASS) | `0` |

> **Root cause of `F-03`:** On viewports `<= 1024px`, `.workspace-grid` used `grid-template-columns: 1fr` (equivalent to `minmax(auto, 1fr)`) without `min-width: 0` on grid/flex containers, causing wide `.data-table` elements inside `.table-wrap` to expand the grid track past `390px` instead of scrolling inside `.table-wrap`.

### 4.2 Interactive & Responsive Functional Checks (Live Site)

| Test Case | Observed Live Evidence | Result |
| :--- | :--- | :---: |
| **Mobile Drawer (`390x844`)** | Button toggles `.nav-mobile-drawer.open` (`display: grid`, 9 links), `aria-expanded` transitions `false → true → false`, `Escape` key closes drawer cleanly. | PASS |
| **Solutions → Compute Explorer Handoff** | Selecting `WL-02: Sovereign Enterprise LLM Inference (70B Class)` and clicking CTA navigated to `/compute-explorer/?workload=WL-02&precision=BF16&streams=16&sla=8&vram=72&kv=1.5&tp=1`; heading updated to `Workload Inputs (WL-02)` with `BF16`, `16` streams, `72` GB VRAM. | PASS |
| **Compute Explorer Filtering & Sizing** | `All SKUs`: 4 rows → `MIG-Capable Only`: 3 rows → `Non-MIG Only`: 1 row (`3 + 1 = 4`). Scaling peak streams `42 → 200` dynamically recomputed peak GPU TDP from `1.40 kW` to `4.55 kW`. | PASS |
| **Decision Lab Calculation & `localStorage`** | Changing scenario label to `QA-Live-Test-46C` and ambient temperature to `46 °C` increased facility load `2.75 kW → 2.85 kW` (effective PUE `1.412`, monthly energy `2,011.4 → 2,082.1 kWh`). Clicking **Save Scenario** persisted 4 entries in `tharscale_public_decision_lab_scenarios_v1` and survived full page reload. | PASS |
| **India Compute Intelligence Neutrality** | Default ranking: `#1 Maharashtra (7.85)`, `#2 Telangana (7.85)`, `#3 Tamil Nadu (7.66)`, `#4 Karnataka (7.63)`, `#5 Uttar Pradesh (7.57)`, **`#6 Rajasthan (6.76)`** — confirms Rajasthan is **NOT** hardcoded `#1`. Clicking **Renewable-Led Batch Training** preset dynamically re-ranked `#1 Telangana`. | PASS |
| **Contact Form Scoping Brief** | Empty submit triggered accessible `role="alert"` validation error. Valid submit rendered `BRIEF READY` with reference ID `TSCL-ENQ-20261130-6099` containing submitted org text and emitted **0 non-GET / external network requests**. | PASS |

### 4.3 Live Visual Evidence Artifacts

- Desktop (`1440x900`): `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e24cef0-33dd-4d25-96a5-0d7353fb0a3e/ws01_live_home_desktop.png`
- Mobile (`390x844`): `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e24cef0-33dd-4d25-96a5-0d7353fb0a3e/ws01_live_home_mobile.png`

---

## 5. Static-Only Asset Boundary & Live L4 Confidentiality Scan

- **Live Assets Scanned:** `27` total (`9` HTML documents, `17` JS chunks under `/_next/static/chunks/`, `1` CSS stylesheet `/_next/static/css/0567caed58621e83.css`), totaling `798,096` bytes; all `27/27` returned HTTP `200`.
- **External Network Requests During Full Browser Crawl:** `0` (zero third-party scripts, fonts, trackers, cookies, or backend API endpoints).
- **Forbidden L4 / Secret Patterns Checked (11 patterns):**
  - `L4_CONFIDENTIAL_FOUNDER`
  - `full_delivery_cost_monthly`
  - `gross_margin_monthly`
  - `target_margin_fraction`
  - `rental_economics`
  - `pricing_l4`
  - `selling_price_monthly`
  - `TSCL_FOUNDER_API_TOKEN`
  - `capex_commitment_authorized`
  - `BEGIN PRIVATE KEY`
  - `Authorization: Bearer`
- **Matches Found:** **`0`** (PASS — strict `L1_PUBLIC` boundary confirmed on live deployment).
- **Deployed Commit Integrity Cross-Check:** Local production build of `ca29b0e3abf08729aff4ad1bb930972789cbf255` emitted identical shared runtime chunks `chunks/255-0e5ac6cd71b0e266.js` (`46.7 kB` gzipped / `174,420 B` raw) and `chunks/4bd1b696-c023c6e3521b1417.js` (`54.2 kB` gzipped / `173,019 B` raw), matching the live Cloudflare Pages deployment.

---

## 6. QA Findings Register

| ID | Severity | Category | Description & Live Evidence | Status | Resolution / Next Action |
| :---: | :---: | :--- | :--- | :---: | :--- |
| **F-01** | **Medium** | Assets / Console | Live `/favicon.ico` returned HTTP `404`, causing a console network error on `/` in Chrome (`Failed to load resource: 404`). | **Fixed in PR** | Added branded `public-web/src/app/icon.svg` and 32×32 `public-web/public/favicon.ico`, plus automated check in `verify-public-web.mjs`. |
| **F-02** | **Medium** | Security / Caching | Live HTTP headers omitted `Strict-Transport-Security` (HSTS) and `Content-Security-Policy` (CSP); hashed `/_next/static/*` assets served `max-age=0, must-revalidate`. | **Fixed in PR** | Added HSTS, strict self-contained static CSP, and immutable caching for `/_next/static/*` to `public-web/public/_headers`, plus assertions in `verify-public-web.mjs`. |
| **F-03** | **Medium** | Responsive UI | On `390x844` mobile emulation, 4 workspace pages expanded viewport width past `390px`: `/compute-explorer/` (`657px`), `/decision-lab/` (`655px`), `/optimization-studio/` (`528px`), `/india-compute-intelligence/` (`751px`) due to `grid-template-columns: 1fr` lacking `minmax(0, 1fr)` / `min-width: 0`. | **Fixed in PR** | Updated `public-web/src/app/globals.css` responsive grid tracks to `minmax(0, 1fr)` and added `min-width: 0` to `.workspace-grid > *`, `.card`, and `.stack-*`. Verified `390/390` across all 9 routes in Chrome. |
| **F-04** | **Low** | SEO / A11y | All 9 routes currently share the default root `<title>` (`TharScale \| Sovereign AI Infrastructure Engineering — TSCL`) because client page files do not export per-route `metadata`. | **Open (Non-blocking)** | Track as post-launch polish (add thin server `layout.tsx` metadata wrappers per route in a follow-up PR). |
| **F-05** | **Blocker (Ops)** | Release Traceability | Cloudflare Pages dashboard build logs and deployment metadata API could not be independently pulled because `CLOUDFLARE_API_TOKEN` / `wrangler` auth is not configured in this sandbox. | **Open (External)** | Founder / Cloudflare deployment owner to confirm Cloudflare Pages build log for `ca29b0e3` and for the follow-up commit once merged into `feature/cloudflare-public-web`. |

---

## 7. Local Fix Verification Evidence (`fix/public-web-release-qa`)

All checks executed inside `/home/antigravity/worktrees/ws01-qa/public-web`:

1. `npm install --no-audit --no-fund` — PASS (27 packages, clean lockfile).
2. `npm run typecheck` (`tsc --noEmit`) — PASS (`0` errors).
3. `npm run test:models` — PASS (`5/5` deterministic sizing/thermal/MIG unit tests passed).
4. `npm run build` (`next build` static export) — PASS (`13/13` static pages + `/icon.svg` exported to `out/`).
5. `npm run verify` (`scripts/verify-public-web.mjs`) — PASS (all 9 pages, `404.html`, `favicon.ico`, `_headers` with HSTS + CSP, 64-file L4 confidentiality scan across 11 patterns, A11y basics, internal link integrity).
6. **Local Headless Chrome Verification (with exact `_headers` CSP + `390x844` mobile viewport):**
   - All 9 routes rendered with `innerWidth=390`, `scrollWidth=390`, `h1=1`, `consoleErrors=0`, `failedRequests=0` (confirming zero CSP violations, zero favicon 404s, and full resolution of mobile overflow on all 4 workspace pages).

---

## 8. Launch Acceptance Recommendation & Next Gate

- **Recommendation:** **Approve for Draft PR review & merge into `feature/cloudflare-public-web`** to remediate `F-01`, `F-02`, and `F-03`. Keep hosting on **Cloudflare Pages Free** and keep `main` untouched until founder approval.
- **Next Gate to Close Issue #9:**
  1. Review and merge the Draft PR (`fix/public-web-release-qa` → `feature/cloudflare-public-web`).
  2. Confirm Cloudflare Pages automatically rebuilds `https://tharscale-web-pages.pages.dev` from the updated `feature/cloudflare-public-web` HEAD and archive the Pages build log (`F-05`).
  3. Run a 2-minute post-deploy `curl` + headless Chrome smoke verification against `https://tharscale-web-pages.pages.dev` confirming live `200 /favicon.ico`, live `Content-Security-Policy` + `Strict-Transport-Security` headers, and live `390px` mobile width across all 9 routes.
  4. Obtain explicit Founder sign-off before any custom domain cutover or merge into `main`.
