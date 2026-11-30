/**
 * Strict L1 Public Engineering Models & Synthetic E0 Reference Fixtures.
 *
 * SECURITY BOUNDARY:
 * This module contains ONLY public engineering sizing, facility power/thermal,
 * workload profiles, architecture trade-off, and state-comparison models.
 * It intentionally excludes ALL L4 confidential commercial pricing, margins,
 * vendor quotations, customer records, and financial appraisal logic.
 *
 * All catalogue values and presets are explicitly tagged as synthetic E0/E1
 * demonstration fixtures and must never be represented as measured E4 telemetry
 * or commercial quotations.
 */

export type PrecisionFormat = "FP64" | "FP32" | "FP16" | "BF16" | "FP8" | "INT8";
export type RedundancyMode = "NONE" | "GPU_N_PLUS_K" | "NODE_N_PLUS_1";
export type EvidenceGrade = "E0" | "E1" | "E2" | "E3" | "E4" | "E5";

export interface PublicGPUSpec {
  skuId: string;
  skuName: string;
  architecture: string;
  vramGb: number;
  memoryBandwidthGbps: number;
  tdpWatts: number;
  supportedPrecisions: PrecisionFormat[];
  supportsMig: boolean;
  migProfiles: Record<string, number>;
  evidenceGrade: EvidenceGrade;
  sourceLabel: string;
  notes: string;
}

export interface WorkloadProfile {
  workloadId: string;
  name: string;
  category: string;
  summary: string;
  sovereignUseCases: string[];
  requiredPrecision: PrecisionFormat;
  defaultPeakStreams: number;
  defaultStreamsPerGpuAtSla: number;
  defaultModelVramGb: number;
  defaultKvCacheGbPerStream: number;
  defaultUtilizationCap: number;
  allowTensorParallel: boolean;
  readinessLabel: string;
}

export interface ComputeSizingInput {
  requiredPrecision: PrecisionFormat;
  peakConcurrentStreams: number;
  streamsPerGpuAtSla: number;
  modelVramFootprintGb: number;
  kvCacheGbPerStream: number;
  vramSafetyHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyMode: RedundancyMode;
  redundancyExtraGpus: number;
  requireMigProfile: string;
  allowTensorParallel: boolean;
}

export interface ComputeSizingOutput {
  skuId: string;
  skuName: string;
  feasible: boolean;
  infeasibilityReasons: string[];
  warnings: string[];
  usableVramPerGpuGb: number;
  effectiveStreamsPerGpu: number;
  rawGpusRequired: number;
  allocatedActiveGpus: number;
  redundancyGpus: number;
  totalAllocatedGpus: number;
  activeServers: number;
  redundancyServers: number;
  allocatedServers: number;
  achievedUtilizationPct: number;
  totalGpuTdpKw: number;
  evidenceGrade: EvidenceGrade;
}

export interface PublicDecisionInput {
  scenarioName: string;
  monthlyAudioMinutes: number;
  operatingHoursPerMonth: number;
  peakToAverageRatio: number;
  gpuSkuId: string;
  streamsPerGpuAtSla: number;
  modelVramFootprintGb: number;
  kvCacheGbPerStream: number;
  vramHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyMode: RedundancyMode;
  redundancyExtraGpus: number;
  gpuLoadFactor: number;
  hostOverheadWattsPerServer: number;
  networkAndStorageKw: number;
  basePue: number;
  ambientTempC: number;
  referenceTempC: number;
  pueTempSlopePerC: number;
  wueLitersPerKwh: number;
}

export interface PublicDecisionOutput {
  scenarioName: string;
  timestampIso: string;
  gpuSkuName: string;
  feasible: boolean;
  infeasibilityReasons: string[];
  warnings: string[];
  avgConcurrentStreams: number;
  peakConcurrentStreams: number;
  allocatedActiveGpus: number;
  redundancyGpus: number;
  totalAllocatedGpus: number;
  allocatedServers: number;
  gpuItLoadKw: number;
  hostItLoadKw: number;
  totalItLoadKw: number;
  effectivePue: number;
  coolingAndAuxLoadKw: number;
  totalFacilityLoadKw: number;
  monthlyItEnergyKwh: number;
  monthlyFacilityEnergyKwh: number;
  monthlyWaterLiters: number;
  evidenceLabel: string;
}

/**
 * Public synthetic/datasheet GPU reference catalogue.
 * Explicitly tagged E0/E1 — never vendor quotations or measured E4 telemetry.
 */
export const PUBLIC_GPU_CATALOGUE: PublicGPUSpec[] = [
  {
    skuId: "e0-ada-48g",
    skuName: "Ada-Class 48GB PCIe (Synthetic E0)",
    architecture: "Ada-Class Reference",
    vramGb: 48,
    memoryBandwidthGbps: 864,
    tdpWatts: 350,
    supportedPrecisions: ["FP32", "FP16", "BF16", "FP8", "INT8"],
    supportsMig: false,
    migProfiles: {},
    evidenceGrade: "E0",
    sourceLabel: "Synthetic E0 engineering reference fixture",
    notes: "Air-cooled inference reference class; hardware MIG is not supported.",
  },
  {
    skuId: "e1-hopper-80g",
    skuName: "Hopper-Class 80GB SXM (Datasheet E1)",
    architecture: "Hopper-Class Reference",
    vramGb: 80,
    memoryBandwidthGbps: 3350,
    tdpWatts: 700,
    supportedPrecisions: ["FP64", "FP32", "FP16", "BF16", "FP8", "INT8"],
    supportsMig: true,
    migProfiles: {
      "1g.10gb": 10,
      "2g.20gb": 20,
      "3g.40gb": 40,
      "7g.80gb": 80,
    },
    evidenceGrade: "E1",
    sourceLabel: "Public datasheet parameter reference (unverified lab throughput)",
    notes: "Supports hardware MIG partitioning and FP64/FP8 acceleration.",
  },
  {
    skuId: "e1-hopper-141g",
    skuName: "HBM3e-Class 141GB SXM (Datasheet E1)",
    architecture: "Hopper-HBM3e Reference",
    vramGb: 141,
    memoryBandwidthGbps: 4800,
    tdpWatts: 700,
    supportedPrecisions: ["FP64", "FP32", "FP16", "BF16", "FP8", "INT8"],
    supportsMig: true,
    migProfiles: {
      "1g.18gb": 18,
      "2g.35gb": 35,
      "3g.71gb": 71,
      "7g.141gb": 141,
    },
    evidenceGrade: "E1",
    sourceLabel: "Public datasheet parameter reference (unverified lab throughput)",
    notes: "High memory capacity for large-context LLMs and multi-tenant MIG slices.",
  },
  {
    skuId: "e0-workstation-96g",
    skuName: "Dense-Inference 96GB PCIe (Synthetic E0)",
    architecture: "Next-Gen Reference",
    vramGb: 96,
    memoryBandwidthGbps: 1792,
    tdpWatts: 600,
    supportedPrecisions: ["FP32", "FP16", "BF16", "FP8", "INT8"],
    supportsMig: true,
    migProfiles: {
      "1g.24gb": 24,
      "2g.48gb": 48,
      "4g.96gb": 96,
    },
    evidenceGrade: "E0",
    sourceLabel: "Synthetic E0 engineering reference fixture",
    notes: "High-VRAM PCIe reference class for single-GPU 70B FP8 inference testing.",
  },
];

export const PUBLIC_WORKLOAD_PROFILES: WorkloadProfile[] = [
  {
    workloadId: "WL-01",
    name: "Real-Time Voice AI & Contact-Centre Streaming",
    category: "Low-Latency Streaming Inference",
    summary:
      "End-to-end Indian-language ASR + conversational LLM + neural TTS pipelines requiring bounded jitter and predictable concurrent stream capacity.",
    sovereignUseCases: [
      "BFSI multilingual voice banking & KYC triage",
      "Healthcare appointment & triage voice agents",
      "Enterprise vernacular customer support",
    ],
    requiredPrecision: "FP8",
    defaultPeakStreams: 42,
    defaultStreamsPerGpuAtSla: 20,
    defaultModelVramGb: 18,
    defaultKvCacheGbPerStream: 0.25,
    defaultUtilizationCap: 0.85,
    allowTensorParallel: false,
    readinessLabel: "Interactive Engineering Demo (E0)",
  },
  {
    workloadId: "WL-02",
    name: "Sovereign Enterprise LLM Inference (70B Class)",
    category: "Generative AI Inference",
    summary:
      "Dedicated single-tenant inference for regulated enterprise copilots where prompts, embeddings, and weights remain inside Indian jurisdiction.",
    sovereignUseCases: [
      "Scheduled bank policy & credit-memo synthesis",
      "Public-sector regulatory drafting assistants",
      "Defence & critical-infrastructure air-gapped copilots",
    ],
    requiredPrecision: "BF16",
    defaultPeakStreams: 16,
    defaultStreamsPerGpuAtSla: 8,
    defaultModelVramGb: 72,
    defaultKvCacheGbPerStream: 1.5,
    defaultUtilizationCap: 0.8,
    allowTensorParallel: true,
    readinessLabel: "Interactive Engineering Demo (E0)",
  },
  {
    workloadId: "WL-03",
    name: "RAG & Sovereign Document Intelligence",
    category: "Retrieval & Extraction",
    summary:
      "High-throughput OCR, multilingual embedding generation, vector retrieval, and grounded citation synthesis for legal, audit, and compliance corpora.",
    sovereignUseCases: [
      "Automated SEBI/RBI compliance review pipelines",
      "Land-record & court-archive digitization",
      "Enterprise contract & procurement intelligence",
    ],
    requiredPrecision: "FP16",
    defaultPeakStreams: 30,
    defaultStreamsPerGpuAtSla: 15,
    defaultModelVramGb: 24,
    defaultKvCacheGbPerStream: 0.5,
    defaultUtilizationCap: 0.85,
    allowTensorParallel: false,
    readinessLabel: "Interactive Engineering Demo (E0)",
  },
  {
    workloadId: "WL-04",
    name: "Computer Vision & Industrial Quality Inspection",
    category: "Edge-to-Core Vision",
    summary:
      "Multi-stream video analytics and defect detection for manufacturing, solar-plant thermography, and logistics infrastructure.",
    sovereignUseCases: [
      "Utility-scale solar array thermal anomaly detection",
      "Automated assembly-line optical QA",
      "Port & warehouse safety telemetry",
    ],
    requiredPrecision: "INT8",
    defaultPeakStreams: 64,
    defaultStreamsPerGpuAtSla: 32,
    defaultModelVramGb: 12,
    defaultKvCacheGbPerStream: 0.15,
    defaultUtilizationCap: 0.85,
    allowTensorParallel: false,
    readinessLabel: "Interactive Engineering Demo (E0)",
  },
  {
    workloadId: "WL-05",
    name: "Domain Fine-Tuning & LoRA Adaptation Clusters",
    category: "Managed Training & Post-Training",
    summary:
      "Deterministic multi-GPU fine-tuning, DPO alignment, and evaluation harnesses for Indic domain models without transferring proprietary datasets offshore.",
    sovereignUseCases: [
      "Indic clinical & pharma domain adaptation",
      "Codebase-specific engineering assistants",
      "Sector-specific fraud & risk classifiers",
    ],
    requiredPrecision: "BF16",
    defaultPeakStreams: 8,
    defaultStreamsPerGpuAtSla: 2,
    defaultModelVramGb: 64,
    defaultKvCacheGbPerStream: 2.0,
    defaultUtilizationCap: 0.9,
    allowTensorParallel: true,
    readinessLabel: "Planned Validation (E0)",
  },
  {
    workloadId: "WL-06",
    name: "Scientific & Sovereign FP64 Simulation",
    category: "High-Performance Computing",
    summary:
      "Double-precision (FP64) engineering simulations for weather modelling, computational fluid dynamics, energy-grid stability, and materials research.",
    sovereignUseCases: [
      "Monsoon & regional renewable irradiance forecasting",
      "Subsurface & reservoir engineering simulation",
      "Aerospace & structural finite-element analysis",
    ],
    requiredPrecision: "FP64",
    defaultPeakStreams: 4,
    defaultStreamsPerGpuAtSla: 1,
    defaultModelVramGb: 40,
    defaultKvCacheGbPerStream: 2.0,
    defaultUtilizationCap: 0.95,
    allowTensorParallel: true,
    readinessLabel: "Planned Validation (E0)",
  },
];

export const INITIAL_DECISION_DEMO: PublicDecisionInput = {
  scenarioName: "E0-VoiceAI-Sandbox-Base",
  monthlyAudioMinutes: 600000,
  operatingHoursPerMonth: 730,
  peakToAverageRatio: 3.0,
  gpuSkuId: "e0-ada-48g",
  streamsPerGpuAtSla: 20,
  modelVramFootprintGb: 18,
  kvCacheGbPerStream: 0.25,
  vramHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "GPU_N_PLUS_K",
  redundancyExtraGpus: 1,
  gpuLoadFactor: 0.8,
  hostOverheadWattsPerServer: 500,
  networkAndStorageKw: 0.4,
  basePue: 1.28,
  ambientTempC: 42,
  referenceTempC: 35,
  pueTempSlopePerC: 0.012,
  wueLitersPerKwh: 0.0,
};

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

/**
 * Deterministic public demonstration sizing model mirroring physical screening rules:
 * precision check, MIG hardware check, VRAM fit check, integer GPU/server ceiling,
 * strict zero-demand handling, and explicit GPU N+k or Node N+1 failure-domain redundancy.
 */
export function evaluateGpuSizingDemo(
  gpu: PublicGPUSpec,
  inp: ComputeSizingInput
): ComputeSizingOutput {
  const infeasibilityReasons: string[] = [];
  const warnings: string[] = [];

  if (!gpu.supportedPrecisions.includes(inp.requiredPrecision)) {
    infeasibilityReasons.push(
      `${gpu.skuName} does not support required precision ${inp.requiredPrecision}.`
    );
  }

  let effectiveVramGb = gpu.vramGb;
  if (inp.requireMigProfile && inp.requireMigProfile !== "NONE") {
    if (!gpu.supportsMig) {
      infeasibilityReasons.push(
        `${gpu.skuName} does not support hardware MIG (requested ${inp.requireMigProfile}).`
      );
    } else if (!(inp.requireMigProfile in gpu.migProfiles)) {
      infeasibilityReasons.push(
        `${gpu.skuName} does not support MIG profile ${inp.requireMigProfile}.`
      );
    } else {
      effectiveVramGb = gpu.migProfiles[inp.requireMigProfile];
    }
  }

  const usableVramPerGpuGb = roundTo(
    effectiveVramGb * (1 - inp.vramSafetyHeadroomFraction),
    2
  );

  if (!inp.allowTensorParallel) {
    if (inp.modelVramFootprintGb > usableVramPerGpuGb) {
      infeasibilityReasons.push(
        `Model static VRAM (${inp.modelVramFootprintGb} GB) exceeds usable per-GPU VRAM (${usableVramPerGpuGb} GB) with tensor parallel disabled.`
      );
    } else if (
      inp.peakConcurrentStreams > 0 &&
      inp.modelVramFootprintGb + inp.kvCacheGbPerStream > usableVramPerGpuGb
    ) {
      infeasibilityReasons.push(
        `Model + 1 stream KV cache (${roundTo(inp.modelVramFootprintGb + inp.kvCacheGbPerStream, 2)} GB) exceeds usable per-GPU VRAM (${usableVramPerGpuGb} GB).`
      );
    }
  }

  const feasible = infeasibilityReasons.length === 0;
  let effectiveStreamsPerGpu = inp.streamsPerGpuAtSla * inp.targetUtilizationCap;

  if (feasible && !inp.allowTensorParallel && inp.kvCacheGbPerStream > 0) {
    const vramCapStreams = Math.floor(
      (usableVramPerGpuGb - inp.modelVramFootprintGb) / inp.kvCacheGbPerStream
    );
    if (vramCapStreams < effectiveStreamsPerGpu) {
      effectiveStreamsPerGpu = vramCapStreams;
      warnings.push(
        `Per-GPU concurrency capped by VRAM to ${vramCapStreams} streams (below SLA utilization cap).`
      );
    }
  }

  if (!feasible) {
    return {
      skuId: gpu.skuId,
      skuName: gpu.skuName,
      feasible: false,
      infeasibilityReasons,
      warnings,
      usableVramPerGpuGb,
      effectiveStreamsPerGpu: roundTo(effectiveStreamsPerGpu, 2),
      rawGpusRequired: 0,
      allocatedActiveGpus: 0,
      redundancyGpus: 0,
      totalAllocatedGpus: 0,
      activeServers: 0,
      redundancyServers: 0,
      allocatedServers: 0,
      achievedUtilizationPct: 0,
      totalGpuTdpKw: 0,
      evidenceGrade: gpu.evidenceGrade,
    };
  }

  if (inp.peakConcurrentStreams <= 0) {
    warnings.push("Zero demand entered: zero active and redundancy GPUs allocated.");
    return {
      skuId: gpu.skuId,
      skuName: gpu.skuName,
      feasible: true,
      infeasibilityReasons: [],
      warnings,
      usableVramPerGpuGb,
      effectiveStreamsPerGpu: roundTo(effectiveStreamsPerGpu, 2),
      rawGpusRequired: 0,
      allocatedActiveGpus: 0,
      redundancyGpus: 0,
      totalAllocatedGpus: 0,
      activeServers: 0,
      redundancyServers: 0,
      allocatedServers: 0,
      achievedUtilizationPct: 0,
      totalGpuTdpKw: 0,
      evidenceGrade: gpu.evidenceGrade,
    };
  }

  if (effectiveStreamsPerGpu <= 0) {
    return {
      skuId: gpu.skuId,
      skuName: gpu.skuName,
      feasible: false,
      infeasibilityReasons: ["Effective streams per GPU must be > 0."],
      warnings,
      usableVramPerGpuGb,
      effectiveStreamsPerGpu: 0,
      rawGpusRequired: 0,
      allocatedActiveGpus: 0,
      redundancyGpus: 0,
      totalAllocatedGpus: 0,
      activeServers: 0,
      redundancyServers: 0,
      allocatedServers: 0,
      achievedUtilizationPct: 0,
      totalGpuTdpKw: 0,
      evidenceGrade: gpu.evidenceGrade,
    };
  }

  const rawByConcurrency = inp.peakConcurrentStreams / effectiveStreamsPerGpu;
  let rawGpusRequired = rawByConcurrency;

  if (inp.allowTensorParallel) {
    const totalVram =
      inp.modelVramFootprintGb + inp.peakConcurrentStreams * inp.kvCacheGbPerStream;
    const rawByVram = totalVram / usableVramPerGpuGb;
    rawGpusRequired = Math.max(rawByConcurrency, rawByVram);
  }

  const allocatedActiveGpus = Math.ceil(rawGpusRequired);
  const activeServers = Math.ceil(allocatedActiveGpus / inp.gpusPerServer);

  let redundancyGpus = 0;
  let totalAllocatedGpus = allocatedActiveGpus;
  let allocatedServers = activeServers;
  let redundancyServers = 0;

  if (inp.redundancyMode === "NODE_N_PLUS_1") {
    redundancyServers = 1;
    allocatedServers = activeServers + 1;
    redundancyGpus = inp.gpusPerServer;
    totalAllocatedGpus = allocatedActiveGpus + redundancyGpus;
  } else if (inp.redundancyMode === "GPU_N_PLUS_K") {
    redundancyGpus = Math.max(0, Math.floor(inp.redundancyExtraGpus));
    totalAllocatedGpus = allocatedActiveGpus + redundancyGpus;
    allocatedServers = Math.ceil(totalAllocatedGpus / inp.gpusPerServer);
    redundancyServers = Math.max(0, allocatedServers - activeServers);
  }

  const achievedUtilizationPct = roundTo(
    (inp.peakConcurrentStreams / (allocatedActiveGpus * inp.streamsPerGpuAtSla)) * 100,
    1
  );
  const totalGpuTdpKw = roundTo((totalAllocatedGpus * gpu.tdpWatts) / 1000, 3);

  return {
    skuId: gpu.skuId,
    skuName: gpu.skuName,
    feasible: true,
    infeasibilityReasons: [],
    warnings,
    usableVramPerGpuGb,
    effectiveStreamsPerGpu: roundTo(effectiveStreamsPerGpu, 2),
    rawGpusRequired: roundTo(rawGpusRequired, 3),
    allocatedActiveGpus,
    redundancyGpus,
    totalAllocatedGpus,
    activeServers,
    redundancyServers,
    allocatedServers,
    achievedUtilizationPct,
    totalGpuTdpKw,
    evidenceGrade: gpu.evidenceGrade,
  };
}

/**
 * Public Decision Lab technical & energy sizing calculator (zero L4 pricing/margin data).
 */
export function evaluatePublicDecisionDemo(
  inp: PublicDecisionInput
): PublicDecisionOutput {
  const gpu =
    PUBLIC_GPU_CATALOGUE.find((g) => g.skuId === inp.gpuSkuId) ?? PUBLIC_GPU_CATALOGUE[0];

  const avgStreams =
    inp.monthlyAudioMinutes <= 0 || inp.operatingHoursPerMonth <= 0
      ? 0
      : inp.monthlyAudioMinutes / (inp.operatingHoursPerMonth * 60);
  const peakStreams =
    avgStreams <= 0 ? 0 : Math.ceil(avgStreams * Math.max(1, inp.peakToAverageRatio));

  const sizing = evaluateGpuSizingDemo(gpu, {
    requiredPrecision: "FP8",
    peakConcurrentStreams: peakStreams,
    streamsPerGpuAtSla: inp.streamsPerGpuAtSla,
    modelVramFootprintGb: inp.modelVramFootprintGb,
    kvCacheGbPerStream: inp.kvCacheGbPerStream,
    vramSafetyHeadroomFraction: inp.vramHeadroomFraction,
    targetUtilizationCap: inp.targetUtilizationCap,
    gpusPerServer: inp.gpusPerServer,
    redundancyMode: inp.redundancyMode,
    redundancyExtraGpus: inp.redundancyExtraGpus,
    requireMigProfile: "NONE",
    allowTensorParallel: false,
  });

  const warnings = [...sizing.warnings];
  const deltaT = Math.max(0, inp.ambientTempC - inp.referenceTempC);
  const effectivePue = roundTo(inp.basePue + deltaT * inp.pueTempSlopePerC, 4);

  if (deltaT > 0 && inp.pueTempSlopePerC > 0) {
    warnings.push(
      `Thermal derating active (+${roundTo(deltaT, 1)} °C above reference): effective PUE shifted from ${inp.basePue.toFixed(2)} to ${effectivePue.toFixed(3)}.`
    );
  }

  const gpuItLoadKw = sizing.feasible
    ? (sizing.totalAllocatedGpus * gpu.tdpWatts * inp.gpuLoadFactor) / 1000
    : 0;
  const hostItLoadKw = sizing.feasible
    ? (sizing.allocatedServers * inp.hostOverheadWattsPerServer) / 1000
    : 0;
  const totalItLoadKw =
    sizing.feasible && sizing.totalAllocatedGpus > 0
      ? gpuItLoadKw + hostItLoadKw + inp.networkAndStorageKw
      : 0;

  const totalFacilityLoadKw = totalItLoadKw * effectivePue;
  const coolingAndAuxLoadKw = totalFacilityLoadKw - totalItLoadKw;
  const monthlyItEnergyKwh = totalItLoadKw * inp.operatingHoursPerMonth;
  const monthlyFacilityEnergyKwh = totalFacilityLoadKw * inp.operatingHoursPerMonth;
  const monthlyWaterLiters = monthlyItEnergyKwh * inp.wueLitersPerKwh;

  return {
    scenarioName: inp.scenarioName || "Untitled-E0-Scenario",
    timestampIso: new Date().toISOString(),
    gpuSkuName: gpu.skuName,
    feasible: sizing.feasible,
    infeasibilityReasons: sizing.infeasibilityReasons,
    warnings,
    avgConcurrentStreams: roundTo(avgStreams, 2),
    peakConcurrentStreams: peakStreams,
    allocatedActiveGpus: sizing.allocatedActiveGpus,
    redundancyGpus: sizing.redundancyGpus,
    totalAllocatedGpus: sizing.totalAllocatedGpus,
    allocatedServers: sizing.allocatedServers,
    gpuItLoadKw: roundTo(gpuItLoadKw, 3),
    hostItLoadKw: roundTo(hostItLoadKw, 3),
    totalItLoadKw: roundTo(totalItLoadKw, 3),
    effectivePue,
    coolingAndAuxLoadKw: roundTo(coolingAndAuxLoadKw, 3),
    totalFacilityLoadKw: roundTo(totalFacilityLoadKw, 3),
    monthlyItEnergyKwh: roundTo(monthlyItEnergyKwh, 1),
    monthlyFacilityEnergyKwh: roundTo(monthlyFacilityEnergyKwh, 1),
    monthlyWaterLiters: roundTo(monthlyWaterLiters, 1),
    evidenceLabel: "UNVERIFIED DEMONSTRATION (E0 Synthetic Fixture — L1 Public)",
  };
}
