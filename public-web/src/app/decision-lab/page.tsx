"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { EngineeringWorkflowRail } from "@/components/EngineeringWorkflowRail";
import { downloadCsvFile, downloadJsonFile } from "@/lib/exportUtils";
import {
  evaluatePublicDecisionDemo,
  INITIAL_DECISION_DEMO,
  PUBLIC_GPU_CATALOGUE,
  PublicDecisionInput,
  PublicDecisionOutput,
  RedundancyMode,
} from "@/lib/publicModels";

const STORAGE_KEY = "tharscale_public_decision_lab_scenarios_v1";

function buildDefaultScenarios(): PublicDecisionOutput[] {
  return [
    evaluatePublicDecisionDemo(INITIAL_DECISION_DEMO),
    evaluatePublicDecisionDemo({
      ...INITIAL_DECISION_DEMO,
      scenarioName: "E0-HighAmbient-48C-DryCool",
      ambientTempC: 48,
      pueTempSlopePerC: 0.014,
      wueLitersPerKwh: 0,
    }),
    evaluatePublicDecisionDemo({
      ...INITIAL_DECISION_DEMO,
      scenarioName: "E0-Node-N+1-Resilient",
      redundancyMode: "NODE_N_PLUS_1",
      ambientTempC: 38,
    }),
  ];
}

function DecisionLabWorkspace() {
  const searchParams = useSearchParams();
  const [form, setForm] = useState<PublicDecisionInput>(INITIAL_DECISION_DEMO);
  const [savedScenarios, setSavedScenarios] = useState<PublicDecisionOutput[]>(() =>
    buildDefaultScenarios()
  );
  const [storageNotice, setStorageNotice] = useState<string>("");

  useEffect(() => {
    const sku = searchParams.get("sku");
    if (sku && PUBLIC_GPU_CATALOGUE.some((g) => g.skuId === sku)) {
      setForm((prev) => ({ ...prev, gpuSkuId: sku }));
    }
  }, [searchParams]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PublicDecisionOutput[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSavedScenarios(parsed);
        }
      }
    } catch {
      // Ignore storage read errors in private browsing modes
    }
  }, []);

  const persistScenarios = (next: PublicDecisionOutput[]) => {
    setSavedScenarios(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage write errors
    }
  };

  const activeResult = useMemo(() => evaluatePublicDecisionDemo(form), [form]);

  const updateField = <K extends keyof PublicDecisionInput>(
    key: K,
    value: PublicDecisionInput[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveScenario = () => {
    const filtered = savedScenarios.filter(
      (s) => s.scenarioName !== activeResult.scenarioName
    );
    persistScenarios([...filtered, activeResult]);
    setStorageNotice(`Saved "${activeResult.scenarioName}" to browser local storage.`);
  };

  const handleDeleteScenario = (name: string) => {
    persistScenarios(savedScenarios.filter((s) => s.scenarioName !== name));
  };

  const handleResetScenarios = () => {
    const defaults = buildDefaultScenarios();
    persistScenarios(defaults);
    setForm(INITIAL_DECISION_DEMO);
    setStorageNotice("Restored default E0 synthetic comparison scenarios.");
  };

  const handleExportJson = () => {
    downloadJsonFile("tharscale-public-decision-lab-scenarios.json", {
      classification: "L1_PUBLIC_UNVERIFIED_DEMONSTRATION",
      note: "Technical capacity and facility power sandbox only. Commercial pricing and L4 financial data are excluded.",
      activeInput: form,
      activeOutput: activeResult,
      savedScenarios,
    });
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      "tharscale-public-decision-lab-scenarios.csv",
      [
        "Scenario",
        "GPU SKU",
        "Feasible",
        "Peak Streams",
        "Active GPUs",
        "Total GPUs",
        "Servers",
        "Total IT Load (kW)",
        "Effective PUE",
        "Facility Load (kW)",
        "Monthly Energy (kWh)",
        "Monthly Water (L)",
      ],
      savedScenarios.map((s) => [
        s.scenarioName,
        s.gpuSkuName,
        s.feasible ? "YES" : "NO",
        s.peakConcurrentStreams,
        s.allocatedActiveGpus,
        s.totalAllocatedGpus,
        s.allocatedServers,
        s.totalItLoadKw,
        s.effectivePue,
        s.totalFacilityLoadKw,
        s.monthlyFacilityEnergyKwh,
        s.monthlyWaterLiters,
      ])
    );
  };

  const maxFacilityKw = Math.max(
    1,
    ...savedScenarios.map((s) => s.totalFacilityLoadKw),
    activeResult.totalFacilityLoadKw
  );

  return (
    <>
      <div className="workspace-grid">
        {/* Left Controls */}
        <section className="stack-md" aria-label="Decision Lab editable inputs">
          <div className="card stack-sm">
            <h2 className="card-title">1. Demand &amp; Workload</h2>
            <div className="field-grid">
              <div className="field full">
                <label htmlFor="dl-name">Scenario Label</label>
                <input
                  id="dl-name"
                  value={form.scenarioName}
                  onChange={(e) => updateField("scenarioName", e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="dl-min">
                  Monthly Audio Min <span className="unit-hint">min/mo</span>
                </label>
                <input
                  id="dl-min"
                  type="number"
                  min={0}
                  step={50000}
                  value={form.monthlyAudioMinutes}
                  onChange={(e) =>
                    updateField("monthlyAudioMinutes", Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-hrs">
                  Operating Hours <span className="unit-hint">hr/mo (≤744)</span>
                </label>
                <input
                  id="dl-hrs"
                  type="number"
                  min={1}
                  max={744}
                  value={form.operatingHoursPerMonth}
                  onChange={(e) =>
                    updateField(
                      "operatingHoursPerMonth",
                      Math.min(744, Math.max(1, Number(e.target.value) || 1))
                    )
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-peak">
                  Peak / Avg Ratio <span className="unit-hint">≥1.0</span>
                </label>
                <input
                  id="dl-peak"
                  type="number"
                  min={1}
                  step={0.1}
                  value={form.peakToAverageRatio}
                  onChange={(e) =>
                    updateField("peakToAverageRatio", Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-sla">
                  Streams / GPU @ SLA <span className="unit-hint">str/GPU</span>
                </label>
                <input
                  id="dl-sla"
                  type="number"
                  min={1}
                  value={form.streamsPerGpuAtSla}
                  onChange={(e) =>
                    updateField("streamsPerGpuAtSla", Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
            </div>
          </div>

          <div className="card stack-sm">
            <h2 className="card-title">2. Accelerator &amp; Redundancy</h2>
            <div className="field-grid">
              <div className="field full">
                <label htmlFor="dl-gpu">Reference GPU Class</label>
                <select
                  id="dl-gpu"
                  value={form.gpuSkuId}
                  onChange={(e) => updateField("gpuSkuId", e.target.value)}
                >
                  {PUBLIC_GPU_CATALOGUE.map((g) => (
                    <option key={g.skuId} value={g.skuId}>
                      {g.skuName} ({g.vramGb} GB, {g.tdpWatts} W)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="dl-vram">
                  Model VRAM <span className="unit-hint">GB</span>
                </label>
                <input
                  id="dl-vram"
                  type="number"
                  min={1}
                  value={form.modelVramFootprintGb}
                  onChange={(e) =>
                    updateField("modelVramFootprintGb", Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-util">
                  Utilization Cap <span className="unit-hint">0.1–1.0</span>
                </label>
                <input
                  id="dl-util"
                  type="number"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={form.targetUtilizationCap}
                  onChange={(e) =>
                    updateField(
                      "targetUtilizationCap",
                      Math.min(1, Math.max(0.1, Number(e.target.value) || 0.1))
                    )
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-gps">
                  GPUs / Server <span className="unit-hint">count</span>
                </label>
                <input
                  id="dl-gps"
                  type="number"
                  min={1}
                  max={16}
                  value={form.gpusPerServer}
                  onChange={(e) =>
                    updateField(
                      "gpusPerServer",
                      Math.min(16, Math.max(1, Math.floor(Number(e.target.value) || 1)))
                    )
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-red">Redundancy Mode</label>
                <select
                  id="dl-red"
                  value={form.redundancyMode}
                  onChange={(e) =>
                    updateField("redundancyMode", e.target.value as RedundancyMode)
                  }
                >
                  <option value="NONE">None</option>
                  <option value="GPU_N_PLUS_K">GPU N+k</option>
                  <option value="NODE_N_PLUS_1">Node N+1</option>
                </select>
              </div>
            </div>
          </div>

          <div className="card stack-sm">
            <h2 className="card-title">3. Thermal, Cooling &amp; Facility PUE</h2>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="dl-lf">
                  GPU Load Factor <span className="unit-hint">0.1–1.0</span>
                </label>
                <input
                  id="dl-lf"
                  type="number"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={form.gpuLoadFactor}
                  onChange={(e) =>
                    updateField(
                      "gpuLoadFactor",
                      Math.min(1, Math.max(0.1, Number(e.target.value) || 0.1))
                    )
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-host">
                  Host Overhead <span className="unit-hint">W/server</span>
                </label>
                <input
                  id="dl-host"
                  type="number"
                  min={0}
                  step={50}
                  value={form.hostOverheadWattsPerServer}
                  onChange={(e) =>
                    updateField(
                      "hostOverheadWattsPerServer",
                      Math.max(0, Number(e.target.value) || 0)
                    )
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-pue">
                  Base PUE <span className="unit-hint">≥1.0</span>
                </label>
                <input
                  id="dl-pue"
                  type="number"
                  min={1}
                  step={0.02}
                  value={form.basePue}
                  onChange={(e) =>
                    updateField("basePue", Math.max(1, Number(e.target.value) || 1))
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-amb">
                  Ambient Temp <span className="unit-hint">°C</span>
                </label>
                <input
                  id="dl-amb"
                  type="number"
                  min={-20}
                  max={60}
                  value={form.ambientTempC}
                  onChange={(e) => updateField("ambientTempC", Number(e.target.value) || 0)}
                />
              </div>
              <div className="field">
                <label htmlFor="dl-slope">
                  PUE Thermal Slope <span className="unit-hint">per °C &gt; 35°C</span>
                </label>
                <input
                  id="dl-slope"
                  type="number"
                  min={0}
                  step={0.002}
                  value={form.pueTempSlopePerC}
                  onChange={(e) =>
                    updateField("pueTempSlopePerC", Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="dl-wue">
                  WUE <span className="unit-hint">L/kWh (0=dry)</span>
                </label>
                <input
                  id="dl-wue"
                  type="number"
                  min={0}
                  step={0.1}
                  value={form.wueLitersPerKwh}
                  onChange={(e) =>
                    updateField("wueLitersPerKwh", Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </div>
            </div>
          </div>
        </section>

        {/* Right Outputs, Visualization & Scenario Comparison */}
        <section className="stack-md" aria-label="Decision Lab outputs and comparison">
          {/* Governance & Action Strip */}
          <div className="card">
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
              <div className="btn-row">
                <span className={`status-chip ${activeResult.feasible ? "pass" : "fail"}`}>
                  Feasibility: {activeResult.feasible ? "PASS" : "INFEASIBLE"}
                </span>
                <span className="status-chip warn">Engineering: UNVERIFIED (E0)</span>
                <span className="status-chip">Commercial Pricing: EXCLUDED (L1 PUBLIC)</span>
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn-sm btn-gold" onClick={handleSaveScenario}>
                  Save Scenario
                </button>
                <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                  Export CSV
                </button>
                <button type="button" className="btn btn-sm" onClick={handleExportJson}>
                  Export JSON
                </button>
                <button type="button" className="btn btn-sm" onClick={handleResetScenarios}>
                  Reset All
                </button>
              </div>
            </div>

            {storageNotice && (
              <div className="muted" style={{ fontSize: 12, marginBottom: 12 }}>
                ✓ {storageNotice}
              </div>
            )}

            {!activeResult.feasible && (
              <div
                style={{
                  background: "var(--status-fail-bg)",
                  border: "1px solid rgba(239,68,68,0.45)",
                  borderRadius: "var(--radius-sm)",
                  padding: "10px 14px",
                  marginBottom: 14,
                  color: "#fca5a5",
                  fontSize: 13,
                }}
              >
                {activeResult.infeasibilityReasons.join(" ")}
              </div>
            )}

            <div className="kpi-grid" style={{ marginBottom: 0 }}>
              <div className="kpi-tile">
                <div className="kpi-label">Peak Concurrency</div>
                <div className="kpi-value">{activeResult.peakConcurrentStreams}</div>
                <div className="kpi-sub">
                  Avg {activeResult.avgConcurrentStreams.toFixed(2)} concurrent streams
                </div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Allocated GPUs / Servers</div>
                <div className="kpi-value gold">
                  {activeResult.totalAllocatedGpus} GPUs
                </div>
                <div className="kpi-sub">
                  {activeResult.allocatedActiveGpus} active + {activeResult.redundancyGpus}{" "}
                  redundancy · {activeResult.allocatedServers} server(s)
                </div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Total IT Load</div>
                <div className="kpi-value teal">
                  {activeResult.totalItLoadKw.toFixed(2)} kW
                </div>
                <div className="kpi-sub">
                  GPU {activeResult.gpuItLoadKw.toFixed(2)} kW + Host{" "}
                  {activeResult.hostItLoadKw.toFixed(2)} kW
                </div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Effective PUE / Facility Load</div>
                <div className="kpi-value">
                  {activeResult.totalFacilityLoadKw.toFixed(2)} kW
                </div>
                <div className="kpi-sub">
                  Effective PUE {activeResult.effectivePue.toFixed(3)} · Cooling{" "}
                  {activeResult.coolingAndAuxLoadKw.toFixed(2)} kW
                </div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Monthly Facility Energy</div>
                <div className="kpi-value gold">
                  {activeResult.monthlyFacilityEnergyKwh.toLocaleString("en-IN")} kWh
                </div>
                <div className="kpi-sub">
                  IT Energy {activeResult.monthlyItEnergyKwh.toLocaleString("en-IN")} kWh
                </div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Monthly Water Usage</div>
                <div className="kpi-value teal">
                  {activeResult.monthlyWaterLiters.toLocaleString("en-IN")} L
                </div>
                <div className="kpi-sub">
                  {form.wueLitersPerKwh === 0
                    ? "Zero-water closed-loop dry cooling"
                    : `WUE ${form.wueLitersPerKwh} L/kWh`}
                </div>
              </div>
            </div>

            {activeResult.warnings.length > 0 && (
              <div style={{ marginTop: 14 }} className="stack-sm">
                {activeResult.warnings.map((w) => (
                  <div key={w} style={{ fontSize: 12.5, color: "#fde68a" }}>
                    ⚠ {w}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Visual Comparison Chart */}
          <div className="card">
            <h2 className="card-title">Facility Power Comparison Across Saved Scenarios (kW)</h2>
            <svg
              viewBox={`0 0 640 ${Math.max(120, savedScenarios.length * 46 + 24)}`}
              role="img"
              aria-label="Horizontal bar chart comparing total facility load in kW across saved scenarios"
              style={{ width: "100%", height: "auto", display: "block" }}
            >
              {savedScenarios.map((sc, idx) => {
                const y = idx * 46 + 12;
                const barWidth = Math.max(
                  4,
                  (sc.totalFacilityLoadKw / maxFacilityKw) * 340
                );
                const itWidth = Math.max(2, (sc.totalItLoadKw / maxFacilityKw) * 340);
                return (
                  <g key={sc.scenarioName} transform={`translate(0, ${y})`}>
                    <text
                      x="0"
                      y="15"
                      fill="#cbd5e1"
                      fontSize="12"
                      fontFamily="var(--font-sans)"
                    >
                      {sc.scenarioName.slice(0, 28)}
                    </text>
                    <rect
                      x="200"
                      y="3"
                      width="340"
                      height="20"
                      rx="4"
                      fill="#091426"
                      stroke="rgba(148,174,214,0.18)"
                    />
                    <rect
                      x="200"
                      y="3"
                      width={barWidth}
                      height="20"
                      rx="4"
                      fill="#d4a843"
                      opacity="0.85"
                    />
                    <rect
                      x="200"
                      y="3"
                      width={itWidth}
                      height="20"
                      rx="4"
                      fill="#14b8a6"
                    />
                    <text
                      x="550"
                      y="17"
                      fill="#f1f5f9"
                      fontSize="12"
                      fontFamily="var(--font-mono)"
                    >
                      {sc.totalFacilityLoadKw.toFixed(2)} kW
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="btn-row muted" style={{ fontSize: 12, marginTop: 8 }}>
              <span>
                <span style={{ color: "var(--teal-400)" }}>■</span> IT Load (kW)
              </span>
              <span>
                <span style={{ color: "var(--gold-400)" }}>■</span> Cooling &amp; Facility Overhead (kW)
              </span>
            </div>
          </div>

          {/* Saved Scenarios Table */}
          <div className="card">
            <h2 className="card-title">Saved Scenario Register (Browser Local Storage)</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Scenario</th>
                    <th className="num">GPUs</th>
                    <th className="num">Servers</th>
                    <th className="num">IT kW</th>
                    <th className="num">Eff PUE</th>
                    <th className="num">Facility kW</th>
                    <th className="num">Monthly kWh</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {savedScenarios.map((sc) => (
                    <tr key={sc.scenarioName}>
                      <td style={{ fontWeight: 600 }}>{sc.scenarioName}</td>
                      <td className="num">{sc.totalAllocatedGpus}</td>
                      <td className="num">{sc.allocatedServers}</td>
                      <td className="num">{sc.totalItLoadKw.toFixed(2)}</td>
                      <td className="num">{sc.effectivePue.toFixed(3)}</td>
                      <td className="num" style={{ color: "var(--gold-400)", fontWeight: 700 }}>
                        {sc.totalFacilityLoadKw.toFixed(2)}
                      </td>
                      <td className="num">
                        {sc.monthlyFacilityEnergyKwh.toLocaleString("en-IN")}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleDeleteScenario(sc.scenarioName)}
                          disabled={savedScenarios.length <= 1}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

export default function DecisionLabPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 03 · Technical Capacity &amp; Facility Energy Sandbox</span>
        <h1 className="page-title">Decision Lab — Public Engineering Sandbox</h1>
        <p className="page-lead">
          Model demand-to-concurrency, integer GPU/server sizing, ambient thermal PUE derating,
          cooling overhead, monthly energy, and water usage across scenarios. Private commercial
          pricing, vendor quotes, and L4 financial models are strictly excluded from this public
          site.
        </p>
      </div>

      <EngineeringWorkflowRail currentStep={3} />
      <DemoBanner
        scopeLabel="PUBLIC ENGINEERING SANDBOX (L1 ONLY)"
        detail="Executes deterministic synthetic E0 technical calculations locally in your browser. Commercial tariffs, rental quotes, margins, and Founder Control Centre models require authenticated private access and are not hosted here."
      />

      <Suspense fallback={<div className="card">Loading Decision Lab…</div>}>
        <DecisionLabWorkspace />
      </Suspense>
    </div>
  );
}
