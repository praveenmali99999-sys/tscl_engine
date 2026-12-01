"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ApiSensitivityMatrixResult,
  ComputedScenarioSummary,
  CurrencyCode,
  DeploymentModel,
  DisclosureMode,
  EvidenceGrade,
  INITIAL_E0_FIXTURE,
  PrecisionFormat,
  TariffComponentForm,
  VoiceAIScenarioForm,
  buildAuditExportBundle,
  buildPricingInputPayload,
  formatScenariosCsv,
  validateVoiceAIForm,
} from "@/lib/contracts";
import {
  EngineApiError,
  computeUnverifiedLocalDemo,
  runSensitivityMatrix,
  runVoiceAIPilotL2,
  runVoiceAIPilotL4,
} from "@/lib/engineClient";
import { downloadCsvFile, downloadJsonFile, fmtMoney, fmtNumber, fmtRate } from "@/lib/formatters";
import { useDecisionLab } from "@/components/DecisionLabContext";
import {
  ApiErrorBanner,
  AuditProvenanceBar,
  EvidenceBadge,
} from "@/components/GovernanceBadges";

const EVIDENCE_OPTIONS: EvidenceGrade[] = ["E0", "E1", "E2", "E3", "E4", "E5"];
const PRECISION_OPTIONS: PrecisionFormat[] = ["FP8", "BF16", "FP16", "INT8", "FP32", "TF32", "FP4", "INT4", "FP64"];
const DEFAULT_COST_MULTIPLIERS = [0.85, 1.0, 1.15, 1.3];
const DEFAULT_MARGIN_TARGETS = [0.15, 0.25, 0.35];

export default function DecisionLabHomePage() {
  const {
    apiBaseUrl,
    bearerToken,
    savedScenarios,
    upsertSavedScenario,
    removeSavedScenario,
  } = useDecisionLab();

  const [form, setForm] = useState<VoiceAIScenarioForm>(INITIAL_E0_FIXTURE);
  const [disclosure, setDisclosure] = useState<DisclosureMode>("L4_CONFIDENTIAL_FOUNDER");
  const [result, setResult] = useState<ComputedScenarioSummary | null>(null);
  const [sensitivity, setSensitivity] = useState<ApiSensitivityMatrixResult | null>(null);
  const [sensitivityError, setSensitivityError] = useState<EngineApiError | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [apiError, setApiError] = useState<EngineApiError | null>(null);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const initialRunRef = useRef<boolean>(false);

  const validationIssues = useMemo(() => validateVoiceAIForm(form), [form]);

  const updateField = <K extends keyof VoiceAIScenarioForm>(
    key: K,
    value: VoiceAIScenarioForm[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const updateTariffRow = (
    idx: number,
    patch: Partial<TariffComponentForm>
  ) => {
    setForm((prev) => {
      const next = prev.tariffComponents.map((row, i) => (i === idx ? { ...row, ...patch } : row));
      return { ...prev, tariffComponents: next };
    });
    setIsDirty(true);
  };

  const addTariffRow = () => {
    setForm((prev) => ({
      ...prev,
      tariffComponents: [
        ...prev.tariffComponents,
        {
          componentId: `e0_custom_${prev.tariffComponents.length + 1}`,
          label: "Custom Tariff Component (E0)",
          ratePerKwh: 0.25,
          waiverFraction: 0,
          evidenceGrade: "E0",
        },
      ],
    }));
    setIsDirty(true);
  };

  const removeTariffRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      tariffComponents: prev.tariffComponents.filter((_, i) => i !== idx),
    }));
    setIsDirty(true);
  };

  const executeLiveApi = useCallback(
    async (targetForm: VoiceAIScenarioForm, targetMode: DisclosureMode) => {
      const issues = validateVoiceAIForm(targetForm);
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
      setSensitivityError(null);
      setSensitivity(null);

      try {
        const opts = { apiBaseUrl, bearerToken };
        if (targetMode === "L2_CUSTOMER_AUTHORIZED") {
          const { summary } = await runVoiceAIPilotL2(targetForm, opts);
          setResult(summary);
          setIsDirty(false);
        } else {
          const { summary } = await runVoiceAIPilotL4(targetForm, opts);
          setResult(summary);
          setIsDirty(false);

          if (summary.feasible && summary.costBreakdown.length > 0) {
            try {
              const pricingInput = buildPricingInputPayload(targetForm, summary);
              const sens = await runSensitivityMatrix(
                pricingInput,
                DEFAULT_COST_MULTIPLIERS,
                DEFAULT_MARGIN_TARGETS,
                opts
              );
              setSensitivity(sens);
            } catch (sensErr) {
              setSensitivityError(
                sensErr instanceof EngineApiError
                  ? sensErr
                  : new EngineApiError({
                      status: null,
                      endpoint: "/api/v1/commercial/scenarios/sensitivity",
                      errorType: "SensitivityError",
                      detail: sensErr instanceof Error ? sensErr.message : "Sensitivity failed",
                    })
              );
            }
          }
        }
      } catch (err) {
        // CRITICAL INTEGRITY RULE: NEVER silently substitute JS fallback results on API failure!
        setResult(null);
        setSensitivity(null);
        setApiError(
          err instanceof EngineApiError
            ? err
            : new EngineApiError({
                status: null,
                endpoint: "/api/v1/workflows/voice-ai-pilot",
                errorType: "UnexpectedClientError",
                detail: err instanceof Error ? err.message : "Unexpected error calling FastAPI",
              })
        );
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, bearerToken]
  );

  // Run authoritative Python calculation once on initial mount
  useEffect(() => {
    if (!initialRunRef.current) {
      initialRunRef.current = true;
      void executeLiveApi(INITIAL_E0_FIXTURE, "L4_CONFIDENTIAL_FOUNDER");
    }
  }, [executeLiveApi]);

  const handleSwitchProjection = (nextMode: DisclosureMode) => {
    setDisclosure(nextMode);
    void executeLiveApi(form, nextMode);
  };

  const handleOptInLocalDemo = () => {
    setApiError(null);
    setSensitivity(null);
    setSensitivityError(null);
    setResult(computeUnverifiedLocalDemo(form, disclosure));
    setIsDirty(false);
  };

  const handleSaveScenario = () => {
    if (!result) return;
    upsertSavedScenario({
      id: `${Date.now()}-${result.scenarioName}`,
      savedAtUtc: new Date().toISOString(),
      form: {
        ...form,
        tariffComponents: form.tariffComponents.map((c) => ({ ...c })),
      },
      summary: result,
    });
  };

  const handleExportJson = () => {
    const bundle = buildAuditExportBundle({
      exportedFrom: "/ (Private Decision Lab)",
      disclosureMode: disclosure,
      activeForm: form,
      activeSummary: result,
      savedScenarios,
      sensitivity,
    });
    const safeName = (form.scenarioName || "tharscale_scenario").replace(/[^a-zA-Z0-9_-]/g, "_");
    downloadJsonFile(`${safeName}_decision_lab.json`, bundle);
  };

  const handleExportCsv = () => {
    const list: ComputedScenarioSummary[] = [];
    if (result) list.push(result);
    for (const entry of savedScenarios) {
      if (!result || entry.summary.scenarioName !== result.scenarioName) {
        list.push(entry.summary);
      }
    }
    if (!list.length) return;
    const csv = formatScenariosCsv(list, disclosure);
    const safeName = (form.scenarioName || "tharscale_scenarios").replace(/[^a-zA-Z0-9_-]/g, "_");
    downloadCsvFile(`${safeName}_comparison.csv`, csv);
  };

  const comparisonRows = useMemo(() => {
    const map = new Map<string, ComputedScenarioSummary>();
    for (const s of savedScenarios) {
      map.set(s.summary.scenarioName, s.summary);
    }
    if (result) {
      map.set(result.scenarioName, result);
    }
    return Array.from(map.values());
  }, [savedScenarios, result]);

  const maxChartValue = Math.max(
    1,
    ...comparisonRows.flatMap((s) => [
      s.comparableBaselineMonthly,
      s.sellingPriceMonthly,
      s.fullDeliveryCostMonthly ?? 0,
    ])
  );

  // Organize FastAPI sensitivity cells into rows by cost_multiplier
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

  return (
    <main className="container">
      {/* HERO PANEL */}
      <section className="hero-panel">
        <div className="hero-top">
          <div>
            <div className="hero-eyebrow">
              Private Stage · Asset-Light Voice AI Service Pilot Workbench
            </div>
            <h1 className="hero-title">TharScale Engineering &amp; Commercial Decision Lab</h1>
            <p className="hero-sub">
              Variable-driven compute sizing, optional metered thermal PUE/WUE power, delivery cost
              ledger, and downside sensitivity executed directly against validated Python{" "}
              <code>tscl_engine</code> FastAPI v1 contracts.
            </p>
          </div>

          <div className="projection-box" data-testid="projection-selector-box">
            <div className="projection-label">
              Display Projection Selector (Not a Security Control; Server-Enforced Auth Required per
              WS-04)
            </div>
            <div className="btn-row">
              <button
                type="button"
                className={disclosure === "L2_CUSTOMER_AUTHORIZED" ? "active" : ""}
                onClick={() => handleSwitchProjection("L2_CUSTOMER_AUTHORIZED")}
                data-testid="btn-projection-l2"
              >
                L2 Customer Offer (/offer-l2)
              </button>
              <button
                type="button"
                className={disclosure === "L4_CONFIDENTIAL_FOUNDER" ? "active" : ""}
                onClick={() => handleSwitchProjection("L4_CONFIDENTIAL_FOUNDER")}
                data-testid="btn-projection-l4"
              >
                L4 Founder View (Full Ledger)
              </button>
            </div>
            <div className="projection-note">
              L2 calls <code>POST /api/v1/workflows/voice-ai-pilot/offer-l2</code> (zero internal
              cost/margin fields returned). UI toggle does not enforce authorization.
            </div>
          </div>
        </div>
      </section>

      <div className="banner">
        <strong>Governance &amp; Synthetic Fixture Notice (TSCL-DEV-002 / DEC-025):</strong> All
        pre-populated values are <strong>synthetic E0 test fixtures</strong> only — not approved
        hardware specs, vendor quotes, or regional site winners. Every output remains{" "}
        <strong>UNVERIFIED / RELEASE BLOCKED</strong> until backed by E3/E4 lab telemetry, confirmed
        invoices, WS-02 validation, WS-04 access protection, and Founder approval.
      </div>

      {/* MAIN TWO-COLUMN WORKSPACE */}
      <div className="grid-main">
        {/* LEFT COLUMN: Editable Inputs Across All 5 Domains */}
        <section aria-label="Decision Lab editable engineering and commercial inputs">
          {validationIssues.length > 0 && (
            <div className="validation-box" role="alert">
              <strong>Client Input Validation ({validationIssues.length}):</strong>
              <ul>
                {validationIssues.map((issue, idx) => (
                  <li key={idx}>{issue.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* 1. DEMAND */}
          <div className="card">
            <div className="card-header">
              <h2>1. Demand &amp; Scenario</h2>
              <EvidenceBadge grade={form.demandEvidenceGrade} />
            </div>
            <div className="field-grid">
              <div className="field full">
                <label>
                  Scenario Label <span className="unit-tag">string</span>
                </label>
                <input
                  value={form.scenarioName}
                  onChange={(e) => updateField("scenarioName", e.target.value)}
                  data-testid="input-scenario-name"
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
                  Deployment Model <span className="unit-tag">enum</span>
                </label>
                <select
                  value={form.deploymentModel}
                  onChange={(e) =>
                    updateField("deploymentModel", e.target.value as DeploymentModel)
                  }
                >
                  <option value="THIRD_PARTY_RENTAL">Third-Party Rental</option>
                  <option value="COLOCATION_POD">Colocation Pod</option>
                  <option value="OWNED_FACILITY">Owned Facility</option>
                </select>
              </div>
              <div className="field">
                <label>
                  Monthly Audio Volume <span className="unit-tag">min/mo</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.monthlyAudioMinutes}
                  onChange={(e) => updateField("monthlyAudioMinutes", Number(e.target.value))}
                  data-testid="input-monthly-audio"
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
              <div className="field">
                <label>
                  Peak / Avg Ratio <span className="unit-tag">× (&gt;=1)</span>
                </label>
                <input
                  type="number"
                  step={0.1}
                  min={1}
                  value={form.peakToAverageRatio}
                  onChange={(e) => updateField("peakToAverageRatio", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Demand Evidence <span className="unit-tag">DEC-025</span>
                </label>
                <select
                  value={form.demandEvidenceGrade}
                  onChange={(e) =>
                    updateField("demandEvidenceGrade", e.target.value as EvidenceGrade)
                  }
                >
                  {EVIDENCE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 2. GPU & WORKLOAD */}
          <div className="card">
            <div className="card-header">
              <h2>2. GPU &amp; Workload Sizing</h2>
              <EvidenceBadge grade={form.workloadEvidenceGrade} />
            </div>
            <div className="field-grid">
              <div className="field">
                <label>
                  Candidate GPU SKU <span className="unit-tag">fixture</span>
                </label>
                <input
                  value={form.gpuSkuName}
                  onChange={(e) => updateField("gpuSkuName", e.target.value)}
                />
              </div>
              <div className="field">
                <label>
                  Precision <span className="unit-tag">format</span>
                </label>
                <select
                  value={form.requiredPrecision}
                  onChange={(e) =>
                    updateField("requiredPrecision", e.target.value as PrecisionFormat)
                  }
                >
                  {PRECISION_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>
                  GPU VRAM <span className="unit-tag">GB</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.gpuVramGb}
                  onChange={(e) => updateField("gpuVramGb", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  GPU TDP <span className="unit-tag">Watts</span>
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
                  Streams / GPU @ SLA <span className="unit-tag">streams</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.streamsPerGpuAtSla}
                  onChange={(e) => updateField("streamsPerGpuAtSla", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Model VRAM Footprint <span className="unit-tag">GB</span>
                </label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={form.modelVramGb}
                  onChange={(e) => updateField("modelVramGb", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  KV Cache / Stream <span className="unit-tag">GB/stream</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.05}
                  value={form.kvCacheGbPerStream}
                  onChange={(e) => updateField("kvCacheGbPerStream", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  VRAM Safety Headroom <span className="unit-tag">0–0.89</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={0.89}
                  step={0.05}
                  value={form.vramHeadroomFraction}
                  onChange={(e) => updateField("vramHeadroomFraction", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Target Util Cap <span className="unit-tag">0.01–1.0</span>
                </label>
                <input
                  type="number"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={form.targetUtilizationCap}
                  onChange={(e) => updateField("targetUtilizationCap", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  GPUs / Server <span className="unit-tag">int 1–16</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  step={1}
                  value={form.gpusPerServer}
                  onChange={(e) => updateField("gpusPerServer", Math.trunc(Number(e.target.value)))}
                />
              </div>
              <div className="field">
                <label>
                  Redundancy GPUs (N+k) <span className="unit-tag">int &gt;=0</span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={form.redundancyExtraGpus}
                  onChange={(e) =>
                    updateField("redundancyExtraGpus", Math.trunc(Number(e.target.value)))
                  }
                />
              </div>
              <div className="field">
                <label>
                  Workload Evidence <span className="unit-tag">DEC-025</span>
                </label>
                <select
                  value={form.workloadEvidenceGrade}
                  onChange={(e) =>
                    updateField("workloadEvidenceGrade", e.target.value as EvidenceGrade)
                  }
                >
                  {EVIDENCE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 3. POWER & COOLING */}
          <div className="card">
            <div className="card-header">
              <h2>3. Power &amp; Cooling</h2>
              <span className="badge neutral">
                {form.rentalIncludesPower ? "Bundled in Rental" : "Separate Metered Power"}
              </span>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={!form.rentalIncludesPower}
                onChange={(e) => updateField("rentalIncludesPower", !e.target.checked)}
                data-testid="toggle-separate-power"
              />
              <span>
                Enable Separate Metered Power &amp; Disaggregated Tariff (sets{" "}
                <code>rental_includes_power=false</code>; duplicate-power guard enforced by Python)
              </span>
            </label>

            {!form.rentalIncludesPower && (
              <div className="sub-section">
                <div className="field-grid">
                  <div className="field full">
                    <label>
                      Candidate Site Label <span className="unit-tag">neutral E0</span>
                    </label>
                    <input
                      value={form.siteLabel}
                      onChange={(e) => updateField("siteLabel", e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>
                      Ambient Temp <span className="unit-tag">°C</span>
                    </label>
                    <input
                      type="number"
                      min={-50}
                      max={65}
                      step={1}
                      value={form.ambientTempC}
                      onChange={(e) => updateField("ambientTempC", Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>
                      Reference Temp <span className="unit-tag">°C</span>
                    </label>
                    <input
                      type="number"
                      min={-50}
                      max={65}
                      step={1}
                      value={form.referenceTempC}
                      onChange={(e) => updateField("referenceTempC", Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>
                      Base PUE <span className="unit-tag">ratio &gt;=1</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={0.02}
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
                      min={0}
                      step={0.001}
                      value={form.pueTempSlopePerC}
                      onChange={(e) => updateField("pueTempSlopePerC", Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>
                      WUE <span className="unit-tag">L/kWh</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.05}
                      value={form.wueLitersPerKwh}
                      onChange={(e) => updateField("wueLitersPerKwh", Number(e.target.value))}
                    />
                  </div>
                  <div className="field">
                    <label>
                      GPU Load Factor <span className="unit-tag">0–1.0</span>
                    </label>
                    <input
                      type="number"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={form.gpuLoadFactor}
                      onChange={(e) => updateField("gpuLoadFactor", Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="sub-section">
                  <div className="card-header" style={{ marginBottom: 8 }}>
                    <span className="muted-xs">Disaggregated Tariff ({form.currency}/kWh)</span>
                    <button type="button" className="sm" onClick={addTariffRow}>
                      + Add Component
                    </button>
                  </div>
                  {form.tariffComponents.map((tc, idx) => (
                    <div key={`${tc.componentId}-${idx}`} className="tariff-row">
                      <input
                        aria-label="Tariff ID"
                        value={tc.componentId}
                        onChange={(e) => updateTariffRow(idx, { componentId: e.target.value })}
                        placeholder="id"
                      />
                      <input
                        aria-label="Tariff Label"
                        value={tc.label}
                        onChange={(e) => updateTariffRow(idx, { label: e.target.value })}
                        placeholder="Label"
                      />
                      <input
                        aria-label="Rate per kWh"
                        type="number"
                        step={0.1}
                        min={0}
                        value={tc.ratePerKwh}
                        onChange={(e) =>
                          updateTariffRow(idx, { ratePerKwh: Number(e.target.value) })
                        }
                      />
                      <input
                        aria-label="Waiver fraction"
                        type="number"
                        step={0.05}
                        min={0}
                        max={1}
                        value={tc.waiverFraction}
                        onChange={(e) =>
                          updateTariffRow(idx, { waiverFraction: Number(e.target.value) })
                        }
                        title="Waiver fraction (0-1)"
                      />
                      <select
                        aria-label="Evidence grade"
                        value={tc.evidenceGrade}
                        onChange={(e) =>
                          updateTariffRow(idx, { evidenceGrade: e.target.value as EvidenceGrade })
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
                        onClick={() => removeTariffRow(idx)}
                        disabled={form.tariffComponents.length <= 1}
                        title="Remove component"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 4. NETWORK & OPS */}
          <div className="card">
            <div className="card-header">
              <h2>4. Network, Storage &amp; Operations</h2>
              <span className="unit-tag">{form.currency}/mo</span>
            </div>
            <div className="field-grid">
              <div className="field">
                <label>
                  Egress &amp; Storage <span className="unit-tag">{form.currency}/mo</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.egressStorageMonthly}
                  onChange={(e) => updateField("egressStorageMonthly", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Platform Fee <span className="unit-tag">{form.currency}/mo</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.platformFeeMonthly}
                  onChange={(e) => updateField("platformFeeMonthly", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Telecom &amp; SIP <span className="unit-tag">{form.currency}/mo</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.telecomMonthly}
                  onChange={(e) => updateField("telecomMonthly", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Ops &amp; SRE Support <span className="unit-tag">{form.currency}/mo</span>
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.opsSupportMonthly}
                  onChange={(e) => updateField("opsSupportMonthly", Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* 5. COMMERCIAL */}
          <div className="card">
            <div className="card-header">
              <h2>5. Commercial, FX &amp; Baseline</h2>
              <EvidenceBadge grade={form.rentalEvidenceGrade} />
            </div>
            <div className="field-grid">
              <div className="field">
                <label>
                  GPU Hourly Rate <span className="unit-tag">{form.rateCurrency}/GPU-hr</span>
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  value={form.gpuHourlyRate}
                  onChange={(e) => updateField("gpuHourlyRate", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Rate Currency <span className="unit-tag">source</span>
                </label>
                <select
                  value={form.rateCurrency}
                  onChange={(e) => updateField("rateCurrency", e.target.value as CurrencyCode)}
                >
                  <option value="USD">USD ($)</option>
                  <option value="INR">INR (₹)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>
              <div className="field">
                <label>
                  FX Rate ({form.rateCurrency}→{form.currency}){" "}
                  <span className="unit-tag">multiplier</span>
                </label>
                <input
                  type="number"
                  step={0.5}
                  min={0.01}
                  disabled={form.rateCurrency === form.currency}
                  value={form.rateCurrency === form.currency ? 1 : form.fxRateToTarget}
                  onChange={(e) => updateField("fxRateToTarget", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Billed Hours <span className="unit-tag">hrs/mo</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={744}
                  value={form.billedHoursPerMonth}
                  onChange={(e) => updateField("billedHoursPerMonth", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Commitment Discount <span className="unit-tag">0–0.99</span>
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={0.99}
                  value={form.committedDiscountFraction}
                  onChange={(e) => updateField("committedDiscountFraction", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Target Gross Margin <span className="unit-tag">0–0.95</span>
                </label>
                <input
                  type="number"
                  step={0.05}
                  min={0}
                  max={0.95}
                  value={form.targetMarginFraction}
                  onChange={(e) => updateField("targetMarginFraction", Number(e.target.value))}
                />
              </div>
              <div className="field full">
                <label>
                  Comparable Customer Baseline{" "}
                  <span className="unit-tag">{form.currency}/mo</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.comparableBaselineMonthly}
                  onChange={(e) => updateField("comparableBaselineMonthly", Number(e.target.value))}
                />
              </div>
              <div className="field">
                <label>
                  Rental Evidence <span className="unit-tag">DEC-025</span>
                </label>
                <select
                  value={form.rentalEvidenceGrade}
                  onChange={(e) =>
                    updateField("rentalEvidenceGrade", e.target.value as EvidenceGrade)
                  }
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
                  Baseline Evidence <span className="unit-tag">DEC-025</span>
                </label>
                <select
                  value={form.baselineEvidenceGrade}
                  onChange={(e) =>
                    updateField("baselineEvidenceGrade", e.target.value as EvidenceGrade)
                  }
                >
                  {EVIDENCE_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="checkbox-row" style={{ marginTop: 6 }}>
              <input
                type="checkbox"
                checked={form.baselineConfirmedInvoice}
                onChange={(e) => updateField("baselineConfirmedInvoice", e.target.checked)}
              />
              <span>
                Customer baseline is backed by confirmed historic customer invoice (default{" "}
                <code>false</code>)
              </span>
            </label>

            <div className="btn-row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="primary"
                onClick={() => void executeLiveApi(form, disclosure)}
                disabled={loading || validationIssues.length > 0}
                data-testid="btn-run-api"
              >
                {loading
                  ? "Executing Python FastAPI..."
                  : "Run Authoritative Python Engine (/api/v1)"}
              </button>
              <button
                type="button"
                className="gold-btn"
                onClick={handleSaveScenario}
                disabled={!result}
                data-testid="btn-save-scenario"
              >
                + Save Scenario
              </button>
              <button
                type="button"
                onClick={() => {
                  setForm(INITIAL_E0_FIXTURE);
                  setIsDirty(true);
                }}
              >
                Reset E0 Fixture
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Live Results, Breakdown, Sensitivity, Comparison & Export */}
        <section aria-label="Decision Lab live calculation outputs">
          {/* Action Toolbar */}
          <div className="card" style={{ padding: "12px 16px" }}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div className="btn-row">
                <button
                  type="button"
                  className="primary sm"
                  onClick={() => void executeLiveApi(form, disclosure)}
                  disabled={loading || validationIssues.length > 0}
                >
                  {loading ? "Calculating..." : "Recalculate via FastAPI"}
                </button>
                <button
                  type="button"
                  className="sm"
                  onClick={handleExportJson}
                  disabled={!result && savedScenarios.length === 0}
                  data-testid="btn-export-json"
                >
                  Export JSON
                </button>
                <button
                  type="button"
                  className="sm"
                  onClick={handleExportCsv}
                  disabled={!result && savedScenarios.length === 0}
                  data-testid="btn-export-csv"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  className="sm warn-outline"
                  onClick={handleOptInLocalDemo}
                  disabled={validationIssues.length > 0}
                  title="Explicit opt-in browser sandbox only; never substitutes for verified Python API output"
                >
                  Opt-In: UNVERIFIED DEMONSTRATION (E0 LOCAL JS)
                </button>
              </div>
              {isDirty && (
                <span className="badge warn">
                  Inputs edited — click Recalculate via FastAPI to refresh
                </span>
              )}
            </div>
          </div>

          {/* LOADING STATE */}
          {loading && (
            <div className="state-card" data-testid="loading-state">
              <div className="spinner" />
              <strong>Executing authoritative Python calculation via FastAPI…</strong>
              <div className="muted-xs" style={{ marginTop: 4 }}>
                {apiBaseUrl}
                {disclosure === "L2_CUSTOMER_AUTHORIZED"
                  ? "/api/v1/workflows/voice-ai-pilot/offer-l2"
                  : "/api/v1/workflows/voice-ai-pilot"}
              </div>
            </div>
          )}

          {/* EXPLICIT API ERROR STATE — ZERO SILENT FALLBACK */}
          {!loading && apiError && (
            <ApiErrorBanner
              error={apiError}
              onRetry={() => void executeLiveApi(form, disclosure)}
              onRunOptInDemo={handleOptInLocalDemo}
            />
          )}

          {/* EMPTY STATE */}
          {!loading && !apiError && !result && (
            <div className="state-card" data-testid="empty-state">
              <strong>No Verified Calculation Loaded</strong>
              <p className="muted-xs" style={{ marginTop: 6 }}>
                Click &ldquo;Run Authoritative Python Engine (/api/v1)&rdquo; to execute the live
                FastAPI workflow.
              </p>
            </div>
          )}

          {/* SUCCESS / UNVERIFIED DEMO RESULT */}
          {!loading && result && (
            <>
              <AuditProvenanceBar
                sourceMode={result.sourceMode}
                endpointUsed={result.endpointUsed}
                audit={result.audit}
                governance={result.governance}
              />

              {!result.feasible ? (
                <div className="card" style={{ borderColor: "var(--bad)" }}>
                  <h2 style={{ color: "var(--bad)" }}>Physical Feasibility Blocked</h2>
                  <ul>
                    {result.infeasibilityReasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <>
                  {/* KPI CARDS */}
                  <div className="kpi-grid" data-testid="kpi-grid">
                    <div className="kpi teal-accent">
                      <div className="label">Peak Concurrency</div>
                      <div className="value" data-testid="kpi-peak-streams">
                        {result.peakStreams} streams
                      </div>
                      <div className="sub">Avg: {fmtNumber(result.avgStreams, 2)} streams</div>
                    </div>

                    <div className="kpi teal-accent">
                      <div className="label">Integer GPU Fleet</div>
                      <div className="value" data-testid="kpi-total-gpus">
                        {result.totalAllocatedGpus} GPUs
                      </div>
                      <div className="sub">
                        {result.allocatedActiveGpus > 0
                          ? `${result.allocatedActiveGpus} active · `
                          : ""}
                        {result.allocatedServers} server(s) · {result.recommendedGpuSku}
                      </div>
                    </div>

                    <div className="kpi">
                      <div className="label">Proposed Selling Price</div>
                      <div className="value" data-testid="kpi-selling-price">
                        {fmtMoney(result.sellingPriceMonthly, result.currency)}
                      </div>
                      <div className="sub">
                        {fmtRate(result.sellingUnitPrice, result.currency)} / audio min
                      </div>
                    </div>

                    <div className="kpi">
                      <div className="label">Est. Customer Savings</div>
                      <div
                        className={`value ${
                          result.customerSavingsMonthly > 0 ? "good-text" : "bad-text"
                        }`}
                        data-testid="kpi-savings-pct"
                      >
                        {fmtNumber(result.customerSavingsPct, 2)}%
                      </div>
                      <div className="sub">
                        {fmtMoney(result.customerSavingsMonthly, result.currency)} / mo vs baseline
                      </div>
                    </div>

                    {disclosure === "L4_CONFIDENTIAL_FOUNDER" &&
                      result.fullDeliveryCostMonthly !== null && (
                        <>
                          <div className="kpi l4-accent">
                            <div className="label">L4 Full Delivery Cost</div>
                            <div className="value" data-testid="kpi-delivery-cost">
                              {fmtMoney(result.fullDeliveryCostMonthly, result.currency)}
                            </div>
                            <div className="sub">
                              {fmtRate(result.unitDeliveryCost, result.currency)} / audio min
                            </div>
                          </div>

                          <div className="kpi l4-accent">
                            <div className="label">L4 Gross Margin</div>
                            <div className="value gold-text" data-testid="kpi-gross-margin">
                              {fmtMoney(result.grossMarginMonthly, result.currency)}
                            </div>
                            <div className="sub">
                              Achieved: {fmtNumber(result.achievedMarginPct, 2)}%
                            </div>
                          </div>
                        </>
                      )}

                    {result.powerEconomics && (
                      <div className="kpi teal-accent">
                        <div className="label">Metered Power &amp; Thermal PUE</div>
                        <div className="value">
                          {fmtMoney(result.powerEconomics.monthly_electricity_cost, result.currency)}
                        </div>
                        <div className="sub">
                          PUE {fmtNumber(result.powerEconomics.effective_pue, 3)} ·{" "}
                          {fmtNumber(result.powerEconomics.total_facility_load_kw, 2)} kW facility
                        </div>
                      </div>
                    )}
                  </div>

                  {/* L4 DISAGGREGATED COST LEDGER */}
                  {disclosure === "L4_CONFIDENTIAL_FOUNDER" && result.costBreakdown.length > 0 && (
                    <div className="card">
                      <div className="card-header">
                        <h2>L4 Disaggregated Monthly Delivery Cost Ledger</h2>
                        <span className="badge gold">L4_CONFIDENTIAL_FOUNDER</span>
                      </div>
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Cost Line</th>
                              <th>Category</th>
                              <th>Power Incl.</th>
                              <th>Evidence</th>
                              <th>Monthly Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {result.costBreakdown.map((item) => (
                              <tr key={item.cost_id}>
                                <td>
                                  <strong>{item.description}</strong>{" "}
                                  <span className="muted-xs">({item.cost_id})</span>
                                </td>
                                <td>{item.category}</td>
                                <td>{item.includes_power ? "Yes" : "No"}</td>
                                <td>
                                  <EvidenceBadge grade={item.evidence_grade} />
                                </td>
                                <td>{fmtMoney(item.monthly_amount, result.currency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* LIVE FASTAPI 2D SENSITIVITY MATRIX (L4) */}
                  {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                    <div className="card">
                      <div className="card-header">
                        <h2>L4 Downside Sensitivity Matrix (FastAPI /commercial/scenarios/sensitivity)</h2>
                        <div className="btn-row">
                          {sensitivity && (
                            <span className="badge teal">
                              Viable Cells: {sensitivity.viable_cell_count}/
                              {sensitivity.total_cell_count}
                            </span>
                          )}
                          <Link href="/scenarios/" className="nav-link" style={{ padding: "4px 9px" }}>
                            Open Full Sensitivity Workbench →
                          </Link>
                        </div>
                      </div>

                      {sensitivityError && <ApiErrorBanner error={sensitivityError} />}

                      {!sensitivity && !sensitivityError && (
                        <div className="muted-xs">
                          Live Python 2D sensitivity matrix is generated automatically after a
                          verified L4 FastAPI workflow run.
                        </div>
                      )}

                      {sensitivity && sensitivityGrid && (
                        <div className="table-wrap" data-testid="sensitivity-matrix-table">
                          <table>
                            <thead>
                              <tr>
                                <th>Cost Shock Multiplier</th>
                                {sensitivityGrid.margins.map((m) => (
                                  <th key={m}>
                                    Margin {(Number(m) * 100).toFixed(0)}% (Price / Savings %)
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
                                        className={
                                          cell.viable_positive_savings ? "good-text" : "bad-text"
                                        }
                                      >
                                        {fmtMoney(cell.selling_price_monthly, sensitivity.currency)}{" "}
                                        ({savPct.toFixed(1)}%)
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* SAVED SCENARIOS COMPARISON + SVG CHART */}
          <div className="card">
            <div className="card-header">
              <h2>Scenario Comparison &amp; Visual Benchmark ({comparisonRows.length})</h2>
              <Link href="/scenarios/" className="nav-link" style={{ padding: "4px 9px" }}>
                Compare via FastAPI /scenarios/compare →
              </Link>
            </div>

            {comparisonRows.length === 0 ? (
              <div className="muted-xs">
                Save verified scenarios to compare monthly baseline vs proposed selling price.
              </div>
            ) : (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Scenario</th>
                        <th>Source</th>
                        <th>Peak</th>
                        <th>GPUs</th>
                        {disclosure === "L4_CONFIDENTIAL_FOUNDER" && <th>Delivery Cost</th>}
                        <th>Selling Price</th>
                        <th>Unit Price</th>
                        <th>Savings %</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparisonRows.map((s) => {
                        const savedMatch = savedScenarios.find(
                          (item) => item.summary.scenarioName === s.scenarioName
                        );
                        return (
                          <tr key={s.scenarioName}>
                            <td>{s.scenarioName}</td>
                            <td>
                              <span
                                className={`badge ${
                                  s.sourceMode === "API_V1_PYTHON_ENGINE" ? "teal" : "demo-warn"
                                }`}
                              >
                                {s.sourceMode === "API_V1_PYTHON_ENGINE"
                                  ? "PYTHON API"
                                  : "E0 LOCAL JS"}
                              </span>
                            </td>
                            <td>{s.peakStreams}</td>
                            <td>{s.totalAllocatedGpus}</td>
                            {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                              <td>{fmtMoney(s.fullDeliveryCostMonthly, s.currency)}</td>
                            )}
                            <td>{fmtMoney(s.sellingPriceMonthly, s.currency)}</td>
                            <td>{fmtRate(s.sellingUnitPrice, s.currency)}</td>
                            <td className={s.customerSavingsPct > 0 ? "good-text" : "bad-text"}>
                              {fmtNumber(s.customerSavingsPct, 2)}%
                            </td>
                            <td>
                              {savedMatch ? (
                                <button
                                  type="button"
                                  className="sm danger-outline"
                                  onClick={() => removeSavedScenario(savedMatch.id)}
                                >
                                  Remove
                                </button>
                              ) : (
                                <span className="muted-xs">Active</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Inline SVG Comparison Bar Chart */}
                <div style={{ marginTop: 18 }}>
                  <div className="chart-legend">
                    <span>
                      <span className="legend-swatch" style={{ background: "#475569" }} />
                      Comparable Baseline
                    </span>
                    <span>
                      <span className="legend-swatch" style={{ background: "#2dd4bf" }} />
                      Proposed Price (Positive Savings)
                    </span>
                    <span>
                      <span className="legend-swatch" style={{ background: "#f87171" }} />
                      Proposed Price (Negative Savings)
                    </span>
                    {disclosure === "L4_CONFIDENTIAL_FOUNDER" && (
                      <span>
                        <span className="legend-swatch" style={{ background: "#dfb152" }} />
                        L4 Delivery Cost
                      </span>
                    )}
                  </div>

                  <svg
                    width="100%"
                    height={comparisonRows.length * 54 + 12}
                    role="img"
                    aria-label="Scenario baseline versus proposed selling price bar chart"
                  >
                    {comparisonRows.map((s, idx) => {
                      const y = idx * 54 + 6;
                      const baseW = (s.comparableBaselineMonthly / maxChartValue) * 62;
                      const sellW = (s.sellingPriceMonthly / maxChartValue) * 62;
                      const costW =
                        disclosure === "L4_CONFIDENTIAL_FOUNDER" &&
                        s.fullDeliveryCostMonthly !== null
                          ? (s.fullDeliveryCostMonthly / maxChartValue) * 62
                          : 0;
                      return (
                        <g key={s.scenarioName} transform={`translate(0, ${y})`}>
                          <text x="0" y="14" fill="#eef4fb" fontSize="12" fontWeight="600">
                            {s.scenarioName.slice(0, 28)}
                          </text>
                          <text x="0" y="30" fill="#8ea3be" fontSize="10.5">
                            {s.totalAllocatedGpus} GPUs · {fmtNumber(s.customerSavingsPct, 1)}% sav
                          </text>
                          <rect
                            x="34%"
                            y="2"
                            width={`${Math.max(0.5, baseW)}%`}
                            height="10"
                            rx="3"
                            fill="#475569"
                          />
                          <rect
                            x="34%"
                            y="15"
                            width={`${Math.max(0.5, sellW)}%`}
                            height="10"
                            rx="3"
                            fill={s.customerSavingsMonthly > 0 ? "#2dd4bf" : "#f87171"}
                          />
                          {costW > 0 && (
                            <rect
                              x="34%"
                              y="28"
                              width={`${Math.max(0.5, costW)}%`}
                              height="10"
                              rx="3"
                              fill="#dfb152"
                            />
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
