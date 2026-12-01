/**
 * Authoritative FastAPI v1 HTTP client for TharScale tscl_engine.
 *
 * CRITICAL CALCULATION INTEGRITY RULE (WS-03):
 * - ZERO silent fallback from failed FastAPI calls to local JavaScript math.
 * - Every API error or network outage throws EngineApiError so the UI renders
 *   an explicit error state instead of substituting unverified numbers.
 * - Optional browser-only demo math is exposed ONLY as an explicit opt-in helper
 *   (`computeUnverifiedLocalDemo`) tagged `UNVERIFIED_E0_LOCAL_JS_DEMO`.
 * - Optional Bearer token is passed strictly in memory (never persisted or hardcoded)
 *   and is ONLY attached when non-empty (preserving compatibility with pre-WS-04 CORS).
 */

import {
  ApiComputeAuditL2Response,
  ApiComputeAuditL4Response,
  ApiHealthResponse,
  ApiPowerCalculationResult,
  ApiPricingInputPayload,
  ApiScenarioComparisonResult,
  ApiSensitivityMatrixResult,
  ApiVoiceAIPilotL2Response,
  ApiVoiceAIPilotL4Response,
  ComputeAuditForm,
  ComputedScenarioSummary,
  PowerScenarioForm,
  VoiceAIScenarioForm,
  buildComputeAuditPayload,
  buildPowerCalculationPayload,
  buildSensitivityRequestPayload,
  buildVoiceAIPilotPayload,
} from "./contracts";
import {
  ApiLLMInferenceL2Response,
  ApiLLMInferenceL4Response,
  ApiRAGWorkloadL2Response,
  ApiRAGWorkloadL4Response,
  ApiVoiceAIWorkloadL2Response,
  ApiVoiceAIWorkloadL4Response,
  LLMInferenceWorkloadForm,
  RAGWorkloadForm,
  VoiceAIWorkloadForm,
  buildLLMInferencePayload,
  buildRAGWorkloadPayload,
  buildVoiceAIWorkloadPayload,
} from "./workloadContracts";

export const DEFAULT_API_BASE_URL =
  process.env.NEXT_PUBLIC_TSCL_API_URL || "http://localhost:8000";

export interface FastApiValidationDetail {
  loc?: Array<string | number>;
  msg?: string;
  type?: string;
}

export class EngineApiError extends Error {
  readonly status: number | null;
  readonly endpoint: string;
  readonly errorType: string;
  readonly detail: string;
  readonly validationErrors: FastApiValidationDetail[];
  readonly isNetworkError: boolean;

  constructor(params: {
    status: number | null;
    endpoint: string;
    errorType: string;
    detail: string;
    validationErrors?: FastApiValidationDetail[];
    isNetworkError?: boolean;
  }) {
    super(`[${params.errorType}] ${params.endpoint}: ${params.detail}`);
    this.name = "EngineApiError";
    this.status = params.status;
    this.endpoint = params.endpoint;
    this.errorType = params.errorType;
    this.detail = params.detail;
    this.validationErrors = params.validationErrors ?? [];
    this.isNetworkError = Boolean(params.isNetworkError);
  }
}

export interface ApiClientOptions {
  apiBaseUrl?: string;
  bearerToken?: string;
  fetchImpl?: typeof fetch;
}

function normalizeBaseUrl(apiBaseUrl?: string): string {
  const raw = (apiBaseUrl || DEFAULT_API_BASE_URL).trim();
  return raw.replace(/\/+$/, "");
}

function buildHeaders(bearerToken?: string, includeJsonContentType = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }
  const trimmed = bearerToken?.trim();
  if (trimmed) {
    headers["Authorization"] = `Bearer ${trimmed}`;
  }
  return headers;
}

async function requestJson<T>(
  method: "GET" | "POST",
  path: string,
  body: unknown | undefined,
  options: ApiClientOptions = {}
): Promise<T> {
  const baseUrl = normalizeBaseUrl(options.apiBaseUrl);
  const url = `${baseUrl}${path}`;
  const fetchFn = options.fetchImpl ?? fetch;

  let resp: Response;
  try {
    resp = await fetchFn(url, {
      method,
      headers: buildHeaders(options.bearerToken, method === "POST"),
      body: method === "POST" ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Network request failed";
    throw new EngineApiError({
      status: null,
      endpoint: path,
      errorType: "NetworkConnectionError",
      detail: `Could not reach FastAPI backend at ${baseUrl}${path} (${reason}). Authoritative Python calculations are unavailable; no local JS substitution was performed.`,
      isNetworkError: true,
    });
  }

  if (!resp.ok) {
    let errorType = `HTTP_${resp.status}`;
    let detail = `FastAPI returned HTTP ${resp.status} ${resp.statusText || ""}`.trim();
    let validationErrors: FastApiValidationDetail[] = [];

    try {
      const errBody = await resp.json();
      if (errBody && typeof errBody === "object") {
        if (typeof errBody.error_type === "string") {
          errorType = errBody.error_type;
        }
        if (typeof errBody.detail === "string") {
          detail = errBody.detail;
        } else if (Array.isArray(errBody.detail)) {
          errorType = "SchemaValidationError";
          validationErrors = errBody.detail;
          detail = errBody.detail
            .map((item: FastApiValidationDetail) => {
              const loc = Array.isArray(item.loc) ? item.loc.join(".") : "body";
              return `${loc}: ${item.msg ?? "invalid value"}`;
            })
            .join("; ");
        }
      }
    } catch {
      // Non-JSON error response; keep status text detail.
    }

    throw new EngineApiError({
      status: resp.status,
      endpoint: path,
      errorType,
      detail,
      validationErrors,
      isNetworkError: false,
    });
  }

  return (await resp.json()) as T;
}

export async function checkApiHealth(options: ApiClientOptions = {}): Promise<ApiHealthResponse> {
  return requestJson<ApiHealthResponse>("GET", "/health", undefined, options);
}

export function normalizeVoiceAIL4Response(
  form: VoiceAIScenarioForm,
  data: ApiVoiceAIPilotL4Response
): ComputedScenarioSummary {
  const pricing = data.pricing_l4;
  return {
    scenarioName: data.scenario_name,
    sourceMode: "API_V1_PYTHON_ENGINE",
    endpointUsed: "POST /api/v1/workflows/voice-ai-pilot",
    disclosureTier: "L4_CONFIDENTIAL_FOUNDER",
    feasible: Boolean(data.compute_sizing?.feasible),
    infeasibilityReasons: data.compute_sizing?.infeasibility_reasons ?? [],
    currency: form.currency,
    monthlyAudioMinutes: form.monthlyAudioMinutes,
    avgStreams: Number(data.average_concurrent_streams),
    peakStreams: Number(data.peak_concurrent_streams),
    recommendedGpuSku: data.compute_sizing?.sku_name ?? form.gpuSkuName,
    allocatedActiveGpus: Number(data.compute_sizing?.allocated_active_gpus ?? 0),
    totalAllocatedGpus: Number(data.compute_sizing?.total_allocated_gpus ?? 0),
    allocatedServers: Number(data.compute_sizing?.allocated_servers ?? 0),
    effectiveStreamsPerGpu: Number(data.compute_sizing?.effective_streams_per_gpu ?? 0),
    usableVramPerGpuGb: Number(data.compute_sizing?.usable_vram_per_gpu_gb ?? 0),
    rentalCostMonthly:
      data.rental_economics !== null ? Number(data.rental_economics.total_monthly_rental_cost) : null,
    fullDeliveryCostMonthly:
      pricing !== null ? Number(pricing.full_delivery_cost_monthly) : null,
    unitDeliveryCost: pricing !== null ? Number(pricing.unit_delivery_cost) : null,
    sellingPriceMonthly: pricing !== null ? Number(pricing.selling_price_monthly) : 0,
    sellingUnitPrice: pricing !== null ? Number(pricing.selling_unit_price) : 0,
    grossMarginMonthly: pricing !== null ? Number(pricing.gross_margin_monthly) : null,
    achievedMarginPct:
      pricing !== null ? Number(pricing.achieved_gross_margin_fraction) * 100 : null,
    comparableBaselineMonthly:
      pricing !== null
        ? Number(pricing.comparable_baseline_monthly)
        : form.comparableBaselineMonthly,
    customerSavingsMonthly: pricing !== null ? Number(pricing.customer_savings_monthly) : 0,
    customerSavingsPct:
      pricing !== null ? Number(pricing.customer_savings_fraction) * 100 : 0,
    baselineIsConfirmedInvoice: form.baselineConfirmedInvoice,
    costBreakdown: pricing?.cost_breakdown ?? [],
    powerEconomics: data.power_economics ?? null,
    productionCommitmentAuthorized: Boolean(data.production_commitment_authorized),
    capexCommitmentAuthorized: Boolean(data.capex_commitment_authorized),
    governance: data.governance,
    audit: data.audit,
  };
}

export function normalizeVoiceAIL2Response(
  form: VoiceAIScenarioForm,
  data: ApiVoiceAIPilotL2Response
): ComputedScenarioSummary {
  const offer = data.customer_offer_l2;
  return {
    scenarioName: data.scenario_name,
    sourceMode: "API_V1_PYTHON_ENGINE",
    endpointUsed: "POST /api/v1/workflows/voice-ai-pilot/offer-l2",
    disclosureTier: "L2_CUSTOMER_AUTHORIZED",
    feasible: Boolean(data.feasible),
    infeasibilityReasons: data.infeasibility_reasons ?? [],
    currency: form.currency,
    monthlyAudioMinutes: form.monthlyAudioMinutes,
    avgStreams: Number(data.average_concurrent_streams),
    peakStreams: Number(data.peak_concurrent_streams),
    recommendedGpuSku: data.recommended_gpu_sku,
    allocatedActiveGpus: 0,
    totalAllocatedGpus: Number(data.total_allocated_gpus),
    allocatedServers: Number(data.allocated_servers),
    effectiveStreamsPerGpu: null,
    usableVramPerGpuGb: null,
    rentalCostMonthly: null,
    fullDeliveryCostMonthly: null,
    unitDeliveryCost: null,
    sellingPriceMonthly: offer !== null ? Number(offer.proposed_monthly_price) : 0,
    sellingUnitPrice: offer !== null ? Number(offer.proposed_unit_price) : 0,
    grossMarginMonthly: null,
    achievedMarginPct: null,
    comparableBaselineMonthly:
      offer !== null
        ? Number(offer.comparable_baseline_monthly)
        : form.comparableBaselineMonthly,
    customerSavingsMonthly:
      offer !== null ? Number(offer.estimated_customer_savings_monthly) : 0,
    customerSavingsPct:
      offer !== null ? Number(offer.estimated_customer_savings_fraction) * 100 : 0,
    baselineIsConfirmedInvoice: Boolean(offer?.baseline_is_confirmed_invoice),
    costBreakdown: [],
    powerEconomics: null,
    productionCommitmentAuthorized: false,
    capexCommitmentAuthorized: false,
    governance: data.governance,
    audit: data.audit,
  };
}

export async function runVoiceAIPilotL4(
  form: VoiceAIScenarioForm,
  options: ApiClientOptions = {}
): Promise<{ raw: ApiVoiceAIPilotL4Response; summary: ComputedScenarioSummary }> {
  const payload = buildVoiceAIPilotPayload(form);
  const raw = await requestJson<ApiVoiceAIPilotL4Response>(
    "POST",
    "/api/v1/workflows/voice-ai-pilot",
    payload,
    options
  );
  return { raw, summary: normalizeVoiceAIL4Response(form, raw) };
}

export async function runVoiceAIPilotL2(
  form: VoiceAIScenarioForm,
  options: ApiClientOptions = {}
): Promise<{ raw: ApiVoiceAIPilotL2Response; summary: ComputedScenarioSummary }> {
  const payload = buildVoiceAIPilotPayload(form);
  const raw = await requestJson<ApiVoiceAIPilotL2Response>(
    "POST",
    "/api/v1/workflows/voice-ai-pilot/offer-l2",
    payload,
    options
  );
  return { raw, summary: normalizeVoiceAIL2Response(form, raw) };
}

export async function calculatePowerAndElectricity(
  form: PowerScenarioForm,
  options: ApiClientOptions = {}
): Promise<ApiPowerCalculationResult> {
  const payload = buildPowerCalculationPayload(form);
  return requestJson<ApiPowerCalculationResult>(
    "POST",
    "/api/v1/power/calculate",
    payload,
    options
  );
}

export async function compareCommercialScenarios(
  pricingInputs: ApiPricingInputPayload[],
  options: ApiClientOptions = {}
): Promise<ApiScenarioComparisonResult> {
  return requestJson<ApiScenarioComparisonResult>(
    "POST",
    "/api/v1/commercial/scenarios/compare",
    pricingInputs,
    options
  );
}

export async function runSensitivityMatrix(
  baseInput: ApiPricingInputPayload,
  costMultipliers: number[],
  marginTargets: number[],
  options: ApiClientOptions = {}
): Promise<ApiSensitivityMatrixResult> {
  const payload = buildSensitivityRequestPayload(baseInput, costMultipliers, marginTargets);
  return requestJson<ApiSensitivityMatrixResult>(
    "POST",
    "/api/v1/commercial/scenarios/sensitivity",
    payload,
    options
  );
}

export async function runComputeEconomicsAuditL4(
  form: ComputeAuditForm,
  options: ApiClientOptions = {}
): Promise<ApiComputeAuditL4Response> {
  const payload = buildComputeAuditPayload(form);
  return requestJson<ApiComputeAuditL4Response>(
    "POST",
    "/api/v1/workflows/compute-economics-audit",
    payload,
    options
  );
}

export async function runComputeEconomicsAuditL2(
  form: ComputeAuditForm,
  options: ApiClientOptions = {}
): Promise<ApiComputeAuditL2Response> {
  const payload = buildComputeAuditPayload(form);
  return requestJson<ApiComputeAuditL2Response>(
    "POST",
    "/api/v1/workflows/compute-economics-audit/client-report-l2",
    payload,
    options
  );
}

export async function runVoiceAIWorkloadL4(
  form: VoiceAIWorkloadForm,
  options: ApiClientOptions = {}
): Promise<ApiVoiceAIWorkloadL4Response> {
  const payload = buildVoiceAIWorkloadPayload(form);
  return requestJson<ApiVoiceAIWorkloadL4Response>(
    "POST",
    "/api/v1/workloads/voice-ai",
    payload,
    options
  );
}

export async function runVoiceAIWorkloadL2(
  form: VoiceAIWorkloadForm,
  options: ApiClientOptions = {}
): Promise<ApiVoiceAIWorkloadL2Response> {
  const payload = buildVoiceAIWorkloadPayload(form);
  return requestJson<ApiVoiceAIWorkloadL2Response>(
    "POST",
    "/api/v1/workloads/voice-ai/offer-l2",
    payload,
    options
  );
}

export async function runLLMInferenceWorkloadL4(
  form: LLMInferenceWorkloadForm,
  options: ApiClientOptions = {}
): Promise<ApiLLMInferenceL4Response> {
  const payload = buildLLMInferencePayload(form);
  return requestJson<ApiLLMInferenceL4Response>(
    "POST",
    "/api/v1/workloads/llm-inference",
    payload,
    options
  );
}

export async function runLLMInferenceWorkloadL2(
  form: LLMInferenceWorkloadForm,
  options: ApiClientOptions = {}
): Promise<ApiLLMInferenceL2Response> {
  const payload = buildLLMInferencePayload(form);
  return requestJson<ApiLLMInferenceL2Response>(
    "POST",
    "/api/v1/workloads/llm-inference/offer-l2",
    payload,
    options
  );
}

export async function runRAGWorkloadL4(
  form: RAGWorkloadForm,
  options: ApiClientOptions = {}
): Promise<ApiRAGWorkloadL4Response> {
  const payload = buildRAGWorkloadPayload(form);
  return requestJson<ApiRAGWorkloadL4Response>(
    "POST",
    "/api/v1/workloads/rag",
    payload,
    options
  );
}

export async function runRAGWorkloadL2(
  form: RAGWorkloadForm,
  options: ApiClientOptions = {}
): Promise<ApiRAGWorkloadL2Response> {
  const payload = buildRAGWorkloadPayload(form);
  return requestJson<ApiRAGWorkloadL2Response>(
    "POST",
    "/api/v1/workloads/rag/offer-l2",
    payload,
    options
  );
}

/**
 * EXPLICIT OPT-IN ONLY: Browser-side unverified demonstration estimator.
 * NEVER called automatically on FastAPI failure. Always tagged
 * `UNVERIFIED_E0_LOCAL_JS_DEMO` with Math Validation = UNVERIFIED.
 */
export function computeUnverifiedLocalDemo(
  f: VoiceAIScenarioForm,
  disclosureTier: "L2_CUSTOMER_AUTHORIZED" | "L4_CONFIDENTIAL_FOUNDER" = "L4_CONFIDENTIAL_FOUNDER"
): ComputedScenarioSummary {
  const usableVram = f.gpuVramGb * (1 - f.vramHeadroomFraction);
  const avgStreams = f.monthlyAudioMinutes / (f.operatingHoursPerMonth * 60);
  const peakStreams = Math.ceil(avgStreams * f.peakToAverageRatio);

  const demoAudit = {
    engine_version: "LOCAL_JS_SANDBOX_UNVERIFIED",
    module: "frontend.unverified_local_demo",
    calculated_at_utc: new Date().toISOString(),
    input_sha256: "UNVERIFIED_LOCAL_JS_NO_BACKEND_DIGEST",
    lowest_evidence_grade: "E0" as const,
    disclosure_tier: disclosureTier,
    source_ids: [],
    warnings: [
      "UNVERIFIED DEMONSTRATION (E0 LOCAL JS): Computed in browser sandbox only — NOT authoritative Python tscl_engine output.",
    ],
  };

  if (f.modelVramGb + f.kvCacheGbPerStream > usableVram) {
    return {
      scenarioName: f.scenarioName,
      sourceMode: "UNVERIFIED_E0_LOCAL_JS_DEMO",
      endpointUsed: "OPT_IN_LOCAL_JS_SANDBOX",
      disclosureTier,
      feasible: false,
      infeasibilityReasons: [
        `Model + 1 stream VRAM exceeds usable GPU VRAM (${usableVram.toFixed(1)} GB).`,
      ],
      currency: f.currency,
      monthlyAudioMinutes: f.monthlyAudioMinutes,
      avgStreams,
      peakStreams,
      recommendedGpuSku: f.gpuSkuName,
      allocatedActiveGpus: 0,
      totalAllocatedGpus: 0,
      allocatedServers: 0,
      effectiveStreamsPerGpu: 0,
      usableVramPerGpuGb: usableVram,
      rentalCostMonthly: null,
      fullDeliveryCostMonthly: null,
      unitDeliveryCost: null,
      sellingPriceMonthly: 0,
      sellingUnitPrice: 0,
      grossMarginMonthly: null,
      achievedMarginPct: null,
      comparableBaselineMonthly: f.comparableBaselineMonthly,
      customerSavingsMonthly: 0,
      customerSavingsPct: 0,
      baselineIsConfirmedInvoice: f.baselineConfirmedInvoice,
      costBreakdown: [],
      powerEconomics: null,
      productionCommitmentAuthorized: false,
      capexCommitmentAuthorized: false,
      governance: {
        mathematical_validation: "UNVERIFIED",
        engineering_validation: "UNVERIFIED",
        commercial_validation: "UNVERIFIED",
        founder_approval: "PENDING",
        release_blocked: true,
        blocking_reasons: [
          "UNVERIFIED DEMONSTRATION (E0 LOCAL JS): Authoritative Python FastAPI verification required.",
        ],
      },
      audit: demoAudit,
    };
  }

  let effStreamsPerGpu = f.streamsPerGpuAtSla * f.targetUtilizationCap;
  if (f.kvCacheGbPerStream > 0) {
    const vramCapStreams = Math.floor((usableVram - f.modelVramGb) / f.kvCacheGbPerStream);
    effStreamsPerGpu = Math.min(effStreamsPerGpu, vramCapStreams);
  }
  const allocatedActiveGpus = Math.ceil(peakStreams / Math.max(effStreamsPerGpu, 0.0001));
  const totalAllocatedGpus = allocatedActiveGpus + f.redundancyExtraGpus;
  const allocatedServers = Math.ceil(totalAllocatedGpus / f.gpusPerServer);

  const fx = f.rateCurrency === f.currency ? 1 : f.fxRateToTarget;
  const netHourlyTarget = f.gpuHourlyRate * (1 - f.committedDiscountFraction) * fx;
  const rentalCostMonthly =
    totalAllocatedGpus * f.billedHoursPerMonth * netHourlyTarget +
    f.egressStorageMonthly +
    f.platformFeeMonthly;

  let estPowerCost = 0;
  if (!f.rentalIncludesPower) {
    const gpuKw = (totalAllocatedGpus * f.gpuTdpWatts * f.gpuLoadFactor) / 1000;
    const hostKw = (allocatedServers * f.hostOverheadWattsPerServer) / 1000;
    const itKw = gpuKw + hostKw + f.networkAndStorageKw;
    const deltaT = Math.max(0, f.ambientTempC - f.referenceTempC);
    const effPue = f.basePue + deltaT * f.pueTempSlopePerC;
    const facilityKwh = itKw * effPue * f.operatingHoursPerMonth;
    const netTariff = f.tariffComponents.reduce(
      (sum, c) => sum + c.ratePerKwh * (1 - c.waiverFraction),
      0
    );
    estPowerCost = facilityKwh * netTariff;
  }

  const fullDeliveryCostMonthly =
    rentalCostMonthly + estPowerCost + f.telecomMonthly + f.opsSupportMonthly;
  const unitDeliveryCost = fullDeliveryCostMonthly / f.monthlyAudioMinutes;

  const margin = Math.min(0.95, Math.max(0, f.targetMarginFraction));
  const sellingPriceMonthly = fullDeliveryCostMonthly / (1 - margin);
  const sellingUnitPrice = sellingPriceMonthly / f.monthlyAudioMinutes;
  const grossMarginMonthly = sellingPriceMonthly - fullDeliveryCostMonthly;
  const achievedMarginPct =
    sellingPriceMonthly > 0 ? (grossMarginMonthly / sellingPriceMonthly) * 100 : 0;
  const customerSavingsMonthly = f.comparableBaselineMonthly - sellingPriceMonthly;
  const customerSavingsPct =
    f.comparableBaselineMonthly > 0
      ? (customerSavingsMonthly / f.comparableBaselineMonthly) * 100
      : 0;

  const isL4 = disclosureTier === "L4_CONFIDENTIAL_FOUNDER";

  return {
    scenarioName: f.scenarioName,
    sourceMode: "UNVERIFIED_E0_LOCAL_JS_DEMO",
    endpointUsed: "OPT_IN_LOCAL_JS_SANDBOX",
    disclosureTier,
    feasible: true,
    infeasibilityReasons: [],
    currency: f.currency,
    monthlyAudioMinutes: f.monthlyAudioMinutes,
    avgStreams,
    peakStreams,
    recommendedGpuSku: f.gpuSkuName,
    allocatedActiveGpus,
    totalAllocatedGpus,
    allocatedServers,
    effectiveStreamsPerGpu: effStreamsPerGpu,
    usableVramPerGpuGb: usableVram,
    rentalCostMonthly: isL4 ? rentalCostMonthly : null,
    fullDeliveryCostMonthly: isL4 ? fullDeliveryCostMonthly : null,
    unitDeliveryCost: isL4 ? unitDeliveryCost : null,
    sellingPriceMonthly,
    sellingUnitPrice,
    grossMarginMonthly: isL4 ? grossMarginMonthly : null,
    achievedMarginPct: isL4 ? achievedMarginPct : null,
    comparableBaselineMonthly: f.comparableBaselineMonthly,
    customerSavingsMonthly,
    customerSavingsPct,
    baselineIsConfirmedInvoice: f.baselineConfirmedInvoice,
    costBreakdown: [],
    powerEconomics: null,
    productionCommitmentAuthorized: false,
    capexCommitmentAuthorized: false,
    governance: {
      mathematical_validation: "UNVERIFIED",
      engineering_validation: "UNVERIFIED",
      commercial_validation: "UNVERIFIED",
      founder_approval: "PENDING",
      release_blocked: true,
      blocking_reasons: [
        "UNVERIFIED DEMONSTRATION (E0 LOCAL JS): Run against live Python FastAPI /api/v1 for authoritative validation.",
      ],
    },
    audit: demoAudit,
  };
}
