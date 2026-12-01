/**
 * TypeScript contracts, validation, payload builders, and synthetic E0 defaults
 * for workload-specific TharScale calculators:
 *  - Voice AI (real-time STT + LLM + TTS pipeline)
 *  - Enterprise LLM Inference (token volume, Little's Law concurrency, KV-cache physics)
 *  - RAG & Document Intelligence (corpus chunking, Vector DB RAM, retrieval/rerank, generation)
 *
 * GOVERNANCE NOTICE:
 * - All defaults are synthetic E0 fixtures only (zero fabricated benchmarks or quotes).
 * - Authoritative calculations execute strictly in Python FastAPI (/api/v1/workloads/*).
 */

import {
  ApiAuditRecord,
  ApiCostLineItem,
  ApiCustomerOfferProjection,
  ApiPowerCalculationResult,
  ApiPricingResult,
  ApiValidationGateStatus,
  CurrencyCode,
  DeploymentModel,
  EvidenceGrade,
  PrecisionFormat,
} from "./contracts";

export type WorkloadTabId = "VOICE_AI" | "LLM_INFERENCE" | "RAG";
export type RedundancyMode = "NONE" | "GPU_N_PLUS_K" | "NODE_N_PLUS_1";

export interface WorkloadValidationIssue {
  field: string;
  message: string;
}

export interface ApiComputeSizingResult {
  sku_name: string;
  workload_id: string;
  feasible: boolean;
  infeasibility_reasons: string[];
  peak_concurrent_streams: number;
  effective_streams_per_gpu: string;
  usable_vram_per_gpu_gb: string;
  total_vram_required_gb: string;
  raw_gpus_by_concurrency: string;
  raw_gpus_by_vram: string;
  raw_gpus_required: string;
  redundancy_mode: RedundancyMode;
  allocated_active_gpus: number;
  redundancy_gpus: number;
  total_allocated_gpus: number;
  active_servers: number;
  redundancy_servers: number;
  allocated_servers: number;
  achieved_utilization_fraction: string;
  total_gpu_tdp_kw: string;
}

export interface ApiRentalSummary {
  provider_label: string;
  total_monthly_rental_cost: string;
  effective_hourly_rate_target_currency: string;
}

// =========================================================================
// 1. VOICE AI WORKLOAD (STT + LLM + TTS)
// =========================================================================

export interface VoiceAIWorkloadForm {
  scenarioName: string;
  currency: CurrencyCode;
  deploymentModel: DeploymentModel;

  // Demand
  monthlyAudioMinutes: number;
  operatingHoursPerMonth: number;
  peakToAverageRatio: number;
  averageCallDurationMinutes: number;
  demandEvidenceGrade: EvidenceGrade;

  // Pipeline VRAM & latency budget
  sttVramGb: number;
  llmVramGb: number;
  ttsVramGb: number;
  kvCacheGbPerStream: number;
  sttLatencyMs: number;
  llmTtftMs: number;
  ttsTtfbMs: number;
  networkOverheadMs: number;
  maxTurnLatencySlaMs: number;
  duplexAudioKbpsPerStream: number;

  // Candidate GPU & sizing
  gpuSkuName: string;
  gpuArchitecture: string;
  gpuVramGb: number;
  gpuBandwidthGbps: number;
  gpuTdpWatts: number;
  requiredPrecision: PrecisionFormat;
  streamsPerGpuAtSla: number;
  vramSafetyHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyMode: RedundancyMode;
  redundancyExtraGpus: number;
  allowTensorParallel: boolean;
  workloadEvidenceGrade: EvidenceGrade;

  // Commercial
  providerLabel: string;
  gpuHourlyRate: number;
  rateCurrency: CurrencyCode;
  fxRateToTarget: number;
  billedHoursPerMonth: number;
  committedDiscountFraction: number;
  egressAndStorageMonthly: number;
  platformFeeMonthly: number;
  telecomMonthly: number;
  opsSupportMonthly: number;
  targetMarginFraction: number;
  comparableBaselineMonthly: number;
  baselineConfirmedInvoice: boolean;
  rentalEvidenceGrade: EvidenceGrade;
  baselineEvidenceGrade: EvidenceGrade;
}

export interface ApiVoiceAIWorkloadSizingResult {
  scenario_name: string;
  workload_domain: "VOICE_AI";
  disclosure_tier: string;
  monthly_audio_minutes: string;
  estimated_monthly_calls: string;
  average_concurrent_streams: string;
  peak_concurrent_streams: number;
  stt_vram_gb: string;
  llm_vram_gb: string;
  tts_vram_gb: string;
  total_pipeline_vram_gb: string;
  end_to_end_turn_latency_ms: string;
  max_turn_latency_sla_ms: string;
  latency_sla_met: boolean;
  latency_headroom_ms: string;
  peak_audio_bandwidth_mbps: string;
  monthly_audio_egress_gb: string;
  compute_sizing: ApiComputeSizingResult;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiVoiceAIWorkloadL4Response {
  scenario_name: string;
  workload_domain: "VOICE_AI";
  disclosure_tier: "L4_CONFIDENTIAL_FOUNDER";
  sizing: ApiVoiceAIWorkloadSizingResult;
  rental_economics: ApiRentalSummary | null;
  power_economics: ApiPowerCalculationResult | null;
  pricing_l4: ApiPricingResult | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  production_commitment_authorized: boolean;
  capex_commitment_authorized: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiVoiceAIWorkloadL2Response {
  scenario_name: string;
  workload_domain: "VOICE_AI";
  disclosure_tier: "L2_CUSTOMER_AUTHORIZED";
  feasible: boolean;
  infeasibility_reasons: string[];
  monthly_audio_minutes: string;
  estimated_monthly_calls: string;
  average_concurrent_streams: string;
  peak_concurrent_streams: number;
  total_pipeline_vram_gb: string;
  end_to_end_turn_latency_ms: string;
  max_turn_latency_sla_ms: string;
  latency_sla_met: boolean;
  peak_audio_bandwidth_mbps: string;
  monthly_audio_egress_gb: string;
  recommended_gpu_sku: string;
  total_allocated_gpus: number;
  allocated_servers: number;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export const INITIAL_VOICE_AI_WORKLOAD_E0: VoiceAIWorkloadForm = {
  scenarioName: "Voice AI Contact Center Pipeline (E0)",
  currency: "INR",
  deploymentModel: "THIRD_PARTY_RENTAL",
  monthlyAudioMinutes: 600000,
  operatingHoursPerMonth: 500,
  peakToAverageRatio: 2.5,
  averageCallDurationMinutes: 4.0,
  demandEvidenceGrade: "E0",
  sttVramGb: 3.5,
  llmVramGb: 12.0,
  ttsVramGb: 2.5,
  kvCacheGbPerStream: 0.35,
  sttLatencyMs: 150,
  llmTtftMs: 210,
  ttsTtfbMs: 160,
  networkOverheadMs: 80,
  maxTurnLatencySlaMs: 800,
  duplexAudioKbpsPerStream: 64,
  gpuSkuName: "Synthetic-48GB-Inference-E0",
  gpuArchitecture: "Ada-Synthetic",
  gpuVramGb: 48,
  gpuBandwidthGbps: 864,
  gpuTdpWatts: 350,
  requiredPrecision: "FP8",
  streamsPerGpuAtSla: 24,
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "GPU_N_PLUS_K",
  redundancyExtraGpus: 1,
  allowTensorParallel: false,
  workloadEvidenceGrade: "E0",
  providerLabel: "Synthetic-Rental-Provider-E0",
  gpuHourlyRate: 1.8,
  rateCurrency: "USD",
  fxRateToTarget: 85,
  billedHoursPerMonth: 730,
  committedDiscountFraction: 0.1,
  egressAndStorageMonthly: 15000,
  platformFeeMonthly: 10000,
  telecomMonthly: 45000,
  opsSupportMonthly: 35000,
  targetMarginFraction: 0.25,
  comparableBaselineMonthly: 1200000,
  baselineConfirmedInvoice: false,
  rentalEvidenceGrade: "E0",
  baselineEvidenceGrade: "E0",
};

// =========================================================================
// 2. ENTERPRISE LLM INFERENCE WORKLOAD
// =========================================================================

export interface LLMInferenceWorkloadForm {
  scenarioName: string;
  modelName: string;
  currency: CurrencyCode;
  deploymentModel: DeploymentModel;

  // Demand & token profile
  monthlyRequests: number;
  avgInputTokensPerRequest: number;
  avgOutputTokensPerRequest: number;
  maxContextLengthTokens: number;
  operatingHoursPerMonth: number;
  peakToAverageRatio: number;
  demandEvidenceGrade: EvidenceGrade;

  // Transformer weights & KV cache
  modelParametersBillions: number;
  runtimeOverheadVramGb: number;
  numHiddenLayers: number;
  numKvHeads: number;
  headDim: number;
  kvCacheBytesPerElement: number;

  // Throughput & latency SLA
  perGpuDecodeTokensPerSecAtSla: number;
  perRequestMinDecodeTokensPerSec: number;
  estimatedTtftMs: number;
  targetTtftMs: number;

  // Candidate GPU & redundancy
  gpuSkuName: string;
  gpuArchitecture: string;
  gpuVramGb: number;
  gpuBandwidthGbps: number;
  gpuTdpWatts: number;
  requiredPrecision: PrecisionFormat;
  vramSafetyHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyMode: RedundancyMode;
  redundancyExtraGpus: number;
  allowTensorParallel: boolean;
  workloadEvidenceGrade: EvidenceGrade;

  // Commercial
  providerLabel: string;
  gpuHourlyRate: number;
  rateCurrency: CurrencyCode;
  fxRateToTarget: number;
  billedHoursPerMonth: number;
  committedDiscountFraction: number;
  egressAndStorageMonthly: number;
  platformFeeMonthly: number;
  opsSupportMonthly: number;
  targetMarginFraction: number;
  comparableBaselineMonthly: number;
  baselineConfirmedInvoice: boolean;
  rentalEvidenceGrade: EvidenceGrade;
  baselineEvidenceGrade: EvidenceGrade;
}

export interface ApiLLMInferenceSizingResult {
  scenario_name: string;
  model_name: string;
  workload_domain: "ENTERPRISE_LLM";
  disclosure_tier: string;
  monthly_requests: string;
  monthly_input_tokens: string;
  monthly_output_tokens: string;
  monthly_total_tokens: string;
  monthly_million_tokens: string;
  average_requests_per_sec: string;
  peak_requests_per_sec: string;
  average_request_duration_sec: string;
  average_concurrent_requests: string;
  peak_concurrent_requests: number;
  peak_output_tokens_per_sec: string;
  peak_total_tokens_per_sec: string;
  weights_bytes_per_param: string;
  model_weights_vram_gb: string;
  runtime_overhead_vram_gb: string;
  total_model_vram_footprint_gb: string;
  kv_cache_gb_per_request: string;
  max_context_kv_cache_gb_per_request: string | null;
  derived_streams_per_gpu_at_sla: string;
  estimated_ttft_ms: string;
  target_ttft_ms: string;
  estimated_itl_ms: string;
  ttft_sla_met: boolean;
  compute_sizing: ApiComputeSizingResult;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiLLMInferenceL4Response {
  scenario_name: string;
  model_name: string;
  workload_domain: "ENTERPRISE_LLM";
  disclosure_tier: "L4_CONFIDENTIAL_FOUNDER";
  sizing: ApiLLMInferenceSizingResult;
  rental_economics: ApiRentalSummary | null;
  power_economics: ApiPowerCalculationResult | null;
  pricing_l4: ApiPricingResult | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  internal_cost_per_1m_output_tokens: string | null;
  internal_cost_per_1k_requests: string | null;
  proposed_price_per_1m_output_tokens: string | null;
  proposed_price_per_1k_requests: string | null;
  production_commitment_authorized: boolean;
  capex_commitment_authorized: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiLLMInferenceL2Response {
  scenario_name: string;
  model_name: string;
  workload_domain: "ENTERPRISE_LLM";
  disclosure_tier: "L2_CUSTOMER_AUTHORIZED";
  feasible: boolean;
  infeasibility_reasons: string[];
  monthly_requests: string;
  monthly_total_tokens: string;
  monthly_million_tokens: string;
  average_concurrent_requests: string;
  peak_concurrent_requests: number;
  peak_output_tokens_per_sec: string;
  total_model_vram_footprint_gb: string;
  kv_cache_gb_per_request: string;
  estimated_ttft_ms: string;
  target_ttft_ms: string;
  estimated_itl_ms: string;
  ttft_sla_met: boolean;
  recommended_gpu_sku: string;
  total_allocated_gpus: number;
  allocated_servers: number;
  proposed_price_per_1m_output_tokens: string | null;
  proposed_price_per_1k_requests: string | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export const INITIAL_LLM_INFERENCE_E0: LLMInferenceWorkloadForm = {
  scenarioName: "Enterprise LLM 8B Inference (E0)",
  modelName: "Llama-3-8B-Instruct-Synthetic",
  currency: "INR",
  deploymentModel: "THIRD_PARTY_RENTAL",
  monthlyRequests: 1800000,
  avgInputTokensPerRequest: 1500,
  avgOutputTokensPerRequest: 500,
  maxContextLengthTokens: 8192,
  operatingHoursPerMonth: 500,
  peakToAverageRatio: 3.0,
  demandEvidenceGrade: "E0",
  modelParametersBillions: 8,
  runtimeOverheadVramGb: 2.0,
  numHiddenLayers: 32,
  numKvHeads: 8,
  headDim: 128,
  kvCacheBytesPerElement: 2,
  perGpuDecodeTokensPerSecAtSla: 600,
  perRequestMinDecodeTokensPerSec: 25,
  estimatedTtftMs: 300,
  targetTtftMs: 1000,
  gpuSkuName: "Synthetic-48GB-Inference-E0",
  gpuArchitecture: "Ada-Synthetic",
  gpuVramGb: 48,
  gpuBandwidthGbps: 864,
  gpuTdpWatts: 350,
  requiredPrecision: "BF16",
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "GPU_N_PLUS_K",
  redundancyExtraGpus: 1,
  allowTensorParallel: false,
  workloadEvidenceGrade: "E0",
  providerLabel: "Synthetic-LLM-Provider-E0",
  gpuHourlyRate: 2.1,
  rateCurrency: "USD",
  fxRateToTarget: 85,
  billedHoursPerMonth: 730,
  committedDiscountFraction: 0.1,
  egressAndStorageMonthly: 20000,
  platformFeeMonthly: 15000,
  opsSupportMonthly: 40000,
  targetMarginFraction: 0.25,
  comparableBaselineMonthly: 2400000,
  baselineConfirmedInvoice: false,
  rentalEvidenceGrade: "E0",
  baselineEvidenceGrade: "E0",
};

export const PRESET_LLM_70B_INFEASIBLE_E0: LLMInferenceWorkloadForm = {
  ...INITIAL_LLM_INFERENCE_E0,
  scenarioName: "70B BF16 on 48GB GPU — VRAM Feasibility Screen (E0)",
  modelName: "Llama-3-70B-Instruct-Synthetic",
  modelParametersBillions: 70,
  numHiddenLayers: 80,
  numKvHeads: 8,
  headDim: 128,
  requiredPrecision: "BF16",
  allowTensorParallel: false,
};

// =========================================================================
// 3. RAG & DOCUMENT INTELLIGENCE WORKLOAD
// =========================================================================

export interface RAGWorkloadForm {
  scenarioName: string;
  currency: CurrencyCode;
  deploymentModel: DeploymentModel;

  // Corpus & Vector Index
  corpusDocuments: number;
  avgChunksPerDocument: number;
  monthlyNewOrUpdatedDocuments: number;
  embeddingDimensions: number;
  vectorBytesPerDimension: number;
  vectorIndexOverheadMultiplier: number;
  embeddingChunksPerSecPerGpu: number;
  embeddingModelVramGb: number;

  // Query, Retrieval, Reranking & Generation
  monthlyRagQueries: number;
  operatingHoursPerMonth: number;
  peakToAverageRatio: number;
  topKRetrievedChunks: number;
  rerankedContextChunks: number;
  avgTokensPerChunk: number;
  avgUserPromptTokens: number;
  avgOutputTokensPerQuery: number;
  rerankerModelVramGb: number;
  generatorModelVramGb: number;
  kvCacheGbPerConcurrentQuery: number;
  generatorDecodeTokensPerSecPerGpu: number;
  minDecodeTokensPerSecPerQuery: number;
  retrievalAndRerankLatencyMs: number;
  generatorTtftMs: number;
  targetEndToEndLatencyMs: number;

  // Candidate GPU & redundancy
  gpuSkuName: string;
  gpuArchitecture: string;
  gpuVramGb: number;
  gpuBandwidthGbps: number;
  gpuTdpWatts: number;
  requiredPrecision: PrecisionFormat;
  vramSafetyHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyMode: RedundancyMode;
  redundancyExtraGpus: number;
  allowTensorParallel: boolean;
  demandEvidenceGrade: EvidenceGrade;
  workloadEvidenceGrade: EvidenceGrade;

  // Commercial
  providerLabel: string;
  gpuHourlyRate: number;
  rateCurrency: CurrencyCode;
  fxRateToTarget: number;
  billedHoursPerMonth: number;
  committedDiscountFraction: number;
  egressAndStorageMonthly: number;
  platformFeeMonthly: number;
  vectorDbMonthlyCost: number;
  opsSupportMonthly: number;
  targetMarginFraction: number;
  comparableBaselineMonthly: number;
  baselineConfirmedInvoice: boolean;
  rentalEvidenceGrade: EvidenceGrade;
  baselineEvidenceGrade: EvidenceGrade;
}

export interface ApiRAGSizingResult {
  scenario_name: string;
  workload_domain: "RAG_DOCUMENT_INTELLIGENCE";
  disclosure_tier: string;
  total_corpus_chunks: string;
  monthly_embedded_chunks: string;
  vector_index_raw_gb: string;
  vector_index_ram_gb: string;
  monthly_ingestion_gpu_hours: string;
  monthly_rag_queries: string;
  monthly_k_queries: string;
  retrieved_context_tokens_per_query: string;
  total_input_tokens_per_query: string;
  total_tokens_per_query: string;
  monthly_total_rag_tokens: string;
  average_queries_per_sec: string;
  peak_queries_per_sec: string;
  generation_duration_sec: string;
  end_to_end_query_latency_ms: string;
  target_end_to_end_latency_ms: string;
  latency_sla_met: boolean;
  average_concurrent_queries: string;
  peak_concurrent_queries: number;
  combined_pipeline_vram_gb: string;
  derived_queries_per_gpu_at_sla: string;
  compute_sizing: ApiComputeSizingResult;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiRAGWorkloadL4Response {
  scenario_name: string;
  workload_domain: "RAG_DOCUMENT_INTELLIGENCE";
  disclosure_tier: "L4_CONFIDENTIAL_FOUNDER";
  sizing: ApiRAGSizingResult;
  rental_economics: ApiRentalSummary | null;
  power_economics: ApiPowerCalculationResult | null;
  pricing_l4: ApiPricingResult | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  internal_cost_per_query: string | null;
  internal_cost_per_1m_rag_tokens: string | null;
  proposed_price_per_query: string | null;
  proposed_price_per_1m_rag_tokens: string | null;
  production_commitment_authorized: boolean;
  capex_commitment_authorized: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiRAGWorkloadL2Response {
  scenario_name: string;
  workload_domain: "RAG_DOCUMENT_INTELLIGENCE";
  disclosure_tier: "L2_CUSTOMER_AUTHORIZED";
  feasible: boolean;
  infeasibility_reasons: string[];
  total_corpus_chunks: string;
  vector_index_ram_gb: string;
  monthly_ingestion_gpu_hours: string;
  monthly_rag_queries: string;
  monthly_k_queries: string;
  total_tokens_per_query: string;
  end_to_end_query_latency_ms: string;
  target_end_to_end_latency_ms: string;
  latency_sla_met: boolean;
  average_concurrent_queries: string;
  peak_concurrent_queries: number;
  combined_pipeline_vram_gb: string;
  recommended_gpu_sku: string;
  total_allocated_gpus: number;
  allocated_servers: number;
  proposed_price_per_query: string | null;
  proposed_price_per_1m_rag_tokens: string | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export const INITIAL_RAG_WORKLOAD_E0: RAGWorkloadForm = {
  scenarioName: "Enterprise RAG Document Intelligence (E0)",
  currency: "INR",
  deploymentModel: "THIRD_PARTY_RENTAL",
  corpusDocuments: 250000,
  avgChunksPerDocument: 16,
  monthlyNewOrUpdatedDocuments: 15000,
  embeddingDimensions: 1024,
  vectorBytesPerDimension: 4,
  vectorIndexOverheadMultiplier: 1.5,
  embeddingChunksPerSecPerGpu: 200,
  embeddingModelVramGb: 2.5,
  monthlyRagQueries: 900000,
  operatingHoursPerMonth: 500,
  peakToAverageRatio: 2.5,
  topKRetrievedChunks: 20,
  rerankedContextChunks: 5,
  avgTokensPerChunk: 400,
  avgUserPromptTokens: 200,
  avgOutputTokensPerQuery: 350,
  rerankerModelVramGb: 1.5,
  generatorModelVramGb: 16.0,
  kvCacheGbPerConcurrentQuery: 0.4,
  generatorDecodeTokensPerSecPerGpu: 500,
  minDecodeTokensPerSecPerQuery: 25,
  retrievalAndRerankLatencyMs: 180,
  generatorTtftMs: 320,
  targetEndToEndLatencyMs: 16000,
  gpuSkuName: "Synthetic-48GB-Inference-E0",
  gpuArchitecture: "Ada-Synthetic",
  gpuVramGb: 48,
  gpuBandwidthGbps: 864,
  gpuTdpWatts: 350,
  requiredPrecision: "BF16",
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "GPU_N_PLUS_K",
  redundancyExtraGpus: 1,
  allowTensorParallel: false,
  demandEvidenceGrade: "E0",
  workloadEvidenceGrade: "E0",
  providerLabel: "Synthetic-RAG-Provider-E0",
  gpuHourlyRate: 1.9,
  rateCurrency: "USD",
  fxRateToTarget: 85,
  billedHoursPerMonth: 730,
  committedDiscountFraction: 0.05,
  egressAndStorageMonthly: 12000,
  platformFeeMonthly: 8000,
  vectorDbMonthlyCost: 65000,
  opsSupportMonthly: 35000,
  targetMarginFraction: 0.25,
  comparableBaselineMonthly: 1800000,
  baselineConfirmedInvoice: false,
  rentalEvidenceGrade: "E0",
  baselineEvidenceGrade: "E0",
};

// =========================================================================
// VALIDATION & PAYLOAD BUILDERS (1:1 WITH PYDANTIC V2 SCHEMAS)
// =========================================================================

function buildGpuSpec(params: {
  gpuSkuName: string;
  gpuArchitecture: string;
  gpuVramGb: number;
  gpuBandwidthGbps: number;
  gpuTdpWatts: number;
  requiredPrecision: PrecisionFormat;
  evidenceGrade: EvidenceGrade;
}) {
  const supported = Array.from(
    new Set<PrecisionFormat>(["FP16", "BF16", "FP8", "INT8", "INT4", params.requiredPrecision])
  );
  return {
    sku_name: params.gpuSkuName.trim(),
    architecture: params.gpuArchitecture.trim() || "Synthetic-Arch",
    vram_gb: String(params.gpuVramGb),
    memory_bandwidth_gbps: String(params.gpuBandwidthGbps),
    tdp_watts: String(params.gpuTdpWatts),
    supported_precisions: supported,
    supports_mig: false,
    mig_profiles: {},
    evidence_grade: params.evidenceGrade,
  };
}

export function validateVoiceAIWorkloadForm(f: VoiceAIWorkloadForm): WorkloadValidationIssue[] {
  const issues: WorkloadValidationIssue[] = [];
  if (!f.scenarioName.trim()) issues.push({ field: "scenarioName", message: "Scenario name is required." });
  if (f.monthlyAudioMinutes < 0) issues.push({ field: "monthlyAudioMinutes", message: "Audio minutes must be >= 0." });
  if (f.operatingHoursPerMonth <= 0 || f.operatingHoursPerMonth > 744) {
    issues.push({ field: "operatingHoursPerMonth", message: "Operating hours must be in (0, 744]." });
  }
  if (f.peakToAverageRatio < 1) issues.push({ field: "peakToAverageRatio", message: "Peak-to-average ratio must be >= 1.0." });
  if (f.llmVramGb <= 0) issues.push({ field: "llmVramGb", message: "LLM VRAM must be > 0 GB." });
  if (f.streamsPerGpuAtSla <= 0) issues.push({ field: "streamsPerGpuAtSla", message: "Streams/GPU at SLA must be > 0." });
  if (f.comparableBaselineMonthly <= 0) issues.push({ field: "comparableBaselineMonthly", message: "Comparable baseline must be > 0." });
  if (f.targetMarginFraction < 0 || f.targetMarginFraction >= 1) {
    issues.push({ field: "targetMarginFraction", message: "Target margin must be in [0, 1)." });
  }
  return issues;
}

export function buildVoiceAIWorkloadPayload(f: VoiceAIWorkloadForm) {
  const additionalCostItems: ApiCostLineItem[] = [];
  if (f.telecomMonthly > 0) {
    additionalCostItems.push({
      cost_id: "voice_sip_telecom",
      category: "BANDWIDTH_TELECOM",
      description: "SIP trunking & voice telephony (E0)",
      monthly_amount: String(f.telecomMonthly),
      includes_power: false,
      evidence_grade: f.rentalEvidenceGrade,
    });
  }
  if (f.opsSupportMonthly > 0) {
    additionalCostItems.push({
      cost_id: "voice_ops_support",
      category: "OPERATIONS_SUPPORT",
      description: "Managed voice operations & SRE (E0)",
      monthly_amount: String(f.opsSupportMonthly),
      includes_power: false,
      evidence_grade: f.rentalEvidenceGrade,
    });
  }

  return {
    scenario_name: f.scenarioName.trim(),
    monthly_audio_minutes: String(f.monthlyAudioMinutes),
    operating_hours_per_month: String(f.operatingHoursPerMonth),
    peak_to_average_ratio: String(f.peakToAverageRatio),
    average_call_duration_minutes: String(f.averageCallDurationMinutes),
    demand_evidence_grade: f.demandEvidenceGrade,
    stt_vram_gb: String(f.sttVramGb),
    llm_vram_gb: String(f.llmVramGb),
    tts_vram_gb: String(f.ttsVramGb),
    kv_cache_gb_per_stream: String(f.kvCacheGbPerStream),
    stt_latency_ms: String(f.sttLatencyMs),
    llm_ttft_ms: String(f.llmTtftMs),
    tts_ttfb_ms: String(f.ttsTtfbMs),
    network_overhead_ms: String(f.networkOverheadMs),
    max_turn_latency_sla_ms: String(f.maxTurnLatencySlaMs),
    duplex_audio_kbps_per_stream: String(f.duplexAudioKbpsPerStream),
    candidate_gpu: buildGpuSpec({
      gpuSkuName: f.gpuSkuName,
      gpuArchitecture: f.gpuArchitecture,
      gpuVramGb: f.gpuVramGb,
      gpuBandwidthGbps: f.gpuBandwidthGbps,
      gpuTdpWatts: f.gpuTdpWatts,
      requiredPrecision: f.requiredPrecision,
      evidenceGrade: f.workloadEvidenceGrade,
    }),
    required_precision: f.requiredPrecision,
    streams_per_gpu_at_sla: String(f.streamsPerGpuAtSla),
    vram_safety_headroom_fraction: String(f.vramSafetyHeadroomFraction),
    target_utilization_cap: String(f.targetUtilizationCap),
    gpus_per_server: f.gpusPerServer,
    redundancy_mode: f.redundancyMode,
    redundancy_extra_gpus: f.redundancyExtraGpus,
    allow_tensor_parallel: f.allowTensorParallel,
    workload_evidence_grade: f.workloadEvidenceGrade,
    currency: f.currency,
    deployment_model: f.deploymentModel,
    provider_label: f.providerLabel.trim() || "E0-Provider",
    gpu_hourly_rate: String(f.gpuHourlyRate),
    rate_currency: f.rateCurrency,
    fx_rate_to_target: f.rateCurrency === f.currency ? "1" : String(f.fxRateToTarget),
    billed_hours_per_month: String(f.billedHoursPerMonth),
    committed_discount_fraction: String(f.committedDiscountFraction),
    egress_and_storage_monthly: String(f.egressAndStorageMonthly),
    platform_fee_monthly: String(f.platformFeeMonthly),
    rental_includes_power: true,
    rental_evidence_grade: f.rentalEvidenceGrade,
    additional_cost_items: additionalCostItems,
    target_margin_fraction: String(f.targetMarginFraction),
    customer_baseline: {
      currency: f.currency,
      projected_equivalent_monthly: String(f.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: f.baselineConfirmedInvoice,
      evidence_grade: f.baselineEvidenceGrade,
    },
  };
}

export function validateLLMInferenceForm(f: LLMInferenceWorkloadForm): WorkloadValidationIssue[] {
  const issues: WorkloadValidationIssue[] = [];
  if (!f.scenarioName.trim()) issues.push({ field: "scenarioName", message: "Scenario name is required." });
  if (!f.modelName.trim()) issues.push({ field: "modelName", message: "Model name is required." });
  if (f.monthlyRequests < 0) issues.push({ field: "monthlyRequests", message: "Monthly requests must be >= 0." });
  if (f.avgInputTokensPerRequest <= 0 || f.avgOutputTokensPerRequest <= 0) {
    issues.push({ field: "avgInputTokensPerRequest", message: "Average input and output tokens must be > 0." });
  }
  if (f.maxContextLengthTokens < f.avgInputTokensPerRequest + f.avgOutputTokensPerRequest) {
    issues.push({
      field: "maxContextLengthTokens",
      message: "Max context length must be >= average input + output tokens.",
    });
  }
  if (f.modelParametersBillions <= 0) {
    issues.push({ field: "modelParametersBillions", message: "Model parameters (B) must be > 0." });
  }
  if (f.perGpuDecodeTokensPerSecAtSla <= 0 || f.perRequestMinDecodeTokensPerSec <= 0) {
    issues.push({ field: "perGpuDecodeTokensPerSecAtSla", message: "Decode throughput parameters must be > 0." });
  }
  if (f.comparableBaselineMonthly <= 0) issues.push({ field: "comparableBaselineMonthly", message: "Comparable baseline must be > 0." });
  if (f.targetMarginFraction < 0 || f.targetMarginFraction >= 1) {
    issues.push({ field: "targetMarginFraction", message: "Target margin must be in [0, 1)." });
  }
  return issues;
}

export function buildLLMInferencePayload(f: LLMInferenceWorkloadForm) {
  const additionalCostItems: ApiCostLineItem[] = [];
  if (f.opsSupportMonthly > 0) {
    additionalCostItems.push({
      cost_id: "llm_ops_support",
      category: "OPERATIONS_SUPPORT",
      description: "LLM serving ops, observability & MLOps (E0)",
      monthly_amount: String(f.opsSupportMonthly),
      includes_power: false,
      evidence_grade: f.rentalEvidenceGrade,
    });
  }

  return {
    scenario_name: f.scenarioName.trim(),
    model_name: f.modelName.trim(),
    monthly_requests: String(f.monthlyRequests),
    avg_input_tokens_per_request: String(f.avgInputTokensPerRequest),
    avg_output_tokens_per_request: String(f.avgOutputTokensPerRequest),
    max_context_length_tokens: Math.round(f.maxContextLengthTokens),
    operating_hours_per_month: String(f.operatingHoursPerMonth),
    peak_to_average_ratio: String(f.peakToAverageRatio),
    demand_evidence_grade: f.demandEvidenceGrade,
    model_parameters_billions: String(f.modelParametersBillions),
    runtime_overhead_vram_gb: String(f.runtimeOverheadVramGb),
    num_hidden_layers: Math.round(f.numHiddenLayers),
    num_kv_heads: Math.round(f.numKvHeads),
    head_dim: Math.round(f.headDim),
    kv_cache_bytes_per_element: String(f.kvCacheBytesPerElement),
    per_gpu_decode_tokens_per_sec_at_sla: String(f.perGpuDecodeTokensPerSecAtSla),
    per_request_min_decode_tokens_per_sec: String(f.perRequestMinDecodeTokensPerSec),
    estimated_ttft_ms: String(f.estimatedTtftMs),
    target_ttft_ms: String(f.targetTtftMs),
    candidate_gpu: buildGpuSpec({
      gpuSkuName: f.gpuSkuName,
      gpuArchitecture: f.gpuArchitecture,
      gpuVramGb: f.gpuVramGb,
      gpuBandwidthGbps: f.gpuBandwidthGbps,
      gpuTdpWatts: f.gpuTdpWatts,
      requiredPrecision: f.requiredPrecision,
      evidenceGrade: f.workloadEvidenceGrade,
    }),
    required_precision: f.requiredPrecision,
    vram_safety_headroom_fraction: String(f.vramSafetyHeadroomFraction),
    target_utilization_cap: String(f.targetUtilizationCap),
    gpus_per_server: f.gpusPerServer,
    redundancy_mode: f.redundancyMode,
    redundancy_extra_gpus: f.redundancyExtraGpus,
    allow_tensor_parallel: f.allowTensorParallel,
    workload_evidence_grade: f.workloadEvidenceGrade,
    currency: f.currency,
    deployment_model: f.deploymentModel,
    provider_label: f.providerLabel.trim() || "E0-LLM-Provider",
    gpu_hourly_rate: String(f.gpuHourlyRate),
    rate_currency: f.rateCurrency,
    fx_rate_to_target: f.rateCurrency === f.currency ? "1" : String(f.fxRateToTarget),
    billed_hours_per_month: String(f.billedHoursPerMonth),
    committed_discount_fraction: String(f.committedDiscountFraction),
    egress_and_storage_monthly: String(f.egressAndStorageMonthly),
    platform_fee_monthly: String(f.platformFeeMonthly),
    rental_includes_power: true,
    rental_evidence_grade: f.rentalEvidenceGrade,
    additional_cost_items: additionalCostItems,
    target_margin_fraction: String(f.targetMarginFraction),
    customer_baseline: {
      currency: f.currency,
      projected_equivalent_monthly: String(f.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: f.baselineConfirmedInvoice,
      evidence_grade: f.baselineEvidenceGrade,
    },
  };
}

export function validateRAGWorkloadForm(f: RAGWorkloadForm): WorkloadValidationIssue[] {
  const issues: WorkloadValidationIssue[] = [];
  if (!f.scenarioName.trim()) issues.push({ field: "scenarioName", message: "Scenario name is required." });
  if (f.corpusDocuments < 0) issues.push({ field: "corpusDocuments", message: "Corpus documents must be >= 0." });
  if (f.monthlyRagQueries < 0) issues.push({ field: "monthlyRagQueries", message: "Monthly RAG queries must be >= 0." });
  if (f.rerankedContextChunks > f.topKRetrievedChunks) {
    issues.push({
      field: "rerankedContextChunks",
      message: "Reranked context chunks cannot exceed top-K retrieved chunks.",
    });
  }
  if (f.embeddingModelVramGb <= 0 || f.generatorModelVramGb <= 0) {
    issues.push({ field: "generatorModelVramGb", message: "Embedding and generator VRAM must be > 0 GB." });
  }
  if (f.comparableBaselineMonthly <= 0) issues.push({ field: "comparableBaselineMonthly", message: "Comparable baseline must be > 0." });
  if (f.targetMarginFraction < 0 || f.targetMarginFraction >= 1) {
    issues.push({ field: "targetMarginFraction", message: "Target margin must be in [0, 1)." });
  }
  return issues;
}

export function buildRAGWorkloadPayload(f: RAGWorkloadForm) {
  const additionalCostItems: ApiCostLineItem[] = [];
  if (f.opsSupportMonthly > 0) {
    additionalCostItems.push({
      cost_id: "rag_ops_support",
      category: "OPERATIONS_SUPPORT",
      description: "RAG indexing pipeline & managed ops (E0)",
      monthly_amount: String(f.opsSupportMonthly),
      includes_power: false,
      evidence_grade: f.rentalEvidenceGrade,
    });
  }

  return {
    scenario_name: f.scenarioName.trim(),
    corpus_documents: String(f.corpusDocuments),
    avg_chunks_per_document: String(f.avgChunksPerDocument),
    monthly_new_or_updated_documents: String(f.monthlyNewOrUpdatedDocuments),
    embedding_dimensions: Math.round(f.embeddingDimensions),
    vector_bytes_per_dimension: String(f.vectorBytesPerDimension),
    vector_index_overhead_multiplier: String(f.vectorIndexOverheadMultiplier),
    embedding_chunks_per_sec_per_gpu: String(f.embeddingChunksPerSecPerGpu),
    embedding_model_vram_gb: String(f.embeddingModelVramGb),
    monthly_rag_queries: String(f.monthlyRagQueries),
    operating_hours_per_month: String(f.operatingHoursPerMonth),
    peak_to_average_ratio: String(f.peakToAverageRatio),
    top_k_retrieved_chunks: Math.round(f.topKRetrievedChunks),
    reranked_context_chunks: Math.round(f.rerankedContextChunks),
    avg_tokens_per_chunk: String(f.avgTokensPerChunk),
    avg_user_prompt_tokens: String(f.avgUserPromptTokens),
    avg_output_tokens_per_query: String(f.avgOutputTokensPerQuery),
    reranker_model_vram_gb: String(f.rerankerModelVramGb),
    generator_model_vram_gb: String(f.generatorModelVramGb),
    kv_cache_gb_per_concurrent_query: String(f.kvCacheGbPerConcurrentQuery),
    generator_decode_tokens_per_sec_per_gpu: String(f.generatorDecodeTokensPerSecPerGpu),
    min_decode_tokens_per_sec_per_query: String(f.minDecodeTokensPerSecPerQuery),
    retrieval_and_rerank_latency_ms: String(f.retrievalAndRerankLatencyMs),
    generator_ttft_ms: String(f.generatorTtftMs),
    target_end_to_end_latency_ms: String(f.targetEndToEndLatencyMs),
    candidate_gpu: buildGpuSpec({
      gpuSkuName: f.gpuSkuName,
      gpuArchitecture: f.gpuArchitecture,
      gpuVramGb: f.gpuVramGb,
      gpuBandwidthGbps: f.gpuBandwidthGbps,
      gpuTdpWatts: f.gpuTdpWatts,
      requiredPrecision: f.requiredPrecision,
      evidenceGrade: f.workloadEvidenceGrade,
    }),
    required_precision: f.requiredPrecision,
    vram_safety_headroom_fraction: String(f.vramSafetyHeadroomFraction),
    target_utilization_cap: String(f.targetUtilizationCap),
    gpus_per_server: f.gpusPerServer,
    redundancy_mode: f.redundancyMode,
    redundancy_extra_gpus: f.redundancyExtraGpus,
    allow_tensor_parallel: f.allowTensorParallel,
    demand_evidence_grade: f.demandEvidenceGrade,
    workload_evidence_grade: f.workloadEvidenceGrade,
    currency: f.currency,
    deployment_model: f.deploymentModel,
    provider_label: f.providerLabel.trim() || "E0-RAG-Provider",
    gpu_hourly_rate: String(f.gpuHourlyRate),
    rate_currency: f.rateCurrency,
    fx_rate_to_target: f.rateCurrency === f.currency ? "1" : String(f.fxRateToTarget),
    billed_hours_per_month: String(f.billedHoursPerMonth),
    committed_discount_fraction: String(f.committedDiscountFraction),
    egress_and_storage_monthly: String(f.egressAndStorageMonthly),
    platform_fee_monthly: String(f.platformFeeMonthly),
    vector_db_monthly_cost: String(f.vectorDbMonthlyCost),
    vector_db_evidence_grade: f.rentalEvidenceGrade,
    rental_includes_power: true,
    rental_evidence_grade: f.rentalEvidenceGrade,
    additional_cost_items: additionalCostItems,
    target_margin_fraction: String(f.targetMarginFraction),
    customer_baseline: {
      currency: f.currency,
      projected_equivalent_monthly: String(f.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: f.baselineConfirmedInvoice,
      evidence_grade: f.baselineEvidenceGrade,
    },
  };
}

// =========================================================================
// STRICT L2-SAFE CSV EXPORT FOR WORKLOAD RESULTS
// =========================================================================

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function formatWorkloadSummaryCsv(rows: Array<Record<string, string | number | boolean | null>>): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  return [
    headers.map(csvEscape).join(","),
    ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(",")),
  ].join("\n");
}
