"use client";

import React, { useState } from "react";
import { downloadJsonFile } from "@/lib/exportUtils";

interface ScopingBrief {
  referenceId: string;
  generatedAtIso: string;
  organization: string;
  contactName: string;
  workEmail: string;
  workloadCategory: string;
  estimatedGpuScale: string;
  dataResidencyRequirement: string;
  notes: string;
}

export default function ContactPage() {
  const [organization, setOrganization] = useState("");
  const [contactName, setContactName] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [workloadCategory, setWorkloadCategory] = useState("WL-01 · Real-Time Voice AI");
  const [estimatedGpuScale, setEstimatedGpuScale] = useState("Pilot (4–16 GPUs)");
  const [residency, setResidency] = useState("Strict Indian Data Residency (Onshore Only)");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [brief, setBrief] = useState<ScopingBrief | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCopied(false);

    if (!organization.trim() || !contactName.trim() || !workEmail.trim()) {
      setError("Please enter your organization name, contact name, and work email.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail.trim())) {
      setError("Please enter a valid work email address.");
      return;
    }

    setError(null);
    const refId = `TSCL-ENQ-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;
    setBrief({
      referenceId: refId,
      generatedAtIso: new Date().toISOString(),
      organization: organization.trim(),
      contactName: contactName.trim(),
      workEmail: workEmail.trim(),
      workloadCategory,
      estimatedGpuScale,
      dataResidencyRequirement: residency,
      notes: notes.trim() || "No additional technical notes provided.",
    });
  };

  const formatPlainText = (b: ScopingBrief): string =>
    [
      `Thar Sovereign Compute Labs (TSCL) — Technical Scoping Brief`,
      `Reference ID: ${b.referenceId}`,
      `Generated: ${b.generatedAtIso}`,
      `Organization: ${b.organization}`,
      `Contact: ${b.contactName} <${b.workEmail}>`,
      `Workload: ${b.workloadCategory}`,
      `Estimated Scale: ${b.estimatedGpuScale}`,
      `Data Residency: ${b.dataResidencyRequirement}`,
      `Technical Notes: ${b.notes}`,
    ].join("\n");

  const handleCopy = async () => {
    if (!brief) return;
    try {
      await navigator.clipboard.writeText(formatPlainText(brief));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const mailtoHref = brief
    ? `mailto:contact@tharscl.in?subject=${encodeURIComponent(
        `[${brief.referenceId}] TharScale Technical Scoping — ${brief.organization}`
      )}&body=${encodeURIComponent(formatPlainText(brief))}`
    : "#";

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 08 · Enterprise Technical Scoping</span>
        <h1 className="page-title">Contact TSCL</h1>
        <p className="page-lead">
          Prepare a structured sovereign AI workload scoping brief for Thar Sovereign Compute
          Labs Pvt. Ltd. Because this public site runs as a zero-tracking static deployment,
          your brief is generated locally in your browser for direct download or email dispatch.
        </p>
      </div>

      <div className="grid-2">
        <section className="card">
          <h2 className="card-title">Enterprise Workload Enquiry Builder</h2>
          <form onSubmit={handleSubmit} className="stack-sm" noValidate>
            <div className="field">
              <label htmlFor="ct-org">Organization / Enterprise Name *</label>
              <input
                id="ct-org"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="e.g. Example BFSI Systems Ltd."
                required
              />
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="ct-name">Contact Name *</label>
                <input
                  id="ct-name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Full name"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="ct-email">Work Email *</label>
                <input
                  id="ct-email"
                  type="email"
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="name@company.com"
                  required
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="ct-wl">Primary AI Workload Category</label>
              <select
                id="ct-wl"
                value={workloadCategory}
                onChange={(e) => setWorkloadCategory(e.target.value)}
              >
                <option value="WL-01 · Real-Time Voice AI">WL-01 · Real-Time Voice AI</option>
                <option value="WL-02 · Sovereign Enterprise LLM (70B)">
                  WL-02 · Sovereign Enterprise LLM (70B)
                </option>
                <option value="WL-03 · RAG & Document Intelligence">
                  WL-03 · RAG &amp; Document Intelligence
                </option>
                <option value="WL-04 · Computer Vision & Industrial QA">
                  WL-04 · Computer Vision &amp; Industrial QA
                </option>
                <option value="WL-05 · Fine-Tuning & Post-Training">
                  WL-05 · Fine-Tuning &amp; Post-Training
                </option>
                <option value="WL-06 · Scientific / FP64 HPC">
                  WL-06 · Scientific / FP64 HPC
                </option>
              </select>
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="ct-scale">Estimated GPU Scale</label>
                <select
                  id="ct-scale"
                  value={estimatedGpuScale}
                  onChange={(e) => setEstimatedGpuScale(e.target.value)}
                >
                  <option value="Pilot (4–16 GPUs)">Pilot (4–16 GPUs)</option>
                  <option value="Production Pod (16–64 GPUs)">Production Pod (16–64 GPUs)</option>
                  <option value="Dedicated Cluster (64–256 GPUs)">
                    Dedicated Cluster (64–256 GPUs)
                  </option>
                  <option value="Sovereign Campus (256+ GPUs)">
                    Sovereign Campus (256+ GPUs)
                  </option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="ct-res">Data Residency Posture</label>
                <select
                  id="ct-res"
                  value={residency}
                  onChange={(e) => setResidency(e.target.value)}
                >
                  <option value="Strict Indian Data Residency (Onshore Only)">
                    Strict Indian Data Residency (Onshore Only)
                  </option>
                  <option value="Dedicated Single-Tenant VPC / Bare Metal">
                    Dedicated Single-Tenant VPC / Bare Metal
                  </option>
                  <option value="Air-Gapped / Regulated Compliance Zone">
                    Air-Gapped / Regulated Compliance Zone
                  </option>
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="ct-notes">Concurrency, Latency SLA &amp; Timeline Notes</label>
              <textarea
                id="ct-notes"
                rows={4}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Share expected concurrent streams, model sizes, target latency, or compliance requirements."
              />
            </div>

            {error && (
              <div className="field-error" role="alert">
                ✗ {error}
              </div>
            )}

            <div className="btn-row" style={{ marginTop: 6 }}>
              <button type="submit" className="btn btn-gold">
                Generate Technical Scoping Brief
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setOrganization("");
                  setContactName("");
                  setWorkEmail("");
                  setNotes("");
                  setError(null);
                  setBrief(null);
                  setCopied(false);
                }}
              >
                Clear Form
              </button>
            </div>
          </form>
        </section>

        <section className="stack-md">
          <div className="card">
            <h2 className="card-title">Generated Scoping Brief</h2>
            {!brief ? (
              <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
                Complete and submit the form on the left to generate a structured technical
                scoping brief with a reference ID. Nothing is transmitted to external servers
                or stored in any public database.
              </p>
            ) : (
              <div className="stack-sm">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="status-chip pass">BRIEF READY</span>
                  <span className="mono" style={{ fontSize: 12, color: "var(--gold-400)" }}>
                    {brief.referenceId}
                  </span>
                </div>
                <pre
                  className="mono"
                  style={{
                    margin: 0,
                    padding: 14,
                    borderRadius: "var(--radius-sm)",
                    background: "var(--navy-950)",
                    border: "1px solid var(--border-subtle)",
                    fontSize: 12,
                    whiteSpace: "pre-wrap",
                    color: "var(--text-secondary)",
                  }}
                >
                  {formatPlainText(brief)}
                </pre>
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm btn-gold"
                    onClick={() =>
                      downloadJsonFile(`${brief.referenceId.toLowerCase()}.json`, brief)
                    }
                  >
                    Download Brief (.json)
                  </button>
                  <button type="button" className="btn btn-sm btn-teal" onClick={handleCopy}>
                    {copied ? "✓ Copied to Clipboard" : "Copy Text"}
                  </button>
                  <a href={mailtoHref} className="btn btn-sm">
                    Open Email Draft →
                  </a>
                </div>
              </div>
            )}
          </div>

          <div className="card stack-sm">
            <h2 className="card-title">Privacy &amp; Static Hosting Notice</h2>
            <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
              This public website is statically exported for zero-cost edge hosting on
              Cloudflare Pages. No cookies, analytics trackers, authentication sessions, or
              customer databases are active on this public release.
            </p>
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
              <strong>Commercial Disclaimer:</strong> Submitting a scoping brief initiates a
              technical discussion only and does not constitute a binding commercial quotation
              or service commitment.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
