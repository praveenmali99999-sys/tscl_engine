# TharScale Private Engineering Dashboard Prototype (`frontend/`)

**Workstream D (`TSCL-DEV-002`)** — Next.js 15 / React 19 / TypeScript prototype for the private TharScale engineering and commercial calculation dashboard.

## Features
- **100% variable-driven editable inputs** (zero locked assumptions)
- **Live FastAPI v1 integration** (`NEXT_PUBLIC_TSCL_API_URL`, default `http://localhost:8000`) with deterministic client preview fallback when offline
- **Multi-scenario comparison** table + inline SVG visual bar chart
- **2D Downside Sensitivity Grid** (cost shocks × target margins)
- **Strict L2 Customer View vs L4 Confidential Founder View toggle**
- **4 Independent Governance Gate Badges** (`Math`, `Engineering`, `Commercial`, `Founder Approval: PENDING`)

## Local Development

```bash
npm install
npm run dev
```

To point at the FastAPI v1 engine:

```bash
NEXT_PUBLIC_TSCL_API_URL=http://localhost:8000 npm run dev
```
