# TharScale Public Website (`public-web`)

Public L1 enterprise website for **Thar Sovereign Compute Labs Pvt. Ltd. (TSCL)**, configured for **Cloudflare Pages** static export (`output: "export"` -> `out/`).

## Security Boundary (L1 Public Only)

This package is strictly separated from the private `tscl_engine` backend and internal engineering dashboard:
- **Included:** Public company information, sovereign AI workload profiles, synthetic `E0` engineering demonstrations (compute sizing, facility power/energy sandbox, benchmark schema, architecture trade-off screening, India state evaluation matrix), and static technical scoping enquiry builder.
- **Excluded:** Private L4 commercial/financial models, internal delivery costs, target margins, vendor quotations, customer records, authentication tokens, API credentials, and Founder Control Centre internals.

## Local Build & Static Export

```bash
cd public-web
npm install
npm run build
```

Generated static files are emitted to `public-web/out/`.

## Cloudflare Pages Settings (Free Plan)

- **Repository:** `praveenmali99999-sys/tscl_engine`
- **Production branch:** `feature/cloudflare-public-web`
- **Root directory:** `public-web`
- **Build command:** `npm run build`
- **Build output directory:** `out`
- **Node version:** `22`
