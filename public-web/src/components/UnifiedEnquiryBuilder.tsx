"use client";

import React, { useState } from "react";
import Link from "next/link";
import { COMPANY_CONFIG } from "@/lib/companyConfig";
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

export type EnquiryTrack = "AUDIT" | "GENERAL" | "PARTNER";

interface UnifiedEnquiryBuilderProps {
  defaultTrack: EnquiryTrack;
  eyebrow: string;
  heading: string;
  lead: string;
  showAuditQuickLinks?: boolean;
}

export function UnifiedEnquiryBuilder({
  defaultTrack,
  eyebrow,
  heading,
  lead,
  showAuditQuickLinks = false,
}: UnifiedEnquiryBuilderProps) {
  const [track, setTrack] = useState<EnquiryTrack>(defaultTrack);
  const [form, setForm] = useState<AuditEnquiryForm>(INITIAL_AUDIT_ENQUIRY_FORM);
  const [partnerCategory, setPartnerCategory] = useState<string>(
    "Indian Sovereign Cloud / GPU Neocloud"
  );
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

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    setCopied(false);

    const preparedForm: AuditEnquiryForm =
      track === "PARTNER"
        ? {
            ...form,
            currentArchitecture: `Ecosystem / Partner Inquiry (${partnerCategory})`,
            monthlyVolume: Math.max(1, form.monthlyVolume || 1),
          }
        : form;

    const validationErrors = validateAuditEnquiry(preparedForm);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      setBrief(null);
      return;
    }
    setErrors([]);
    setBrief(buildAuditEnquiryBrief(preparedForm));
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
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="page-title">{heading}</h1>
        <p className="page-lead">
          {lead}{" "}
          <strong>This static website does not submit forms to a server:</strong> your brief is
          generated locally in your browser so you can review and email it directly to{" "}
          <span className="mono">{TSCL_AUDIT_CONTACT_EMAIL}</span>.
        </p>
        {showAuditQuickLinks ? (
          <div className="btn-row" style={{ marginTop: 14 }}>
            <Link href="/audit/" className="btn btn-sm">
              ← Back to Compute Audit Overview
            </Link>
            <Link href="/audit/sample-report/" className="btn btn-sm btn-teal">
              Inspect E0 Sample Report
            </Link>
          </div>
        ) : null}
      </div>

      {/* Unified Track Selector */}
      <div className="tab-strip" role="tablist" aria-label="Enquiry type">
        <button
          type="button"
          role="tab"
          aria-selected={track === "AUDIT"}
          className={`tab-btn${track === "AUDIT" ? " active" : ""}`}
          onClick={() => {
            setTrack("AUDIT");
            setBrief(null);
            setErrors([]);
          }}
        >
          Compute Audit Scoping Brief
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={track === "GENERAL"}
          className={`tab-btn${track === "GENERAL" ? " active" : ""}`}
          onClick={() => {
            setTrack("GENERAL");
            setBrief(null);
            setErrors([]);
          }}
        >
          Workload &amp; Architecture Review
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={track === "PARTNER"}
          className={`tab-btn${track === "PARTNER" ? " active" : ""}`}
          onClick={() => {
            setTrack("PARTNER");
            setBrief(null);
            setErrors([]);
          }}
        >
          Ecosystem &amp; Infrastructure Partner
        </button>
      </div>

      <div className="grid-2" style={{ alignItems: "start" }}>
        <section className="card">
          <h2 className="card-title">
            {track === "AUDIT"
              ? "1. Audit Workload Parameters"
              : track === "PARTNER"
              ? "1. Ecosystem & Partner Details"
              : "1. Technical Scoping Details"}
          </h2>

          <form onSubmit={handleGenerate} className="stack-sm" noValidate>
            <div className="field">
              <label htmlFor="enq-org">Organization Name *</label>
              <input
                id="enq-org"
                value={form.organization}
                onChange={(e) => setForm({ ...form, organization: e.target.value })}
                placeholder="e.g. Acme AI Systems"
                required
              />
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="enq-name">Contact Name *</label>
                <input
                  id="enq-name"
                  value={form.contactName}
                  onChange={(e) => setForm({ ...form, contactName: e.target.value })}
                  placeholder="Full name"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="enq-email">Work Email *</label>
                <input
                  id="enq-email"
                  type="email"
                  value={form.workEmail}
                  onChange={(e) => setForm({ ...form, workEmail: e.target.value })}
                  placeholder="name@company.com"
                  required
                />
              </div>
            </div>

            {track === "PARTNER" ? (
              <div className="field">
                <label htmlFor="enq-partner-cat">Partner Organization Type</label>
                <select
                  id="enq-partner-cat"
                  value={partnerCategory}
                  onChange={(e) => setPartnerCategory(e.target.value)}
                >
                  <option value="Indian Sovereign Cloud / GPU Neocloud">
                    Indian Sovereign Cloud / GPU Neocloud
                  </option>
                  <option value="Colocation / Data Centre Operator">
                    Colocation / Data Centre Operator
                  </option>
                  <option value="Hardware OEM / Server Integrator">
                    Hardware OEM / Server Integrator
                  </option>
                  <option value="VC / Accelerator / Ecosystem Partner">
                    VC / Accelerator / Ecosystem Partner
                  </option>
                </select>
              </div>
            ) : (
              <>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="enq-domain">Workload Domain</label>
                    <select
                      id="enq-domain"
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
                    <label htmlFor="enq-unit">Canonical Billing Unit</label>
                    <input
                      id="enq-unit"
                      value={form.billingUnitLabel}
                      onChange={(e) => setForm({ ...form, billingUnitLabel: e.target.value })}
                    />
                  </div>
                </div>

                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="enq-volume">
                      Estimated Monthly Volume <span className="unit-hint">{activeSpec.canonicalUnit}</span>
                    </label>
                    <input
                      id="enq-volume"
                      type="number"
                      min={1}
                      value={form.monthlyVolume}
                      onChange={(e) =>
                        setForm({ ...form, monthlyVolume: Number(e.target.value) || 0 })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="enq-peak">
                      Peak-to-Average Ratio <span className="unit-hint">1.0–25.0</span>
                    </label>
                    <input
                      id="enq-peak"
                      type="number"
                      min={1}
                      max={25}
                      step={0.5}
                      value={form.peakToAverageRatio}
                      onChange={(e) =>
                        setForm({ ...form, peakToAverageRatio: Number(e.target.value) || 1 })
                      }
                    />
                  </div>
                </div>

                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="enq-latency">
                      Max P95 Latency <span className="unit-hint">ms</span>
                    </label>
                    <input
                      id="enq-latency"
                      type="number"
                      min={10}
                      max={60000}
                      value={form.maxP95LatencyMs}
                      onChange={(e) =>
                        setForm({ ...form, maxP95LatencyMs: Number(e.target.value) || 100 })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="enq-avail">
                      Target Availability <span className="unit-hint">%</span>
                    </label>
                    <input
                      id="enq-avail"
                      type="number"
                      min={90}
                      max={99.999}
                      step={0.05}
                      value={form.targetAvailabilityPct}
                      onChange={(e) =>
                        setForm({ ...form, targetAvailabilityPct: Number(e.target.value) || 99.5 })
                      }
                    />
                  </div>
                </div>

                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="enq-redundancy">Redundancy Requirement</label>
                    <select
                      id="enq-redundancy"
                      value={form.redundancyRequirement}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          redundancyRequirement: e.target.value as AuditRedundancyMode,
                        })
                      }
                    >
                      <option value="NONE">None (Best Effort)</option>
                      <option value="GPU_N_PLUS_K">GPU N+K Redundancy</option>
                      <option value="NODE_N_PLUS_1">Node N+1 Failover</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="enq-evidence">Baseline Evidence Readiness</label>
                    <select
                      id="enq-evidence"
                      value={form.baselineEvidenceReadiness}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          baselineEvidenceReadiness: e.target.value as
                            | "E0_ESTIMATE"
                            | "E1_PUBLIC_LIST"
                            | "E3_INVOICE_UNDER_NDA",
                        })
                      }
                    >
                      <option value="E0_ESTIMATE">E0 — Internal Estimates Only</option>
                      <option value="E1_PUBLIC_LIST">E1 — Public List Pricing Baseline</option>
                      <option value="E3_INVOICE_UNDER_NDA">
                        E3 — Redacted Invoices Available Under NDA
                      </option>
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="enq-residency">Data Residency Requirement</label>
                  <input
                    id="enq-residency"
                    value={form.dataResidencyRequirement}
                    onChange={(e) =>
                      setForm({ ...form, dataResidencyRequirement: e.target.value })
                    }
                  />
                </div>
              </>
            )}

            <div className="field">
              <label htmlFor="enq-notes">Technical Context &amp; Notes (Do Not Include PII)</label>
              <textarea
                id="enq-notes"
                rows={4}
                value={form.technicalNotes}
                onChange={(e) => setForm({ ...form, technicalNotes: e.target.value })}
                placeholder={
                  track === "PARTNER"
                    ? "Describe your infrastructure capabilities, Indian regions, or collaboration scope."
                    : "Share model architecture, current API/cloud mix, latency goals, or compliance constraints. Do not paste end-user PII."
                }
              />
            </div>

            {errors.length > 0 ? (
              <div className="card" style={{ borderColor: "var(--status-fail)", padding: 12 }} role="alert">
                <div className="field-error" style={{ fontWeight: 700, marginBottom: 4 }}>
                  Please review the following fields:
                </div>
                <ul className="clean-list" style={{ fontSize: 12.5, color: "#fca5a5" }}>
                  {errors.map((err) => (
                    <li key={`${err.field}-${err.message}`}>{err.message}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="btn-row" style={{ marginTop: 6 }}>
              <button type="submit" className="btn btn-gold" data-testid="btn-generate-brief">
                Generate Local Scoping Brief
              </button>
              <button type="button" className="btn" onClick={handleReset}>
                Reset Form
              </button>
            </div>
          </form>
        </section>

        <div className="stack-md">
          <section className="card stack-sm" aria-live="polite">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                2. Generated Local Brief Preview
              </h2>
              <span className="status-chip gold">NOT SENT AUTOMATICALLY</span>
            </div>

            {brief ? (
              <div className="stack-sm">
                <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
                  Reference <span className="mono">{brief.referenceId}</span> generated locally in
                  your browser. Review it below, then download or open your email client to send it
                  to <span className="mono">{TSCL_AUDIT_CONTACT_EMAIL}</span>.
                </p>

                <pre
                  style={{
                    margin: 0,
                    padding: 14,
                    borderRadius: "var(--radius-sm)",
                    background: "var(--navy-950)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12,
                    overflowX: "auto",
                    whiteSpace: "pre-wrap",
                    color: "var(--text-secondary)",
                    maxHeight: 320,
                  }}
                >
                  {formatAuditEnquiryMarkdown(brief)}
                </pre>

                <div className="btn-row">
                  <a href={buildAuditEnquiryMailto(brief)} className="btn btn-gold btn-sm">
                    Open Email Draft ({TSCL_AUDIT_CONTACT_EMAIL}) →
                  </a>
                  <button
                    type="button"
                    className="btn btn-teal btn-sm"
                    onClick={handleCopyMarkdown}
                  >
                    {copied ? "Copied Markdown ✓" : "Copy Markdown"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      downloadMarkdownFile(
                        `${brief.referenceId}.md`,
                        formatAuditEnquiryMarkdown(brief)
                      )
                    }
                  >
                    Download .MD
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => downloadJsonFile(`${brief.referenceId}.json`, brief)}
                  >
                    Download .JSON
                  </button>
                </div>
              </div>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                Complete the required fields on the left and click{" "}
                <strong>Generate Local Scoping Brief</strong>. Nothing leaves your browser until you
                explicitly email the generated brief to{" "}
                <span className="mono">{TSCL_AUDIT_CONTACT_EMAIL}</span>.
              </p>
            )}
          </section>

          <section className="card stack-sm">
            <h2 className="card-title">What Happens After You Email a Brief</h2>
            <ol className="clean-list text-secondary">
              <li>
                <strong>Manual Technical Review:</strong> Your brief is reviewed directly by{" "}
                {COMPANY_CONFIG.shortEntity} engineering leadership to confirm workload fit and
                evidence readiness.
              </li>
              <li>
                <strong>Scoping Conversation:</strong> If aligned, we arrange a brief discovery
                discussion to clarify canonical units, latency SLAs, and data-residency goals.
              </li>
              <li>
                <strong>Mutual NDA &amp; Input Checklist:</strong> Before any redacted cloud/API
                billing or telemetry is shared, engagements proceed under mutual NDA and a defined
                scope document.
              </li>
            </ol>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              See our <Link href="/privacy/" className="inline-link">Privacy &amp; Data Notice</Link>{" "}
              and <Link href="/security/" className="inline-link">L1–L4 Security Architecture</Link>.
              Zero raw customer PII should be attached during initial scoping.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
