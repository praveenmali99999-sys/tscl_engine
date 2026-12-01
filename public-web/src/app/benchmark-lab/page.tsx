"use client";

import React, { useState } from "react";
import { DemoBanner } from "@/components/DemoBanner";
import { EngineeringWorkflowRail } from "@/components/EngineeringWorkflowRail";
import { downloadJsonFile } from "@/lib/exportUtils";

interface PlannedBenchmarkHarness {
  harnessId: string;
  workload: string;
  targetMetrics: string[];
  requiredEvidenceGate: string;
  telemetryStatus: "PENDING_LAB_RUN";
  measuredThroughput: string;
  measuredLatency: string;
}

const PLANNED_HARNESSES: PlannedBenchmarkHarness[] = [
  {
    harnessId: "BM-VOICE-01",
    workload: "WL-01 · Real-Time Multilingual Voice AI (ASR + LLM + TTS)",
    targetMetrics: ["E2E Voice Latency P95 (ms)", "Sustained Concurrent Streams/GPU", "Jitter P99 (ms)", "Active GPU Power (W)"],
    requiredEvidenceGate: "E4 Lab Load Telemetry",
    telemetryStatus: "PENDING_LAB_RUN",
    measuredThroughput: "Not yet measured (E4 pending)",
    measuredLatency: "Not yet measured (E4 pending)",
  },
  {
    harnessId: "BM-LLM-70B",
    workload: "WL-02 · Sovereign 70B Enterprise Inference (BF16 / FP8)",
    targetMetrics: ["TTFT P95 (ms)", "TPOT P95 (ms/token)", "Tokens/s per GPU", "KV-Cache VRAM Saturation (GB)"],
    requiredEvidenceGate: "E4 Lab Load Telemetry",
    telemetryStatus: "PENDING_LAB_RUN",
    measuredThroughput: "Not yet measured (E4 pending)",
    measuredLatency: "Not yet measured (E4 pending)",
  },
  {
    harnessId: "BM-RAG-DOC",
    workload: "WL-03 · Document OCR + Dense Embedding + Rerank Pipeline",
    targetMetrics: ["Pages/min per GPU", "Query P95 Latency (ms)", "Batch Throughput", "GPU Utilization (%)"],
    requiredEvidenceGate: "E3/E4 Independent / Lab Verification",
    telemetryStatus: "PENDING_LAB_RUN",
    measuredThroughput: "Not yet measured (E4 pending)",
    measuredLatency: "Not yet measured (E4 pending)",
  },
  {
    harnessId: "BM-THERM-PUE",
    workload: "Facility Thermal Derating under High Ambient Conditions (35–48 °C)",
    targetMetrics: ["Measured PUE vs Ambient °C", "WUE (L/kWh)", "Rack Inlet Temp (°C)", "Chiller / Dry-Cooler Auxiliary Load (kW)"],
    requiredEvidenceGate: "E4/E5 Site Metered Telemetry",
    telemetryStatus: "PENDING_LAB_RUN",
    measuredThroughput: "Not yet measured (E4 pending)",
    measuredLatency: "N/A (Thermal telemetry)",
  },
];

const EVIDENCE_LADDER = [
  { grade: "E0", label: "Synthetic Fixture", desc: "Illustrative assumption or unit-test boundary vector. Never valid for commercial or engineering sign-off." },
  { grade: "E1", label: "Vendor Datasheet", desc: "Public manufacturer spec sheet (VRAM, TDP, supported precisions). Throughput remains unverified." },
  { grade: "E2", label: "Cross-Verified Spec", desc: "Technical specification verified across at least two independent engineering sources." },
  { grade: "E3", label: "Independent Benchmark", desc: "Published third-party benchmark (e.g., MLPerf) or formal written technical quotation." },
  { grade: "E4", label: "Measured Lab Telemetry", desc: "Reproducible load test executed on target hardware with logged latency, throughput, and power." },
  { grade: "E5", label: "Production Telemetry", desc: "Audited live production telemetry under SLA load." },
];

interface UserBenchmarkEntry {
  id: string;
  configLabel: string;
  gpuModel: string;
  workload: string;
  ttftMs: number;
  throughputUnitsPerSec: number;
  powerWatts: number;
  evidenceGrade: string;
}

export default function BenchmarkLabPage() {
  const [entries, setEntries] = useState<UserBenchmarkEntry[]>([]);
  const [configLabel, setConfigLabel] = useState("My-Lab-Run-A");
  const [gpuModel, setGpuModel] = useState("User-Supplied GPU");
  const [workload, setWorkload] = useState("WL-01 Voice AI");
  const [ttftMs, setTtftMs] = useState(280);
  const [throughput, setThroughput] = useState(45);
  const [powerWatts, setPowerWatts] = useState(290);
  const [grade, setGrade] = useState("E0");

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configLabel.trim()) return;
    setEntries((prev) => [
      ...prev,
      {
        id: `USR-${Date.now()}`,
        configLabel: configLabel.trim(),
        gpuModel: gpuModel.trim() || "Unspecified",
        workload,
        ttftMs: Math.max(0, ttftMs),
        throughputUnitsPerSec: Math.max(0, throughput),
        powerWatts: Math.max(1, powerWatts),
        evidenceGrade: grade,
      },
    ]);
    setConfigLabel(`My-Lab-Run-${entries.length + 2}`);
  };

  const handleExportTemplate = () => {
    downloadJsonFile("tharscale-benchmark-lab-records.json", {
      classification: "L1_PUBLIC_BENCHMARK_SCHEMA",
      tsclMeasuredRunsPublished: 0,
      note: "TSCL does not fabricate GPU throughput or latency measurements. User-entered records below are client-side only.",
      plannedHarnesses: PLANNED_HARNESSES,
      userEnteredComparisons: entries,
    });
  };

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 04 · Telemetry Schema &amp; Evidence Grading</span>
        <h1 className="page-title">Benchmark Lab</h1>
        <p className="page-lead">
          TharScale enforces a strict zero-fabrication policy: no synthetic GPU throughput or
          latency numbers are presented as measured benchmarks. Inspect our planned E4
          verification harnesses or compare your own locally entered measurements below.
        </p>
      </div>

      <EngineeringWorkflowRail currentStep={5} />
      <DemoBanner
        scopeLabel="ZERO FABRICATED TELEMETRY POLICY"
        detail="All TSCL hardware benchmark harnesses currently show PENDING LAB MEASUREMENT (E4 REQUIRED). Measured numbers will only appear once reproducible lab load tests are executed and audited."
      />

      {/* Planned Benchmark Harness Table */}
      <section className="card" style={{ marginBottom: 24 }}>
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
          <h2 className="card-title" style={{ margin: 0 }}>
            Planned TSCL Benchmark Harnesses (E4 Verification Queue)
          </h2>
          <button type="button" className="btn btn-sm btn-teal" onClick={handleExportTemplate}>
            Export Benchmark JSON Schema
          </button>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Harness ID</th>
                <th>Target Workload</th>
                <th>Captured Telemetry Metrics</th>
                <th>Throughput</th>
                <th>Latency</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {PLANNED_HARNESSES.map((h) => (
                <tr key={h.harnessId}>
                  <td className="mono" style={{ color: "var(--gold-400)", fontWeight: 700 }}>
                    {h.harnessId}
                  </td>
                  <td style={{ fontWeight: 600 }}>{h.workload}</td>
                  <td className="muted" style={{ fontSize: 12 }}>
                    {h.targetMetrics.join(" · ")}
                  </td>
                  <td className="muted">{h.measuredThroughput}</td>
                  <td className="muted">{h.measuredLatency}</td>
                  <td>
                    <span className="status-chip warn">PENDING E4 LAB</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* User-Supplied Local Comparison Sandbox */}
      <div className="grid-2" style={{ marginBottom: 24 }}>
        <section className="card">
          <h2 className="card-title">Compare Your Own Measurements (Local Browser Only)</h2>
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
            Enter measurements from your own internal lab runs to compare latency and
            throughput-per-watt side by side. Data stays strictly in your browser session.
          </p>
          <form onSubmit={handleAddEntry} className="stack-sm">
            <div className="field-grid">
              <div className="field">
                <label htmlFor="bm-label">Run Label</label>
                <input
                  id="bm-label"
                  value={configLabel}
                  onChange={(e) => setConfigLabel(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="bm-gpu">GPU / Runtime</label>
                <input
                  id="bm-gpu"
                  value={gpuModel}
                  onChange={(e) => setGpuModel(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="bm-wl">Workload</label>
                <select
                  id="bm-wl"
                  value={workload}
                  onChange={(e) => setWorkload(e.target.value)}
                >
                  <option value="WL-01 Voice AI">WL-01 Voice AI</option>
                  <option value="WL-02 70B LLM">WL-02 70B LLM</option>
                  <option value="WL-03 RAG Pipeline">WL-03 RAG Pipeline</option>
                  <option value="WL-04 Vision QA">WL-04 Vision QA</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="bm-grade">Self-Declared Grade</label>
                <select
                  id="bm-grade"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                >
                  <option value="E0">E0 (Synthetic / Hypothetical)</option>
                  <option value="E3">E3 (Published Benchmark)</option>
                  <option value="E4">E4 (User Lab Telemetry)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="bm-lat">
                  P95 Latency / TTFT <span className="unit-hint">ms</span>
                </label>
                <input
                  id="bm-lat"
                  type="number"
                  min={0}
                  value={ttftMs}
                  onChange={(e) => setTtftMs(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label htmlFor="bm-tput">
                  Throughput <span className="unit-hint">units/s</span>
                </label>
                <input
                  id="bm-tput"
                  type="number"
                  min={0}
                  step={0.1}
                  value={throughput}
                  onChange={(e) => setThroughput(Number(e.target.value) || 0)}
                />
              </div>
              <div className="field full">
                <label htmlFor="bm-pwr">
                  Measured Active Power <span className="unit-hint">Watts</span>
                </label>
                <input
                  id="bm-pwr"
                  type="number"
                  min={1}
                  value={powerWatts}
                  onChange={(e) => setPowerWatts(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
            </div>
            <div className="btn-row" style={{ marginTop: 8 }}>
              <button type="submit" className="btn btn-gold btn-sm">
                Add to Comparison Table
              </button>
              {entries.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setEntries([])}
                >
                  Clear Entries
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="card">
          <h2 className="card-title">User-Entered Comparison Results</h2>
          {entries.length === 0 ? (
            <div
              style={{
                padding: "32px 16px",
                textAlign: "center",
                border: "1px dashed var(--border-strong)",
                borderRadius: "var(--radius-md)",
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 6 }}>
                No User Measurements Added Yet
              </div>
              <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                TSCL intentionally leaves this table empty rather than pre-populating invented
                benchmark speeds. Add a record on the left to compute throughput-per-100W and
                export structured JSON.
              </p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Run</th>
                    <th>Grade</th>
                    <th className="num">Latency</th>
                    <th className="num">Throughput</th>
                    <th className="num">Power</th>
                    <th className="num">Units/100W</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{entry.configLabel}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {entry.gpuModel} · {entry.workload}
                        </div>
                      </td>
                      <td>
                        <span className="status-chip gold">{entry.evidenceGrade}</span>
                      </td>
                      <td className="num">{entry.ttftMs} ms</td>
                      <td className="num">{entry.throughputUnitsPerSec}/s</td>
                      <td className="num">{entry.powerWatts} W</td>
                      <td className="num" style={{ color: "var(--teal-400)", fontWeight: 700 }}>
                        {((entry.throughputUnitsPerSec / entry.powerWatts) * 100).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* E0-E5 Evidence Ladder */}
      <section className="card">
        <h2 className="card-title">TSCL Evidence Grading Hierarchy (DEC-025)</h2>
        <div className="grid-3">
          {EVIDENCE_LADDER.map((item) => (
            <div key={item.grade} className="kpi-tile">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="status-chip gold">{item.grade}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                  {item.label}
                </span>
              </div>
              <p className="muted" style={{ margin: "10px 0 0", fontSize: 12.5 }}>
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
