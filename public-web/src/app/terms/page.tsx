import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY_CONFIG } from "@/lib/companyConfig";

export const metadata: Metadata = {
  title: "Website Terms & E0 Non-Reliance Notice",
  description:
    "Terms of use, synthetic E0 demonstration non-reliance notice, and entity status disclosure for the TharScale public website.",
};

export default function TermsPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Trust &amp; Governance · Website Terms</span>
        <h1 className="page-title">Website Terms &amp; E0 Non-Reliance Notice</h1>
        <p className="page-lead">
          Conditions governing informational use of the {COMPANY_CONFIG.brandName} public website
          operated by {COMPANY_CONFIG.legalEntityDisplay} ({COMPANY_CONFIG.shortEntity}).
        </p>
      </div>

      <div className="stack-md">
        <section className="card stack-sm">
          <h2 className="card-title">1. Pre-Incorporation &amp; Commercial Scope Disclosure</h2>
          <p className="text-secondary" style={{ margin: 0 }}>
            {COMPANY_CONFIG.legalEntityDisplay} is currently in structured commercial and
            engineering preparation. Nothing on this public website constitutes a binding
            commercial quotation, service-level agreement, investment solicitation, or claim of
            active owned data-centre operations.
          </p>
          <p className="text-secondary" style={{ margin: 0 }}>
            Any paid advisory or engineering engagement requires formal corporate execution, mutual
            NDA, and a signed Statement of Work (SOW) specifying exact scope, evidence inputs, and
            contractual liability boundaries.
          </p>
        </section>

        <section className="card stack-sm">
          <h2 className="card-title">2. Synthetic E0 Demonstrations &amp; Non-Reliance</h2>
          <p className="text-secondary" style={{ margin: 0 }}>
            Interactive calculators, sample audit reports, and regional site matrices on this
            website use synthetic <span className="mono">E0</span> demonstration defaults or public
            reference specifications (<span className="mono">E1</span>). They are provided strictly
            for methodological illustration.
          </p>
          <p className="text-secondary" style={{ margin: 0 }}>
            Users must <strong>not</strong> make hardware procurement, colocation, power
            contracting, or capital-expenditure commitments solely from public website outputs
            without verified vendor quotes (<span className="mono">E3</span>) and lab load testing (
            <span className="mono">E4</span>).
          </p>
        </section>

        <section className="card stack-sm">
          <h2 className="card-title">3. No Legal, Tax, or Regulatory Certification</h2>
          <p className="text-secondary" style={{ margin: 0 }}>
            References to Indian data residency frameworks, government schemes, or policy
            considerations are architectural engineering notes only and do not constitute legal,
            tax, or regulatory counsel. Organizations should obtain qualified legal and tax advice
            for compliance and incentive eligibility.
          </p>
        </section>

        <div className="btn-row">
          <Link href="/privacy/" className="btn btn-teal">
            Privacy &amp; Data Notice →
          </Link>
          <Link href="/security/" className="btn">
            Security &amp; L1–L4 Disclosure →
          </Link>
        </div>
      </div>
    </div>
  );
}
