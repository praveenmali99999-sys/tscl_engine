import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY_CONFIG } from "@/lib/companyConfig";

export const metadata: Metadata = {
  title: "Security & L1–L4 Disclosure Architecture",
  description:
    "Public L1 isolation boundaries, zero-PII audit intake rules, and security posture for TharScale (TSCL).",
};

const TIERS = [
  {
    tier: "L1 · Public Surface",
    hosted: "Cloudflare Pages (Static Export)",
    scope:
      "Public methodology, architecture documentation, synthetic E0 sandboxes, and browser-local scoping brief builders.",
    excluded: "Zero customer data, zero internal margins, zero vendor quotes, zero private APIs.",
  },
  {
    tier: "L2 · Customer-Safe Deliverable",
    hosted: "Private NDA Delivery / Future Client Workspace",
    scope:
      "Customer-specific workload sizing, unit-economics comparisons, sensitivity analyses, and evidence registers prepared under NDA.",
    excluded: "Never published on public web; strictly isolated from internal Founder economics.",
  },
  {
    tier: "L3 · Customer-Private Telemetry",
    hosted: "Restricted NDA Audit Environment",
    scope:
      "Redacted cloud/API billing exports and aggregate latency/concurrency metrics supplied by clients under mutual NDA.",
    excluded: "Raw end-user audio, chat transcripts, KYC images, and personal PII are prohibited.",
  },
  {
    tier: "L4 · Founder Confidential",
    hosted: "Air-Gapped Private Controls Only",
    scope:
      "Internal operating assumptions, corporate financial models, and governance records.",
    excluded: "Permanently excluded from public repositories, static builds, and client interfaces.",
  },
];

export default function SecurityPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Trust &amp; Governance · Security Architecture</span>
        <h1 className="page-title">Security &amp; L1–L4 Disclosure Architecture</h1>
        <p className="page-lead">
          {COMPANY_CONFIG.brandName} enforces strict architectural separation between this static{" "}
          <span className="mono">L1 PUBLIC</span> website and private engineering or NDA client
          environments.
        </p>
      </div>

      <section className="card" style={{ marginBottom: 22 }}>
        <h2 className="card-title">Four-Tier Confidentiality Model</h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Disclosure Tier</th>
                <th>Surface</th>
                <th>Permitted Content</th>
                <th>Hard Exclusions</th>
              </tr>
            </thead>
            <tbody>
              {TIERS.map((row) => (
                <tr key={row.tier}>
                  <td className="mono" style={{ fontWeight: 700 }}>
                    {row.tier}
                  </td>
                  <td>{row.hosted}</td>
                  <td className="text-secondary">{row.scope}</td>
                  <td className="muted">{row.excluded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid-2" style={{ marginBottom: 22 }}>
        <article className="card stack-sm">
          <h2 className="card-title">Automated Public-Surface Controls</h2>
          <ul className="clean-list text-secondary">
            <li>
              <strong>Strict Security Headers:</strong> Content-Security-Policy (self-only
              connections &amp; form actions), HSTS, X-Frame-Options DENY, Referrer-Policy, and
              Permissions-Policy enforced at Cloudflare edge.
            </li>
            <li>
              <strong>Zero Backend Coupling:</strong> No private API base URLs, authentication
              tokens, or remote database connections exist anywhere in the public bundle.
            </li>
            <li>
              <strong>Automated Leak Verification:</strong> CI executes automated static-bundle
              confidentiality scans before any release candidate is approved.
            </li>
          </ul>
        </article>

        <article className="card stack-sm">
          <h2 className="card-title">Zero-PII Audit Intake &amp; Reporting</h2>
          <p className="text-secondary" style={{ margin: 0 }}>
            Compute Economics Audits require only <strong>redacted billing summaries</strong> and{" "}
            <strong>aggregate workload telemetry</strong> (volume, concurrency, P95 latency). We
            never request raw customer voice recordings, chat histories, or identity documents.
          </p>
          <p className="text-secondary" style={{ margin: 0 }}>
            <strong>Responsible Disclosure:</strong> To report a suspected security issue or
            disclosure concern on this website, contact{" "}
            <span className="mono">{COMPANY_CONFIG.contactEmail}</span> with subject{" "}
            <span className="mono">[SECURITY]</span>.
          </p>
        </article>
      </div>

      <div className="btn-row">
        <Link href="/privacy/" className="btn btn-teal">
          Privacy &amp; Data Notice →
        </Link>
        <Link href="/terms/" className="btn">
          Website Terms &amp; E0 Non-Reliance →
        </Link>
      </div>
    </div>
  );
}
