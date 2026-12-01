"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiAuditOptionEvaluationL2,
  ApiAuditOptionEvaluationL4,
  ApiComputeAuditL2Response,
  ApiComputeAuditL4Response,
  AuditCandidateForm,
  AuditOptionType,
  COMPUTE_AUDIT_E0_PRESETS,
  ComputeAuditForm,
  CurrencyCode,
  DisclosureMode,
  EvidenceGrade,
  PrecisionFormat,
  WorkloadDomain,
  formatComputeAuditCsv,
  validateComputeAuditForm,
} from "@/lib/contracts";
import {
  EngineApiError,
  runComputeEconomicsAuditL2,
  runComputeEconomicsAuditL4,
} from "@/lib/engineClient";
import {
  downloadCsvFile,
  downloadJsonFile,
  downloadTextFile,
  fmtMoney,
  fmtNumber,
  fmtRate,
} from "@/lib/formatters";
import { useDecisionLab } from "@/components/DecisionLabContext";
import {
  ApiErrorBanner,
  AuditProvenanceBar,
  EvidenceBadge,
} from "@/components/GovernanceBadges";

type AuditApiResponse = ApiComputeAuditL4Response | ApiComputeAuditL2Response;

const DOMAIN_OPTIONS: { value: WorkloadDomain; label: string }[] = [
  { value: "VOICE_AI", label: "Voice AI (STT / LLM / TTS)" },
  { value: "ENTERPRISE_LLM", label: "Enterprise LLM Inference" },
  { value: "RAG_DOCUMENT_INTELLIGENCE", label: "RAG & Document Intelligence" },
  { value: "COMPUTER_VISION", label: "Computer Vision" },
  { value: "CUSTOM", label: "Custom AI Workload" },
];

const PRECISION_OPTIONS: PrecisionFormat[] = [
  "FP8",
  "BF16",
  "FP16",
  "INT8",
  "INT4",
  "FP4",
  "FP32",
  "TF32",
  "FP64",
];

const EVIDENCE_OPTIONS: EvidenceGrade[] = ["E0", "E1", "E2", "E3", "E4", "E5"];

function cloneForm(form: ComputeAuditForm): ComputeAuditForm {
  return {
    ...form,
    candidateOptions: form.candidateOptions.map((o) => ({ ...o })),
  };
}

function optionTypeLabel(t: AuditOptionType): string {
  if (t === "EXTERNAL_API") return "External API";
  if (t === "THIRD_PARTY_GPU_RENTAL") return "3rd-Party GPU Rental";
  return "Colocation Pod";
}

function getOptionClientMonthly(
  opt: ApiAuditOptionEvaluationL4 | ApiAuditOptionEvaluationL2
): number | null {
  if ("proposed_client_monthly_cost" in opt) {
    return opt.proposed_client_monthly_cost !== null
      ? Number(opt.proposed_client_monthly_cost)
      : null;
  }
  return opt.client_monthly_cost !== null ? Number(opt.client_monthly_cost) : null;
}

function getOptionUnitCost(
  opt: ApiAuditOptionEvaluationL4 | ApiAuditOptionEvaluationL2
): string | null {
  if ("cost_per_delivered_unit" in opt) {
    return opt.cost_per_delivered_unit;
  }
  return opt.client_unit_cost;
}

function getOptionGpuInfo(
  opt: ApiAuditOptionEvaluationL4 | ApiAuditOptionEvaluationL2
): { sku: string | null; gpus: number | null; servers: number | null; kw: string | null } {
  if ("compute_sizing" in opt) {
    return {
      sku: opt.compute_sizing?.sku_name ?? null,
      gpus: opt.compute_sizing?.total_allocated_gpus ?? null,
      servers: opt.compute_sizing?.allocated_servers ?? null,
      kw: opt.power_economics?.total_facility_load_kw ?? null,
    };
  }
  return {
    sku: opt.recommended_gpu_sku,
    gpus: opt.total_allocated_gpus,
    servers: opt.allocated_servers,
    kw: opt.facility_load_kw,
  };
}

export default function ComputeEconomicsAuditPage() {
  const { apiBaseUrl, bearerToken } = useDecisionLab();

  const [activePresetId, setActivePresetId] = useState<string>(COMPUTE_AUDIT_E0_PRESETS[0].id);
  const [form, setForm] = useState<ComputeAuditForm>(() =>
    cloneForm(COMPUTE_AUDIT_E0_PRESETS[0].form)
  );
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number>(0);
  const [disclosure, setDisclosure] = useState<DisclosureMode>("L2_CUSTOMER_AUTHORIZED");
  const [result, setResult] = useState<AuditApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [apiError, setApiError] = useState<EngineApiError | null>(null);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const initialRunRef = useRef<boolean>(false);

  const validationIssues = useMemo(() => validateComputeAuditForm(form), [form]);

  const executeLiveAudit = useCallback(
    async (targetForm: ComputeAuditForm, targetMode: DisclosureMode) => {
      const issues = validateComputeAuditForm(targetForm);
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
        const opts = { apiBaseUrl, bearerToken };
        if (targetMode === "L4_CONFIDENTIAL_FOUNDER") {
          const res = await runComputeEconomicsAuditL4(targetForm, opts);
          setResult(res);
        } else {
          const res = await runComputeEconomicsAuditL2(targetForm, opts);
          setResult(res);
        }
        setIsDirty(false);
      } catch (err) {
        setResult(null);
        if (err instanceof EngineApiError) {
          setApiError(err);
        } else {
          setApiError(
            new EngineApiError({
              status: null,
              endpoint:
                targetMode === "L4_CONFIDENTIAL_FOUNDER"
                  ? "/api/v1/workflows/compute-economics-audit"
                  : "/api/v1/workflows/compute-economics-audit/client-report-l2",
              errorType: "UnexpectedClientError",
              detail: err instanceof Error ? err.message : String(err),
            })
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, bearerToken]
  );

  useEffect(() => {
    if (!initialRunRef.current) {
      initialRunRef.current = true;
      void executeLiveAudit(form, disclosure);
    }
  }, [disclosure, executeLiveAudit, form]);

  const updateFormField = <K extends keyof ComputeAuditForm>(
    key: K,
    value: ComputeAuditForm[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const updateCandidateOption = (idx: number, patch: Partial<AuditCandidateForm>) => {
    setForm((prev) => ({
      ...prev,
      candidateOptions: prev.candidateOptions.map((opt, i) =>
        i === idx ? { ...opt, ...patch } : opt
      ),
    }));
    setIsDirty(true);
  };

  const applyPreset = (presetId: string) => {
    const preset = COMPUTE_AUDIT_E0_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const cloned = cloneForm(preset.form);
    setActivePresetId(preset.id);
    setForm(cloned);
    setSelectedOptionIdx(0);
    setIsDirty(false);
    void executeLiveAudit(cloned, disclosure);
  };

  const switchDisclosure = (mode: DisclosureMode) => {
    setDisclosure(mode);
    void executeLiveAudit(form, mode);
  };

  const activeOption = form.candidateOptions[selectedOptionIdx] ?? form.candidateOptions[0];

  // Build SVG horizontal bar chart items (Customer Baseline + all feasible candidate options)
  const chartBars = useMemo(() => {
    if (!result) return [];
    const items: Array<{
      id: string;
      label: string;
      sublabel: string;
      value: number;
      kind: "baseline" | "winner" | "api" | "dedicated";
    }> = [
      {
        id: "baseline",
        label: "Customer Comparable Baseline",
        sublabel: result.baseline_is_confirmed_invoice ? "Confirmed Invoice" : "Estimated Baseline",
        value: Number(result.comparable_baseline_monthly),
        kind: "baseline",
      },
    ];

    for (const opt of result.evaluated_options) {
      if (!opt.feasible) continue;
      const monthly = getOptionClientMonthly(opt);
      if (monthly === null) continue;
      const isWinner = opt.option_id === result.recommended_option_id;
      items.push({
        id: opt.option_id,
        label: opt.option_label,
        sublabel: `${optionTypeLabel(opt.option_type)} · Rank #${opt.rank ?? "—"}`,
        value: monthly,
        kind: isWinner ? "winner" : opt.option_type === "EXTERNAL_API" ? "api" : "dedicated",
      });
    }
    return items;
  }, [result]);

  const maxChartValue = useMemo(() => {
    const maxVal = chartBars.reduce((acc, b) => Math.max(acc, b.value), 0);
    return maxVal > 0 ? maxVal : 1;
  }, [chartBars]);

  const recommendedEval = useMemo(() => {
    if (!result || !result.recommended_option_id) return null;
    return (
      result.evaluated_options.find((o) => o.option_id === result.recommended_option_id) ?? null
    );
  }, [result]);

  const isL4Result = result?.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER";

  return (
    <main className="container">
      {/* Hero Panel */}
      <section className="hero-panel">
        <div className="hero-top">
          <div>
            <div className="hero-eyebrow">
              TSCL-DEV-010 · ISSUE #20 · COMPUTE ECONOMICS FIRST · VENDOR-NEUTRAL AUDIT STUDIO
            </div>
            <h1 className="hero-title">AI Compute Economics Audit Studio</h1>
            <p className="hero-sub">
              Evaluate <strong>External API</strong>, <strong>3rd-Party GPU Rental</strong>, and{" "}
              <strong>Colocation Pod</strong> architectures side-by-side through the authoritative
              Python <code>tscl_engine</code>. Strict vendor neutrality: if staying on External API
              yields lower total unit cost or dedicated options are infeasible, the engine recommends
              External API.
            </p>
          </div>

          <div className="projection-box">
            <div className="projection-label">Disclosure Tier &amp; Live Python Execution</div>
            <div className="btn-row" role="group" aria-label="Audit disclosure tier">
              <button
                type="button"
                className={`sm ${disclosure === "L2_CUSTOMER_AUTHORIZED" ? "active" : ""}`}
                onClick={() => switchDisclosure("L2_CUSTOMER_AUTHORIZED")}
                data-testid="audit-mode-l2"
              >
                L2 Client-Safe Brief
              </button>
              <button
                type="button"
                className={`sm ${disclosure === "L4_CONFIDENTIAL_FOUNDER" ? "active" : ""}`}
                onClick={() => switchDisclosure("L4_CONFIDENTIAL_FOUNDER")}
                data-testid="audit-mode-l4"
              >
                L4 Founder Audit (Auth)
              </button>
              <button
                type="button"
                className="sm primary"
                onClick={() => void executeLiveAudit(form, disclosure)}
                disabled={loading}
                data-testid="audit-run-btn"
              >
                {loading ? "Running..." : "Run Live Audit"}
              </button>
            </div>
            <div className="projection-note">
              L4 calls require server-verified <code>FOUNDER_L4</code> Bearer token (WS-04).
            </div>
          </div>
        </div>

        {/* Editable Workload Presets */}
        <div
          className="btn-row"
          style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}
        >
          <span className="muted-xs" style={{ marginRight: 4 }}>
            E0 Reference Presets:
          </span>
          {COMPUTE_AUDIT_E0_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`sm ${activePresetId === preset.id ? "active" : ""}`}
              onClick={() => applyPreset(preset.id)}
              title={preset.description}
              data-testid={`audit-preset-${preset.id}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid-main">
        {/* LEFT COLUMN: Editable Audit Inputs */}
        <div>
          {validationIssues.length > 0 && (
            <div className="validation-box" role="alert">
              <strong>Input Validation ({validationIssues.length}):</strong>
              <ul>
                {validationIssues.map((issue, idx) => (
                  <li key={idx}>{issue.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Card 1: Workload & Baseline */}
          <section className="card">
            <div className="card-header">
              <h2>1. Workload Demand &amp; Baseline</h2>
              <EvidenceBadge grade={form.demandEvidenceGrade} label="Demand" />
            </div>

            <div className="field-grid">
              <div className="field">
                <label htmlFor="audit-id">Audit ID</label>
                <input
                  id="audit-id"
                  type="text"
                  value={form.auditId}
                  onChange={(e) => updateFormField("auditId", e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="audit-domain">Workload Domain</label>
                <select
                  id="audit-domain"
                  value={form.workloadDomain}
                  onChange={(e) =>
                    updateFormField("workloadDomain", e.target.value as WorkloadDomain)
                  }
                >
                  {DOMAIN_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field full">
                <label htmlFor="audit-client">Client Engagement Label</label>
                <input
                  id="audit-client"
                  type="text"
                  value={form.clientLabel}
                  onChange={(e) => updateFormField("clientLabel", e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="audit-currency">Currency</label>
                <select
                  id="audit-currency"
                  value={form.currency}
                  onChange={(e) => updateFormField("currency", e.target.value as CurrencyCode)}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="audit-billing-unit">Billing Unit</label>
                <input
                  id="audit-billing-unit"
                  type="text"
                  value={form.billingUnitLabel}
                  onChange={(e) => updateFormField("billingUnitLabel", e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="audit-monthly-units">
                  Monthly Volume <span className="unit-tag">{form.billingUnitLabel}</span>
                </label>
                <input
                  id="audit-monthly-units"
                  type="number"
                  min={0}
                  step="any"
                  value={form.monthlyBillableUnits}
                  onChange={(e) => {
                    const nextUnits = Number(e.target.value);
                    setForm((prev) => ({
                      ...prev,
                      monthlyBillableUnits: nextUnits,
                      successfulWorkloadUnitsMonthly: Math.min(
                        prev.successfulWorkloadUnitsMonthly,
                        nextUnits
                      ),
                    }));
                    setIsDirty(true);
                  }}
                />
              </div>

              <div className="field">
                <label htmlFor="audit-successful-units">
                  Successful Units/Mo <span className="unit-tag">&lt;= volume</span>
                </label>
                <input
                  id="audit-successful-units"
                  type="number"
                  min={0}
                  max={form.monthlyBillableUnits}
                  step="any"
                  value={form.successfulWorkloadUnitsMonthly}
                  onChange={(e) =>
                    updateFormField("successfulWorkloadUnitsMonthly", Number(e.target.value))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="audit-peak-streams">
                  Peak Concurrency <span className="unit-tag">streams</span>
                </label>
                <input
                  id="audit-peak-streams"
                  type="number"
                  min={0}
                  step={1}
                  value={form.peakConcurrentStreams}
                  onChange={(e) =>
                    updateFormField("peakConcurrentStreams", Math.max(0, Math.round(Number(e.target.value))))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="audit-precision">Required Precision</label>
                <select
                  id="audit-precision"
                  value={form.requiredPrecision}
                  onChange={(e) =>
                    updateFormField("requiredPrecision", e.target.value as PrecisionFormat)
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
                <label htmlFor="audit-target-availability">
                  Target Availability SLA <span className="unit-tag">0–1.0</span>
                </label>
                <input
                  id="audit-target-availability"
                  type="number"
                  min={0.5}
                  max={1}
                  step="0.001"
                  value={form.targetAvailabilityFraction}
                  onChange={(e) =>
                    updateFormField("targetAvailabilityFraction", Number(e.target.value))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="audit-max-p95-latency">
                  Max p95 Latency <span className="unit-tag">ms (optional)</span>
                </label>
                <input
                  id="audit-max-p95-latency"
                  type="number"
                  min={1}
                  step="10"
                  placeholder="Optional"
                  value={form.maxP95LatencyMs ?? ""}
                  onChange={(e) =>
                    updateFormField(
                      "maxP95LatencyMs",
                      e.target.value === "" ? null : Number(e.target.value)
                    )
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="audit-baseline-uncertainty">
                  Baseline Uncertainty <span className="unit-tag">0–1.0</span>
                </label>
                <input
                  id="audit-baseline-uncertainty"
                  type="number"
                  min={0}
                  max={1}
                  step="0.01"
                  value={form.baselineUncertaintyFraction}
                  onChange={(e) =>
                    updateFormField("baselineUncertaintyFraction", Number(e.target.value))
                  }
                />
              </div>

              <div className="field">
                <label htmlFor="audit-margin">
                  TSCL Target Margin <span className="unit-tag">0–0.99</span>
                </label>
                <input
                  id="audit-margin"
                  type="number"
                  min={0}
                  max={0.95}
                  step="0.01"
                  value={form.tsclTargetMarginFraction}
                  onChange={(e) =>
                    updateFormField("tsclTargetMarginFraction", Number(e.target.value))
                  }
                />
              </div>

              <div className="field full">
                <label htmlFor="audit-baseline-monthly">
                  Customer Comparable Baseline{" "}
                  <span className="unit-tag">{form.currency}/mo</span>
                </label>
                <input
                  id="audit-baseline-monthly"
                  type="number"
                  min={1}
                  step="any"
                  value={form.comparableBaselineMonthly}
                  onChange={(e) =>
                    updateFormField("comparableBaselineMonthly", Number(e.target.value))
                  }
                />
              </div>

              <div className="field full">
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={form.baselineConfirmedInvoice}
                    onChange={(e) =>
                      updateFormField("baselineConfirmedInvoice", e.target.checked)
                    }
                  />
                  <span>Baseline backed by confirmed customer invoice (not list estimate)</span>
                </label>
              </div>
            </div>
          </section>

          {/* Card 2: Side-by-Side Candidate Options Editor */}
          <section className="card">
            <div className="card-header">
              <h2>2. Candidate Compute Options ({form.candidateOptions.length})</h2>
              <span className="muted-xs">Edit &amp; re-run</span>
            </div>

            <div className="btn-row" style={{ marginBottom: 12 }}>
              {form.candidateOptions.map((opt, idx) => (
                <button
                  key={opt.optionId}
                  type="button"
                  className={`sm ${selectedOptionIdx === idx ? "active" : ""}`}
                  onClick={() => setSelectedOptionIdx(idx)}
                  data-testid={`audit-opt-tab-${idx}`}
                >
                  {idx + 1}. {optionTypeLabel(opt.optionType)}
                </button>
              ))}
            </div>

            {activeOption && (
              <div className="field-grid">
                <div className="field full">
                  <label htmlFor="opt-label">Option Label (Client-Safe)</label>
                  <input
                    id="opt-label"
                    type="text"
                    value={activeOption.optionLabel}
                    onChange={(e) =>
                      updateCandidateOption(selectedOptionIdx, { optionLabel: e.target.value })
                    }
                  />
                </div>

                <div className="field">
                  <label htmlFor="opt-type">Architecture Type</label>
                  <select
                    id="opt-type"
                    value={activeOption.optionType}
                    onChange={(e) =>
                      updateCandidateOption(selectedOptionIdx, {
                        optionType: e.target.value as AuditOptionType,
                      })
                    }
                  >
                    <option value="EXTERNAL_API">EXTERNAL_API</option>
                    <option value="THIRD_PARTY_GPU_RENTAL">THIRD_PARTY_GPU_RENTAL</option>
                    <option value="COLOCATION_POD">COLOCATION_POD</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="opt-evidence">Evidence Grade</label>
                  <select
                    id="opt-evidence"
                    value={activeOption.evidenceGrade}
                    onChange={(e) =>
                      updateCandidateOption(selectedOptionIdx, {
                        evidenceGrade: e.target.value as EvidenceGrade,
                      })
                    }
                  >
                    {EVIDENCE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                {activeOption.optionType === "EXTERNAL_API" ? (
                  <>
                    <div className="field">
                      <label htmlFor="opt-api-rate">
                        API Unit Rate{" "}
                        <span className="unit-tag">
                          {form.currency}/{form.billingUnitLabel}
                        </span>
                      </label>
                      <input
                        id="opt-api-rate"
                        type="number"
                        min={0}
                        step="0.01"
                        value={activeOption.apiUnitRate}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            apiUnitRate: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-api-fixed">
                        Fixed Monthly Fee <span className="unit-tag">{form.currency}/mo</span>
                      </label>
                      <input
                        id="opt-api-fixed"
                        type="number"
                        min={0}
                        step="any"
                        value={activeOption.apiFixedMonthlyFee}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            apiFixedMonthlyFee: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="field">
                      <label htmlFor="opt-sku">GPU SKU Label</label>
                      <input
                        id="opt-sku"
                        type="text"
                        value={activeOption.gpuSkuName}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, { gpuSkuName: e.target.value })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-vram">
                        GPU VRAM <span className="unit-tag">GB</span>
                      </label>
                      <input
                        id="opt-vram"
                        type="number"
                        min={1}
                        step={1}
                        value={activeOption.gpuVramGb}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            gpuVramGb: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-model-vram">
                        Model Footprint <span className="unit-tag">GB</span>
                      </label>
                      <input
                        id="opt-model-vram"
                        type="number"
                        min={0.5}
                        step="0.5"
                        value={activeOption.modelVramFootprintGb}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            modelVramFootprintGb: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-streams-sla">
                        Streams/GPU @ SLA <span className="unit-tag">streams</span>
                      </label>
                      <input
                        id="opt-streams-sla"
                        type="number"
                        min={0.5}
                        step="0.5"
                        value={activeOption.streamsPerGpuAtSla}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            streamsPerGpuAtSla: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-hourly">
                        GPU Hourly Rate{" "}
                        <span className="unit-tag">{activeOption.rateCurrency}/hr</span>
                      </label>
                      <input
                        id="opt-hourly"
                        type="number"
                        min={0}
                        step="0.05"
                        value={activeOption.gpuHourlyRate}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            gpuHourlyRate: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-discount">
                        Committed Discount <span className="unit-tag">0–0.99</span>
                      </label>
                      <input
                        id="opt-discount"
                        type="number"
                        min={0}
                        max={0.95}
                        step="0.01"
                        value={activeOption.committedDiscountFraction}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            committedDiscountFraction: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-ops">
                        Additional Ops/Telecom <span className="unit-tag">{form.currency}/mo</span>
                      </label>
                      <input
                        id="opt-ops"
                        type="number"
                        min={0}
                        step="any"
                        value={activeOption.additionalOpsMonthly}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            additionalOpsMonthly: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="opt-redundancy">
                        Extra Redundancy GPUs <span className="unit-tag">N+k</span>
                      </label>
                      <input
                        id="opt-redundancy"
                        type="number"
                        min={0}
                        step={1}
                        value={activeOption.redundancyExtraGpus}
                        onChange={(e) =>
                          updateCandidateOption(selectedOptionIdx, {
                            redundancyExtraGpus: Math.max(0, Math.round(Number(e.target.value))),
                          })
                        }
                      />
                    </div>
                    <div className="field full">
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={activeOption.allowTensorParallel}
                          onChange={(e) =>
                            updateCandidateOption(selectedOptionIdx, {
                              allowTensorParallel: e.target.checked,
                            })
                          }
                        />
                        <span>Allow Multi-GPU Tensor Parallelism</span>
                      </label>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={activeOption.rentalIncludesPower}
                          onChange={(e) =>
                            updateCandidateOption(selectedOptionIdx, {
                              rentalIncludesPower: e.target.checked,
                            })
                          }
                        />
                        <span>
                          Rental rate includes power (uncheck for metered colocation electricity)
                        </span>
                      </label>
                    </div>
                    {!activeOption.rentalIncludesPower && (
                      <>
                        <div className="field">
                          <label htmlFor="opt-pue">
                            Base PUE <span className="unit-tag">&gt;= 1.0</span>
                          </label>
                          <input
                            id="opt-pue"
                            type="number"
                            min={1}
                            step="0.01"
                            value={activeOption.powerBasePue}
                            onChange={(e) =>
                              updateCandidateOption(selectedOptionIdx, {
                                powerBasePue: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                        <div className="field">
                          <label htmlFor="opt-tariff">
                            Net Metered Tariff{" "}
                            <span className="unit-tag">{form.currency}/kWh</span>
                          </label>
                          <input
                            id="opt-tariff"
                            type="number"
                            min={0}
                            step="0.1"
                            value={activeOption.powerNetTariffPerKwh}
                            onChange={(e) =>
                              updateCandidateOption(selectedOptionIdx, {
                                powerNetTariffPerKwh: Number(e.target.value),
                              })
                            }
                          />
                        </div>
                      </>
                    )}
                  </>
                )}

                <div className="field full">
                  <label htmlFor="opt-risk">Client-Safe Risk / Residency Note</label>
                  <input
                    id="opt-risk"
                    type="text"
                    value={activeOption.riskNote}
                    onChange={(e) =>
                      updateCandidateOption(selectedOptionIdx, { riskNote: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            <div className="btn-row" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="primary"
                onClick={() => void executeLiveAudit(form, disclosure)}
                disabled={loading}
              >
                {isDirty ? "Recalculate via FastAPI*" : "Re-Run Live Audit"}
              </button>
              <span className="muted-xs">Zero client-side JS math fallback</span>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Live Authoritative FastAPI Audit Results */}
        <div>
          {apiError && (
            <>
              <ApiErrorBanner
                error={apiError}
                onRetry={() => void executeLiveAudit(form, disclosure)}
              />
              {(apiError.status === 401 || apiError.status === 403) && (
                <div className="card" style={{ borderColor: "var(--gold-border)" }}>
                  <h3>WS-04 Founder L4 Authentication Required</h3>
                  <p className="muted-xs" style={{ fontFamily: "var(--font-sans)", fontSize: 13 }}>
                    <code>POST /api/v1/workflows/compute-economics-audit</code> is protected by
                    server-side <code>FOUNDER_L4</code> RBAC. Open the{" "}
                    <strong>API &amp; Auth (WS-04)</strong> drawer in the top navigation bar to
                    supply a volatile in-memory Founder Bearer token, or switch to{" "}
                    <strong>L2 Client-Safe Brief</strong> for sanitized client reporting.
                  </p>
                </div>
              )}
            </>
          )}

          {loading && !result && (
            <div className="state-card">
              <div className="spinner" />
              <p>Executing vendor-neutral AI Compute Economics Audit in Python...</p>
            </div>
          )}

          {result && (
            <>
              {/* Provenance & 4-Gate Governance Bar */}
              <AuditProvenanceBar
                sourceMode="API_V1_PYTHON_ENGINE"
                endpointUsed={
                  isL4Result
                    ? "POST /api/v1/workflows/compute-economics-audit"
                    : "POST /api/v1/workflows/compute-economics-audit/client-report-l2"
                }
                audit={result.audit}
                governance={result.governance}
              />

              {/* Vendor-Neutral Recommendation Banner */}
              <section
                className="card"
                data-testid="audit-recommendation-banner"
                style={{
                  borderColor: result.vendor_neutral_external_api_preferred
                    ? "var(--gold-border)"
                    : "var(--teal-border)",
                  background: result.vendor_neutral_external_api_preferred
                    ? "linear-gradient(135deg, rgba(223, 177, 82, 0.12), rgba(14, 28, 49, 0.96))"
                    : "linear-gradient(135deg, rgba(45, 212, 191, 0.12), rgba(14, 28, 49, 0.96))",
                }}
              >
                <div className="card-header">
                  <h2>Vendor-Neutral Audit Recommendation</h2>
                  <div className="badge-group">
                    <span
                      className={`badge ${
                        result.vendor_neutral_external_api_preferred ? "gold" : "teal"
                      }`}
                      data-testid="vendor-neutral-verdict-badge"
                    >
                      {result.recommended_option_id === null
                        ? "NO FEASIBLE OPTION"
                        : result.vendor_neutral_external_api_preferred
                        ? "VENDOR-NEUTRAL: STAY ON EXTERNAL API"
                        : `RECOMMENDED: ${optionTypeLabel(result.recommended_option_type!)}`}
                    </span>
                    <span className={`badge ${isL4Result ? "gold" : "teal"}`}>
                      {result.disclosure_tier}
                    </span>
                  </div>
                </div>

                <h3 style={{ color: "var(--text)", fontSize: 17, marginBottom: 6 }}>
                  {result.recommended_option_label ?? "No Feasible Compute Architecture"}
                </h3>
                <p style={{ margin: "0 0 10px", fontSize: 13.5, color: "var(--text-soft)" }}>
                  {result.recommendation_rationale}
                </p>

                {result.audit.lowest_evidence_grade !== "E3" &&
                  result.audit.lowest_evidence_grade !== "E4" &&
                  result.audit.lowest_evidence_grade !== "E5" && (
                    <div
                      style={{
                        fontSize: 12,
                        color: "#fde68a",
                        background: "rgba(245, 158, 11, 0.12)",
                        border: "1px solid rgba(251, 191, 36, 0.4)",
                        borderRadius: 8,
                        padding: "8px 10px",
                      }}
                    >
                      <strong>Indicative Disclaimer ({result.audit.lowest_evidence_grade}):</strong>{" "}
                      Unverified inputs — NOT a binding quote, guaranteed savings claim, or SLA
                      commitment. Founder Approval remains <code>PENDING</code> and release is{" "}
                      <code>BLOCKED</code> until &gt;= E3 benchmarks &amp; quotes are verified.
                    </div>
                  )}
              </section>

              {/* KPI Grid */}
              <div className="kpi-grid">
                <div className="kpi teal-accent">
                  <div className="label">Recommended Client Monthly</div>
                  <div className="value" data-testid="kpi-recommended-monthly">
                    {result.recommended_alternative_total_cost !== null
                      ? fmtMoney(result.recommended_alternative_total_cost, result.currency)
                      : "—"}
                  </div>
                  <div className="sub">
                    Delivered Unit:{" "}
                    {recommendedEval
                      ? `${fmtRate(getOptionUnitCost(recommendedEval), result.currency)} / ${
                          result.billing_unit_label
                        }`
                      : "N/A"}
                  </div>
                </div>

                <div className="kpi teal-accent">
                  <div className="label">Cost / Successful Unit</div>
                  <div className="value" data-testid="kpi-cost-per-successful-unit">
                    {result.recommended_cost_per_successful_unit !== null
                      ? fmtRate(result.recommended_cost_per_successful_unit, result.currency)
                      : "—"}
                  </div>
                  <div className="sub">
                    Baseline:{" "}
                    {fmtRate(result.baseline_cost_per_successful_unit, result.currency)} /{" "}
                    {result.billing_unit_label}
                  </div>
                </div>

                <div className="kpi">
                  <div className="label">Baseline Total Cost</div>
                  <div className="value">
                    {fmtMoney(result.baseline_total_cost, result.currency)}
                  </div>
                  <div className="sub">
                    {fmtNumber(result.successful_workload_units_monthly, 0)} /{" "}
                    {fmtNumber(result.monthly_billable_units, 0)} successful ·{" "}
                    {result.baseline_is_confirmed_invoice ? "Confirmed" : "Unconfirmed"}
                  </div>
                </div>

                <div className="kpi l4-accent">
                  <div className="label">
                    {result.recommended_savings_or_additional_expenditure !== null &&
                    Number(result.recommended_savings_or_additional_expenditure) < 0
                      ? "Additional Expenditure"
                      : "Indicative Monthly Savings"}
                  </div>
                  <div
                    className={`value ${
                      result.recommended_savings_or_additional_expenditure !== null &&
                      Number(result.recommended_savings_or_additional_expenditure) < 0
                        ? "bad-text"
                        : ""
                    }`}
                    data-testid="kpi-savings-or-expenditure"
                  >
                    {result.recommended_savings_or_additional_expenditure !== null
                      ? `${
                          Number(result.recommended_savings_or_additional_expenditure) > 0
                            ? "+"
                            : Number(result.recommended_savings_or_additional_expenditure) < 0
                            ? "-"
                            : ""
                        }${fmtMoney(
                          Math.abs(Number(result.recommended_savings_or_additional_expenditure)),
                          result.currency
                        )}`
                      : "—"}
                  </div>
                  <div className="sub">
                    {result.recommended_savings_percentage !== null
                      ? `${
                          Number(result.recommended_savings_percentage) > 0 ? "+" : ""
                        }${result.recommended_savings_percentage}% vs baseline (${
                          result.feasible_option_count
                        }/${result.evaluated_options.length} feasible)`
                      : `No feasible winner (0/${result.evaluated_options.length} feasible)`}
                  </div>
                </div>
              </div>

              {/* SVG Horizontal Bar Chart */}
              <section className="card" data-testid="audit-cost-chart">
                <div className="card-header">
                  <h2>Monthly Client Cost Comparison ({result.currency}/mo)</h2>
                  <div className="chart-legend" style={{ marginBottom: 0 }}>
                    <span>
                      <span className="legend-swatch" style={{ background: "#64748b" }} />
                      Baseline
                    </span>
                    <span>
                      <span className="legend-swatch" style={{ background: "#dfb152" }} />
                      Recommended Winner
                    </span>
                    <span>
                      <span className="legend-swatch" style={{ background: "#2dd4bf" }} />
                      Other Feasible Option
                    </span>
                  </div>
                </div>

                {chartBars.length > 0 ? (
                  <svg
                    viewBox={`0 0 760 ${Math.max(120, chartBars.length * 54 + 24)}`}
                    width="100%"
                    role="img"
                    aria-label="Horizontal bar chart comparing monthly costs across baseline and feasible compute options"
                    style={{ display: "block" }}
                  >
                    {chartBars.map((bar, idx) => {
                      const y = 14 + idx * 54;
                      const barMaxW = 370;
                      const barW = Math.max(4, Math.round((bar.value / maxChartValue) * barMaxW));
                      const fill =
                        bar.kind === "baseline"
                          ? "#64748b"
                          : bar.kind === "winner"
                          ? "#dfb152"
                          : "#2dd4bf";
                      return (
                        <g key={bar.id} transform={`translate(0, ${y})`}>
                          <text
                            x="0"
                            y="15"
                            fill="#eef4fb"
                            fontSize="12.5"
                            fontWeight={bar.kind === "winner" ? "700" : "500"}
                          >
                            {bar.label.length > 34 ? `${bar.label.slice(0, 32)}…` : bar.label}
                          </text>
                          <text x="0" y="31" fill="#8ea3be" fontSize="10.5">
                            {bar.sublabel}
                          </text>
                          <rect
                            x="245"
                            y="6"
                            width={barMaxW}
                            height="22"
                            rx="5"
                            fill="#071120"
                            stroke="#203756"
                          />
                          <rect x="245" y="6" width={barW} height="22" rx="5" fill={fill} />
                          <text
                            x={245 + barMaxW + 12}
                            y="21"
                            fill={bar.kind === "winner" ? "#fde68a" : "#eef4fb"}
                            fontSize="12"
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                            fontWeight="700"
                          >
                            {fmtMoney(bar.value, result.currency)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                ) : (
                  <p className="muted-xs">No feasible options to plot.</p>
                )}
              </section>

              {/* Side-by-Side Comparison Table */}
              <section className="card">
                <div className="card-header">
                  <h2>Side-by-Side Compute Alternatives</h2>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="sm gold-btn"
                      data-testid="audit-export-md"
                      onClick={() =>
                        downloadTextFile(
                          `${result.audit_id}_client_brief_l2.md`,
                          result.markdown_brief_l2,
                          "text/markdown;charset=utf-8"
                        )
                      }
                    >
                      Export Client-Safe Brief (.md)
                    </button>
                    <button
                      type="button"
                      className="sm"
                      data-testid="audit-export-json"
                      onClick={() => downloadJsonFile(`${result.audit_id}_audit.json`, result)}
                    >
                      Export Audit JSON
                    </button>
                    <button
                      type="button"
                      className="sm"
                      data-testid="audit-export-csv"
                      onClick={() =>
                        downloadCsvFile(
                          `${result.audit_id}_comparison.csv`,
                          formatComputeAuditCsv(result)
                        )
                      }
                    >
                      Export Comparison CSV
                    </button>
                  </div>
                </div>

                <div className="table-wrap">
                  <table data-testid="audit-comparison-table">
                    <thead>
                      <tr>
                        <th>Option</th>
                        <th>Rank</th>
                        <th>Type</th>
                        <th>Feasible</th>
                        <th>GPUs / Servers</th>
                        <th>Facility kW</th>
                        {isL4Result && <th>L4 Delivery Cost</th>}
                        <th>Client Monthly</th>
                        <th>Cost / Succ. Unit</th>
                        <th>Savings vs Baseline</th>
                        <th>Uncertainty</th>
                        <th>Evidence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.evaluated_options.map((opt) => {
                        const hw = getOptionGpuInfo(opt);
                        const clientMonthly = getOptionClientMonthly(opt);
                        const isWinner = opt.option_id === result.recommended_option_id;
                        const l4Delivery =
                          "internal_delivery_cost_monthly" in opt
                            ? opt.internal_delivery_cost_monthly
                            : null;
                        return (
                          <tr
                            key={opt.option_id}
                            style={
                              isWinner ? { background: "rgba(223, 177, 82, 0.08)" } : undefined
                            }
                          >
                            <td>
                              <strong>{opt.option_label}</strong>
                              {isWinner && (
                                <span
                                  className="badge gold"
                                  style={{ marginLeft: 6, fontSize: 10 }}
                                >
                                  WINNER
                                </span>
                              )}
                            </td>
                            <td>{opt.rank !== null ? `#${opt.rank}` : "—"}</td>
                            <td>{optionTypeLabel(opt.option_type)}</td>
                            <td>
                              <span className={`badge ${opt.feasible ? "pass" : "fail"}`}>
                                {opt.feasible ? "PASS" : "INFEASIBLE"}
                              </span>
                            </td>
                            <td>
                              {hw.gpus !== null && hw.servers !== null
                                ? `${hw.gpus} GPU / ${hw.servers} srv`
                                : "Managed API"}
                            </td>
                            <td>{hw.kw !== null ? `${fmtNumber(hw.kw, 2)} kW` : "Incl. / N/A"}</td>
                            {isL4Result && (
                              <td className="gold-text">
                                {l4Delivery !== null ? fmtMoney(l4Delivery, result.currency) : "—"}
                              </td>
                            )}
                            <td>
                              <strong>
                                {clientMonthly !== null
                                  ? fmtMoney(clientMonthly, result.currency)
                                  : "—"}
                              </strong>
                            </td>
                            <td>
                              {opt.cost_per_successful_unit !== null
                                ? fmtRate(opt.cost_per_successful_unit, result.currency)
                                : "—"}
                            </td>
                            <td
                              className={
                                opt.estimated_savings_vs_baseline_monthly !== null &&
                                Number(opt.estimated_savings_vs_baseline_monthly) > 0
                                  ? "good-text"
                                  : "bad-text"
                              }
                            >
                              {opt.estimated_savings_vs_baseline_monthly !== null
                                ? `${fmtMoney(
                                    opt.estimated_savings_vs_baseline_monthly,
                                    result.currency
                                  )} (${fmtNumber(
                                    Number(opt.estimated_savings_vs_baseline_fraction ?? 0) * 100,
                                    1
                                  )}%)`
                                : "—"}
                            </td>
                            <td>±{fmtNumber(Number(opt.uncertainty_fraction) * 100, 0)}%</td>
                            <td>
                              <EvidenceBadge grade={opt.lowest_evidence_grade} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Feasibility & Risk Breakdown */}
                <div className="sub-section">
                  <h3>Engineering Feasibility &amp; Risk Flags</h3>
                  <div className="field-grid">
                    {result.evaluated_options.map((opt) => (
                      <div
                        key={`risk-${opt.option_id}`}
                        style={{
                          background: "#071120",
                          border: `1px solid ${
                            opt.feasible ? "var(--border)" : "rgba(248, 113, 113, 0.5)"
                          }`,
                          borderRadius: 8,
                          padding: "10px 12px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 6,
                          }}
                        >
                          <strong style={{ fontSize: 12.5 }}>{opt.option_label}</strong>
                          <span className={`badge ${opt.feasible ? "pass" : "fail"}`}>
                            {opt.feasible ? "FEASIBLE" : "INFEASIBLE"}
                          </span>
                        </div>
                        <ul
                          style={{
                            margin: 0,
                            paddingLeft: 16,
                            fontSize: 12,
                            color: "var(--text-soft)",
                          }}
                        >
                          {opt.infeasibility_reasons.map((r, i) => (
                            <li key={`inf-${i}`} className="bad-text">
                              <strong>Infeasible:</strong> {r}
                            </li>
                          ))}
                          {opt.risk_flags.map((f, i) => (
                            <li key={`rf-${i}`}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              {/* Cost Sensitivity Table */}
              <section className="card" data-testid="audit-cost-sensitivity-section">
                <div className="card-header">
                  <h2>Cost Sensitivity Analysis (Recommended Option)</h2>
                  <span className="badge neutral">Exact Decimal Shock Sweep</span>
                </div>
                {result.cost_sensitivity.length > 0 ? (
                  <div className="table-wrap">
                    <table data-testid="audit-cost-sensitivity-table">
                      <thead>
                        <tr>
                          <th>Shock Scenario</th>
                          <th>Multiplier</th>
                          <th>Alternative Monthly Cost</th>
                          <th>Cost / Successful Unit</th>
                          <th>Savings / Add&apos;l Expenditure</th>
                          <th>Savings %</th>
                          <th>vs Baseline</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.cost_sensitivity.map((pt) => (
                          <tr
                            key={pt.cost_multiplier}
                            style={
                              pt.cost_multiplier === "1.00"
                                ? { background: "rgba(45, 212, 191, 0.08)" }
                                : undefined
                            }
                          >
                            <td>
                              <strong>{pt.shock_label}</strong>
                            </td>
                            <td>{pt.cost_multiplier}x</td>
                            <td>{fmtMoney(pt.alternative_total_cost, result.currency)}</td>
                            <td>{fmtRate(pt.cost_per_successful_unit, result.currency)}</td>
                            <td className={pt.favorable_vs_baseline ? "good-text" : "bad-text"}>
                              {Number(pt.savings_or_additional_expenditure) > 0
                                ? `+${fmtMoney(pt.savings_or_additional_expenditure, result.currency)}`
                                : fmtMoney(pt.savings_or_additional_expenditure, result.currency)}
                            </td>
                            <td className={pt.favorable_vs_baseline ? "good-text" : "bad-text"}>
                              {Number(pt.savings_percentage) > 0
                                ? `+${pt.savings_percentage}%`
                                : `${pt.savings_percentage}%`}
                            </td>
                            <td>
                              <span className={`badge ${pt.favorable_vs_baseline ? "pass" : "fail"}`}>
                                {pt.favorable_vs_baseline ? "FAVORABLE" : "ABOVE BASELINE"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="muted-xs">
                    Cost sensitivity analysis unavailable (no feasible recommended option).
                  </p>
                )}
              </section>

              {/* Evidence Register Table */}
              <section className="card" data-testid="audit-evidence-register-section">
                <div className="card-header">
                  <h2>Evidence &amp; Uncertainty Register ({result.evidence_register.length})</h2>
                  <span className="badge neutral">E0–E5 Traceability</span>
                </div>
                <div className="table-wrap">
                  <table data-testid="audit-evidence-register-table">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Category</th>
                        <th>Grade</th>
                        <th>Verified (&gt;= E3)</th>
                        <th>Uncertainty</th>
                        <th>Source ID</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.evidence_register.map((entry) => (
                        <tr key={entry.item_id}>
                          <td>
                            <strong>{entry.label}</strong>
                          </td>
                          <td>
                            <code>{entry.category}</code>
                          </td>
                          <td>
                            <EvidenceBadge grade={entry.evidence_grade} />
                          </td>
                          <td>
                            <span className={`badge ${entry.verified ? "pass" : "warn"}`}>
                              {entry.verified ? "VERIFIED" : "UNVERIFIED"}
                            </span>
                          </td>
                          <td>±{fmtNumber(Number(entry.uncertainty_fraction) * 100, 0)}%</td>
                          <td>{entry.source_id ? <code>{entry.source_id}</code> : "—"}</td>
                          <td className="muted-xs" style={{ fontFamily: "var(--font-sans)" }}>
                            {entry.notes}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Recommendation Limitations Callout */}
              <section
                className="card"
                data-testid="audit-limitations-callout"
                style={{
                  borderColor: "var(--gold-border)",
                  background: "rgba(245, 158, 11, 0.06)",
                }}
              >
                <div className="card-header">
                  <h2>Recommendation Limitations &amp; Governance Caveats</h2>
                  <span className="badge gold">DEC-025 / Non-Binding</span>
                </div>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: 18,
                    fontSize: 13,
                    color: "var(--text-soft)",
                    lineHeight: 1.55,
                  }}
                >
                  {result.recommendation_limitations.map((lim, idx) => (
                    <li key={idx} style={{ marginBottom: 4 }}>
                      {lim}
                    </li>
                  ))}
                </ul>
              </section>

              {/* Live Client-Safe L2 Markdown Brief Preview */}
              <section className="card">
                <details>
                  <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--teal)" }}>
                    Preview Generated Client-Safe L2 Markdown Brief (markdown_brief_l2)
                  </summary>
                  <pre
                    data-testid="audit-markdown-preview"
                    style={{
                      marginTop: 12,
                      background: "#071120",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      padding: 12,
                      overflowX: "auto",
                      fontSize: 12,
                      color: "var(--text-soft)",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {result.markdown_brief_l2}
                  </pre>
                </details>
              </section>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
