import React from "react";
import Link from "next/link";

const MODULE_READINESS = [
  {
    module: "Public Website & Solutions Configurator",
    surface: "L1 Public (Cloudflare Pages)",
    status: "Live Public Website & Compute Audit",
    chipClass: "pass",
    notes: "Verified Cloudflare static release with customer-safe Compute Audit overview, local enquiry brief builder, and E0 sample report.",
  },
  {
    module: "Compute Explorer & Decision Lab (Public Sandbox)",
    surface: "L1 Public (Browser-Local E0)",
    status: "Interactive Demo (E0 Synthetic)",
    chipClass: "gold",
    notes: "Deterministic physical screening & thermal PUE demos. Commercial pricing excluded.",
  },
  {
    module: "India Compute Intelligence & Optimization Studio",
    surface: "L1 Public (Browser-Local E0)",
    status: "Interactive Demo (E0 Synthetic)",
    chipClass: "gold",
    notes: "Editable neutral regional matrix and discrete 4-architecture trade-off screener.",
  },
  {
    module: "Benchmark Lab Telemetry (E4)",
    surface: "Lab Verification Queue",
    status: "Under Technical Validation",
    chipClass: "warn",
    notes: "Schema live; measured GPU throughput & latency awaiting physical E4 lab execution.",
  },
  {
    module: "Private Workload Calculators (Voice AI, LLM & RAG)",
    surface: "Private Development (Not Publicly Hosted)",
    status: "Integration / Validation Pending",
    chipClass: "warn",
    notes: "Private Python calculators are under review; public website demonstrations do not call production calculation APIs.",
  },
  {
    module: "Data Centre Site Selection & Government Intelligence",
    surface: "Research & Public E0 Comparison",
    status: "Feasibility / Evidence Collection",
    chipClass: "gold",
    notes: "India comparison is exploratory; no physical site, last-mile power/fibre connection, or scheme eligibility is approved or verified.",
  },
  {
    module: "Authenticated Customer Portal & Verified API",
    surface: "Private Infrastructure (Future)",
    status: "Planned (Not Active Publicly)",
    chipClass: "",
    notes: "Disabled pending security review, server-side RBAC, and commercial sign-off.",
  },
];

export default function AboutPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 07 · Organization &amp; Engineering Charter</span>
        <h1 className="page-title">About Thar Sovereign Compute Labs (TSCL)</h1>
        <p className="page-lead">
          Thar Sovereign Compute Labs Pvt. Ltd. (TSCL) is building TharScale: a first-principles
          sovereign AI infrastructure engineering platform grounded in physical feasibility,
          transparent evidence grading, and disciplined Indian deployment economics.
        </p>
      </div>

      <div className="grid-2" style={{ marginBottom: 24 }}>
        <article className="card stack-sm">
          <h2 className="card-title">Engineering Philosophy</h2>
          <h3 className="card-heading">Variable-Driven. Zero Black Boxes.</h3>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
            AI infrastructure proposals routinely fail when spreadsheets hide fractional GPUs,
            ignore MIG hardware limitations, conflate availability with commercial occupancy, or
            assume temperate-climate PUE inside high-ambient Indian summers.
          </p>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
            TharScale separates every physical and operational parameter into explicit, unit-labelled
            inputs so engineers and enterprise stakeholders can verify capacity, cooling overhead,
            and failure-domain redundancy transparently.
          </p>
        </article>

        <article className="card stack-sm">
          <h2 className="card-title">Security &amp; Disclosure Architecture</h2>
          <h3 className="card-heading">Strict L1 Public Separation</h3>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
            TSCL enforces strict separation between public-facing software (L1 Public) and internal
            engineering/commercial environments. This static public website intentionally excludes
            private pricing models, vendor quotations, customer data, and internal operational
            controls.
          </p>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
            Every public interactive tool displays an explicit{" "}
            <span className="mono" style={{ color: "var(--gold-400)" }}>
              UNVERIFIED DEMONSTRATION
            </span>{" "}
            designation so synthetic E0 exploration is never mistaken for measured lab telemetry
            or commercial quotations.
          </p>
        </article>
      </div>

      <section className="card" style={{ marginBottom: 24 }}>
        <h2 className="card-title">Platform Capability &amp; Validation Status</h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Platform Capability</th>
                <th>Deployment Surface</th>
                <th>Current Status</th>
                <th>Scope &amp; Boundary</th>
              </tr>
            </thead>
            <tbody>
              {MODULE_READINESS.map((row) => (
                <tr key={row.module}>
                  <td style={{ fontWeight: 700 }}>{row.module}</td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    {row.surface}
                  </td>
                  <td>
                    <span className={`status-chip ${row.chipClass}`}>{row.status}</span>
                  </td>
                  <td className="muted" style={{ fontSize: 12.5 }}>
                    {row.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>


      <section className="page-section" aria-label="Company service and infrastructure roadmap">
        <span className="eyebrow">Company Scope · Current and Future</span>
        <h2 className="section-heading">From Compute Decisions to Infrastructure Delivery</h2>
        <div className="grid-3">
          <article className="card stack-sm">
            <span className="status-chip teal">PUBLICLY AVAILABLE NOW</span>
            <h3 className="card-heading">Assess &amp; Scope AI Workloads</h3>
            <p className="text-secondary">Explore synthetic workload screening, vendor-neutral Compute Audit methodology, and a browser-local enquiry brief. No customer request is submitted automatically.</p>
            <Link href="/audit/" className="btn btn-sm btn-gold">Explore Compute Audit →</Link>
          </article>
          <article className="card stack-sm">
            <span className="status-chip gold">UNDER ENGINEERING VALIDATION</span>
            <h3 className="card-heading">Engineer &amp; Optimize Compute</h3>
            <p className="text-secondary">Private deterministic engine development includes workload capacity, cost, power, cooling, and optimization modelling. Real customer outcomes require validated quotes, benchmarks, and workloads.</p>
            <Link href="/solutions/" className="btn btn-sm btn-teal">Explore Workload Profiles →</Link>
          </article>
          <article className="card stack-sm">
            <span className="status-chip warn">FUTURE · NOT COMMITTED</span>
            <h3 className="card-heading">Deliver Infrastructure When Justified</h3>
            <p className="text-secondary">Evaluate GPU rental, colocation, and owned data centres only after customer-demand, power, fibre, site feasibility, legal, and investment approval gates. No TSCL-owned facility is presented as operating.</p>
            <Link href="/india-compute-intelligence/" className="btn btn-sm">Explore India Site Factors →</Link>
          </article>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 24 }} aria-label="Evidence and commercial readiness">
        <h2 className="card-title">What Our Evidence Does — and Does Not — Establish</h2>
        <p className="text-secondary">Public E0 synthetic examples illustrate our methods; they are not independent throughput benchmarks, customer savings, commercial offers, approved government incentives, or verified site conditions. Pricing, availability, performance and procurement decisions require their own source evidence and documented approvals.</p>
        <div className="btn-row">
          <Link href="/audit/sample-report/" className="btn btn-sm btn-teal">Inspect Sample Report →</Link>
          <Link href="/audit/enquiry/" className="btn btn-sm">Prepare Local Scoping Brief →</Link>
        </div>
      </section>

      <section className="card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
          }}
        >
          <div>
            <h2 className="section-heading" style={{ margin: 0 }}>
              Evaluating Sovereign AI Infrastructure in India?
            </h2>
            <p className="text-secondary" style={{ margin: "6px 0 0", fontSize: 14 }}>
              Start with our interactive sizing tools or generate a structured technical scoping
              brief for the TSCL engineering team.
            </p>
          </div>
          <div className="btn-row">
            <Link href="/compute-explorer/" className="btn btn-gold">
              Open Compute Explorer
            </Link>
            <Link href="/contact/" className="btn btn-teal">
              Contact TSCL →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
