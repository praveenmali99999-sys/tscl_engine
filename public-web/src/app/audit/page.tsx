import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import {
  EVIDENCE_GRADE_LADDER,
  TSCL_AUDIT_CONTACT_EMAIL,
  WORKLOAD_DOMAIN_SPECS,
} from "@/lib/publicAuditModel";

export const metadata: Metadata = {
  title: "AI Compute Economics Audit — TharScale (TSCL)",
  description:
    "Vendor-neutral, engineering-first AI Compute Economics Audit for Indian enterprise Voice AI, LLM inference, RAG, and Computer Vision workloads.",
};

const AUDIT_STAGES = [
  {
    step: "STAGE 01",
    title: "Workload & Baseline Evidence Intake (E3 / E5)",
    detail:
      "Capture exact canonical workload units (audio minutes, 1M tokens, 1k RAG queries, or frames), peak concurrency, latency/availability SLAs, data residency boundaries, and confirmed baseline invoices under NDA.",
  },
  {
    step: "STAGE 02",
    title: "Physical GPU, VRAM & Thermal Feasibility Screening",
    detail:
      "Screen candidate accelerators against hard precision, hardware MIG, model + KV-cache VRAM headroom, integer GPU/server ceilings, failure-domain redundancy, and Indian ambient thermal PUE derating before any pricing.",
  },
  {
    step: "STAGE 03",
    title: "Vendor-Neutral Architecture Comparison",
    detail:
      "Evaluate External Managed APIs, Managed Dedicated GPU Pools, and Onshore Colocation Pods on identical successful-unit economics. If staying on External APIs wins, TSCL explicitly recommends staying on External APIs.",
  },
  {
    step: "STAGE 04",
    title: "Evidence-Graded Client Audit Deliverable",
    detail:
      "Deliver an executive-ready audit brief with sensitivity stress tests (-15% to +30%), an explicit E0–E5 evidence & uncertainty register, clear limitations, and the E4 load-test roadmap required before any capital commitment.",
  },
];

export default function PublicComputeAuditPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Compute Economics First · Vendor-Neutral Advisory</span>
        <h1 className="page-title">AI Compute Economics Audit</h1>
        <p className="page-lead">
          Before committing to long-term GPU reservations, colocation contracts, or scaling
          unbounded API spend, Thar Sovereign Compute Labs (TSCL) audits your real AI workload
          from first principles — combining physical hardware feasibility with transparent
          unit-cost modeling.
        </p>
        <div className="btn-row" style={{ marginTop: 18 }}>
          <Link href="/audit/enquiry/" className="btn btn-gold" data-testid="audit-cta-enquiry">
            Prepare Audit Scoping Brief →
          </Link>
          <Link
            href="/audit/sample-report/"
            className="btn btn-teal"
            data-testid="audit-cta-sample"
          >
            Inspect E0 Synthetic Sample Report
          </Link>
          <Link href="/solutions/" className="btn">
            Explore Workload Profiles
          </Link>
        </div>
      </div>

      <DemoBanner
        scopeLabel="PUBLIC AUDIT OVERVIEW (L1)"
        detail="This public page explains TSCL's audit methodology and provides synthetic E0 sample illustrations only. Confirmed commercial audits execute privately under mutual NDA using verified E3 invoices/quotes and E4 lab benchmarks."
      />

      {/* Vendor Neutrality Guarantee & Disclosure Separation */}
      <div className="grid-2" style={{ marginBottom: 28 }}>
        <section className="card stack-sm">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              Strict Vendor-Neutrality Rule
            </h2>
            <span className="status-chip teal">COMPUTE ECONOMICS FIRST</span>
          </div>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
            We do not sell GPUs by default. Every Compute Economics Audit evaluates{" "}
            <strong>External Managed APIs</strong>, <strong>Dedicated GPU Pools</strong>, and{" "}
            <strong>Onshore Colocation Pods</strong> on identical per-successful-unit footing.
          </p>
          <ul
            style={{
              margin: "4px 0 0",
              paddingLeft: 18,
              color: "var(--text-secondary)",
              fontSize: 13.5,
            }}
          >
            <li>
              If low utilization or spiky demand makes External APIs cheaper per unit, we
              explicitly recommend <strong>staying on External APIs</strong>.
            </li>
            <li>
              If a GPU SKU fails precision, MIG, or VRAM headroom physics, it is screened{" "}
              <strong>INFEASIBLE</strong> before cost comparison.
            </li>
            <li>
              No Indian state or facility site is assumed to win universally; site trade-offs are
              evaluated strictly against workload latency, thermal PUE, and residency rules.
            </li>
          </ul>
        </section>

        <section className="card stack-sm">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              Public (L1) vs. NDA Audit Boundary
            </h2>
            <span className="status-chip gold">ZERO PUBLIC DATA COLLECTION</span>
          </div>
          <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
            This Cloudflare Pages website is a strictly static <strong>L1 Public</strong> surface
            with zero customer databases, zero cookies, and zero private calculation APIs.
          </p>
          <ul
            style={{
              margin: "4px 0 0",
              paddingLeft: 18,
              color: "var(--text-secondary)",
              fontSize: 13.5,
            }}
          >
            <li>
              <strong>On this public site:</strong> Inspect methodology, browse clearly labelled{" "}
              <span className="mono">E0</span> synthetic sample reports, and build a local scoping
              brief in your browser.
            </li>
            <li>
              <strong>Under mutual NDA ({TSCL_AUDIT_CONTACT_EMAIL}):</strong> Share confirmed
              invoices (<span className="mono">E3</span>) and workload traces to produce a private,
              independently verified audit report.
            </li>
          </ul>
        </section>
      </div>

      {/* 4-Stage Methodology */}
      <section className="page-section" style={{ paddingTop: 4, paddingBottom: 28 }}>
        <span className="eyebrow">Four-Stage Engineering Discipline</span>
        <h2 className="section-heading" style={{ marginBottom: 16 }}>
          How a TharScale Compute Economics Audit Works
        </h2>
        <div className="grid-2">
          {AUDIT_STAGES.map((stage) => (
            <article key={stage.step} className="card stack-sm">
              <span className="mono" style={{ fontSize: 12, color: "var(--gold-400)" }}>
                {stage.step}
              </span>
              <h3 className="card-heading" style={{ margin: "2px 0" }}>
                {stage.title}
              </h3>
              <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
                {stage.detail}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Supported Workloads & Canonical Units */}
      <section className="card" style={{ marginBottom: 28 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div>
            <span className="eyebrow">Canonical Engineering &amp; Commercial Units</span>
            <h2 className="section-heading" style={{ margin: 0 }}>
              Supported AI Workload Domains
            </h2>
          </div>
          <Link href="/audit/enquiry/" className="btn btn-sm btn-gold">
            Scope Your Workload →
          </Link>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Workload Domain</th>
                <th>Canonical Unit</th>
                <th>Primary SLA Metric</th>
                <th>Key Audit Inputs</th>
              </tr>
            </thead>
            <tbody>
              {WORKLOAD_DOMAIN_SPECS.map((spec) => (
                <tr key={spec.domain}>
                  <td>
                    <strong>{spec.label}</strong>
                  </td>
                  <td>
                    <span className="mono">{spec.canonicalUnit}</span>
                  </td>
                  <td>{spec.primarySlaMetric}</td>
                  <td className="text-secondary">{spec.typicalInputsRequired.slice(0, 2).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Proposed Service Tiers & Scope (Zero Unverified Pricing) */}
      <section className="card" style={{ marginBottom: 28 }}>
        <div style={{ marginBottom: 14 }}>
          <span className="eyebrow">Proposed Engagement Scopes · Commercial Terms Scoped Per Workload</span>
          <h2 className="section-heading" style={{ margin: 0 }}>
            Proposed Compute Audit &amp; Advisory Tiers
          </h2>
          <p className="text-secondary" style={{ margin: "6px 0 0", fontSize: 13.5 }}>
            Compute Audit is TharScale&apos;s initial commercial entry offering — distinct from our
            broader engineering, economics, and demand-gated infrastructure platform. Fees and
            timelines are scoped individually after reviewing your workload brief; no fixed public
            commercial prices or guaranteed savings are implied here.
          </p>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Proposed Tier</th>
                <th>Typical Scope</th>
                <th>Target Evidence</th>
                <th>Primary Deliverable</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Tier 1 · Diagnostic Snapshot</strong></td>
                <td className="text-secondary">Single priority workload desk review &amp; feasibility screen</td>
                <td><span className="status-chip gold">E0–E2</span></td>
                <td className="text-secondary">Rapid architectural risk brief &amp; full-audit input checklist</td>
              </tr>
              <tr>
                <td><strong>Tier 2 · Core Compute Economics Audit</strong></td>
                <td className="text-secondary">1–2 production workloads; API vs Cloud vs Neocloud vs Colo TCO</td>
                <td><span className="status-chip teal">E1–E3</span></td>
                <td className="text-secondary">Executive decision brief, deterministic sensitivity pack &amp; residency matrix</td>
              </tr>
              <tr>
                <td><strong>Tier 3 · Deep Multi-Workload &amp; Benchmark Audit</strong></td>
                <td className="text-secondary">Multi-workload fleet + staging GPU load benchmarking &amp; RFP scoring</td>
                <td><span className="status-chip pass">E3–E4</span></td>
                <td className="text-secondary">Lab-verified throughput/latency dossier &amp; CFO/CTO investment defense</td>
              </tr>
              <tr>
                <td><strong>Tier 4 · Periodic Compute FinOps Review</strong></td>
                <td className="text-secondary">Recurring post-audit re-baselining &amp; reservation renewal governance</td>
                <td><span className="status-chip teal">E2–E4</span></td>
                <td className="text-secondary">Periodic unit-cost drift report &amp; architecture update memo</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Evidence Classification Ladder (E0-E5) */}
      <section className="card" style={{ marginBottom: 28 }}>
        <div style={{ marginBottom: 14 }}>
          <span className="eyebrow">DEC-025 Evidence Classification Governance</span>
          <h2 className="section-heading" style={{ margin: 0 }}>
            Evidence Grades (E0 → E5)
          </h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Grade</th>
                <th>Classification</th>
                <th>Source Scope</th>
                <th>Permitted Governance Use</th>
              </tr>
            </thead>
            <tbody>
              {EVIDENCE_GRADE_LADDER.map((ev) => (
                <tr key={ev.grade}>
                  <td>
                    <span
                      className={`status-chip ${
                        ev.grade === "E4" || ev.grade === "E5"
                          ? "pass"
                          : ev.grade === "E3"
                          ? "teal"
                          : "gold"
                      }`}
                    >
                      {ev.grade}
                    </span>
                  </td>
                  <td>
                    <strong>{ev.label}</strong>
                  </td>
                  <td>{ev.scope}</td>
                  <td className="text-secondary">{ev.allowedUse}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Action Card */}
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
          <div className="stack-sm" style={{ maxWidth: "62ch" }}>
            <h2 className="card-heading" style={{ margin: 0 }}>
              Ready to Inspect a Sample Report or Prepare a Scoping Brief?
            </h2>
            <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
              Review three synthetic <span className="mono">E0</span> audit scenarios (including a
              vendor-neutral &ldquo;Stay on External API&rdquo; outcome and a 70B VRAM feasibility
              rejection), or build a structured local scoping brief to email directly to{" "}
              <a
                href={`mailto:${TSCL_AUDIT_CONTACT_EMAIL}`}
                style={{ color: "var(--gold-400)", textDecoration: "underline" }}
              >
                {TSCL_AUDIT_CONTACT_EMAIL}
              </a>
              .
            </p>
          </div>
          <div className="btn-row">
            <Link href="/audit/sample-report/" className="btn btn-teal">
              View E0 Sample Report
            </Link>
            <Link href="/audit/enquiry/" className="btn btn-gold">
              Build Local Scoping Brief →
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
