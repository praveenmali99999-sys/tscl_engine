"use client";

import React, { useMemo, useState } from "react";
import {
  ComputedScenarioSummary,
  DisclosureMode,
  INITIAL_E0_FIXTURE,
  VoiceAIScenarioForm,
  computeLocalPreview,
  runViaBackendOrFallback,
} from "@/lib/engineClient";

function fmtMoney(val: number, currency: "INR" | "USD"): string {
  const symbol = currency === "INR" ? "₹" : "$";
  return `${symbol}${val.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtRate(val: number, currency: "INR" | "USD"): string {
  const symbol = currency === "INR" ? "₹" : "$";
  return `${symbol}${val.toFixed(4)}`;
}

export default function TharScaleDashboardPage() {
  const [form, setForm] = useState<VoiceAIScenarioForm>(INITIAL_E0_FIXTURE);
  const [disclosure, setDisclosure] = useState<DisclosureMode>("L4_CONFIDENTIAL_FOUNDER");
  const [apiResult, setApiResult] = useState<ComputedScenarioSummary | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [savedScenarios, setSavedScenarios] = useState<ComputedScenarioSummary[]>(() => [
    computeLocalPreview(INITIAL_E0_FIXTURE),
    computeLocalPreview({
      ...INITIAL_E0_FIXTURE,
      scenarioName: "E0-Reserved-20%-Discount",
      committedDiscountFraction: 0.2,
    }),
    computeLocalPreview({
      ...INITIAL_E0_FIXTURE,
      scenarioName: "E0-Downside-Peak-4.5x",
      peakToAverageRatio: 4.5,
      streamsPerGpuAtSla: 15,
    }),
  ]);

  const liveResult = useMemo(() => computeLocalPreview(form), [form]);
  const activeResult = apiResult ?? liveResult;

  const updateField = <K extends keyof VoiceAIScenarioForm>(
    key: K,
    value: VoiceAIScenarioForm[K]
  ) => {
    setApiResult(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleBackendSync = async () => {
    setSyncing(true);
    const res = await runViaBackendOrFallback(form);
    setApiResult(res);
    setSyncing(false);
  };

  const handleSaveScenario = () => {
    setSavedScenarios((prev) => {
      const filtered = prev.filter((s) => s.scenarioName !== activeResult.scenarioName);
      return [...filtered, activeResult];
    });
  };

  // 2D Sensitivity Matrix: Cost Multipliers x Margin Targets
  const costMultipliers = [0.85, 1.0, 1.15, 1.3];
  const marginTargets = [0.15, 0.25, 0.35];

  const maxChartValue = Math.max(
    1,
    ...savedScenarios.flatMap((s) => [s.comparableBaselineMonthly, s.sellingPriceMonthly])
  );

  return (
    <main className="container">
      <header className="header">
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>
            TharScale — Private Engineering &amp; Commercial Dashboard
          </h1>
          <div style={{ color: "var(--muted)", fontSize: 13, marginTop: 4 }}>
            Powered by <code>tscl_engine v0.2.0</code> · Asset-Light Voice AI Service Pilot
            (Variable-Driven, Zero Hardcoded Assumptions)
          </div>
          <div className="gate-row">
            <span className={`badge ${activeResult.mathGate === "PASSED" ? "pass" : "fail"}`}>
              Math Validation: {activeResult.mathGate}
            </span>
            <span className="badge warn">Engineering Validation: {activeResult.engineeringGate} (E0)</span>
            <span className="badge warn">Commercial Validation: {activeResult.commercialGate} (E0)</span>
            <span className="badge fail">Founder Approval: {activeResult.founderApproval}</span>
          </div>
        </div>

        <div className="btn-row">
          <button
            className={disclosure === "L2_CUSTOMER_AUTHORIZED" ? "active" : ""}
            onClick={() => setDisclosure("L2_CUSTOMER_AUTHORIZED")}
          >
            L2 Customer View (No Cost/Margin)
          </button>
          <button
            className={disclosure === "L4_CONFIDENTIAL_FOUNDER" ? "active" : ""}
            onClick={() => setDisclosure("L4_CONFIDENTIAL_FOUNDER")}
          >
            L4 Confidential Founder View
          </button>
          <button className="primary" onClick={handleBackendSync} disabled={syncing}>
            {syncing ? "Syncing API v1..." : "Verify via FastAPI /api/v1"}
          </button>
        </div>
      </header>

      <div className="banner">
        <strong>Governance Notice (TSCL-DEV-002 / DEC-025):</strong> Default values are synthetic{" "}
        <code>E0</code> fixtures only. Concurrency, GPU throughput, cloud rates, and customer
        baselines remain <strong>UNVERIFIED</strong> until backed by lab load tests (E4) and
        confirmed invoices/quotes (E3/E5). Synthetic scenarios do not authorize production
        commitments or physical CAPEX. Mode: <code>{activeResult.sourceMode}</code>.
      </div>

      <div className="grid-main">
        {/* LEFT COLUMN: Editable Variable-Driven Inputs */}
        <section>
          <div className="card">
            <h2>1. Scenario &amp; Demand Variables</h2>
            <div className="field-grid">
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Scenario Label</label>
                <input
                  value={form.scenarioName}
                  onChange={(e) => updateField("scenarioName", e.target.value)}
                />
              </div>
              <div className="field">
                <label>Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => updateField("currency", e.target.value as "INR" | "USD")}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div className="field">
                <label>Monthly Audio Minutes</label>
                <input
                  type="number"
                  min={1}
                  value={form.monthlyAudioMinutes}
                  onChange={(e) => updateField("monthlyAudioMinutes", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Operating Hrs / Month</label>
                <input
                  type="number"
                  min={1}
                  max={744}
                  value={form.operatingHoursPerMonth}
                  onChange={(e) => updateField("operatingHoursPerMonth", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Peak / Average Ratio</label>
                <input
                  type="number"
                  step={0.1}
                  min={1}
                  value={form.peakToAverageRatio}
                  onChange={(e) => updateField("peakToAverageRatio", Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="card">
            <h2>2. GPU &amp; Workload Sizing</h2>
            <div className="field-grid">
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Candidate GPU SKU</label>
                <input
                  value={form.gpuSkuName}
                  onChange={(e) => updateField("gpuSkuName", e.target.value)}
                />
              </div>
              <div className="field">
                <label>GPU VRAM (GB)</label>
                <input
                  type="number"
                  min={1}
                  value={form.gpuVramGb}
                  onChange={(e) => updateField("gpuVramGb", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Streams / GPU @ SLA</label>
                <input
                  type="number"
                  min={1}
                  value={form.streamsPerGpuAtSla}
                  onChange={(e) => updateField("streamsPerGpuAtSla", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Model VRAM (GB)</label>
                <input
                  type="number"
                  min={1}
                  value={form.modelVramGb}
                  onChange={(e) => updateField("modelVramGb", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Utilization Cap (0-1)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0.1}
                  max={1}
                  value={form.targetUtilizationCap}
                  onChange={(e) => updateField("targetUtilizationCap", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>GPUs / Server</label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={form.gpusPerServer}
                  onChange={(e) => updateField("gpusPerServer", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Redundancy GPUs (N+k)</label>
                <input
                  type="number"
                  min={0}
                  value={form.redundancyExtraGpus}
                  onChange={(e) => updateField("redundancyExtraGpus", Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="card">
            <h2>3. Rental Cost, Margin &amp; Baseline</h2>
            <div className="field-grid">
              <div className="field">
                <label>GPU Rate (USD/hr)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  value={form.gpuHourlyRateUsd}
                  onChange={(e) => updateField("gpuHourlyRateUsd", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>FX Rate (USD -&gt; Target)</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.01}
                  value={form.fxRateUsdToTarget}
                  onChange={(e) => updateField("fxRateUsdToTarget", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Commitment Discount</label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={0.95}
                  value={form.committedDiscountFraction}
                  onChange={(e) => updateField("committedDiscountFraction", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Target Margin (0-0.95)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={0.95}
                  value={form.targetMarginFraction}
                  onChange={(e) => updateField("targetMarginFraction", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Telecom Monthly</label>
                <input
                  type="number"
                  min={0}
                  value={form.telecomMonthly}
                  onChange={(e) => updateField("telecomMonthly", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>Ops / Support Monthly</label>
                <input
                  type="number"
                  min={0}
                  value={form.opsSupportMonthly}
                  onChange={(e) => updateField("opsSupportMonthly", Number(e.target.value))}
                />
              </div>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Comparable Customer Baseline Monthly</label>
                <input
                  type="number"
                  min={1}
                  value={form.comparableBaselineMonthly}
                  onChange={(e) => updateField("comparableBaselineMonthly", Number(e.target.value))}
                />
              </div>
            </div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="primary" onClick={handleSaveScenario}>
                + Add to Scenario Comparison
              </button>
              <button onClick={() => setForm(INITIAL_E0_FIXTURE)}>Reset E0 Fixture</button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Results, Scenario Comparison & Sensitivity */}
        <section>
          {!activeResult.feasible ? (
            <div className="card" style={{ borderColor: "var(--bad)" }}>
              <h2 style={{ color: "var(--bad)" }}>Physical Feasibility Blocked</h2>
              <p>{activeResult.infeasibilityReason}</p>
            </div>
          ) : (
            <>
              <div className="kpi-grid">
                <div className="kpi">
                  <div className="label">Peak Concurrency</div>
                  <div className="value">{activeResult.peakStreams} streams</div>
                  <div className="sub">Avg: {activeResult.avgStreams.toFixed(2)} streams</div>
                </div>
                <div className="kpi">
                  <div className="label">Integer GPU Fleet</div>
                  <div className="value">{activeResult.totalAllocatedGpus} GPUs</div>
                  <div className="sub">
                    {activeResult.allocatedActiveGpus} active · {activeResult.allocatedServers}{" "}
                    server(s)
                  </div>
                </div>
                <div className="kpi">
                  <div className="label">Proposed Selling Price</div>
                  <div className="value">
                    {fmtMoney(activeResult.sellingPriceMonthly, activeResult.currency)}
                  </div>
                  <div className="sub">
                    {fmtRate(activeResult.sellingUnitPrice, activeResult.currency)} / audio min
                  </div>
                </div>
                <div className="kpi">
                  <div className="label">Est. Customer Savings</div>
                  <div
                    className="value"
                    style={{
                      color: activeResult.customerSavingsMonthly > 0 ? "var(--good)" : "var(--bad)",
                    }}
                  >
                    {activeResult.customerSavingsPct.toFixed(2)}%
                  </div>
                  <div className="sub">
                    {fmtMoney(activeResult.customerSavingsMonthly, activeResult.currency)} / mo
                  </div>
                </div>

                {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                  <>
                    <div className="kpi" style={{ borderColor: "rgba(56,189,248,0.45)" }}>
                      <div className="label">L4 Full Delivery Cost</div>
                      <div className="value">
                        {fmtMoney(activeResult.fullDeliveryCostMonthly, activeResult.currency)}
                      </div>
                      <div className="sub">
                        {fmtRate(activeResult.unitDeliveryCost, activeResult.currency)} / min
                      </div>
                    </div>
                    <div className="kpi" style={{ borderColor: "rgba(56,189,248,0.45)" }}>
                      <div className="label">L4 Gross Margin</div>
                      <div className="value" style={{ color: "var(--accent)" }}>
                        {fmtMoney(activeResult.grossMarginMonthly, activeResult.currency)}
                      </div>
                      <div className="sub">
                        Achieved: {activeResult.achievedMarginPct.toFixed(2)}%
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="card">
                <h2>Scenario Comparison ({disclosure})</h2>
                <div style={{ overflowX: "auto" }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Scenario</th>
                        <th>Peak Streams</th>
                        <th>GPUs</th>
                        {disclosure === "L4_CONFIDENTIAL_FOUNDER" && <th>Delivery Cost</th>}
                        <th>Selling Price</th>
                        <th>Unit Price</th>
                        {disclosure === "L4_CONFIDENTIAL_FOUNDER" && <th>Gross Margin</th>}
                        <th>Cust. Savings %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {savedScenarios.map((s) => (
                        <tr key={s.scenarioName}>
                          <td>{s.scenarioName}</td>
                          <td>{s.peakStreams}</td>
                          <td>{s.totalAllocatedGpus}</td>
                          {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                            <td>{fmtMoney(s.fullDeliveryCostMonthly, s.currency)}</td>
                          )}
                          <td>{fmtMoney(s.sellingPriceMonthly, s.currency)}</td>
                          <td>{fmtRate(s.sellingUnitPrice, s.currency)}</td>
                          {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                            <td>{fmtMoney(s.grossMarginMonthly, s.currency)}</td>
                          )}
                          <td
                            style={{
                              color: s.customerSavingsPct > 0 ? "var(--good)" : "var(--bad)",
                            }}
                          >
                            {s.customerSavingsPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Deterministic SVG Visual Comparison */}
                <div style={{ marginTop: 18 }}>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>
                    Monthly Baseline vs Proposed Selling Price
                  </div>
                  <svg width="100%" height={savedScenarios.length * 46 + 16}>
                    {savedScenarios.map((s, idx) => {
                      const y = idx * 46 + 6;
                      const baseW = (s.comparableBaselineMonthly / maxChartValue) * 60;
                      const sellW = (s.sellingPriceMonthly / maxChartValue) * 60;
                      return (
                        <g key={s.scenarioName} transform={`translate(0, ${y})`}>
                          <text x="0" y="13" fill="#e6edf3" fontSize="12">
                            {s.scenarioName}
                          </text>
                          <rect
                            x="32%"
                            y="2"
                            width={`${baseW}%`}
                            height="12"
                            rx="3"
                            fill="#334155"
                          />
                          <rect
                            x="32%"
                            y="18"
                            width={`${sellW}%`}
                            height="12"
                            rx="3"
                            fill={s.customerSavingsMonthly > 0 ? "#22c55e" : "#ef4444"}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                <div className="card">
                  <h2>L4 Downside Sensitivity: Cost Shock × Target Margin</h2>
                  <div style={{ overflowX: "auto" }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Cost Shock</th>
                          {marginTargets.map((m) => (
                            <th key={m}>Margin {(m * 100).toFixed(0)}% (Savings %)</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {costMultipliers.map((mult) => (
                          <tr key={mult}>
                            <td>{(mult * 100).toFixed(0)}% of base cost</td>
                            {marginTargets.map((m) => {
                              const shockedCost = activeResult.fullDeliveryCostMonthly * mult;
                              const price = shockedCost / (1 - m);
                              const savPct =
                                activeResult.comparableBaselineMonthly > 0
                                  ? ((activeResult.comparableBaselineMonthly - price) /
                                      activeResult.comparableBaselineMonthly) *
                                    100
                                  : 0;
                              return (
                                <td
                                  key={`${mult}-${m}`}
                                  style={{
                                    color: savPct > 0 ? "var(--good)" : "var(--bad)",
                                    fontWeight: 600,
                                  }}
                                >
                                  {fmtMoney(price, activeResult.currency)} ({savPct.toFixed(1)}%)
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
