"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiPowerCalculationResult,
  CurrencyCode,
  EvidenceGrade,
  INITIAL_E0_POWER_FORM,
  PowerScenarioForm,
  TariffComponentForm,
  buildAuditExportBundle,
  formatPowerResultCsv,
  validatePowerForm,
} from "@/lib/contracts";
import { EngineApiError, calculatePowerAndElectricity } from "@/lib/engineClient";
import { downloadCsvFile, downloadJsonFile, fmtMoney, fmtNumber, fmtRate } from "@/lib/formatters";
import { useDecisionLab } from "@/components/DecisionLabContext";
import { ApiErrorBanner, AuditProvenanceBar, EvidenceBadge } from "@/components/GovernanceBadges";

const EVIDENCE_OPTIONS: EvidenceGrade[] = ["E0", "E1", "E2", "E3", "E4", "E5"];
const AMBIENT_SWEEP_TEMPS = [20, 28, 35, 42, 48];

export default function PowerCoolingPage() {
  const { apiBaseUrl, bearerToken } = useDecisionLab();
  const [form, setForm] = useState<PowerScenarioForm>(INITIAL_E0_POWER_FORM);
  const [result, setResult] = useState<ApiPowerCalculationResult | null>(null);
  const [sweepResults, setSweepResults] = useState<Array<{ tempC: number; res: ApiPowerCalculationResult }>>([]);
  const [loading, setLoading] = useState(false);
  const [sweepLoading, setSweepLoading] = useState(false);
  const [apiError, setApiError] = useState<EngineApiError | null>(null);
  const initRef = useRef(false);

  const validationIssues = useMemo(() => validatePowerForm(form), [form]);

  const updateField = <K extends keyof PowerScenarioForm>(key: K, value: PowerScenarioForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateTariff = (idx: number, patch: Partial<TariffComponentForm>) => {
    setForm((prev) => ({
      ...prev,
      tariffComponents: prev.tariffComponents.map((row, i) =>
        i === idx ? { ...row, ...patch } : row
      ),
    }));
  };

  const addTariff = () => {
    setForm((prev) => ({
      ...prev,
      tariffComponents: [
        ...prev.tariffComponents,
        {
          componentId: `e0_tariff_${prev.tariffComponents.length + 1}`,
          label: "Custom Tariff Line (E0)",
          ratePerKwh: 0.3,
          waiverFraction: 0,
          evidenceGrade: "E0",
        },
      ],
    }));
  };

  const removeTariff = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      tariffComponents: prev.tariffComponents.filter((_, i) => i !== idx),
    }));
  };

  const runPowerCalculation = useCallback(
    async (target: PowerScenarioForm) => {
      const issues = validatePowerForm(target);
      if (issues.length > 0) {
        setApiError(
          new EngineApiError({
            status: null,
            endpoint: "CLIENT_VALIDATION",
            errorType: "ClientValidationError",
            detail: issues.map((i) => i.message).join(" | "),
          })
        );
        return;
      }

      setLoading(true);
      setApiError(null);
      try {
        const res = await calculatePowerAndElectricity(target, { apiBaseUrl, bearerToken });
        setResult(res);
      } catch (err) {
        setResult(null);
        setApiError(
          err instanceof EngineApiError
            ? err
            : new EngineApiError({
                status: null,
                endpoint: "/api/v1/power/calculate",
                errorType: "PowerCalculationError",
                detail: err instanceof Error ? err.message : "Power calculation failed",
              })
        );
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, bearerToken]
  );

  const runAmbientSweep = async () => {
    if (validationIssues.length > 0) return;
    setSweepLoading(true);
    setApiError(null);
    try {
      const opts = { apiBaseUrl, bearerToken };
      const points = await Promise.all(
        AMBIENT_SWEEP_TEMPS.map(async (tempC) => {
          const res = await calculatePowerAndElectricity(
            {
              ...form,
              siteLabel: `${form.siteLabel} @ ${tempC}C`,
              ambientTempC: tempC,
            },
            opts
          );
          return { tempC, res };
        })
      );
      setSweepResults(points);
    } catch (err) {
      setSweepResults([]);
      setApiError(
        err instanceof EngineApiError
          ? err
          : new EngineApiError({
              status: null,
              endpoint: "/api/v1/power/calculate",
              errorType: "AmbientSweepError",
              detail: err instanceof Error ? err.message : "Ambient sweep failed",
            })
      );
    } finally {
      setSweepLoading(false);
    }
  };

  useEffect(() => {
    if (!initRef.current) {
      initRef.current = true;
      void runPowerCalculation(INITIAL_E0_POWER_FORM);
    }
  }, [runPowerCalculation]);

  const maxSweepCost = Math.max(
    1,
    ...sweepResults.map((p) => Number(p.res.monthly_electricity_cost))
  );

  return (
    <main className="container">
      <section className="hero-panel">
        <div className="hero-top">
          <div>
            <div className="hero-eyebrow">
              L3 Internal Engineering · Facility Power, Thermal Derating &amp; Tariffs
            </div>
            <h1 className="hero-title">Power, Ambient Thermal PUE/WUE &amp; Tariff Workbench</h1>
            <p className="hero-sub">
              Direct integration with Python <code>POST /api/v1/power/calculate</code>. All ambient
              temperatures, cooling PUE slopes, WUE water usage, and disaggregated electricity tariff
              components are caller-supplied variables — zero site-winner assumptions.
            </p>
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="primary"
              onClick={() => void runPowerCalculation(form)}
              disabled={loading || validationIssues.length > 0}
              data-testid="btn-run-power"
            >
              {loading ? "Calculating via FastAPI..." : "Calculate via /api/v1/power/calculate"}
            </button>
            <button
              type="button"
              className="gold-btn"
              onClick={() => void runAmbientSweep()}
              disabled={sweepLoading || validationIssues.length > 0}
              data-testid="btn-run-ambient-sweep"
            >
              {sweepLoading ? "Running Sweep..." : "Run Ambient Thermal Sweep (20°C→48°C)"}
            </button>
          </div>
        </div>
      </section>

      <div className="grid-main">
        {/* LEFT COLUMN: Power & Tariff Form */}
        <section>
          {validationIssues.length > 0 && (
            <div className="validation-box" role="alert">
              <strong>Validation Issues ({validationIssues.length}):</strong>
              <ul>
                {validationIssues.map((v, i) => (
                  <li key={i}>{v.message}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <div className="card-header">
              <h2>1. IT Load &amp; Thermal Environment</h2>
              <EvidenceBadge grade={form.evidenceGrade} />
            </div>
            <div className="field-grid">
              <div className="field full">
                <label>
                  Candidate Site / Scenario Label <span className="unit-tag">neutral E0</span>
                </label>
                <input
                  value={form.siteLabel}
                  onChange={(e) => updateField("siteLabel", e.target.value)}
                />
              </div>
              <div className="field">
                <label>
                  Currency <span className="unit-tag">ISO-4217</span>
                </label>
                <select
                  value={form.currency}
                  onChange={(e) => updateField("currency", e.target.value as CurrencyCode)}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div className="field">
                <label>
                  Engineering Evidence <span className="unit-tag">DEC-025</span>
                </label>
                <select
                  value={form.evidenceGrade}
                  onChange={(e) => updateField("evidenceGrade", e.target.value as EvidenceGrade)}
                >
                  {EVIDENCE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>
                  Allocated GPUs <span className="unit-tag">int &gt;=0</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.allocatedGpus}
                  onChange={(e) => updateField("allocatedGpus", Math.trunc(Number(e.target.value)))}
                />
              </div>
              <div className="field">
                <label>
                  Allocated Servers <span className="unit-tag">int &gt;=0</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.allocatedServers}
                  onChange={(e) =>
                    updateField("allocatedServers", Math.trunc(Number(e.target.value)))
                  }
                />
              </div>
              <div className="field">
                <label>
                  GPU TDP <span className="unit-tag">Watts/GPU</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.gpuTdpWatts}
                  onChange={(e) => updateField("gpuTdpWatts", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  GPU Load Factor <span className="unit-tag">0.01–1.0</span>
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0.05}
                  max={1}
                  value={form.gpuLoadFactor}
                  onChange={(e) => updateField("gpuLoadFactor", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Host Overhead <span className="unit-tag">W/server</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.hostOverheadWattsPerServer}
                  onChange={(e) =>
                    updateField("hostOverheadWattsPerServer", Number(e.target.value))
                  }
                />
              </div>
              <div className="field">
                <label>
                  Network &amp; Storage <span className="unit-tag">kW</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={form.networkAndStorageKw}
                  onChange={(e) => updateField("networkAndStorageKw", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Ambient Temperature <span className="unit-tag">°C (-50..65)</span>
                </label>
                <input
                  type="number"
                  min={-50}
                  max={65}
                  value={form.ambientTempC}
                  onChange={(e) => updateField("ambientTempC", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Reference Design Temp <span className="unit-tag">°C</span>
                </label>
                <input
                  type="number"
                  min={-50}
                  max={65}
                  value={form.referenceTempC}
                  onChange={(e) => updateField("referenceTempC", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Base PUE <span className="unit-tag">ratio &gt;=1.0</span>
                </label>
                <input
                  type="number"
                  step={0.02}
                  min={1}
                  value={form.basePue}
                  onChange={(e) => updateField("basePue", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  PUE Thermal Slope <span className="unit-tag">ΔPUE/°C</span>
                </label>
                <input
                  type="number"
                  step={0.001}
                  min={0}
                  value={form.pueTempSlopePerC}
                  onChange={(e) => updateField("pueTempSlopePerC", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  WUE Water Intensity <span className="unit-tag">L/kWh</span>
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  value={form.wueLitersPerKwh}
                  onChange={(e) => updateField("wueLitersPerKwh", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Operating Hours <span className="unit-tag">hrs/mo</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={744}
                  value={form.operatingHoursPerMonth}
                  onChange={(e) => updateField("operatingHoursPerMonth", Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2>2. Disaggregated Electricity Tariff</h2>
              <button type="button" className="sm" onClick={addTariff}>
                + Add Component
              </button>
            </div>
            <div className="muted-xs" style={{ marginBottom: 8 }}>
              Columns: ID · Label · Rate ({form.currency}/kWh) · Waiver (0–1) · Evidence
            </div>
            {form.tariffComponents.map((tc, idx) => (
              <div key={`${tc.componentId}-${idx}`} className="tariff-row">
                <input
                  value={tc.componentId}
                  onChange={(e) => updateTariff(idx, { componentId: e.target.value })}
                />
                <input
                  value={tc.label}
                  onChange={(e) => updateTariff(idx, { label: e.target.value })}
                />
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={tc.ratePerKwh}
                  onChange={(e) => updateTariff(idx, { ratePerKwh: Number(e.target.value) })}
                />
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={1}
                  value={tc.waiverFraction}
                  onChange={(e) => updateTariff(idx, { waiverFraction: Number(e.target.value) })}
                />
                <select
                  value={tc.evidenceGrade}
                  onChange={(e) =>
                    updateTariff(idx, { evidenceGrade: e.target.value as EvidenceGrade })
                  }
                >
                  {EVIDENCE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="sm danger-outline"
                  onClick={() => removeTariff(idx)}
                  disabled={form.tariffComponents.length <= 1}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* RIGHT COLUMN: Results & Thermal Sweep */}
        <section>
          {apiError && (
            <ApiErrorBanner error={apiError} onRetry={() => void runPowerCalculation(form)} />
          )}

          {loading && (
            <div className="state-card">
              <div className="spinner" />
              <strong>Computing thermal PUE, WUE, and landed tariff via FastAPI…</strong>
            </div>
          )}

          {!loading && result && (
            <>
              <AuditProvenanceBar
                sourceMode="API_V1_PYTHON_ENGINE"
                endpointUsed="POST /api/v1/power/calculate"
                audit={result.audit}
                governance={result.governance}
              />

              <div className="btn-row" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className="sm"
                  onClick={() =>
                    downloadJsonFile(
                      "tharscale_power_calculation.json",
                      buildAuditExportBundle({
                        exportedFrom: "/power-cooling/",
                        disclosureMode: "L4_CONFIDENTIAL_FOUNDER",
                        powerResult: result,
                      })
                    )
                  }
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  className="sm"
                  onClick={() =>
                    downloadCsvFile(
                      "tharscale_power_calculation.csv",
                      formatPowerResultCsv(
                        sweepResults.length > 0 ? [result, ...sweepResults.map((s) => s.res)] : [result]
                      )
                    )
                  }
                >
                  Export CSV
                </button>
              </div>

              <div className="kpi-grid" data-testid="power-kpi-grid">
                <div className="kpi teal-accent">
                  <div className="label">Total IT Load</div>
                  <div className="value">{fmtNumber(result.total_it_load_kw, 2)} kW</div>
                  <div className="sub">
                    GPU {fmtNumber(result.gpu_it_load_kw, 2)} kW · Host{" "}
                    {fmtNumber(result.host_it_load_kw, 2)} kW
                  </div>
                </div>
                <div className="kpi l4-accent">
                  <div className="label">Thermal-Derated PUE</div>
                  <div className="value gold-text" data-testid="kpi-effective-pue">
                    {fmtNumber(result.effective_pue, 4)}
                  </div>
                  <div className="sub">
                    Cooling &amp; Aux: {fmtNumber(result.cooling_and_aux_load_kw, 2)} kW
                  </div>
                </div>
                <div className="kpi teal-accent">
                  <div className="label">Total Facility Load</div>
                  <div className="value">{fmtNumber(result.total_facility_load_kw, 2)} kW</div>
                  <div className="sub">
                    {fmtNumber(result.monthly_facility_energy_kwh, 1)} kWh / mo
                  </div>
                </div>
                <div className="kpi">
                  <div className="label">Monthly Electricity Cost</div>
                  <div className="value" data-testid="kpi-monthly-elec-cost">
                    {fmtMoney(result.monthly_electricity_cost, result.currency)}
                  </div>
                  <div className="sub">
                    {fmtRate(result.electricity_cost_per_gpu_hour, result.currency)} / GPU-hr
                  </div>
                </div>
                <div className="kpi">
                  <div className="label">Net Landed Tariff</div>
                  <div className="value">
                    {fmtRate(result.net_landed_tariff_per_kwh, result.currency)} / kWh
                  </div>
                  <div className="sub">
                    Gross: {fmtRate(result.gross_tariff_per_kwh, result.currency)} / kWh
                  </div>
                </div>
                <div className="kpi">
                  <div className="label">Monthly Cooling Water</div>
                  <div className="value">{fmtNumber(result.monthly_water_liters, 0)} L</div>
                  <div className="sub">IT Energy: {fmtNumber(result.monthly_it_energy_kwh, 1)} kWh</div>
                </div>
              </div>
            </>
          )}

          {sweepResults.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2>Ambient Temperature Sensitivity Sweep (FastAPI Live Calls)</h2>
                <span className="badge teal">5 × /api/v1/power/calculate</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Ambient °C</th>
                      <th>Effective PUE</th>
                      <th>Facility kW</th>
                      <th>Facility kWh/mo</th>
                      <th>Monthly Electricity Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sweepResults.map(({ tempC, res }) => (
                      <tr key={tempC}>
                        <td>{tempC} °C</td>
                        <td>{fmtNumber(res.effective_pue, 4)}</td>
                        <td>{fmtNumber(res.total_facility_load_kw, 2)} kW</td>
                        <td>{fmtNumber(res.monthly_facility_energy_kwh, 1)}</td>
                        <td>{fmtMoney(res.monthly_electricity_cost, res.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 14 }}>
                <svg width="100%" height={sweepResults.length * 36 + 10}>
                  {sweepResults.map(({ tempC, res }, idx) => {
                    const y = idx * 36 + 6;
                    const w = (Number(res.monthly_electricity_cost) / maxSweepCost) * 65;
                    return (
                      <g key={tempC} transform={`translate(0, ${y})`}>
                        <text x="0" y="15" fill="#eef4fb" fontSize="12">
                          {tempC}°C (PUE {fmtNumber(res.effective_pue, 3)})
                        </text>
                        <rect
                          x="30%"
                          y="3"
                          width={`${w}%`}
                          height="16"
                          rx="4"
                          fill={tempC >= 42 ? "#dfb152" : "#2dd4bf"}
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
