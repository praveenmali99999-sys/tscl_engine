import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY_CONFIG } from "@/lib/companyConfig";

export const metadata: Metadata = {
  title: "Privacy & Data Handling Notice",
  description:
    "Data minimization, zero-tracker static hosting posture, and enquiry handling notice for the TharScale public website.",
};

export default function PrivacyPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Trust &amp; Governance · Privacy Notice</span>
        <h1 className="page-title">Privacy &amp; Data Handling Notice</h1>
        <p className="page-lead">
          How {COMPANY_CONFIG.legalEntityDisplay} ({COMPANY_CONFIG.shortEntity}) handles data across
          the {COMPANY_CONFIG.brandName} public website and voluntary scoping enquiries. This notice
          describes our technical practices and does not constitute formal legal certification.
        </p>
      </div>

      <div className="stack-md">
        <section className="card stack-sm">
          <h2 className="card-title">1. Static Website Posture (Zero Server-Side Tracking)</h2>
          <p className="text-secondary" style={{ margin: 0 }}>
            This website is deployed as a static export on Cloudflare Pages. It does{" "}
            <strong>not</strong> set advertising cookies, run third-party behavioral analytics
            trackers, or transmit calculator inputs to any remote server.
          </p>
          <p className="text-secondary" style={{ margin: 0 }}>
            All interactive demonstrations (Compute Explorer, Decision Lab, Optimization Studio,
            India Compute Intelligence, and local scoping brief builders) execute strictly inside
            your browser session.
          </p>
        </section>

        <section className="card stack-sm">
          <h2 className="card-title">2. Voluntary Scoping Enquiries (Email-Initiated Only)</h2>
          <p className="text-secondary" style={{ margin: 0 }}>
            The enquiry builders on <Link href="/audit/enquiry/" className="inline-link">/audit/enquiry/</Link>{" "}
            and <Link href="/contact/" className="inline-link">/contact/</Link> generate a local
            document in your browser and do <strong>not</strong> submit data automatically. Data is
            shared with {COMPANY_CONFIG.shortEntity} only if you explicitly choose to email it to{" "}
            <span className="mono">{COMPANY_CONFIG.contactEmail}</span>.
          </p>
          <p className="text-secondary" style={{ margin: 0 }}>
            <strong>Data Minimization Rule:</strong> Please share business contact details and
            aggregate technical parameters only. Do <strong>not</strong> send personal Aadhaar/PAN
            numbers, end-customer audio recordings, chat logs, KYC images, or sensitive personal
            data during initial scoping.
          </p>
        </section>

        <section className="card stack-sm">
          <h2 className="card-title">3. Purpose Limitation, Retention &amp; Deletion Requests</h2>
          <ul className="clean-list text-secondary">
            <li>
              <strong>Purpose:</strong> Voluntary business enquiries are used solely to respond to
              your technical or advisory scoping request. Enquiry data is never sold or shared with
              cloud, GPU, or colocation vendors.
            </li>
            <li>
              <strong>Planned Retention Discipline:</strong> Unconverted enquiry records are
              targeted for deletion within 24 months of last contact; NDA-governed engagement files
              follow engagement-specific contractual retention and statutory Indian record rules.
            </li>
            <li>
              <strong>Correction or Erasure Requests:</strong> You may request access, correction,
              or deletion of business contact records you have emailed to us by writing to{" "}
              <span className="mono">{COMPANY_CONFIG.contactEmail}</span>.
            </li>
          </ul>
        </section>

        <div className="btn-row">
          <Link href="/security/" className="btn btn-teal">
            Security &amp; L1–L4 Disclosure →
          </Link>
          <Link href="/terms/" className="btn">
            Terms &amp; E0 Non-Reliance →
          </Link>
        </div>
      </div>
    </div>
  );
}
