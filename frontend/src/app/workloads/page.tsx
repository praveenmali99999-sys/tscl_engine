"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CurrencyCode, DisclosureMode, EvidenceGrade, PrecisionFormat } from "@/lib/contracts";
import {
  ApiLLMInferenceL2Response,
  ApiLLMInferenceL4Response,
  ApiRAGWorkloadL2Response,
  ApiRAGWorkloadL4Response,
  ApiVoiceAIWorkloadL2Response,
  ApiVoiceAIWorkloadL4Response,
  INITIAL_LLM_INFERENCE_E0,
  INITIAL_RAG_WORKLOAD_E0,
  INITIAL_VOICE_AI_WORKLOAD_E0,
  LLMInferenceWorkloadForm,
  PRESET_LLM_70B_INFEASIBLE_E0,
  RAGWorkloadForm,
  RedundancyMode,
  VoiceAIWorkloadForm,
  WorkloadTabId,
  formatWorkloadSummaryCsv,
  validateLLMInferenceForm,
  validateRAGWorkloadForm,
  validateVoiceAIWorkloadForm,
} from "@/lib/workloadContracts";
import {
  EngineApiError,
  runLLMInferenceWorkloadL2,
  runLLMInferenceWorkloadL4,
  runRAGWorkloadL2,
  runRAGWorkloadL4,
  runVoiceAIWorkloadL2,
  runVoiceAIWorkloadL4,
} from "@/lib/engineClient";
import { downloadCsvFile, downloadJsonFile, fmtMoney, fmtNumber, fmtRate } from "@/lib/formatters";
import { useDecisionLab } from "@/components/DecisionLabContext";
import {
  ApiErrorBanner,
  AuditProvenanceBar,
  EvidenceBadge,
} from "@/components/GovernanceBadges";

type AnyWorkloadResult =
  | ApiVoiceAIWorkloadL4Response
  | ApiVoiceAIWorkloadL2Response
  | ApiLLMInferenceL4Response
  | ApiLLMInferenceL2Response
  | ApiRAGWorkloadL4Response
  | ApiRAGWorkloadL2Response;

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
const REDUNDANCY_OPTIONS: RedundancyMode[] = ["GPU_N_PLUS_K", "NODE_N_PLUS_1", "NONE"];

function isL4Voice(r: AnyWorkloadResult | null): r is ApiVoiceAIWorkloadL4Response {
  return Boolean(r && r.workload_domain === "VOICE_AI" && r.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER");
}
function isL2Voice(r: AnyWorkloadResult | null): r is ApiVoiceAIWorkloadL2Response {
  return Boolean(r && r.workload_domain === "VOICE_AI" && r.disclosure_tier === "L2_CUSTOMER_AUTHORIZED");
}
function isL4Llm(r: AnyWorkloadResult | null): r is ApiLLMInferenceL4Response {
  return Boolean(r && r.workload_domain === "ENTERPRISE_LLM" && r.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER");
}
function isL2Llm(r: AnyWorkloadResult | null): r is ApiLLMInferenceL2Response {
  return Boolean(r && r.workload_domain === "ENTERPRISE_LLM" && r.disclosure_tier === "L2_CUSTOMER_AUTHORIZED");
}
function isL4Rag(r: AnyWorkloadResult | null): r is ApiRAGWorkloadL4Response {
  return Boolean(
    r && r.workload_domain === "RAG_DOCUMENT_INTELLIGENCE" && r.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER"
  );
}
function isL2Rag(r: AnyWorkloadResult | null): r is ApiRAGWorkloadL2Response {
  return Boolean(
    r && r.workload_domain === "RAG_DOCUMENT_INTELLIGENCE" && r.disclosure_tier === "L2_CUSTOMER_AUTHORIZED"
  );
}

export default function WorkloadCalculatorsPage() {
  const { apiBaseUrl, bearerToken } = useDecisionLab();

  const [activeTab, setActiveTab] = useState<WorkloadTabId>("VOICE_AI");
  const [disclosure, setDisclosure] = useState<DisclosureMode>("L2_CUSTOMER_AUTHORIZED");

  const [voiceForm, setVoiceForm] = useState<VoiceAIWorkloadForm>(INITIAL_VOICE_AI_WORKLOAD_E0);
  const [llmForm, setLlmForm] = useState<LLMInferenceWorkloadForm>(INITIAL_LLM_INFERENCE_E0);
  const [ragForm, setRagForm] = useState<RAGWorkloadForm>(INITIAL_RAG_WORKLOAD_E0);

  const [result, setResult] = useState<AnyWorkloadResult | null>(null);
  const [endpointUsed, setEndpointUsed] = useState<string>("POST /api/v1/workloads/voice-ai/offer-l2");
  const [loading, setLoading] = useState<boolean>(false);
  const [apiError, setApiError] = useState<EngineApiError | null>(null);
  const initialRunRef = useRef<boolean>(false);

  const validationIssues = useMemo(() => {
    if (activeTab === "VOICE_AI") return validateVoiceAIWorkloadForm(voiceForm);
    if (activeTab === "LLM_INFERENCE") return validateLLMInferenceForm(llmForm);
    return validateRAGWorkloadForm(ragForm);
  }, [activeTab, voiceForm, llmForm, ragForm]);

  const activeCurrency: CurrencyCode =
    activeTab === "VOICE_AI"
      ? voiceForm.currency
      : activeTab === "LLM_INFERENCE"
      ? llmForm.currency
      : ragForm.currency;

  const executeLiveWorkload = useCallback(
    async (
      tab: WorkloadTabId,
      mode: DisclosureMode,
      forms?: {
        voice?: VoiceAIWorkloadForm;
        llm?: LLMInferenceWorkloadForm;
        rag?: RAGWorkloadForm;
      }
    ) => {
      const vForm = forms?.voice ?? voiceForm;
      const lForm = forms?.llm ?? llmForm;
      const rForm = forms?.rag ?? ragForm;

      const issues =
        tab === "VOICE_AI"
          ? validateVoiceAIWorkloadForm(vForm)
          : tab === "LLM_INFERENCE"
          ? validateLLMInferenceForm(lForm)
          : validateRAGWorkloadForm(rForm);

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

      const opts = { apiBaseUrl, bearerToken };
      setLoading(true);
      setApiError(null);

      try {
        if (tab === "VOICE_AI") {
          if (mode === "L4_CONFIDENTIAL_FOUNDER") {
            setEndpointUsed("POST /api/v1/workloads/voice-ai");
            setResult(await runVoiceAIWorkloadL4(vForm, opts));
          } else {
            setEndpointUsed("POST /api/v1/workloads/voice-ai/offer-l2");
            setResult(await runVoiceAIWorkloadL2(vForm, opts));
          }
        } else if (tab === "LLM_INFERENCE") {
          if (mode === "L4_CONFIDENTIAL_FOUNDER") {
            setEndpointUsed("POST /api/v1/workloads/llm-inference");
            setResult(await runLLMInferenceWorkloadL4(lForm, opts));
          } else {
            setEndpointUsed("POST /api/v1/workloads/llm-inference/offer-l2");
            setResult(await runLLMInferenceWorkloadL2(lForm, opts));
          }
        } else {
          if (mode === "L4_CONFIDENTIAL_FOUNDER") {
            setEndpointUsed("POST /api/v1/workloads/rag");
            setResult(await runRAGWorkloadL4(rForm, opts));
          } else {
            setEndpointUsed("POST /api/v1/workloads/rag/offer-l2");
            setResult(await runRAGWorkloadL2(rForm, opts));
          }
        }
      } catch (err) {
        // Strict calculation integrity: NEVER substitute JS estimates on FastAPI error
        setResult(null);
        setApiError(
          err instanceof EngineApiError
            ? err
            : new EngineApiError({
                status: null,
                endpoint: endpointUsed,
                errorType: "UnexpectedClientError",
                detail: err instanceof Error ? err.message : String(err),
              })
        );
      } finally {
        setLoading(false);
      }
    },
    [apiBaseUrl, bearerToken, voiceForm, llmForm, ragForm, endpointUsed]
  );

  useEffect(() => {
    if (!initialRunRef.current) {
      initialRunRef.current = true;
      void executeLiveWorkload("VOICE_AI", "L2_CUSTOMER_AUTHORIZED", {
        voice: INITIAL_VOICE_AI_WORKLOAD_E0,
      });
    }
  }, [executeLiveWorkload]);

  const handleSelectTab = (nextTab: WorkloadTabId) => {
    setActiveTab(nextTab);
    void executeLiveWorkload(nextTab, disclosure);
  };

  const handleSwitchDisclosure = (nextMode: DisclosureMode) => {
    setDisclosure(nextMode);
    void executeLiveWorkload(activeTab, nextMode);
  };

  const handleExportJson = () => {
    if (!result) return;
    const safeName = result.scenario_name.replace(/[^a-zA-Z0-9_-]/g, "_");
    downloadJsonFile(`${safeName}_${result.disclosure_tier}.json`, result);
  };

  const handleExportCsv = () => {
    if (!result) return;
    const safeName = result.scenario_name.replace(/[^a-zA-Z0-9_-]/g, "_");
    const offer = result.customer_offer_l2;
    const isL4 = result.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER";

    const row: Record<string, string | number | boolean | null> = {
      scenario_name: result.scenario_name,
      workload_domain: result.workload_domain,
      disclosure_tier: result.disclosure_tier,
      gpu_sku:
        "sizing" in result
          ? result.sizing.compute_sizing.sku_name
          : result.recommended_gpu_sku,
      feasible: "sizing" in result ? result.sizing.compute_sizing.feasible : result.feasible,
      total_allocated_gpus:
        "sizing" in result
          ? result.sizing.compute_sizing.total_allocated_gpus
          : result.total_allocated_gpus,
      allocated_servers:
        "sizing" in result
          ? result.sizing.compute_sizing.allocated_servers
          : result.allocated_servers,
      ...(isL4 && "pricing_l4" in result
        ? {
            full_delivery_cost_monthly: result.pricing_l4?.full_delivery_cost_monthly ?? null,
            gross_margin_monthly: result.pricing_l4?.gross_margin_monthly ?? null,
          }
        : {}),
      proposed_monthly_price: offer?.proposed_monthly_price ?? null,
      proposed_unit_price: offer?.proposed_unit_price ?? null,
      billing_unit_label: offer?.billing_unit_label ?? null,
      comparable_baseline_monthly: offer?.comparable_baseline_monthly ?? null,
      estimated_customer_savings_monthly: offer?.estimated_customer_savings_monthly ?? null,
      lowest_evidence_grade: result.audit.lowest_evidence_grade,
      input_sha256: result.audit.input_sha256,
    };

    downloadCsvFile(`${safeName}_${result.disclosure_tier}.csv`, formatWorkloadSummaryCsv([row]));
  };

  const feasible = result
    ? "sizing" in result
      ? result.sizing.compute_sizing.feasible
      : result.feasible
    : true;
  const infeasibilityReasons = result
    ? "sizing" in result
      ? result.sizing.compute_sizing.infeasibility_reasons
      : result.infeasibility_reasons
    : [];

  return (
    <main className="container">
      {/* Hero Banner */}
      <section className="hero-panel">
        <div className="hero-top">
          <div>
            <div className="hero-eyebrow">
              WORKLOAD-SPECIFIC ENGINEERING &amp; ECONOMICS · PYTHON FASTAPI V1
            </div>
            <h1 className="hero-title">AI Workload Calculators — Voice AI · LLM · RAG</h1>
            <p className="hero-sub">
              Translate real workload physics into integer GPU/server sizing and commercial unit
              economics directly through authoritative Python <code>tscl_engine.workloads</code>{" "}
              modules. Zero silent JS fallbacks; strict <code>L2</code> vs <code>L4</code>{" "}
              disclosure isolation.
            </p>
          </div>

          <div className="projection-box">
            <div className="projection-label">Disclosure Tier &amp; Live Python Execution</div>
            <div className="btn-row" role="group" aria-label="Workload disclosure tier">
              <button
                type="button"
                className={`sm ${disclosure === "L2_CUSTOMER_AUTHORIZED" ? "active" : ""}`}
                onClick={() => handleSwitchDisclosure("L2_CUSTOMER_AUTHORIZED")}
                data-testid="wl-mode-l2"
              >
                L2 Client-Safe Offer
              </button>
              <button
                type="button"
                className={`sm ${disclosure === "L4_CONFIDENTIAL_FOUNDER" ? "active" : ""}`}
                onClick={() => handleSwitchDisclosure("L4_CONFIDENTIAL_FOUNDER")}
                data-testid="wl-mode-l4"
              >
                L4 Founder View (Auth)
              </button>
              <button
                type="button"
                className="sm primary"
                onClick={() => void executeLiveWorkload(activeTab, disclosure)}
                disabled={loading}
                data-testid="wl-run-btn"
              >
                {loading ? "Calculating..." : "Run Python Engine"}
              </button>
            </div>
            <div className="projection-note">
              L4 routes enforce server-side <code>FOUNDER_L4</code> RBAC (<code>401</code>/
              <code>403</code>/<code>200</code>).
            </div>
          </div>
        </div>

        {/* Workload Selector Tabs */}
        <div
          className="btn-row"
          style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}
          role="tablist"
          aria-label="Workload type selector"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "VOICE_AI"}
            className={`sm ${activeTab === "VOICE_AI" ? "active" : ""}`}
            onClick={() => handleSelectTab("VOICE_AI")}
            data-testid="wl-tab-voice"
          >
            1. Voice AI (STT · LLM · TTS)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "LLM_INFERENCE"}
            className={`sm ${activeTab === "LLM_INFERENCE" ? "active" : ""}`}
            onClick={() => handleSelectTab("LLM_INFERENCE")}
            data-testid="wl-tab-llm"
          >
            2. LLM Inference (Tokens &amp; KV-Cache)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "RAG"}
            className={`sm ${activeTab === "RAG" ? "active" : ""}`}
            onClick={() => handleSelectTab("RAG")}
            data-testid="wl-tab-rag"
          >
            3. RAG &amp; Document Intelligence
          </button>

          {activeTab === "LLM_INFERENCE" && (
            <>
              <button
                type="button"
                className="sm"
                style={{ marginLeft: "auto" }}
                onClick={() => {
                  setLlmForm(INITIAL_LLM_INFERENCE_E0);
                  void executeLiveWorkload("LLM_INFERENCE", disclosure, {
                    llm: INITIAL_LLM_INFERENCE_E0,
                  });
                }}
                data-testid="wl-preset-llm-8b"
              >
                Reset 8B Feasible (E0)
              </button>
              <button
                type="button"
                className="sm"
                onClick={() => {
                  setLlmForm(PRESET_LLM_70B_INFEASIBLE_E0);
                  void executeLiveWorkload("LLM_INFERENCE", disclosure, {
                    llm: PRESET_LLM_70B_INFEASIBLE_E0,
                  });
                }}
                data-testid="wl-preset-llm-70b"
              >
                Load 70B on 48GB (Infeasible)
              </button>
            </>
          )}
        </div>
      </section>

      <div className="grid-main">
        {/* LEFT COLUMN: Workload-Specific Editable Inputs */}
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

          {/* -------------------- VOICE AI FORM -------------------- */}
          {activeTab === "VOICE_AI" && (
            <>
              <section className="card">
                <div className="card-header">
                  <h2>1. Voice AI Demand &amp; Duplex Audio Profile</h2>
                  <EvidenceBadge grade={voiceForm.demandEvidenceGrade} label="Demand" />
                </div>
                <div className="field-grid">
                  <div className="field full">
                    <label htmlFor="v-name">Scenario Name</label>
                    <input
                      id="v-name"
                      type="text"
                      value={voiceForm.scenarioName}
                      onChange={(e) => setVoiceForm({ ...voiceForm, scenarioName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-mins">Monthly Audio Minutes</label>
                    <input
                      id="v-mins"
                      type="number"
                      min={0}
                      step={10000}
                      value={voiceForm.monthlyAudioMinutes}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, monthlyAudioMinutes: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-hours">Operating Hours / Month</label>
                    <input
                      id="v-hours"
                      type="number"
                      min={1}
                      max={744}
                      value={voiceForm.operatingHoursPerMonth}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, operatingHoursPerMonth: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-peak">Peak-to-Average Ratio</label>
                    <input
                      id="v-peak"
                      type="number"
                      min={1}
                      step={0.1}
                      value={voiceForm.peakToAverageRatio}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, peakToAverageRatio: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-calldur">Avg Call Duration (min)</label>
                    <input
                      id="v-calldur"
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={voiceForm.averageCallDurationMinutes}
                      onChange={(e) =>
                        setVoiceForm({
                          ...voiceForm,
                          averageCallDurationMinutes: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-kbps">Duplex Audio Bitrate (kbps)</label>
                    <input
                      id="v-kbps"
                      type="number"
                      min={0}
                      step={8}
                      value={voiceForm.duplexAudioKbpsPerStream}
                      onChange={(e) =>
                        setVoiceForm({
                          ...voiceForm,
                          duplexAudioKbpsPerStream: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-ev">Demand Evidence</label>
                    <select
                      id="v-ev"
                      value={voiceForm.demandEvidenceGrade}
                      onChange={(e) =>
                        setVoiceForm({
                          ...voiceForm,
                          demandEvidenceGrade: e.target.value as EvidenceGrade,
                        })
                      }
                    >
                      {EVIDENCE_OPTIONS.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>2. STT + LLM + TTS Pipeline VRAM &amp; Turn Latency SLA</h2>
                  <EvidenceBadge grade={voiceForm.workloadEvidenceGrade} label="Pipeline" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="v-stt-vram">STT Model VRAM (GB)</label>
                    <input
                      id="v-stt-vram"
                      type="number"
                      min={0}
                      step={0.5}
                      value={voiceForm.sttVramGb}
                      onChange={(e) => setVoiceForm({ ...voiceForm, sttVramGb: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-llm-vram">LLM Model VRAM (GB)</label>
                    <input
                      id="v-llm-vram"
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={voiceForm.llmVramGb}
                      onChange={(e) => setVoiceForm({ ...voiceForm, llmVramGb: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-tts-vram">TTS Model VRAM (GB)</label>
                    <input
                      id="v-tts-vram"
                      type="number"
                      min={0}
                      step={0.5}
                      value={voiceForm.ttsVramGb}
                      onChange={(e) => setVoiceForm({ ...voiceForm, ttsVramGb: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-kv">KV + Buffer / Stream (GB)</label>
                    <input
                      id="v-kv"
                      type="number"
                      min={0}
                      step={0.05}
                      value={voiceForm.kvCacheGbPerStream}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, kvCacheGbPerStream: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-stt-ms">STT Latency (ms)</label>
                    <input
                      id="v-stt-ms"
                      type="number"
                      min={0}
                      step={10}
                      value={voiceForm.sttLatencyMs}
                      onChange={(e) => setVoiceForm({ ...voiceForm, sttLatencyMs: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-llm-ms">LLM TTFT (ms)</label>
                    <input
                      id="v-llm-ms"
                      type="number"
                      min={0}
                      step={10}
                      value={voiceForm.llmTtftMs}
                      onChange={(e) => setVoiceForm({ ...voiceForm, llmTtftMs: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-tts-ms">TTS TTFB (ms)</label>
                    <input
                      id="v-tts-ms"
                      type="number"
                      min={0}
                      step={10}
                      value={voiceForm.ttsTtfbMs}
                      onChange={(e) => setVoiceForm({ ...voiceForm, ttsTtfbMs: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-net-ms">Network Overhead (ms)</label>
                    <input
                      id="v-net-ms"
                      type="number"
                      min={0}
                      step={10}
                      value={voiceForm.networkOverheadMs}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, networkOverheadMs: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-sla-ms">Max Turn Latency SLA (ms)</label>
                    <input
                      id="v-sla-ms"
                      type="number"
                      min={100}
                      step={50}
                      value={voiceForm.maxTurnLatencySlaMs}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, maxTurnLatencySlaMs: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-streams">Streams / GPU at SLA</label>
                    <input
                      id="v-streams"
                      type="number"
                      min={1}
                      step={1}
                      value={voiceForm.streamsPerGpuAtSla}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, streamsPerGpuAtSla: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>3. GPU Hardware &amp; Commercial Parameters</h2>
                  <EvidenceBadge grade={voiceForm.rentalEvidenceGrade} label="Commercial" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="v-gpu">GPU SKU Label</label>
                    <input
                      id="v-gpu"
                      type="text"
                      value={voiceForm.gpuSkuName}
                      onChange={(e) => setVoiceForm({ ...voiceForm, gpuSkuName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-vram">GPU VRAM (GB)</label>
                    <input
                      id="v-vram"
                      type="number"
                      min={8}
                      value={voiceForm.gpuVramGb}
                      onChange={(e) => setVoiceForm({ ...voiceForm, gpuVramGb: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-prec">Precision</label>
                    <select
                      id="v-prec"
                      value={voiceForm.requiredPrecision}
                      onChange={(e) =>
                        setVoiceForm({
                          ...voiceForm,
                          requiredPrecision: e.target.value as PrecisionFormat,
                        })
                      }
                    >
                      {PRECISION_OPTIONS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="v-red">Redundancy Mode</label>
                    <select
                      id="v-red"
                      value={voiceForm.redundancyMode}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, redundancyMode: e.target.value as RedundancyMode })
                      }
                    >
                      {REDUNDANCY_OPTIONS.map((m) => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="v-rate">GPU Hourly Rate ({voiceForm.rateCurrency})</label>
                    <input
                      id="v-rate"
                      type="number"
                      min={0}
                      step={0.1}
                      value={voiceForm.gpuHourlyRate}
                      onChange={(e) => setVoiceForm({ ...voiceForm, gpuHourlyRate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-fx">FX Rate ({voiceForm.rateCurrency}→{voiceForm.currency})</label>
                    <input
                      id="v-fx"
                      type="number"
                      min={0.01}
                      step={0.5}
                      value={voiceForm.fxRateToTarget}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, fxRateToTarget: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-telecom">SIP Telecom / Mo ({voiceForm.currency})</label>
                    <input
                      id="v-telecom"
                      type="number"
                      min={0}
                      step={5000}
                      value={voiceForm.telecomMonthly}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, telecomMonthly: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="v-margin">Target Margin (0–0.99)</label>
                    <input
                      id="v-margin"
                      type="number"
                      min={0}
                      max={0.95}
                      step={0.01}
                      value={voiceForm.targetMarginFraction}
                      onChange={(e) =>
                        setVoiceForm({ ...voiceForm, targetMarginFraction: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field full">
                    <label htmlFor="v-base">Comparable External Baseline / Mo ({voiceForm.currency})</label>
                    <input
                      id="v-base"
                      type="number"
                      min={1}
                      step={25000}
                      value={voiceForm.comparableBaselineMonthly}
                      onChange={(e) =>
                        setVoiceForm({
                          ...voiceForm,
                          comparableBaselineMonthly: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              </section>
            </>
          )}

          {/* -------------------- LLM INFERENCE FORM -------------------- */}
          {activeTab === "LLM_INFERENCE" && (
            <>
              <section className="card">
                <div className="card-header">
                  <h2>1. LLM Token Demand &amp; Traffic Profile</h2>
                  <EvidenceBadge grade={llmForm.demandEvidenceGrade} label="Demand" />
                </div>
                <div className="field-grid">
                  <div className="field full">
                    <label htmlFor="l-name">Scenario Name</label>
                    <input
                      id="l-name"
                      type="text"
                      value={llmForm.scenarioName}
                      onChange={(e) => setLlmForm({ ...llmForm, scenarioName: e.target.value })}
                    />
                  </div>
                  <div className="field full">
                    <label htmlFor="l-model">Model Identifier</label>
                    <input
                      id="l-model"
                      type="text"
                      value={llmForm.modelName}
                      onChange={(e) => setLlmForm({ ...llmForm, modelName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-reqs">Monthly Requests</label>
                    <input
                      id="l-reqs"
                      type="number"
                      min={0}
                      step={100000}
                      value={llmForm.monthlyRequests}
                      onChange={(e) => setLlmForm({ ...llmForm, monthlyRequests: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-in">Avg Input Tokens / Req</label>
                    <input
                      id="l-in"
                      type="number"
                      min={1}
                      step={100}
                      value={llmForm.avgInputTokensPerRequest}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, avgInputTokensPerRequest: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-out">Avg Output Tokens / Req</label>
                    <input
                      id="l-out"
                      type="number"
                      min={1}
                      step={50}
                      value={llmForm.avgOutputTokensPerRequest}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, avgOutputTokensPerRequest: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-ctx">Max Context Length (tokens)</label>
                    <input
                      id="l-ctx"
                      type="number"
                      min={256}
                      step={1024}
                      value={llmForm.maxContextLengthTokens}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, maxContextLengthTokens: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-hours">Operating Hours / Month</label>
                    <input
                      id="l-hours"
                      type="number"
                      min={1}
                      max={744}
                      value={llmForm.operatingHoursPerMonth}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, operatingHoursPerMonth: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-peak">Peak-to-Average Ratio</label>
                    <input
                      id="l-peak"
                      type="number"
                      min={1}
                      step={0.2}
                      value={llmForm.peakToAverageRatio}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, peakToAverageRatio: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>2. Transformer Weights, KV-Cache &amp; Decode SLA</h2>
                  <EvidenceBadge grade={llmForm.workloadEvidenceGrade} label="Physics" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="l-params">Parameters (Billions)</label>
                    <input
                      id="l-params"
                      type="number"
                      min={0.5}
                      step={1}
                      value={llmForm.modelParametersBillions}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, modelParametersBillions: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-prec">Weight Precision</label>
                    <select
                      id="l-prec"
                      value={llmForm.requiredPrecision}
                      onChange={(e) =>
                        setLlmForm({
                          ...llmForm,
                          requiredPrecision: e.target.value as PrecisionFormat,
                        })
                      }
                    >
                      {PRECISION_OPTIONS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="l-layers">Hidden Layers (L)</label>
                    <input
                      id="l-layers"
                      type="number"
                      min={1}
                      value={llmForm.numHiddenLayers}
                      onChange={(e) => setLlmForm({ ...llmForm, numHiddenLayers: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-kvheads">KV Heads (GQA)</label>
                    <input
                      id="l-kvheads"
                      type="number"
                      min={1}
                      value={llmForm.numKvHeads}
                      onChange={(e) => setLlmForm({ ...llmForm, numKvHeads: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-hdim">Head Dim</label>
                    <input
                      id="l-hdim"
                      type="number"
                      min={32}
                      step={32}
                      value={llmForm.headDim}
                      onChange={(e) => setLlmForm({ ...llmForm, headDim: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-kvbytes">KV Bytes / Elem (2=FP16, 1=FP8)</label>
                    <input
                      id="l-kvbytes"
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={llmForm.kvCacheBytesPerElement}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, kvCacheBytesPerElement: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-gputps">Per-GPU Decode tok/s at SLA</label>
                    <input
                      id="l-gputps"
                      type="number"
                      min={10}
                      step={50}
                      value={llmForm.perGpuDecodeTokensPerSecAtSla}
                      onChange={(e) =>
                        setLlmForm({
                          ...llmForm,
                          perGpuDecodeTokensPerSecAtSla: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-usertps">Min User Decode tok/s</label>
                    <input
                      id="l-usertps"
                      type="number"
                      min={1}
                      step={5}
                      value={llmForm.perRequestMinDecodeTokensPerSec}
                      onChange={(e) =>
                        setLlmForm({
                          ...llmForm,
                          perRequestMinDecodeTokensPerSec: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-ttft">Estimated TTFT (ms)</label>
                    <input
                      id="l-ttft"
                      type="number"
                      min={10}
                      step={50}
                      value={llmForm.estimatedTtftMs}
                      onChange={(e) => setLlmForm({ ...llmForm, estimatedTtftMs: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-ttft-sla">Target TTFT SLA (ms)</label>
                    <input
                      id="l-ttft-sla"
                      type="number"
                      min={50}
                      step={50}
                      value={llmForm.targetTtftMs}
                      onChange={(e) => setLlmForm({ ...llmForm, targetTtftMs: Number(e.target.value) })}
                    />
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>3. GPU Hardware &amp; Commercial Parameters</h2>
                  <EvidenceBadge grade={llmForm.rentalEvidenceGrade} label="Commercial" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="l-gpu">GPU SKU Label</label>
                    <input
                      id="l-gpu"
                      type="text"
                      value={llmForm.gpuSkuName}
                      onChange={(e) => setLlmForm({ ...llmForm, gpuSkuName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-vram">GPU VRAM (GB)</label>
                    <input
                      id="l-vram"
                      type="number"
                      min={8}
                      value={llmForm.gpuVramGb}
                      onChange={(e) => setLlmForm({ ...llmForm, gpuVramGb: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-tp">Tensor Parallel</label>
                    <select
                      id="l-tp"
                      value={llmForm.allowTensorParallel ? "yes" : "no"}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, allowTensorParallel: e.target.value === "yes" })
                      }
                    >
                      <option value="no">No (Single-GPU Replica)</option>
                      <option value="yes">Yes (Multi-GPU Tensor Parallel)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="l-rate">GPU Hourly Rate ({llmForm.rateCurrency})</label>
                    <input
                      id="l-rate"
                      type="number"
                      min={0}
                      step={0.1}
                      value={llmForm.gpuHourlyRate}
                      onChange={(e) => setLlmForm({ ...llmForm, gpuHourlyRate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-margin">Target Margin</label>
                    <input
                      id="l-margin"
                      type="number"
                      min={0}
                      max={0.95}
                      step={0.01}
                      value={llmForm.targetMarginFraction}
                      onChange={(e) =>
                        setLlmForm({ ...llmForm, targetMarginFraction: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="l-base">Comparable Baseline / Mo ({llmForm.currency})</label>
                    <input
                      id="l-base"
                      type="number"
                      min={1}
                      step={50000}
                      value={llmForm.comparableBaselineMonthly}
                      onChange={(e) =>
                        setLlmForm({
                          ...llmForm,
                          comparableBaselineMonthly: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              </section>
            </>
          )}

          {/* -------------------- RAG FORM -------------------- */}
          {activeTab === "RAG" && (
            <>
              <section className="card">
                <div className="card-header">
                  <h2>1. Document Corpus, Embeddings &amp; Vector Index</h2>
                  <EvidenceBadge grade={ragForm.demandEvidenceGrade} label="Corpus" />
                </div>
                <div className="field-grid">
                  <div className="field full">
                    <label htmlFor="r-name">Scenario Name</label>
                    <input
                      id="r-name"
                      type="text"
                      value={ragForm.scenarioName}
                      onChange={(e) => setRagForm({ ...ragForm, scenarioName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-docs">Indexed Corpus Documents</label>
                    <input
                      id="r-docs"
                      type="number"
                      min={0}
                      step={10000}
                      value={ragForm.corpusDocuments}
                      onChange={(e) => setRagForm({ ...ragForm, corpusDocuments: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-chunks">Avg Chunks / Document</label>
                    <input
                      id="r-chunks"
                      type="number"
                      min={1}
                      value={ragForm.avgChunksPerDocument}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, avgChunksPerDocument: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-newdocs">Monthly New/Updated Docs</label>
                    <input
                      id="r-newdocs"
                      type="number"
                      min={0}
                      step={1000}
                      value={ragForm.monthlyNewOrUpdatedDocuments}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, monthlyNewOrUpdatedDocuments: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-dim">Embedding Dimensions</label>
                    <input
                      id="r-dim"
                      type="number"
                      min={128}
                      step={128}
                      value={ragForm.embeddingDimensions}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, embeddingDimensions: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-hnsw">HNSW Index RAM Multiplier</label>
                    <input
                      id="r-hnsw"
                      type="number"
                      min={1}
                      step={0.1}
                      value={ragForm.vectorIndexOverheadMultiplier}
                      onChange={(e) =>
                        setRagForm({
                          ...ragForm,
                          vectorIndexOverheadMultiplier: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-emb-tps">Embed Throughput (chunks/s/GPU)</label>
                    <input
                      id="r-emb-tps"
                      type="number"
                      min={1}
                      step={25}
                      value={ragForm.embeddingChunksPerSecPerGpu}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, embeddingChunksPerSecPerGpu: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>2. Retrieval, Reranking &amp; Generator Pipeline</h2>
                  <EvidenceBadge grade={ragForm.workloadEvidenceGrade} label="Pipeline" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="r-queries">Monthly RAG Queries</label>
                    <input
                      id="r-queries"
                      type="number"
                      min={0}
                      step={50000}
                      value={ragForm.monthlyRagQueries}
                      onChange={(e) => setRagForm({ ...ragForm, monthlyRagQueries: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-peak">Peak-to-Average Ratio</label>
                    <input
                      id="r-peak"
                      type="number"
                      min={1}
                      step={0.2}
                      value={ragForm.peakToAverageRatio}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, peakToAverageRatio: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-topk">Top-K Retrieved Chunks</label>
                    <input
                      id="r-topk"
                      type="number"
                      min={1}
                      value={ragForm.topKRetrievedChunks}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, topKRetrievedChunks: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-rerank">Reranked Context Chunks</label>
                    <input
                      id="r-rerank"
                      type="number"
                      min={1}
                      value={ragForm.rerankedContextChunks}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, rerankedContextChunks: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-tokchunk">Avg Tokens / Chunk</label>
                    <input
                      id="r-tokchunk"
                      type="number"
                      min={50}
                      step={50}
                      value={ragForm.avgTokensPerChunk}
                      onChange={(e) => setRagForm({ ...ragForm, avgTokensPerChunk: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-out">Avg Output Tokens / Query</label>
                    <input
                      id="r-out"
                      type="number"
                      min={25}
                      step={25}
                      value={ragForm.avgOutputTokensPerQuery}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, avgOutputTokensPerQuery: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-emb-vram">Embedding VRAM (GiB)</label>
                    <input
                      id="r-emb-vram"
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={ragForm.embeddingModelVramGb}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, embeddingModelVramGb: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-rerank-vram">Reranker VRAM (GiB)</label>
                    <input
                      id="r-rerank-vram"
                      type="number"
                      min={0}
                      step={0.5}
                      value={ragForm.rerankerModelVramGb}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, rerankerModelVramGb: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-evram">Generator LLM VRAM (GiB)</label>
                    <input
                      id="r-evram"
                      type="number"
                      min={1}
                      step={1}
                      value={ragForm.generatorModelVramGb}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, generatorModelVramGb: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-gentps">Generator Decode tok/s/GPU</label>
                    <input
                      id="r-gentps"
                      type="number"
                      min={10}
                      step={50}
                      value={ragForm.generatorDecodeTokensPerSecPerGpu}
                      onChange={(e) =>
                        setRagForm({
                          ...ragForm,
                          generatorDecodeTokensPerSecPerGpu: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-retms">Retrieval + Rerank Latency (ms)</label>
                    <input
                      id="r-retms"
                      type="number"
                      min={0}
                      step={20}
                      value={ragForm.retrievalAndRerankLatencyMs}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, retrievalAndRerankLatencyMs: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-slams">Target E2E Latency SLA (ms)</label>
                    <input
                      id="r-slams"
                      type="number"
                      min={500}
                      step={500}
                      value={ragForm.targetEndToEndLatencyMs}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, targetEndToEndLatencyMs: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2>3. GPU, Vector DB &amp; Commercial Parameters</h2>
                  <EvidenceBadge grade={ragForm.rentalEvidenceGrade} label="Commercial" />
                </div>
                <div className="field-grid">
                  <div className="field">
                    <label htmlFor="r-gpu">GPU SKU Label</label>
                    <input
                      id="r-gpu"
                      type="text"
                      value={ragForm.gpuSkuName}
                      onChange={(e) => setRagForm({ ...ragForm, gpuSkuName: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-vram">GPU VRAM (GB)</label>
                    <input
                      id="r-vram"
                      type="number"
                      min={8}
                      value={ragForm.gpuVramGb}
                      onChange={(e) => setRagForm({ ...ragForm, gpuVramGb: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-rate">GPU Hourly Rate ({ragForm.rateCurrency})</label>
                    <input
                      id="r-rate"
                      type="number"
                      min={0}
                      step={0.1}
                      value={ragForm.gpuHourlyRate}
                      onChange={(e) => setRagForm({ ...ragForm, gpuHourlyRate: Number(e.target.value) })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-vdb">Vector DB Cluster / Mo ({ragForm.currency})</label>
                    <input
                      id="r-vdb"
                      type="number"
                      min={0}
                      step={5000}
                      value={ragForm.vectorDbMonthlyCost}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, vectorDbMonthlyCost: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-margin">Target Margin</label>
                    <input
                      id="r-margin"
                      type="number"
                      min={0}
                      max={0.95}
                      step={0.01}
                      value={ragForm.targetMarginFraction}
                      onChange={(e) =>
                        setRagForm({ ...ragForm, targetMarginFraction: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="r-base">Comparable Baseline / Mo ({ragForm.currency})</label>
                    <input
                      id="r-base"
                      type="number"
                      min={1}
                      step={50000}
                      value={ragForm.comparableBaselineMonthly}
                      onChange={(e) =>
                        setRagForm({
                          ...ragForm,
                          comparableBaselineMonthly: Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        {/* RIGHT COLUMN: Live Authoritative Python Outputs */}
        <div>
          {apiError && (
            <ApiErrorBanner
              error={apiError}
              onRetry={() => void executeLiveWorkload(activeTab, disclosure)}
            />
          )}

          {result && (
            <>
              <AuditProvenanceBar
                sourceMode="API_V1_PYTHON_ENGINE"
                endpointUsed={endpointUsed}
                audit={result.audit}
                governance={result.governance}
              />

              {!feasible && (
                <section className="card" style={{ borderColor: "rgba(248, 113, 113, 0.55)" }} data-testid="wl-infeasible-banner">
                  <div className="card-header">
                    <h2>Physical Hardware Infeasibility Detected</h2>
                    <span className="badge fail">INFEASIBLE</span>
                  </div>
                  <ul className="error-list">
                    {infeasibilityReasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Workload-Specific Physics KPI Strip */}
              <section className="card" data-testid="wl-physics-card">
                <div className="card-header">
                  <h2>
                    {activeTab === "VOICE_AI"
                      ? "Voice AI Pipeline Sizing & Latency Budget"
                      : activeTab === "LLM_INFERENCE"
                      ? "LLM Token Throughput, KV-Cache & Little's Law Concurrency"
                      : "RAG Corpus Indexing, Vector DB RAM & Augmented Tokens"}
                  </h2>
                  <div className="btn-row">
                    <button type="button" className="sm" onClick={handleExportJson} data-testid="wl-export-json">
                      Export JSON
                    </button>
                    <button type="button" className="sm" onClick={handleExportCsv} data-testid="wl-export-csv">
                      Export CSV
                    </button>
                    <Link href="/audit/" className="sm">
                      Compare in Compute Audit →
                    </Link>
                  </div>
                </div>

                {/* VOICE AI RESULTS */}
                {(isL4Voice(result) || isL2Voice(result)) && (() => {
                  const peakStreams = isL4Voice(result)
                    ? result.sizing.peak_concurrent_streams
                    : result.peak_concurrent_streams;
                  const avgStreams = isL4Voice(result)
                    ? result.sizing.average_concurrent_streams
                    : result.average_concurrent_streams;
                  const calls = isL4Voice(result)
                    ? result.sizing.estimated_monthly_calls
                    : result.estimated_monthly_calls;
                  const vram = isL4Voice(result)
                    ? result.sizing.total_pipeline_vram_gb
                    : result.total_pipeline_vram_gb;
                  const latency = isL4Voice(result)
                    ? result.sizing.end_to_end_turn_latency_ms
                    : result.end_to_end_turn_latency_ms;
                  const slaMet = isL4Voice(result) ? result.sizing.latency_sla_met : result.latency_sla_met;
                  const bw = isL4Voice(result)
                    ? result.sizing.peak_audio_bandwidth_mbps
                    : result.peak_audio_bandwidth_mbps;
                  const egress = isL4Voice(result)
                    ? result.sizing.monthly_audio_egress_gb
                    : result.monthly_audio_egress_gb;
                  const gpus = isL4Voice(result)
                    ? result.sizing.compute_sizing.total_allocated_gpus
                    : result.total_allocated_gpus;
                  const servers = isL4Voice(result)
                    ? result.sizing.compute_sizing.allocated_servers
                    : result.allocated_servers;

                  return (
                    <div className="kpi-grid">
                      <div className="kpi">
                        <div className="label">Allocated GPUs / Servers</div>
                        <div className="value" data-testid="wl-kpi-gpus">
                          {gpus} GPUs · {servers} srv
                        </div>
                        <div className="sub">
                          Peak {peakStreams} streams (avg {fmtNumber(Number(avgStreams), 1)})
                        </div>
                      </div>
                      <div className="kpi">
                        <div className="label">Pipeline Static VRAM</div>
                        <div className="value">{fmtNumber(Number(vram), 1)} GB</div>
                        <div className="sub">
                          STT + LLM + TTS · {fmtNumber(Number(calls), 0)} calls/mo
                        </div>
                      </div>
                      <div className="kpi">
                        <div className="label">End-to-End Turn Latency</div>
                        <div className="value">{fmtNumber(Number(latency), 0)} ms</div>
                        <div className="sub">
                          <span className={`badge ${slaMet ? "pass" : "fail"}`}>
                            {slaMet ? "SLA MET" : "SLA BREACHED"}
                          </span>
                        </div>
                      </div>
                      <div className="kpi">
                        <div className="label">Duplex Audio Bandwidth</div>
                        <div className="value">{fmtNumber(Number(bw), 2)} Mbps</div>
                        <div className="sub">{fmtNumber(Number(egress), 1)} GB/mo egress</div>
                      </div>
                    </div>
                  );
                })()}

                {/* LLM INFERENCE RESULTS */}
                {(isL4Llm(result) || isL2Llm(result)) && (() => {
                  const mTokens = isL4Llm(result)
                    ? result.sizing.monthly_million_tokens
                    : result.monthly_million_tokens;
                  const peakConc = isL4Llm(result)
                    ? result.sizing.peak_concurrent_requests
                    : result.peak_concurrent_requests;
                  const avgConc = isL4Llm(result)
                    ? result.sizing.average_concurrent_requests
                    : result.average_concurrent_requests;
                  const vram = isL4Llm(result)
                    ? result.sizing.total_model_vram_footprint_gb
                    : result.total_model_vram_footprint_gb;
                  const kvGb = isL4Llm(result)
                    ? result.sizing.kv_cache_gb_per_request
                    : result.kv_cache_gb_per_request;
                  const ttft = isL4Llm(result)
                    ? result.sizing.estimated_ttft_ms
                    : result.estimated_ttft_ms;
                  const itl = isL4Llm(result)
                    ? result.sizing.estimated_itl_ms
                    : result.estimated_itl_ms;
                  const slaMet = isL4Llm(result) ? result.sizing.ttft_sla_met : result.ttft_sla_met;
                  const gpus = isL4Llm(result)
                    ? result.sizing.compute_sizing.total_allocated_gpus
                    : result.total_allocated_gpus;
                  const servers = isL4Llm(result)
                    ? result.sizing.compute_sizing.allocated_servers
                    : result.allocated_servers;

                  return (
                    <div className="kpi-grid">
                      <div className="kpi">
                        <div className="label">Allocated GPUs / Servers</div>
                        <div className="value" data-testid="wl-kpi-gpus">
                          {gpus} GPUs · {servers} srv
                        </div>
                        <div className="sub">
                          Peak {peakConc} concurrent (avg {fmtNumber(Number(avgConc), 1)})
                        </div>
                      </div>
                      <div className="kpi">
                        <div className="label">Monthly Token Volume</div>
                        <div className="value">{fmtNumber(Number(mTokens), 1)}M tok</div>
                        <div className="sub">{result.model_name}</div>
                      </div>
                      <div className="kpi">
                        <div className="label">Weights + KV-Cache Physics</div>
                        <div className="value">{fmtNumber(Number(vram), 2)} GiB</div>
                        <div className="sub">KV Cache: {fmtNumber(Number(kvGb), 3)} GiB / req</div>
                      </div>
                      <div className="kpi">
                        <div className="label">TTFT &amp; Decode ITL</div>
                        <div className="value">{fmtNumber(Number(ttft), 0)} ms TTFT</div>
                        <div className="sub">
                          ITL {fmtNumber(Number(itl), 1)} ms ·{" "}
                          <span className={`badge ${slaMet ? "pass" : "fail"}`}>
                            {slaMet ? "TTFT SLA MET" : "TTFT BREACHED"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* RAG RESULTS */}
                {(isL4Rag(result) || isL2Rag(result)) && (() => {
                  const chunks = isL4Rag(result)
                    ? result.sizing.total_corpus_chunks
                    : result.total_corpus_chunks;
                  const vecRam = isL4Rag(result)
                    ? result.sizing.vector_index_ram_gb
                    : result.vector_index_ram_gb;
                  const ingHrs = isL4Rag(result)
                    ? result.sizing.monthly_ingestion_gpu_hours
                    : result.monthly_ingestion_gpu_hours;
                  const tokPerQ = isL4Rag(result)
                    ? result.sizing.total_tokens_per_query
                    : result.total_tokens_per_query;
                  const e2eMs = isL4Rag(result)
                    ? result.sizing.end_to_end_query_latency_ms
                    : result.end_to_end_query_latency_ms;
                  const slaMet = isL4Rag(result) ? result.sizing.latency_sla_met : result.latency_sla_met;
                  const peakQ = isL4Rag(result)
                    ? result.sizing.peak_concurrent_queries
                    : result.peak_concurrent_queries;
                  const vram = isL4Rag(result)
                    ? result.sizing.combined_pipeline_vram_gb
                    : result.combined_pipeline_vram_gb;
                  const gpus = isL4Rag(result)
                    ? result.sizing.compute_sizing.total_allocated_gpus
                    : result.total_allocated_gpus;
                  const servers = isL4Rag(result)
                    ? result.sizing.compute_sizing.allocated_servers
                    : result.allocated_servers;

                  return (
                    <div className="kpi-grid">
                      <div className="kpi">
                        <div className="label">Allocated GPUs / Servers</div>
                        <div className="value" data-testid="wl-kpi-gpus">
                          {gpus} GPUs · {servers} srv
                        </div>
                        <div className="sub">
                          Peak {peakQ} queries · {fmtNumber(Number(vram), 1)} GiB VRAM
                        </div>
                      </div>
                      <div className="kpi">
                        <div className="label">Vector Index RAM (HNSW)</div>
                        <div className="value">{fmtNumber(Number(vecRam), 2)} GiB</div>
                        <div className="sub">
                          {fmtNumber(Number(chunks), 0)} chunks · {fmtNumber(Number(ingHrs), 2)} GPU-hrs/mo ingest
                        </div>
                      </div>
                      <div className="kpi">
                        <div className="label">Augmented Context / Query</div>
                        <div className="value">{fmtNumber(Number(tokPerQ), 0)} tok</div>
                        <div className="sub">Prompt + reranked chunks + output</div>
                      </div>
                      <div className="kpi">
                        <div className="label">End-to-End RAG Latency</div>
                        <div className="value">{fmtNumber(Number(e2eMs), 0)} ms</div>
                        <div className="sub">
                          <span className={`badge ${slaMet ? "pass" : "fail"}`}>
                            {slaMet ? "SLA MET" : "SLA BREACHED"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </section>

              {/* Commercial Economics & Disclosure Tier Panel */}
              {result.customer_offer_l2 && (
                <section className="card" data-testid="wl-commercial-card">
                  <div className="card-header">
                    <h2>
                      Commercial Unit Economics (
                      {result.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER"
                        ? "L4 Founder View"
                        : "L2 Client-Safe Offer"}
                      )
                    </h2>
                    <span
                      className={`badge ${
                        result.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER" ? "gold" : "teal"
                      }`}
                    >
                      {result.disclosure_tier}
                    </span>
                  </div>

                  <div className="kpi-grid">
                    <div className="kpi">
                      <div className="label">Proposed Monthly Price</div>
                      <div className="value" data-testid="wl-kpi-price">
                        {fmtMoney(Number(result.customer_offer_l2.proposed_monthly_price), activeCurrency)}
                      </div>
                      <div className="sub">
                        {fmtRate(Number(result.customer_offer_l2.proposed_unit_price), activeCurrency)} /{" "}
                        {result.customer_offer_l2.billing_unit_label}
                      </div>
                    </div>
                    <div className="kpi">
                      <div className="label">Estimated Client Savings</div>
                      <div className="value">
                        {fmtMoney(
                          Number(result.customer_offer_l2.estimated_customer_savings_monthly),
                          activeCurrency
                        )}
                      </div>
                      <div className="sub">
                        {fmtNumber(
                          Number(result.customer_offer_l2.estimated_customer_savings_fraction) * 100,
                          1
                        )}
                        % vs comparable baseline
                      </div>
                    </div>

                    {(isL4Voice(result) || isL4Llm(result) || isL4Rag(result)) &&
                      result.pricing_l4 && (
                        <>
                          <div className="kpi">
                            <div className="label">Internal Full Delivery Cost (L4)</div>
                            <div className="value" data-testid="wl-kpi-l4-cost">
                              {fmtMoney(
                                Number(result.pricing_l4.full_delivery_cost_monthly),
                                activeCurrency
                              )}
                            </div>
                            <div className="sub">
                              {fmtRate(Number(result.pricing_l4.unit_delivery_cost), activeCurrency)} /{" "}
                              {result.pricing_l4.billing_unit_label}
                            </div>
                          </div>
                          <div className="kpi">
                            <div className="label">Achieved Gross Margin (L4)</div>
                            <div className="value">
                              {fmtMoney(Number(result.pricing_l4.gross_margin_monthly), activeCurrency)}
                            </div>
                            <div className="sub">
                              {fmtNumber(
                                Number(result.pricing_l4.achieved_gross_margin_fraction) * 100,
                                1
                              )}
                              % margin
                            </div>
                          </div>
                        </>
                      )}
                  </div>

                  {/* Secondary Workload Unit Rates */}
                  {(isL4Llm(result) || isL2Llm(result)) && result.proposed_price_per_1k_requests && (
                    <p className="muted-xs" style={{ marginTop: 12 }}>
                      Secondary LLM Unit Prices:{" "}
                      <strong>
                        {fmtRate(Number(result.proposed_price_per_1m_output_tokens ?? 0), activeCurrency)}{" "}
                        / 1M output tokens
                      </strong>{" "}
                      ·{" "}
                      <strong>
                        {fmtRate(Number(result.proposed_price_per_1k_requests), activeCurrency)} / 1k
                        requests
                      </strong>
                    </p>
                  )}

                  {(isL4Rag(result) || isL2Rag(result)) && result.proposed_price_per_query && (
                    <p className="muted-xs" style={{ marginTop: 12 }}>
                      Secondary RAG Unit Prices:{" "}
                      <strong>
                        {fmtRate(Number(result.proposed_price_per_query), activeCurrency)} / RAG query
                      </strong>{" "}
                      ·{" "}
                      <strong>
                        {fmtRate(Number(result.proposed_price_per_1m_rag_tokens ?? 0), activeCurrency)} /
                        1M augmented RAG tokens
                      </strong>
                    </p>
                  )}

                  {/* L4 Cost Breakdown Table (Strictly Founder-Only) */}
                  {(isL4Voice(result) || isL4Llm(result) || isL4Rag(result)) &&
                    result.pricing_l4 &&
                    result.pricing_l4.cost_breakdown.length > 0 && (
                      <div style={{ marginTop: 14, overflowX: "auto" }}>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Cost Line (L4 Only)</th>
                              <th>Category</th>
                              <th>Evidence</th>
                              <th style={{ textAlign: "right" }}>Monthly Cost</th>
                            </tr>
                          </thead>
                          <tbody>
                            {result.pricing_l4.cost_breakdown.map((item) => (
                              <tr key={item.cost_id}>
                                <td>{item.description}</td>
                                <td><code>{item.category}</code></td>
                                <td><EvidenceBadge grade={item.evidence_grade} /></td>
                                <td style={{ textAlign: "right", fontFamily: "var(--font-mono)" }}>
                                  {fmtMoney(Number(item.monthly_amount), activeCurrency)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
