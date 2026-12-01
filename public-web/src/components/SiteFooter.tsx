import React from "react";
import Link from "next/link";
import { PUBLIC_NAV_ITEMS } from "@/lib/navigation";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="stack-sm">
            <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: "0.04em" }}>
              THAR<span style={{ color: "var(--gold-400)" }}>SCALE</span>
              <span
                style={{
                  marginLeft: 10,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--teal-400)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                V0.9.2 PUBLIC
              </span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 13.5, maxWidth: "56ch" }}>
              Engineered by <strong>Thar Sovereign Compute Labs Pvt. Ltd. (TSCL)</strong>.
              Variable-driven sovereign AI compute sizing, thermal-aware facility modelling,
              and evidence-graded infrastructure intelligence for India.
            </p>
            <p className="muted" style={{ margin: 0, fontSize: 12, maxWidth: "60ch" }}>
              <strong>Public Disclosure Boundary (L1):</strong> This static website contains
              public architecture documentation and synthetic <span className="mono">E0</span>{" "}
              demonstration sandboxes only. No confidential pricing, vendor quotations,
              customer records, or private operational controls are hosted on this site.
            </p>
          </div>

          <div>
            <div
              className="mono"
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--gold-400)",
                marginBottom: 10,
              }}
            >
              Engineering Modules
            </div>
            <ul className="footer-links">
              {PUBLIC_NAV_ITEMS.slice(1, 8).map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div
              className="mono"
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--teal-400)",
                marginBottom: 10,
              }}
            >
              Company &amp; Governance
            </div>
            <ul className="footer-links">
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <Link href="/audit/sample-report/">E0 Sample Audit Report</Link>
              </li>
              <li>
                <Link href="/audit/enquiry/">Audit Scoping Brief Builder</Link>
              </li>
              <li>
                <Link href="/about/">About TSCL &amp; Evidence Framework</Link>
              </li>
              <li>
                <Link href="/contact/">Enterprise Technical Enquiry</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Thar Sovereign Compute Labs Pvt. Ltd. (TSCL)</span>
          <span className="mono">
            Classification: L1 PUBLIC · Calculators: UNVERIFIED DEMONSTRATION (E0)
          </span>
        </div>
      </div>
    </footer>
  );
}
