"use client";

import React, { useMemo, useState } from "react";
import {
  ApiScenarioComparisonResult,
  ApiSensitivityMatrixResult,
  SYNTHETIC_E0_PRESETS,
  buildAuditExportBundle,
  buildPricingInputPayload,
  formatScenariosCsv,
} from "@/lib/contracts";
import {
  EngineApiError,
  compareCommercialScenarios,
  runSensitivityMatrix,
  runVoiceAIPilotL4,
} from "@/lib/engineClient";
import { downloadCsvFile, downloadJsonFile, fmtMoney, fmtNumber, fmtRate } from "@/lib/formatters";
import { useDecisionLab } from "@/components/DecisionLabContext";
import { ApiErrorBanner, EvidenceBadge, GovernanceGateRow } from "@/components/GovernanceBadges";

function parseNumberList(raw: string): number[] {
  return raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
}

export default function ScenariosPage() {
  const {
    apiBaseUrl,
    bearerToken,
    savedScenarios,
    upsertSavedScenario,
    removeSavedScenario,
    clearSavedScenarios,
  } = useDecisionLab();

  const [comparing, setComparing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [comparison, setComparison] = useState<ApiScenarioComparisonResult | null>(null);
  const [compareError, setCompareError] = useState<EngineApiError | null>(null);

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("");
  const [costMultInput, setCostMultInput] = useState("0.85, 1.0, 1.15, 1.30");
  const [marginTargetInput, setMarginTargetInput] = useState("0.15, 0.25, 0.35, 0.45");
  const [sensitivityLoading, setSensitivityLoading] = useState(false);
  const [sensitivity, setSensitivity] = useState<ApiSensitivityMatrixResult | null>(null);
  const [sensitivityError, setSensitivityError] = useState<EngineApiError | null>(null);

  const verifiedScenarios = useMemo(
    () => savedScenarios.filter((s) => s.summary.feasible),
    [savedScenarios]
  );

  const selectedEntry = useMemo(() => {
    if (!verifiedScenarios.length) return null;
    return (
      verifiedScenarios.find((s) => s.id === selectedScenarioId) ?? verifiedScenarios[0]
    );
  }, [verifiedScenarios, selectedScenarioId]);

  const handleSeedSyntheticViaApi = async () => {
    setSeeding(true);
    setCompareError(null);
    try {
      const opts = { apiBaseUrl, bearerToken };
      for (const preset of SYNTHETIC_E0_PRESETS) {
        const { summary } = await runVoiceAIPilotL4(preset, opts);
        upsertSavedScenario({
          id: `seed-${preset.scenarioName}`,
          savedAtUtc: new Date().toISOString(),
          form: preset,
          summary,
        });
      }
    } catch (err) {
      setCompareError(
        err instanceof EngineApiError
          ? err
          : new EngineApiError({
              status: null,
              endpoint: "/api/v1/workflows/voice-ai-pilot",
              errorType: "SeedError",
              detail: err instanceof Error ? err.message : "Failed to evaluate E0 presets",
            })
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleRunComparison = async () => {
    if (!verifiedScenarios.length) return;
    setComparing(true);
    setCompareError(null);
    try {
      const opts = { apiBaseUrl, bearerToken };
      const pricingInputs = [];
      for (const entry of verifiedScenarios) {
        let activeSummary = entry.summary;
        if (
          activeSummary.fullDeliveryCostMonthly === null ||
          activeSummary.costBreakdown.length === 0
        ) {
          const fresh = await runVoiceAIPilotL4(entry.form, opts);
          activeSummary = fresh.summary;
          upsertSavedScenario({ ...entry, summary: activeSummary });
        }
        pricingInputs.push(buildPricingInputPayload(entry.form, activeSummary));
      }
      const res = await compareCommercialScenarios(pricingInputs, opts);
      setComparison(res);
    } catch (err) {
      setComparison(null);
      setCompareError(
        err instanceof EngineApiError
          ? err
          : new EngineApiError({
              status: null,
              endpoint: "/api/v1/commercial/scenarios/compare",
              errorType: "ComparisonError",
              detail: err instanceof Error ? err.message : "Comparison failed",
            })
      );
    } finally {
      setComparing(false);
    }
  };

  const handleRunSensitivity = async () => {
    if (!selectedEntry) return;
    const mults = parseNumberList(costMultInput).filter((m) => m > 0);
    const margins = parseNumberList(marginTargetInput).filter((m) => m >= 0 && m < 1);
    if (!mults.length || !margins.length) {
      setSensitivityError(
        new EngineApiError({
          status: null,
          endpoint: "CLIENT_VALIDATION",
          errorType: "ClientValidationError",
          detail:
            "Provide comma-separated positive cost multipliers (> 0) and margin targets in [0, 1).",
        })
      );
      return;
    }

    setSensitivityLoading(true);
    setSensitivityError(null);
    try {
      const opts = { apiBaseUrl, bearerToken };
      let activeSummary = selectedEntry.summary;
      if (
        activeSummary.fullDeliveryCostMonthly === null ||
        activeSummary.costBreakdown.length === 0
      ) {
        const fresh = await runVoiceAIPilotL4(selectedEntry.form, opts);
        activeSummary = fresh.summary;
        upsertSavedScenario({ ...selectedEntry, summary: activeSummary });
      }
      const baseInput = buildPricingInputPayload(selectedEntry.form, activeSummary);
      const res = await runSensitivityMatrix(baseInput, mults, margins, opts);
      setSensitivity(res);
    } catch (err) {
      setSensitivity(null);
      setSensitivityError(
        err instanceof EngineApiError
          ? err
          : new EngineApiError({
              status: null,
              endpoint: "/api/v1/commercial/scenarios/sensitivity",
              errorType: "SensitivityError",
              detail: err instanceof Error ? err.message : "Sensitivity sweep failed",
            })
      );
    } finally {
      setSensitivityLoading(false);
    }
  };

  const sensitivityGrid = useMemo(() => {
    if (!sensitivity) return null;
    const mults = Array.from(new Set(sensitivity.cells.map((c) => c.cost_multiplier)));
    const margins = Array.from(new Set(sensitivity.cells.map((c) => c.target_margin_fraction)));
    const lookup = new Map<string, (typeof sensitivity.cells)[number]>();
    for (const c of sensitivity.cells) {
      lookup.set(`${c.cost_multiplier}|${c.target_margin_fraction}`, c);
    }
    return { mults, margins, lookup };
  }, [sensitivity]);

  const maxBar = useMemo(() => {
    if (!comparison) return 1;
    return Math.max(
      1,
      ...comparison.scenarios.flatMap((s) => [
        Number(s.comparable_baseline_monthly),
        Number(s.selling_price_monthly),
        Number(s.full_delivery_cost_monthly),
      ])
    );
  }, [comparison]);

  return (
    <main className="container">
      <section className="hero-panel">
        <div className="hero-top">
          <div>
            <div className="hero-eyebrow">
              FastAPI L4 Commercial Stress Testing · Multi-Scenario Workbench
            </div>
            <h1 className="hero-title">Saved Scenarios Comparison &amp; 2D Sensitivity Matrix</h1>
            <p className="hero-sub">
              Evaluate browser-saved scenarios deterministically via Python{" "}
              <code>POST /api/v1/commercial/scenarios/compare</code> and run custom cost-shock ×
              margin-target sweeps via <code>POST /api/v1/commercial/scenarios/sensitivity</code>.
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="gold-btn"
              onClick={() => void handleSeedSyntheticViaApi()}
              disabled={seeding}
              data-testid="btn-seed-e0-scenarios"
            >
              {seeding
                ? "Evaluating 3 Synthetic E0 Scenarios..."
                : "Evaluate & Save 3 Synthetic E0 Presets via FastAPI"}
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => void handleRunComparison()}
              disabled={comparing || verifiedScenarios.length === 0}
              data-testid="btn-compare-scenarios"
            >
              {comparing ? "Comparing via FastAPI..." : "Compare via /scenarios/compare"}
            </button>
            <button
              type="button"
              className="sm"
              onClick={() =>
                downloadJsonFile(
                  "tharscale_scenarios_export.json",
                  buildAuditExportBundle({
                    exportedFrom: "/scenarios/",
                    disclosureMode: "L4_CONFIDENTIAL_FOUNDER",
                    savedScenarios,
                    sensitivity,
                  })
                )
              }
              disabled={savedScenarios.length === 0}
            >
              Export JSON
            </button>
            <button
              type="button"
              className="sm"
              onClick={() =>
                downloadCsvFile(
                  "tharscale_scenarios_export.csv",
                  formatScenariosCsv(
                    savedScenarios.map((s) => s.summary),
                    "L4_CONFIDENTIAL_FOUNDER"
                  )
                )
              }
              disabled={savedScenarios.length === 0}
            >
              Export CSV
            </button>
          </div>
        </div>
      </section>

      {compareError && <ApiErrorBanner error={compareError} onRetry={handleRunComparison} />}

      {/* SAVED SCENARIOS LIST */}
      <div className="card">
        <div className="card-header">
          <h2>Session Scenarios (not saved after refresh) ({savedScenarios.length})</h2>
          {savedScenarios.length > 0 && (
            <button type="button" className="sm danger-outline" onClick={clearSavedScenarios}>
              Clear Local Storage
            </button>
          )}
        </div>

        {savedScenarios.length === 0 ? (
          <div className="state-card">
            <strong>No Saved Scenarios Yet</strong>
            <p className="muted-xs" style={{ marginTop: 6 }}>
              Save scenarios from the Decision Lab home page, or click &ldquo;Evaluate &amp; Save 3
              Synthetic E0 Presets via FastAPI&rdquo; above to benchmark live Python outputs.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Source</th>
                  <th>GPUs</th>
                  <th>Delivery Cost</th>
                  <th>Selling Price</th>
                  <th>Savings %</th>
                  <th>Evidence</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {savedScenarios.map((entry) => (
                  <tr key={entry.id}>
                    <td>{entry.summary.scenarioName}</td>
                    <td>
                      <span
                        className={`badge ${
                          entry.summary.sourceMode === "API_V1_PYTHON_ENGINE"
                            ? "teal"
                            : "demo-warn"
                        }`}
                      >
                        {entry.summary.sourceMode === "API_V1_PYTHON_ENGINE"
                          ? "PYTHON API"
                          : "E0 LOCAL JS"}
                      </span>
                    </td>
                    <td>{entry.summary.totalAllocatedGpus}</td>
                    <td>{fmtMoney(entry.summary.fullDeliveryCostMonthly, entry.summary.currency)}</td>
                    <td>{fmtMoney(entry.summary.sellingPriceMonthly, entry.summary.currency)}</td>
                    <td
                      className={
                        entry.summary.customerSavingsPct > 0 ? "good-text" : "bad-text"
                      }
                    >
                      {fmtNumber(entry.summary.customerSavingsPct, 2)}%
                    </td>
                    <td>
                      <EvidenceBadge grade={entry.summary.audit.lowest_evidence_grade} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="sm danger-outline"
                        onClick={() => removeSavedScenario(entry.id)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* AUTHORITATIVE FASTAPI COMPARISON RESULT */}
      {comparison && (
        <div className="card" data-testid="api-comparison-card">
          <div className="card-header">
            <h2>Authoritative FastAPI Scenario Ranking (/api/v1/commercial/scenarios/compare)</h2>
            <span className="badge teal">VERIFIED · API_V1_PYTHON_ENGINE</span>
          </div>

          <div className="kpi-grid">
            <div className="kpi teal-accent">
              <div className="label">Lowest Unit Delivery Cost</div>
              <div className="value" style={{ fontSize: 16 }}>
                {comparison.lowest_unit_cost_scenario}
              </div>
            </div>
            <div className="kpi l4-accent">
              <div className="label">Highest Customer Savings</div>
              <div className="value" style={{ fontSize: 16 }}>
                {comparison.highest_savings_scenario}
              </div>
            </div>
            <div className="kpi">
              <div className="label">Audit Digest</div>
              <div className="value" style={{ fontSize: 14 }}>
                {comparison.audit.input_sha256.slice(0, 14)}…
              </div>
              <div className="sub">Lowest Evidence: {comparison.audit.lowest_evidence_grade}</div>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Scenario</th>
                  <th>Delivery Cost</th>
                  <th>Unit Cost</th>
                  <th>Selling Price</th>
                  <th>Unit Price</th>
                  <th>Gross Margin</th>
                  <th>Customer Savings %</th>
                </tr>
              </thead>
              <tbody>
                {comparison.scenarios.map((s) => (
                  <tr key={s.scenario_name}>
                    <td>{s.scenario_name}</td>
                    <td>{fmtMoney(s.full_delivery_cost_monthly, s.currency)}</td>
                    <td>{fmtRate(s.unit_delivery_cost, s.currency)}</td>
                    <td>{fmtMoney(s.selling_price_monthly, s.currency)}</td>
                    <td>{fmtRate(s.selling_unit_price, s.currency)}</td>
                    <td>{fmtMoney(s.gross_margin_monthly, s.currency)}</td>
                    <td
                      className={s.is_customer_savings_positive ? "good-text" : "bad-text"}
                    >
                      {(Number(s.customer_savings_fraction) * 100).toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 16 }}>
            <svg width="100%" height={comparison.scenarios.length * 52 + 12}>
              {comparison.scenarios.map((s, idx) => {
                const y = idx * 52 + 6;
                const baseW = (Number(s.comparable_baseline_monthly) / maxBar) * 62;
                const sellW = (Number(s.selling_price_monthly) / maxBar) * 62;
                const costW = (Number(s.full_delivery_cost_monthly) / maxBar) * 62;
                return (
                  <g key={s.scenario_name} transform={`translate(0, ${y})`}>
                    <text x="0" y="15" fill="#eef4fb" fontSize="12" fontWeight="600">
                      {s.scenario_name.slice(0, 28)}
                    </text>
                    <rect x="34%" y="2" width={`${baseW}%`} height="10" rx="3" fill="#475569" />
                    <rect
                      x="34%"
                      y="15"
                      width={`${sellW}%`}
                      height="10"
                      rx="3"
                      fill={s.is_customer_savings_positive ? "#2dd4bf" : "#f87171"}
                    />
                    <rect x="34%" y="28" width={`${costW}%`} height="10" rx="3" fill="#dfb152" />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* INTERACTIVE 2D SENSITIVITY WORKBENCH */}
      <div className="card">
        <div className="card-header">
          <h2>2D Sensitivity Matrix Workbench (/api/v1/commercial/scenarios/sensitivity)</h2>
          <span className="badge gold">L4_CONFIDENTIAL_FOUNDER</span>
        </div>

        <div className="field-grid" style={{ marginBottom: 12 }}>
          <div className="field full">
            <label>Base Scenario for Stress Sweep</label>
            <select
              value={selectedEntry?.id ?? ""}
              onChange={(e) => setSelectedScenarioId(e.target.value)}
              disabled={verifiedScenarios.length === 0}
            >
              {verifiedScenarios.length === 0 ? (
                <option value="">Save at least one feasible L4 scenario first</option>
              ) : (
                verifiedScenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.summary.scenarioName} ({fmtMoney(s.summary.fullDeliveryCostMonthly, s.summary.currency)} base cost)
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="field">
            <label>
              Cost Shock Multipliers <span className="unit-tag">comma-separated (&gt;0)</span>
            </label>
            <input
              value={costMultInput}
              onChange={(e) => setCostMultInput(e.target.value)}
            />
          </div>
          <div className="field">
            <label>
              Target Margin Fractions <span className="unit-tag">comma-separated [0,1)</span>
            </label>
            <input
              value={marginTargetInput}
              onChange={(e) => setMarginTargetInput(e.target.value)}
            />
          </div>
        </div>

        <div className="btn-row" style={{ marginBottom: 14 }}>
          <button
            type="button"
            className="primary"
            onClick={() => void handleRunSensitivity()}
            disabled={sensitivityLoading || !selectedEntry}
            data-testid="btn-run-sensitivity"
          >
            {sensitivityLoading
              ? "Running FastAPI Sensitivity..."
              : "Run 2D Sensitivity via FastAPI"}
          </button>
        </div>

        {sensitivityError && <ApiErrorBanner error={sensitivityError} onRetry={handleRunSensitivity} />}

        {sensitivity && sensitivityGrid && (
          <>
            <div className="badge-group" style={{ marginBottom: 12 }}>
              <span className="badge teal">VERIFIED · API_V1_PYTHON_ENGINE</span>
              <span className="badge neutral">
                Viable Positive Savings: {sensitivity.viable_cell_count}/
                {sensitivity.total_cell_count} cells
              </span>
              <span className="badge neutral">
                SHA-256: {sensitivity.audit.input_sha256.slice(0, 12)}…
              </span>
            </div>

            {selectedEntry && (
              <GovernanceGateRow
                governance={selectedEntry.summary.governance}
                lowestEvidence={sensitivity.audit.lowest_evidence_grade}
              />
            )}

            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>Cost Shock</th>
                    {sensitivityGrid.margins.map((m) => (
                      <th key={m}>
                        Margin {(Number(m) * 100).toFixed(0)}% (Price / Unit / Savings %)
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sensitivityGrid.mults.map((mult) => (
                    <tr key={mult}>
                      <td>{(Number(mult) * 100).toFixed(0)}% of base cost</td>
                      {sensitivityGrid.margins.map((m) => {
                        const cell = sensitivityGrid.lookup.get(`${mult}|${m}`);
                        if (!cell) return <td key={`${mult}-${m}`}>—</td>;
                        const savPct = Number(cell.customer_savings_fraction) * 100;
                        return (
                          <td
                            key={`${mult}-${m}`}
                            className={cell.viable_positive_savings ? "good-text" : "bad-text"}
                          >
                            <div>{fmtMoney(cell.selling_price_monthly, sensitivity.currency)}</div>
                            <div className="muted-xs">
                              {fmtRate(cell.selling_unit_price, sensitivity.currency)}/min ·{" "}
                              {savPct.toFixed(1)}%
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
