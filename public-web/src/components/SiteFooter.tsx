import React from "react";
import Link from "next/link";
import { COMPANY_CONFIG } from "@/lib/companyConfig";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid footer-grid-4">
          <div className="stack-sm">
            <div className="footer-brand-row">
              <span className="brand-name" style={{ fontSize: 16 }}>
                THAR<span>SCALE</span>
              </span>
              <span className="footer-version-pill">{COMPANY_CONFIG.publicSurfaceVersion}</span>
            </div>
            <p className="footer-tagline">{COMPANY_CONFIG.brandTagline}</p>
            <p className="muted" style={{ margin: 0, fontSize: 13, maxWidth: "46ch" }}>
              Developed by <strong>{COMPANY_CONFIG.legalEntityDisplay}</strong>. Vendor-neutral AI
              compute economics, workload engineering, and evidence-graded infrastructure modelling
              for Indian enterprises and infrastructure builders.
            </p>
            <p className="muted" style={{ margin: 0, fontSize: 12, maxWidth: "50ch" }}>
              <strong>Public Disclosure Boundary (L1):</strong> This static website provides
              public methodology and synthetic <span className="mono">E0</span> demonstrations only.
              No private commercial pricing, vendor quotes, customer records, or operational cloud
              controls are hosted here.
            </p>
          </div>

          <div>
            <div className="footer-col-heading gold">Solutions &amp; Platform</div>
            <ul className="footer-links">
              <li>
                <Link href="/solutions/">Solutions &amp; Buyer Segments</Link>
              </li>
              <li>
                <Link href="/platform/">Platform (Engineering &amp; Economics)</Link>
              </li>
              <li>
                <Link href="/audit/">AI Compute Economics Audit</Link>
              </li>
              <li>
                <Link href="/audit/sample-report/">E0 Sample Audit Report</Link>
              </li>
              <li>
                <Link href="/compute-explorer/">Compute Explorer</Link>
              </li>
              <li>
                <Link href="/decision-lab/">Decision Lab (Power &amp; Thermal)</Link>
              </li>
              <li>
                <Link href="/optimization-studio/">Optimization Studio</Link>
              </li>
              <li>
                <Link href="/benchmark-lab/">Benchmark Lab (E0/E4 Schema)</Link>
              </li>
            </ul>
          </div>

          <div>
            <div className="footer-col-heading teal">Infrastructure &amp; Intelligence</div>
            <ul className="footer-links">
              <li>
                <Link href="/infrastructure/">Infrastructure Engineering Hub</Link>
              </li>
              <li>
                <Link href="/india-compute-intelligence/">India Compute Intelligence</Link>
              </li>
              <li>
                <Link href="/india-compute-intelligence/#policy-eligibility">
                  Policy &amp; Eligibility Framework
                </Link>
              </li>
              <li>
                <Link href="/audit/enquiry/">Audit Scoping Brief Builder</Link>
              </li>
              <li>
                <Link href="/contact/">Technical &amp; Partner Enquiries</Link>
              </li>
            </ul>
          </div>

          <div>
            <div className="footer-col-heading">Company, Trust &amp; Legal</div>
            <ul className="footer-links">
              <li>
                <Link href="/">Home</Link>
              </li>
              <li>
                <Link href="/about/">About TSCL &amp; Readiness</Link>
              </li>
              <li>
                <Link href="/security/">Security &amp; L1–L4 Disclosure</Link>
              </li>
              <li>
                <Link href="/privacy/">Privacy &amp; Data Notice</Link>
              </li>
              <li>
                <Link href="/terms/">Terms &amp; E0 Non-Reliance</Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} {COMPANY_CONFIG.legalEntityDisplay} ({COMPANY_CONFIG.shortEntity})
          </span>
          <span className="mono">
            Classification: L1 PUBLIC · Interactive Tools: UNVERIFIED DEMONSTRATION (E0)
          </span>
        </div>
      </div>
    </footer>
  );
}
