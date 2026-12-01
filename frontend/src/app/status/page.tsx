"use client";

import React from "react";
import Link from "next/link";
import { useDecisionLab } from "@/components/DecisionLabContext";

const INTEGRATION_MATRIX = [
  {
    route: "/ (Decision Lab)",
    endpoint: "POST /api/v1/workflows/voice-ai-pilot",
    tier: "L4_CONFIDENTIAL_FOUNDER",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "Full editable Demand, GPU, optional Separate Metered Power, Network/Ops, and Commercial ledger. Zero silent JS fallback on API error.",
  },
  {
    route: "/ (Decision Lab — L2 Projection)",
    endpoint: "POST /api/v1/workflows/voice-ai-pilot/offer-l2",
    tier: "L2_CUSTOMER_AUTHORIZED",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "Server-projected customer offer excluding internal delivery cost and gross margin. UI projection selector is explicitly NOT a security control (WS-04).",
  },
  {
    route: "/ (Decision Lab — Opt-In Sandbox)",
    endpoint: "OPT_IN_LOCAL_JS_SANDBOX",
    tier: "E0 SANDBOX ONLY",
    status: "OPT-IN UNVERIFIED DEMO",
    badgeClass: "demo-warn",
    notes:
      "Only executed if the user explicitly clicks the opt-in button. Always labelled UNVERIFIED DEMONSTRATION (E0 LOCAL JS); never substituted on API failure.",
  },
  {
    route: "/scenarios/ (Scenario Comparison)",
    endpoint: "POST /api/v1/commercial/scenarios/compare",
    tier: "L4_CONFIDENTIAL_FOUNDER",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "Multi-scenario ranking (lowest unit cost & highest customer savings) over browser-local saved scenarios + SVG visual benchmark.",
  },
  {
    route: "/scenarios/ & / (2D Sensitivity)",
    endpoint: "POST /api/v1/commercial/scenarios/sensitivity",
    tier: "L4_CONFIDENTIAL_FOUNDER",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "Deterministic 2D cost-shock × target-margin stress test executed by Python tscl_engine.",
  },
  {
    route: "/workloads/ (Voice AI · LLM · RAG)",
    endpoint: "POST /api/v1/workloads/{voice-ai,llm-inference,rag}[/offer-l2|/size]",
    tier: "L2 / L3 / L4 (RBAC)",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "Workload-specific physics (STT+LLM+TTS latency/egress, transformer KV-cache & Little's Law concurrency, RAG Vector DB RAM & augmented context) connected live to Python tscl_engine.workloads.",
  },
  {
    route: "/audit/ (Compute Economics Audit)",
    endpoint: "POST /api/v1/workflows/compute-economics-audit[/client-report-l2]",
    tier: "L2 / L4 (RBAC)",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "Vendor-neutral multi-architecture audit comparing External API, GPU Rental, and Colocation Pod with sensitivity, evidence register, and L2 Markdown/CSV/JSON exports.",
  },
  {
    route: "/power-cooling/ (Thermal & Tariff)",
    endpoint: "POST /api/v1/power/calculate",
    tier: "L3_INTERNAL_ENGINEERING",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes:
      "IT load, ambient thermal PUE derating, WUE water usage, disaggregated electricity tariff builder, and multi-ambient sweep.",
  },
  {
    route: "Global Header & /status/",
    endpoint: "GET /health",
    tier: "L1_PUBLIC",
    status: "API-CONNECTED (LIVE)",
    badgeClass: "pass",
    notes: "Live FastAPI health, platform identifier, API version, and engine semantic version probe.",
  },
  {
    route: "Planned: Multi-GPU Ranker UI",
    endpoint: "POST /api/v1/compute/rank",
    tier: "L3_INTERNAL_ENGINEERING",
    status: "PLANNED / NOT WIRED",
    badgeClass: "warn",
    notes: "FastAPI endpoint exists; dedicated multi-SKU ranking matrix UI deferred to post-WS-02.",
  },
  {
    route: "Planned: CAPEX / IRR / DSCR UI",
    endpoint: "POST /api/v1/commercial/financials",
    tier: "L4_CONFIDENTIAL_FOUNDER",
    status: "PLANNED / NOT WIRED",
    badgeClass: "warn",
    notes:
      "FastAPI endpoint exists; long-term CAPEX / debt appraisal UI deferred behind WS-02 validation and WS-04 access protection.",
  },
];

const GOVERNANCE_GATES = [
  {
    gate: "WS-02: Independent Calculation Validation",
    state: "OPEN DEPENDENCY",
    badgeClass: "warn",
    detail:
      "UI consumes documented FastAPI v1 schemas now. Real commercial quoting waits for WS-02 independent numerical verification & E3/E4 telemetry.",
  },
  {
    gate: "WS-04: Server-Enforced Auth, RBAC & CORS Headers",
    state: "OPEN DEPENDENCY",
    badgeClass: "warn",
    detail:
      "Decision Lab includes an in-memory-only optional Bearer token input (never persisted) and labels the L2/L4 switcher as a display projection only. Server-side JWT/RBAC enforcement and Authorization CORS headers are owned by WS-04.",
  },
  {
    gate: "DEC-025 Evidence Classification (E0–E5)",
    state: "ENFORCED IN UI & API",
    badgeClass: "teal",
    detail:
      "All pre-loaded fixtures are synthetic E0 only. No fixed capacity specs or regional site-winner defaults are presented as verified.",
  },
  {
    gate: "Founder Approval Gate",
    state: "PENDING (RELEASE BLOCKED)",
    badgeClass: "fail",
    detail:
      "Engine outputs enforce production_commitment_authorized=false and capex_commitment_authorized=false until explicit Founder sign-off outside code.",
  },
];

export default function StatusReadinessPage() {
  const { apiBaseUrl, healthState, healthData, healthError, refreshHealth, bearerToken } =
    useDecisionLab();

  return (
    <main className="container">
      <section className="hero-panel">
        <div className="hero-top">
          <div>
            <div className="hero-eyebrow">WS-03 Traceability &amp; Governance Verification</div>
            <h1 className="hero-title">Integration &amp; Readiness Matrix</h1>
            <p className="hero-sub">
              Explicit inventory of live FastAPI-connected modules versus opt-in E0 local sandbox
              and planned future views, alongside WS-02 and WS-04 release gates.
            </p>
          </div>
          <div className="btn-row">
            <button type="button" className="primary" onClick={() => void refreshHealth()}>
              Re-Probe GET /health
            </button>
            <Link href="/" className="nav-link active">
              ← Return to Decision Lab
            </Link>
          </div>
        </div>
      </section>

      {/* LIVE HEALTH DIAGNOSTICS */}
      <div className="card">
        <div className="card-header">
          <h2>Live Backend Connectivity Diagnostics</h2>
          <span
            className={`badge ${
              healthState === "online" ? "pass" : healthState === "offline" ? "fail" : "warn"
            }`}
          >
            {healthState.toUpperCase()}
          </span>
        </div>

        <div className="kpi-grid">
          <div className="kpi teal-accent">
            <div className="label">Target FastAPI URL</div>
            <div className="value" style={{ fontSize: 15 }}>
              {apiBaseUrl}
            </div>
          </div>
          <div className="kpi">
            <div className="label">Engine Version</div>
            <div className="value" style={{ fontSize: 16 }}>
              {healthData ? `${healthData.engine} v${healthData.engine_version}` : "Unavailable"}
            </div>
            <div className="sub">API Version: {healthData?.api_version ?? "—"}</div>
          </div>
          <div className="kpi">
            <div className="label">Platform</div>
            <div className="value" style={{ fontSize: 16 }}>
              {healthData?.platform ?? "Offline"}
            </div>
          </div>
          <div className="kpi l4-accent">
            <div className="label">In-Memory Bearer Token</div>
            <div className="value" style={{ fontSize: 15 }}>
              {bearerToken ? "Present (Volatile RAM)" : "Not Set"}
            </div>
            <div className="sub">Never written to localStorage</div>
          </div>
        </div>

        {healthError && (
          <div className="validation-box" style={{ marginBottom: 0 }}>
            <strong>Health Probe Error:</strong> {healthError}
          </div>
        )}
      </div>

      {/* CONNECTED VS MOCK / PLANNED MATRIX */}
      <div className="card">
        <div className="card-header">
          <h2>Explicit API-Connected vs Opt-In Demo vs Planned Views</h2>
          <span className="badge teal">Zero Silent Fallback Enforced</span>
        </div>
        <div className="table-wrap">
          <table className="status-table">
            <thead>
              <tr>
                <th>UI Route / Module</th>
                <th>FastAPI Contract</th>
                <th>Disclosure Tier</th>
                <th>Integration Status</th>
                <th>Behavior &amp; Boundary Notes</th>
              </tr>
            </thead>
            <tbody>
              {INTEGRATION_MATRIX.map((row) => (
                <tr key={`${row.route}-${row.endpoint}`}>
                  <td>
                    <strong>{row.route}</strong>
                  </td>
                  <td>
                    <code>{row.endpoint}</code>
                  </td>
                  <td>
                    <code>{row.tier}</code>
                  </td>
                  <td>
                    <span className={`badge ${row.badgeClass}`}>{row.status}</span>
                  </td>
                  <td>{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* GOVERNANCE GATES & WORKSTREAM DEPENDENCIES */}
      <div className="card">
        <div className="card-header">
          <h2>Governance Gates &amp; Workstream Dependencies</h2>
          <span className="badge gold">Private Stage Only</span>
        </div>
        <div className="table-wrap">
          <table className="status-table">
            <thead>
              <tr>
                <th>Gate / Dependency</th>
                <th>Current State</th>
                <th>Requirement</th>
              </tr>
            </thead>
            <tbody>
              {GOVERNANCE_GATES.map((g) => (
                <tr key={g.gate}>
                  <td>
                    <strong>{g.gate}</strong>
                  </td>
                  <td>
                    <span className={`badge ${g.badgeClass}`}>{g.state}</span>
                  </td>
                  <td>{g.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
