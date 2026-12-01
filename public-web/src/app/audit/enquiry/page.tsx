"use client";

import React, { useState } from "react";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import { downloadJsonFile, downloadMarkdownFile } from "@/lib/exportUtils";
import {
  AuditEnquiryBrief,
  AuditEnquiryForm,
  AuditEnquiryValidationError,
  AuditRedundancyMode,
  AuditWorkloadDomain,
  INITIAL_AUDIT_ENQUIRY_FORM,
  TSCL_AUDIT_CONTACT_EMAIL,
  WORKLOAD_DOMAIN_SPECS,
  buildAuditEnquiryBrief,
  buildAuditEnquiryMailto,
  formatAuditEnquiryMarkdown,
  getWorkloadDomainSpec,
  validateAuditEnquiry,
} from "@/lib/publicAuditModel";

export default function AuditEnquiryPage() {
  const [form, setForm] = useState<AuditEnquiryForm>(INITIAL_AUDIT_ENQUIRY_FORM);
  const [errors, setErrors] = useState<AuditEnquiryValidationError[]>([]);
  const [brief, setBrief] = useState<AuditEnquiryBrief | null>(null);
  const [copied, setCopied] = useState(false);

  const handleDomainChange = (nextDomain: AuditWorkloadDomain) => {
    const spec = getWorkloadDomainSpec(nextDomain);
    setForm((prev) => ({
      ...prev,
      workloadDomain: nextDomain,
      billingUnitLabel: spec.canonicalUnit,
      maxP95LatencyMs: spec.defaultLatencyMs,
    }));
  };

  const handleGenerateBrief = (e: React.FormEvent) => {
    e.preventDefault();
    setCopied(false);
    const validationErrors = validateAuditEnquiry(form);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      setBrief(null);
      return;
    }
    setErrors([]);
    setBrief(buildAuditEnquiryBrief(form));
  };

  const handleReset = () => {
    setForm(INITIAL_AUDIT_ENQUIRY_FORM);
    setErrors([]);
    setBrief(null);
    setCopied(false);
  };

  const handleCopyMarkdown = async () => {
    if (!brief) return;
    try {
      await navigator.clipboard.writeText(formatAuditEnquiryMarkdown(brief));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const activeSpec = getWorkloadDomainSpec(form.workloadDomain);

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">AI Compute Economics Audit · Local Scoping Brief Builder</span>
        <h1 className="page-title">Prepare an Audit Workload Scoping Brief</h1>
        <p className="page-lead">
          Structure your AI workload units, latency/availability SLAs, and data residency
          requirements into a clean Markdown or JSON scoping brief.{" "}
          <strong>This static website does not submit forms to a server:</strong> your document is
          generated locally in your browser so you can review and email it directly to{" "}
          <span className="mono">{TSCL_AUDIT_CONTACT_EMAIL}</span>.
        </p>
        <div className="btn-row" style={{ marginTop: 14 }}>
          <Link href="/audit/" className="btn btn-sm">
            ← Back to Compute Audit Overview
          </Link>
          <Link href="/audit/sample-report/" className="btn btn-sm btn-teal">
            Inspect E0 Sample Report
          </Link>
        </div>
      </div>

      <DemoBanner
        scopeLabel="ZERO-BACKEND PRIVACY NOTICE"
        detail="No receiving server, database, cookie, or analytics tracker exists on this static site. Clicking 'Generate Local Scoping Brief' creates a browser-local document only — it is NOT transmitted to TSCL until you send it by email. Do NOT enter API keys, passwords, or confidential invoices here."
      />

      <div className="grid-2">
        {/* Left: Workload Requirements Form */}
        <section className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              marginBottom: 14,
            }}
          >
            <h2 className="card-title" style={{ margin: 0 }}>
              Workload &amp; Performance Requirements
            </h2>
            <span className="status-chip teal">BROWSER-LOCAL ONLY</span>
          </div>

          <form onSubmit={handleGenerateBrief} className="stack-sm" noValidate>
            <div className="field">
              <label htmlFor="aud-org">Organization / Enterprise Name *</label>
              <input
                id="aud-org"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                placeholder="e.g. Example Indian Enterprise Ltd."
                required
              />
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="aud-name">Contact Name *</label>
                <input
                  id="aud-name"
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  placeholder="Full name"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="aud-email">Work Email *</label>
                <input
                  id="aud-email"
                  type="email"
                  value={form.workEmail}
                  onChange={(e) => setForm({ ...form, workEmail: e.target.value })}
                  placeholder="name@company.com"
                  required
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="aud-domain">AI Workload Domain</label>
                <select
                  id="aud-domain"
                  value={form.workloadDomain}
                  onChange={(e) => handleDomainChange(e.target.value as AuditWorkloadDomain)}
                >
                  {WORKLOAD_DOMAIN_SPECS.map((spec) => (
                    <option key={spec.domain} value={spec.domain}>
                      {spec.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="aud-unit">
                  Canonical Unit <span className="unit-hint">auto-matched</span>
                </label>
                <input
                  id="aud-unit"
                  value={form.billingUnitLabel}
                  onChange={(e) => setForm({ ...form, billingUnitLabel: e.target.value })}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="aud-vol">
                  Monthly Volume <span className="unit-hint">{form.billingUnitLabel}</span>
                </label>
                <input
                  id="aud-vol"
                  type="number"
                  min={1}
                  step={1000}
                  value={form.monthlyVolume}
                  onChange={(e) => setForm({ ...form, monthlyVolume: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label htmlFor="aud-peak">
                  Peak-to-Average Ratio <span className="unit-hint">&gt;= 1.0x</span>
                </label>
                <input
                  id="aud-peak"
                  type="number"
                  min={1}
                  step={0.1}
                  value={form.peakToAverageRatio}
                  onChange={(e) => setForm({ ...form, peakToAverageRatio: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="aud-lat">
                  Target p95 Latency <span className="unit-hint">ms</span>
                </label>
                <input
                  id="aud-lat"
                  type="number"
                  min={1}
                  step={50}
                  value={form.maxP95LatencyMs}
                  onChange={(e) => setForm({ ...form, maxP95LatencyMs: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label htmlFor="aud-avail">
                  Target Availability <span className="unit-hint">%</span>
                </label>
                <input
                  id="aud-avail"
                  type="number"
                  min={90}
                  max={100}
                  step={0.1}
                  value={form.targetAvailabilityPct}
                  onChange={(e) =>
                    setForm({ ...form, targetAvailabilityPct: Number(e.target.value) })
                  }
                />
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="aud-res">Data Residency Posture</label>
                <select
                  id="aud-res"
                  value={form.dataResidencyRequirement}
                  onChange={(e) => setForm({ ...form, dataResidencyRequirement: e.target.value })}
                >
                  <option value="India Onshore Only (Strict Residency)">
                    India Onshore Only (Strict Residency)
                  </option>
                  <option value="Dedicated Single-Tenant VPC / Bare Metal">
                    Dedicated Single-Tenant VPC / Bare Metal
                  </option>
                  <option value="Regulated / Air-Gapped Compliance Zone">
                    Regulated / Air-Gapped Compliance Zone
                  </option>
                  <option value="Flexible / Multi-Region Permitted">
                    Flexible / Multi-Region Permitted
                  </option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="aud-red">Redundancy Topology</label>
                <select
                  id="aud-red"
                  value={form.redundancyRequirement}
                  onChange={(e) =>
                    setForm({ ...form, redundancyRequirement: e.target.value as AuditRedundancyMode })
                  }
                >
                  <option value="GPU_N_PLUS_K">GPU N+k Failover</option>
                  <option value="NODE_N_PLUS_1">Full Node N+1 Failover</option>
                  <option value="NONE">Best-Effort / No Failover (Dev Only)</option>
                </select>
              </div>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="aud-curr">Current Compute Architecture</label>
                <select
                  id="aud-curr"
                  value={form.currentArchitecture}
                  onChange={(e) => setForm({ ...form, currentArchitecture: e.target.value })}
                >
                  <option value="External Managed APIs">External Managed APIs</option>
                  <option value="Cloud On-Demand / Reserved GPUs">
                    Cloud On-Demand / Reserved GPUs
                  </option>
                  <option value="On-Premises / Colocation GPUs">
                    On-Premises / Colocation GPUs
                  </option>
                  <option value="Pre-Production / Architecture Evaluation">
                    Pre-Production / Architecture Evaluation
                  </option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="aud-ev">Baseline Evidence Availability</label>
                <select
                  id="aud-ev"
                  value={form.baselineEvidenceReadiness}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      baselineEvidenceReadiness: e.target
                        .value as AuditEnquiryForm["baselineEvidenceReadiness"],
                    })
                  }
                >
                  <option value="E3_INVOICE_UNDER_NDA">
                    E3 — Confirmed Invoices Available Under NDA
                  </option>
                  <option value="E1_PUBLIC_LIST">
                    E1 — Published API / Cloud List Rates Only
                  </option>
                  <option value="E0_ESTIMATE">E0 — Early Synthetic Volume Estimate</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="aud-notes">
                Non-Confidential Architecture Notes (Do NOT paste API keys, passwords, or raw
                invoices)
              </label>
              <textarea
                id="aud-notes"
                rows={4}
                value={form.technicalNotes}
                onChange={(e) => setForm({ ...form, technicalNotes: e.target.value })}
                placeholder={`Example for ${activeSpec.label}: target model family, context length, operating hours, or compliance constraints.`}
              />
            </div>

            {errors.length > 0 && (
              <div className="field-error" role="alert" data-testid="enquiry-error-alert">
                <strong>Please resolve {errors.length} validation issue(s):</strong>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                  {errors.map((err, i) => (
                    <li key={i}>{err.message}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="btn-row" style={{ marginTop: 8 }}>
              <button type="submit" className="btn btn-gold" data-testid="enquiry-generate-btn">
                Generate Local Scoping Brief
              </button>
              <button type="button" className="btn" onClick={handleReset}>
                Reset Form
              </button>
            </div>
          </form>
        </section>

        {/* Right: Local Brief Preview & Direct Contact Instructions */}
        <section className="stack-md">
          <div className="card" data-testid="enquiry-output-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <h2 className="card-title" style={{ margin: 0 }}>
                Browser-Local Scoping Document
              </h2>
              {brief && (
                <span className="status-chip warn" data-testid="enquiry-local-status">
                  NOT SUBMITTED · LOCAL DOCUMENT
                </span>
              )}
            </div>

            {!brief ? (
              <div className="stack-sm">
                <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
                  Fill out the workload requirements on the left and click{" "}
                  <strong>Generate Local Scoping Brief</strong>. Your brief will appear here for
                  download (<span className="mono">.md</span> / <span className="mono">.json</span>
                  ), clipboard copy, or opening in your own email client addressed to{" "}
                  <span className="mono">{TSCL_AUDIT_CONTACT_EMAIL}</span>.
                </p>
                <p className="muted" style={{ fontSize: 12.5, margin: 0 }}>
                  <strong>How to contact TSCL directly:</strong> You may also email{" "}
                  <a
                    href={`mailto:${TSCL_AUDIT_CONTACT_EMAIL}?subject=${encodeURIComponent(
                      "AI Compute Economics Audit Enquiry"
                    )}`}
                    style={{ color: "var(--gold-400)", textDecoration: "underline" }}
                  >
                    {TSCL_AUDIT_CONTACT_EMAIL}
                  </a>{" "}
                  directly to request a mutual NDA before sharing invoices or traces.
                </p>
              </div>
            ) : (
              <div className="stack-sm">
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <span className="mono" style={{ fontSize: 12, color: "var(--gold-400)" }}>
                    Reference: {brief.referenceId}
                  </span>
                  <span className="muted" style={{ fontSize: 12 }}>
                    Dispatch manually to {brief.dispatchEmail}
                  </span>
                </div>

                <pre
                  className="mono"
                  data-testid="enquiry-brief-preview"
                  style={{
                    margin: 0,
                    padding: 14,
                    borderRadius: "var(--radius-sm)",
                    background: "var(--navy-950)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12,
                    whiteSpace: "pre-wrap",
                    overflowX: "auto",
                    color: "var(--text-secondary)",
                  }}
                >
                  {formatAuditEnquiryMarkdown(brief)}
                </pre>

                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm btn-gold"
                    onClick={() =>
                      downloadMarkdownFile(
                        `${brief.referenceId.toLowerCase()}.md`,
                        formatAuditEnquiryMarkdown(brief)
                      )
                    }
                  >
                    Download Markdown (.md)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      downloadJsonFile(`${brief.referenceId.toLowerCase()}.json`, brief)
                    }
                  >
                    Download JSON (.json)
                  </button>
                  <button type="button" className="btn btn-sm btn-teal" onClick={handleCopyMarkdown}>
                    {copied ? "✓ Copied Brief" : "Copy Brief Text"}
                  </button>
                  <a
                    href={buildAuditEnquiryMailto(brief)}
                    className="btn btn-sm"
                    data-testid="enquiry-mailto-link"
                  >
                    Open Email Draft ({TSCL_AUDIT_CONTACT_EMAIL}) →
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="card stack-sm">
            <h2 className="card-title">Security, Privacy &amp; Non-Binding Notice</h2>
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                color: "var(--text-secondary)",
                fontSize: 13,
              }}
            >
              <li>
                <strong>No Server Transmission:</strong> This static website does not transmit form
                inputs to TSCL or store them in browser storage or cookies.
              </li>
              <li>
                <strong>Credential Guard Active:</strong> The form blocks accidental entry of API
                keys, Bearer tokens, private keys, or inline passwords.
              </li>
              <li>
                <strong>NDA Before Commercial Evidence:</strong> Confirmed invoices (
                <span className="mono">E3</span>) and production telemetry (
                <span className="mono">E4</span>/<span className="mono">E5</span>) are exchanged
                privately only after mutual NDA execution.
              </li>
              <li>
                <strong>Non-Binding:</strong> Preparing or emailing a scoping brief initiates a
                technical discussion only and does not create a commercial quotation.
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
