"use client";

import React, { useState } from "react";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import { downloadJsonFile, downloadMarkdownFile } from "@/lib/exportUtils";
import {
  PUBLIC_SAMPLE_AUDIT_SCENARIOS,
  TSCL_AUDIT_CONTACT_EMAIL,
  formatSampleReportMarkdown,
  getSampleAuditScenario,
} from "@/lib/publicAuditModel";

export default function SampleAuditReportPage() {
  const [selectedId, setSelectedId] = useState<string>(
    PUBLIC_SAMPLE_AUDIT_SCENARIOS[0].scenarioId
  );
  const scenario = getSampleAuditScenario(selectedId);

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">AI Compute Economics Audit · E0 Synthetic Sample Deliverable</span>
        <h1 className="page-title">Sample Compute Economics Audit Report (E0)</h1>
        <p className="page-lead">
          Inspect how TSCL structures an independent, vendor-neutral Compute Economics Audit —
          covering workload units, hardware feasibility gates, indexed relative cost comparisons,
          sensitivity shocks, evidence grades, and explicit limitations.
        </p>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <Link href="/audit/" className="btn btn-sm">
            ← Compute Audit Overview
          </Link>
          <Link href="/audit/enquiry/" className="btn btn-sm btn-gold">
            Prepare Your Own Scoping Brief →
          </Link>
        </div>
      </div>

      <DemoBanner
        scopeLabel="E0 SYNTHETIC SAMPLE REPORT — NOT A COMMERCIAL QUOTATION"
        detail="All figures below are synthetic E0 demonstration fixtures indexed to Baseline = 100.0 for methodology inspection only. Zero internal delivery costs, vendor hourly rates, or profit margins are exposed on this public site."
      />

      {/* Scenario Switcher */}
      <section className="card" style={{ marginBottom: 24 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <span className="eyebrow">Select Synthetic E0 Sample Case</span>
            <h2 className="card-heading" style={{ margin: 0 }}>
              {scenario.title}
            </h2>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-sm btn-gold"
              data-testid="sample-export-md"
              onClick={() =>
                downloadMarkdownFile(
                  `${scenario.scenarioId}_sample_report.md`,
                  formatSampleReportMarkdown(scenario)
                )
              }
            >
              Download Sample (.md)
            </button>
            <button
              type="button"
              className="btn btn-sm"
              data-testid="sample-export-json"
              onClick={() =>
                downloadJsonFile(`${scenario.scenarioId}_sample_report.json`, scenario)
              }
            >
              Download Sample (.json)
            </button>
          </div>
        </div>

        <div className="btn-row" role="tablist" aria-label="Sample audit scenarios">
          {PUBLIC_SAMPLE_AUDIT_SCENARIOS.map((item) => {
            const active = item.scenarioId === scenario.scenarioId;
            return (
              <button
                key={item.scenarioId}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`sample-tab-${item.scenarioId}`}
                className={`btn btn-sm ${active ? "btn-gold" : ""}`}
                onClick={() => setSelectedId(item.scenarioId)}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      </section>

      {/* Executive Summary & Vendor-Neutral Verdict */}
      <section className="card stack-md" style={{ marginBottom: 24 }} data-testid="sample-verdict-card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <span className="status-chip gold">E0 SYNTHETIC SAMPLE</span>
            <span className="status-chip fail">NOT A BINDING QUOTE · RELEASE BLOCKED</span>
            {scenario.vendorNeutralExternalApiPreferred && (
              <span className="status-chip teal" data-testid="sample-vendor-neutral-badge">
                VENDOR-NEUTRAL: STAY ON EXTERNAL API
              </span>
            )}
          </div>
          <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Classification: {scenario.disclosureTier}
          </span>
        </div>

        <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
          {scenario.executiveSummary}
        </p>

        <div className="kpi-grid">
          <div className="kpi-tile">
            <div className="kpi-label">Workload &amp; Canonical Unit</div>
            <div className="kpi-value" style={{ fontSize: 18 }}>
              {scenario.monthlyBillableUnits.toLocaleString("en-US")}
            </div>
            <div className="kpi-sub">
              {scenario.billingUnitLabel}/mo (successful:{" "}
              {scenario.successfulWorkloadUnitsMonthly.toLocaleString("en-US")})
            </div>
          </div>
          <div className="kpi-tile">
            <div className="kpi-label">Peak Concurrency &amp; Precision</div>
            <div className="kpi-value teal" style={{ fontSize: 18 }}>
              {scenario.peakConcurrentStreams} streams · {scenario.requiredPrecision}
            </div>
            <div className="kpi-sub">
              SLA &lt;= {scenario.performanceRequirements.maxP95LatencyMs} ms p95 ·{" "}
              {scenario.performanceRequirements.targetAvailabilityPct}% avail.
            </div>
          </div>
          <div className="kpi-tile">
            <div className="kpi-label">Residency &amp; Redundancy</div>
            <div className="kpi-value" style={{ fontSize: 16 }}>
              {scenario.performanceRequirements.redundancyRequirement}
            </div>
            <div className="kpi-sub">
              {scenario.performanceRequirements.dataResidencyRequirement}
            </div>
          </div>
          <div className="kpi-tile">
            <div className="kpi-label">Recommended Architecture (E0)</div>
            <div className="kpi-value gold" style={{ fontSize: 16 }}>
              {scenario.recommendedArchitectureType}
            </div>
            <div className="kpi-sub">{scenario.recommendedOptionLabel}</div>
          </div>
        </div>

        <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
          <strong>Recommendation Rationale:</strong> {scenario.recommendationRationale}
        </p>
      </section>

      {/* Architecture Comparison Table */}
      <section className="card" style={{ marginBottom: 24 }} data-testid="sample-comparison-card">
        <div style={{ marginBottom: 14 }}>
          <span className="eyebrow">Physical Feasibility &amp; Relative Cost Index (Baseline = 100.0)</span>
          <h2 className="section-heading" style={{ margin: 0 }}>
            Side-by-Side Architecture Evaluation
          </h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Candidate Architecture</th>
                <th>Feasibility</th>
                <th>GPUs (Active + Red)</th>
                <th>Facility kW</th>
                <th>Rel. Cost Index</th>
                <th>Illustrative Delta</th>
                <th>Uncertainty</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {scenario.options.map((opt) => (
                <tr key={opt.optionId}>
                  <td className="mono">{opt.rank !== null ? `#${opt.rank}` : "—"}</td>
                  <td>
                    <strong>{opt.optionLabel}</strong>
                    {opt.infeasibilityReasons.length > 0 && (
                      <div style={{ color: "var(--bad)", fontSize: 12, marginTop: 4 }}>
                        {opt.infeasibilityReasons.join(" ")}
                      </div>
                    )}
                    {opt.engineeringNotes.length > 0 && (
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        {opt.engineeringNotes[0]}
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={`status-chip ${opt.feasible ? "pass" : "fail"}`}>
                      {opt.feasible ? "FEASIBLE" : "INFEASIBLE"}
                    </span>
                  </td>
                  <td className="mono">
                    {opt.totalAllocatedGpus !== null
                      ? `${opt.totalAllocatedGpus} (${opt.allocatedActiveGpus}+${opt.redundancyGpus}) / ${opt.allocatedServers} srv`
                      : "Metered API"}
                  </td>
                  <td className="mono">
                    {opt.indicativeFacilityLoadKw !== null
                      ? `${opt.indicativeFacilityLoadKw.toFixed(2)} kW`
                      : "N/A"}
                  </td>
                  <td className="mono">
                    {opt.relativeCostIndex !== null ? opt.relativeCostIndex.toFixed(1) : "N/A"}
                  </td>
                  <td className="mono">
                    {opt.illustrativeSavingsPct !== null
                      ? `${opt.illustrativeSavingsPct >= 0 ? "+" : ""}${opt.illustrativeSavingsPct.toFixed(1)}%`
                      : "DISQUALIFIED"}
                  </td>
                  <td className="mono">
                    {opt.feasible ? `±${opt.uncertaintyBandPct}%` : "—"}
                  </td>
                  <td>
                    <span className="status-chip gold">{opt.evidenceGrade}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Sensitivity Stress Table & Evidence Register */}
      <div className="grid-2" style={{ marginBottom: 24 }}>
        <section className="card">
          <div style={{ marginBottom: 12 }}>
            <span className="eyebrow">Stress Testing</span>
            <h2 className="card-heading" style={{ margin: 0 }}>
              Cost-Shock Sensitivity (vs. Baseline = 100.0)
            </h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Multiplier</th>
                  <th>Index</th>
                  <th>Delta</th>
                </tr>
              </thead>
              <tbody>
                {scenario.sensitivity.map((row) => (
                  <tr key={row.shockLabel}>
                    <td>{row.shockLabel}</td>
                    <td className="mono">{row.multiplier.toFixed(2)}x</td>
                    <td className="mono">{row.recommendedIndex.toFixed(1)}</td>
                    <td className="mono">
                      <span className={`status-chip ${row.favorableVsBaseline ? "pass" : "warn"}`}>
                        {row.deltaVsBaselinePct >= 0 ? "+" : ""}
                        {row.deltaVsBaselinePct.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card">
          <div style={{ marginBottom: 12 }}>
            <span className="eyebrow">DEC-025 Evidence Upgrade Path</span>
            <h2 className="card-heading" style={{ margin: 0 }}>
              Evidence &amp; Uncertainty Register
            </h2>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Parameter</th>
                  <th>Current → Req.</th>
                  <th>Band</th>
                </tr>
              </thead>
              <tbody>
                {scenario.evidenceRegister.map((ev) => (
                  <tr key={ev.itemId}>
                    <td className="mono">{ev.itemId}</td>
                    <td>
                      <strong>{ev.category}:</strong> {ev.parameter}
                      <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                        {ev.notes}
                      </div>
                    </td>
                    <td className="mono">
                      {ev.currentGrade} → {ev.requiredGradeForCommercialSignoff}
                    </td>
                    <td className="mono">±{ev.uncertaintyPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Assumptions & Limitations */}
      <div className="grid-2">
        <section className="card stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            Key Modeling Assumptions (E0)
          </h2>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)", fontSize: 13.5 }}>
            {scenario.assumptions.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>

        <section className="card stack-sm">
          <h2 className="card-title" style={{ margin: 0 }}>
            Explicit Limitations &amp; Release Gate
          </h2>
          <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)", fontSize: 13.5 }}>
            {scenario.limitations.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
          <p className="muted" style={{ margin: "6px 0 0", fontSize: 12.5 }}>
            To commission a private NDA audit using real <span className="mono">E3</span> invoices
            and <span className="mono">E4</span> benchmarks,{" "}
            <Link href="/audit/enquiry/" style={{ color: "var(--gold-400)", textDecoration: "underline" }}>
              prepare a local scoping brief
            </Link>{" "}
            or email{" "}
            <a
              href={`mailto:${TSCL_AUDIT_CONTACT_EMAIL}`}
              style={{ color: "var(--gold-400)", textDecoration: "underline" }}
            >
              {TSCL_AUDIT_CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
