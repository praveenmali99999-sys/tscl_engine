/**
 * TypeScript contract & client for TharScale tscl_engine FastAPI v1.
 * Includes a deterministic preview fallback when the FastAPI backend is offline,
 * clearly tagged as client-preview mode.
 */

export type DisclosureMode = "L2_CUSTOMER_AUTHORIZED" | "L4_CONFIDENTIAL_FOUNDER";

export interface VoiceAIScenarioForm {
  scenarioName: string;
  currency: "INR" | "USD";
  monthlyAudioMinutes: number;
  operatingHoursPerMonth: number;
  peakToAverageRatio: number;
  gpuSkuName: string;
  gpuVramGb: number;
  gpuTdpWatts: number;
  streamsPerGpuAtSla: number;
  modelVramGb: number;
  kvCacheGbPerStream: number;
  vramHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyExtraGpus: number;
  gpuHourlyRateUsd: number;
  fxRateUsdToTarget: number;
  billedHoursPerMonth: number;
  committedDiscountFraction: number;
  egressStorageMonthly: number;
  platformFeeMonthly: number;
  telecomMonthly: number;
  opsSupportMonthly: number;
  targetMarginFraction: number;
  comparableBaselineMonthly: number;
  baselineConfirmedInvoice: boolean;
}

export interface ComputedScenarioSummary {
  scenarioName: string;
  sourceMode: "API_V1_BACKEND" | "CLIENT_PREVIEW_MIRROR";
  feasible: boolean;
  infeasibilityReason: string | null;
  currency: "INR" | "USD";
  avgStreams: number;
  peakStreams: number;
  allocatedActiveGpus: number;
  totalAllocatedGpus: number;
  allocatedServers: number;
  rentalCostMonthly: number;
  fullDeliveryCostMonthly: number;
  unitDeliveryCost: number;
  sellingPriceMonthly: number;
  sellingUnitPrice: number;
  grossMarginMonthly: number;
  achievedMarginPct: number;
  comparableBaselineMonthly: number;
  customerSavingsMonthly: number;
  customerSavingsPct: number;
  mathGate: "PASSED" | "FAILED";
  engineeringGate: "UNVERIFIED";
  commercialGate: "UNVERIFIED";
  founderApproval: "PENDING";
}

export const INITIAL_E0_FIXTURE: VoiceAIScenarioForm = {
  scenarioName: "E0-VoiceAI-Pilot-Base",
  currency: "INR",
  monthlyAudioMinutes: 600000,
  operatingHoursPerMonth: 730,
  peakToAverageRatio: 3.0,
  gpuSkuName: "E0-GPU-48G-NoMIG",
  gpuVramGb: 48,
  gpuTdpWatts: 350,
  streamsPerGpuAtSla: 20,
  modelVramGb: 18,
  kvCacheGbPerStream: 0.25,
  vramHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyExtraGpus: 1,
  gpuHourlyRateUsd: 1.25,
  fxRateUsdToTarget: 84,
  billedHoursPerMonth: 730,
  committedDiscountFraction: 0.0,
  egressStorageMonthly: 15000,
  platformFeeMonthly: 10000,
  telecomMonthly: 60000,
  opsSupportMonthly: 80000,
  targetMarginFraction: 0.25,
  comparableBaselineMonthly: 1500000,
  baselineConfirmedInvoice: false,
};

export function computeLocalPreview(f: VoiceAIScenarioForm): ComputedScenarioSummary {
  const usableVram = f.gpuVramGb * (1 - f.vramHeadroomFraction);
  const avgStreams = f.monthlyAudioMinutes / (f.operatingHoursPerMonth * 60);
  const peakStreams = Math.ceil(avgStreams * f.peakToAverageRatio);

  if (f.modelVramGb + f.kvCacheGbPerStream > usableVram) {
    return {
      scenarioName: f.scenarioName,
      sourceMode: "CLIENT_PREVIEW_MIRROR",
      feasible: false,
      infeasibilityReason: `Model + 1 stream VRAM exceeds usable GPU VRAM (${usableVram.toFixed(1)} GB).`,
      currency: f.currency,
      avgStreams,
      peakStreams,
      allocatedActiveGpus: 0,
      totalAllocatedGpus: 0,
      allocatedServers: 0,
      rentalCostMonthly: 0,
      fullDeliveryCostMonthly: 0,
      unitDeliveryCost: 0,
      sellingPriceMonthly: 0,
      sellingUnitPrice: 0,
      grossMarginMonthly: 0,
      achievedMarginPct: 0,
      comparableBaselineMonthly: f.comparableBaselineMonthly,
      customerSavingsMonthly: 0,
      customerSavingsPct: 0,
      mathGate: "FAILED",
      engineeringGate: "UNVERIFIED",
      commercialGate: "UNVERIFIED",
      founderApproval: "PENDING",
    };
  }

  let effStreamsPerGpu = f.streamsPerGpuAtSla * f.targetUtilizationCap;
  if (f.kvCacheGbPerStream > 0) {
    const vramCapStreams = Math.floor((usableVram - f.modelVramGb) / f.kvCacheGbPerStream);
    effStreamsPerGpu = Math.min(effStreamsPerGpu, vramCapStreams);
  }

  const allocatedActiveGpus = Math.ceil(peakStreams / effStreamsPerGpu);
  const totalAllocatedGpus = allocatedActiveGpus + f.redundancyExtraGpus;
  const allocatedServers = Math.ceil(totalAllocatedGpus / f.gpusPerServer);

  const fx = f.currency === "USD" ? 1 : f.fxRateUsdToTarget;
  const netHourlyTarget = f.gpuHourlyRateUsd * (1 - f.committedDiscountFraction) * fx;
  const rentalCostMonthly =
    totalAllocatedGpus * f.billedHoursPerMonth * netHourlyTarget +
    f.egressStorageMonthly +
    f.platformFeeMonthly;

  const fullDeliveryCostMonthly = rentalCostMonthly + f.telecomMonthly + f.opsSupportMonthly;
  const unitDeliveryCost = fullDeliveryCostMonthly / f.monthlyAudioMinutes;

  const margin = Math.min(0.95, Math.max(0, f.targetMarginFraction));
  const sellingPriceMonthly = fullDeliveryCostMonthly / (1 - margin);
  const sellingUnitPrice = sellingPriceMonthly / f.monthlyAudioMinutes;
  const grossMarginMonthly = sellingPriceMonthly - fullDeliveryCostMonthly;
  const achievedMarginPct = sellingPriceMonthly > 0 ? (grossMarginMonthly / sellingPriceMonthly) * 100 : 0;

  const customerSavingsMonthly = f.comparableBaselineMonthly - sellingPriceMonthly;
  const customerSavingsPct =
    f.comparableBaselineMonthly > 0
      ? (customerSavingsMonthly / f.comparableBaselineMonthly) * 100
      : 0;

  return {
    scenarioName: f.scenarioName,
    sourceMode: "CLIENT_PREVIEW_MIRROR",
    feasible: true,
    infeasibilityReason: null,
    currency: f.currency,
    avgStreams,
    peakStreams,
    allocatedActiveGpus,
    totalAllocatedGpus,
    allocatedServers,
    rentalCostMonthly,
    fullDeliveryCostMonthly,
    unitDeliveryCost,
    sellingPriceMonthly,
    sellingUnitPrice,
    grossMarginMonthly,
    achievedMarginPct,
    comparableBaselineMonthly: f.comparableBaselineMonthly,
    customerSavingsMonthly,
    customerSavingsPct,
    mathGate: "PASSED",
    engineeringGate: "UNVERIFIED",
    commercialGate: "UNVERIFIED",
    founderApproval: "PENDING",
  };
}

export async function runViaBackendOrFallback(
  f: VoiceAIScenarioForm
): Promise<ComputedScenarioSummary> {
  const apiBase = process.env.NEXT_PUBLIC_TSCL_API_URL || "http://localhost:8000";
  const payload = {
    scenario_name: f.scenarioName,
    currency: f.currency,
    deployment_model: "THIRD_PARTY_RENTAL",
    monthly_audio_minutes: String(f.monthlyAudioMinutes),
    operating_hours_per_month: String(f.operatingHoursPerMonth),
    peak_to_average_ratio: String(f.peakToAverageRatio),
    demand_evidence_grade: "E0",
    candidate_gpu: {
      sku_name: f.gpuSkuName,
      architecture: "Editable-Spec",
      vram_gb: String(f.gpuVramGb),
      memory_bandwidth_gbps: "864",
      tdp_watts: String(f.gpuTdpWatts),
      supported_precisions: ["FP16", "BF16", "FP8", "INT8"],
      supports_mig: false,
      evidence_grade: "E0",
    },
    required_precision: "FP8",
    streams_per_gpu_at_sla: String(f.streamsPerGpuAtSla),
    model_vram_footprint_gb: String(f.modelVramGb),
    kv_cache_gb_per_stream: String(f.kvCacheGbPerStream),
    vram_safety_headroom_fraction: String(f.vramHeadroomFraction),
    target_utilization_cap: String(f.targetUtilizationCap),
    gpus_per_server: f.gpusPerServer,
    redundancy_extra_gpus: f.redundancyExtraGpus,
    workload_evidence_grade: "E0",
    provider_label: "Editable-Cloud-Provider",
    gpu_hourly_rate: String(f.gpuHourlyRateUsd),
    rate_currency: "USD",
    fx_rate_to_target: f.currency === "USD" ? "1" : String(f.fxRateUsdToTarget),
    billed_hours_per_month: String(f.billedHoursPerMonth),
    committed_discount_fraction: String(f.committedDiscountFraction),
    egress_and_storage_monthly: String(f.egressStorageMonthly),
    platform_fee_monthly: String(f.platformFeeMonthly),
    rental_includes_power: true,
    rental_evidence_grade: "E0",
    additional_cost_items: [
      {
        cost_id: "telecom_sip",
        category: "BANDWIDTH_TELECOM",
        description: "Telecom & SIP",
        monthly_amount: String(f.telecomMonthly),
        includes_power: false,
        evidence_grade: "E0",
      },
      {
        cost_id: "ops_sre",
        category: "OPERATIONS_SUPPORT",
        description: "Ops & Engineering",
        monthly_amount: String(f.opsSupportMonthly),
        includes_power: false,
        evidence_grade: "E0",
      },
    ],
    target_margin_fraction: String(f.targetMarginFraction),
    customer_baseline: {
      currency: f.currency,
      projected_equivalent_monthly: String(f.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: f.baselineConfirmedInvoice,
      evidence_grade: "E0",
    },
  };

  try {
    const resp = await fetch(`${apiBase}/api/v1/workflows/voice-ai-pilot`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      return computeLocalPreview(f);
    }
    const data = await resp.json();
    const p = data.pricing_l4;
    return {
      scenarioName: data.scenario_name,
      sourceMode: "API_V1_BACKEND",
      feasible: Boolean(data.compute_sizing?.feasible),
      infeasibilityReason: data.compute_sizing?.infeasibility_reasons?.[0] ?? null,
      currency: f.currency,
      avgStreams: Number(data.average_concurrent_streams),
      peakStreams: Number(data.peak_concurrent_streams),
      allocatedActiveGpus: Number(data.compute_sizing?.allocated_active_gpus ?? 0),
      totalAllocatedGpus: Number(data.compute_sizing?.total_allocated_gpus ?? 0),
      allocatedServers: Number(data.compute_sizing?.allocated_servers ?? 0),
      rentalCostMonthly: Number(data.rental_economics?.total_monthly_rental_cost ?? 0),
      fullDeliveryCostMonthly: Number(p?.full_delivery_cost_monthly ?? 0),
      unitDeliveryCost: Number(p?.unit_delivery_cost ?? 0),
      sellingPriceMonthly: Number(p?.selling_price_monthly ?? 0),
      sellingUnitPrice: Number(p?.selling_unit_price ?? 0),
      grossMarginMonthly: Number(p?.gross_margin_monthly ?? 0),
      achievedMarginPct: Number(p?.achieved_gross_margin_fraction ?? 0) * 100,
      comparableBaselineMonthly: Number(p?.comparable_baseline_monthly ?? f.comparableBaselineMonthly),
      customerSavingsMonthly: Number(p?.customer_savings_monthly ?? 0),
      customerSavingsPct: Number(p?.customer_savings_fraction ?? 0) * 100,
      mathGate: data.governance?.mathematical_validation === "PASSED" ? "PASSED" : "FAILED",
      engineeringGate: "UNVERIFIED",
      commercialGate: "UNVERIFIED",
      founderApproval: "PENDING",
    };
  } catch {
    return computeLocalPreview(f);
  }
}
