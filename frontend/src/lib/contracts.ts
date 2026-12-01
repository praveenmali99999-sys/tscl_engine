/**
 * Shared TypeScript contracts, validation, payload builders, synthetic E0 fixtures,
 * and CSV/JSON export formatters aligned 1:1 with tscl_engine FastAPI v1 Pydantic v2 schemas.
 *
 * GOVERNANCE NOTICE (TSCL-DEV-002 / DEC-025):
 * - All default values are synthetic E0 test fixtures only.
 * - No hardcoded approved capacity, tariff, or site-winner assumptions exist here.
 */

export type DisclosureMode = "L2_CUSTOMER_AUTHORIZED" | "L4_CONFIDENTIAL_FOUNDER";
export type CurrencyCode = "INR" | "USD" | "EUR";
export type DeploymentModel = "THIRD_PARTY_RENTAL" | "COLOCATION_POD" | "OWNED_FACILITY";
export type PrecisionFormat =
  | "FP64"
  | "FP32"
  | "TF32"
  | "FP16"
  | "BF16"
  | "FP8"
  | "FP4"
  | "INT8"
  | "INT4";
export type EvidenceGrade = "E0" | "E1" | "E2" | "E3" | "E4" | "E5";
export type GateState = "PASSED" | "FAILED" | "UNVERIFIED" | "PENDING" | "BLOCKED";
export type CalculationSourceMode = "API_V1_PYTHON_ENGINE" | "UNVERIFIED_E0_LOCAL_JS_DEMO";

export type CostCategory =
  | "GPU_RENTAL_ALL_IN"
  | "COLOCATION_SPACE_POWER"
  | "ELECTRICITY_DIRECT"
  | "BANDWIDTH_TELECOM"
  | "EXTERNAL_API_FEES"
  | "SOFTWARE_LICENSING"
  | "OPERATIONS_SUPPORT"
  | "FACILITY_MAINTENANCE"
  | "DEPRECIATION_AMORTIZATION"
  | "OVERHEAD_GNA"
  | "OTHER";

export interface TariffComponentForm {
  componentId: string;
  label: string;
  ratePerKwh: number;
  waiverFraction: number;
  evidenceGrade: EvidenceGrade;
}

export interface PowerScenarioForm {
  siteLabel: string;
  currency: CurrencyCode;
  allocatedGpus: number;
  gpuTdpWatts: number;
  gpuLoadFactor: number;
  hostOverheadWattsPerServer: number;
  allocatedServers: number;
  networkAndStorageKw: number;
  basePue: number;
  ambientTempC: number;
  referenceTempC: number;
  pueTempSlopePerC: number;
  wueLitersPerKwh: number;
  operatingHoursPerMonth: number;
  tariffComponents: TariffComponentForm[];
  evidenceGrade: EvidenceGrade;
  sourceId?: string;
}

export interface VoiceAIScenarioForm {
  scenarioName: string;
  currency: CurrencyCode;
  deploymentModel: DeploymentModel;

  // 1. Demand
  monthlyAudioMinutes: number;
  operatingHoursPerMonth: number;
  peakToAverageRatio: number;
  demandEvidenceGrade: EvidenceGrade;

  // 2. GPU & Workload
  gpuSkuName: string;
  gpuArchitecture: string;
  requiredPrecision: PrecisionFormat;
  gpuVramGb: number;
  gpuBandwidthGbps: number;
  gpuTdpWatts: number;
  streamsPerGpuAtSla: number;
  modelVramGb: number;
  kvCacheGbPerStream: number;
  vramHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyExtraGpus: number;
  workloadEvidenceGrade: EvidenceGrade;

  // 3. Power & Cooling (optional separate metered power when rentalIncludesPower = false)
  rentalIncludesPower: boolean;
  siteLabel: string;
  gpuLoadFactor: number;
  hostOverheadWattsPerServer: number;
  networkAndStorageKw: number;
  basePue: number;
  ambientTempC: number;
  referenceTempC: number;
  pueTempSlopePerC: number;
  wueLitersPerKwh: number;
  powerEvidenceGrade: EvidenceGrade;
  tariffComponents: TariffComponentForm[];

  // 4. Network & Ops
  egressStorageMonthly: number;
  platformFeeMonthly: number;
  telecomMonthly: number;
  opsSupportMonthly: number;

  // 5. Commercial
  providerLabel: string;
  gpuHourlyRate: number;
  rateCurrency: CurrencyCode;
  fxRateToTarget: number;
  billedHoursPerMonth: number;
  committedDiscountFraction: number;
  targetMarginFraction: number;
  comparableBaselineMonthly: number;
  baselineConfirmedInvoice: boolean;
  rentalEvidenceGrade: EvidenceGrade;
  baselineEvidenceGrade: EvidenceGrade;
}

// ---------------------------------------------------------------------------
// Backend API Response Types (1:1 with tscl_engine FastAPI v1)
// ---------------------------------------------------------------------------

export interface ApiHealthResponse {
  status: string;
  platform: string;
  engine: string;
  engine_version: string;
  api_version: string;
}

export interface ApiValidationGateStatus {
  mathematical_validation: GateState;
  engineering_validation: GateState;
  commercial_validation: GateState;
  founder_approval: GateState;
  release_blocked: boolean;
  blocking_reasons: string[];
}

export interface ApiAuditRecord {
  engine_version: string;
  module: string;
  calculated_at_utc: string;
  input_sha256: string;
  lowest_evidence_grade: EvidenceGrade;
  disclosure_tier: string;
  source_ids: string[];
  warnings: string[];
}

export interface ApiCostLineItem {
  cost_id: string;
  category: CostCategory;
  description: string;
  monthly_amount: string;
  includes_power: boolean;
  evidence_grade: EvidenceGrade;
  source_id?: string | null;
}

export interface ApiPowerCalculationResult {
  site_label: string;
  currency: CurrencyCode;
  gpu_it_load_kw: string;
  host_it_load_kw: string;
  total_it_load_kw: string;
  effective_pue: string;
  cooling_and_aux_load_kw: string;
  total_facility_load_kw: string;
  monthly_it_energy_kwh: string;
  monthly_facility_energy_kwh: string;
  monthly_water_liters: string;
  gross_tariff_per_kwh: string;
  net_landed_tariff_per_kwh: string;
  monthly_electricity_cost: string;
  electricity_cost_per_gpu_hour: string;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiPricingResult {
  scenario_name: string;
  disclosure_tier: string;
  currency: CurrencyCode;
  billing_unit_label: string;
  billable_units_monthly: string;
  cost_breakdown: ApiCostLineItem[];
  full_delivery_cost_monthly: string;
  unit_delivery_cost: string;
  target_margin_fraction: string;
  selling_price_monthly: string;
  selling_unit_price: string;
  gross_margin_monthly: string;
  achieved_gross_margin_fraction: string;
  historic_invoice_monthly: string | null;
  historic_invoice_unit_rate: string | null;
  comparable_baseline_monthly: string;
  comparable_baseline_unit_rate: string;
  customer_savings_monthly: string;
  customer_savings_fraction: string;
  is_customer_savings_positive: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiCustomerOfferProjection {
  scenario_name: string;
  disclosure_tier: string;
  currency: CurrencyCode;
  billing_unit_label: string;
  billable_units_monthly: string;
  proposed_monthly_price: string;
  proposed_unit_price: string;
  historic_invoice_monthly: string | null;
  historic_invoice_unit_rate: string | null;
  comparable_baseline_monthly: string;
  comparable_baseline_unit_rate: string;
  estimated_customer_savings_monthly: string;
  estimated_customer_savings_fraction: string;
  baseline_is_confirmed_invoice: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiVoiceAIPilotL4Response {
  scenario_name: string;
  disclosure_tier: string;
  average_concurrent_streams: string;
  peak_concurrent_streams: number;
  compute_sizing: {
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
    allocated_active_gpus: number;
    redundancy_gpus: number;
    total_allocated_gpus: number;
    allocated_servers: number;
    achieved_utilization_fraction: string;
    total_gpu_tdp_kw: string;
    governance: ApiValidationGateStatus;
    audit: ApiAuditRecord;
  };
  rental_economics: {
    provider_label: string;
    deployment_model: DeploymentModel;
    currency: CurrencyCode;
    allocated_gpus: number;
    total_billed_gpu_hours: string;
    effective_hourly_rate_target: string;
    gpu_rental_monthly_target: string;
    egress_and_storage_monthly: string;
    platform_fee_monthly: string;
    total_monthly_rental_cost: string;
    includes_power: boolean;
    cost_line_item: ApiCostLineItem;
    governance: ApiValidationGateStatus;
    audit: ApiAuditRecord;
  } | null;
  power_economics: ApiPowerCalculationResult | null;
  pricing_l4: ApiPricingResult | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  production_commitment_authorized: boolean;
  capex_commitment_authorized: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiVoiceAIPilotL2Response {
  scenario_name: string;
  disclosure_tier: "L2_CUSTOMER_AUTHORIZED";
  feasible: boolean;
  infeasibility_reasons: string[];
  average_concurrent_streams: string;
  peak_concurrent_streams: number;
  recommended_gpu_sku: string;
  total_allocated_gpus: number;
  allocated_servers: number;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiScenarioComparisonResult {
  scenarios: ApiPricingResult[];
  lowest_unit_cost_scenario: string;
  highest_savings_scenario: string;
  audit: ApiAuditRecord;
}

export interface ApiSensitivityCell {
  cost_multiplier: string;
  target_margin_fraction: string;
  full_delivery_cost_monthly: string;
  selling_price_monthly: string;
  selling_unit_price: string;
  gross_margin_monthly: string;
  customer_savings_monthly: string;
  customer_savings_fraction: string;
  viable_positive_savings: boolean;
}

export interface ApiSensitivityMatrixResult {
  base_scenario_name: string;
  currency: CurrencyCode;
  cells: ApiSensitivityCell[];
  viable_cell_count: number;
  total_cell_count: number;
  audit: ApiAuditRecord;
}

// ---------------------------------------------------------------------------
// Normalized Frontend View Model (Explicitly Distinguishing Verified vs Demo)
// ---------------------------------------------------------------------------

export interface ComputedScenarioSummary {
  scenarioName: string;
  sourceMode: CalculationSourceMode;
  endpointUsed: string;
  disclosureTier: DisclosureMode;
  feasible: boolean;
  infeasibilityReasons: string[];
  currency: CurrencyCode;
  monthlyAudioMinutes: number;
  avgStreams: number;
  peakStreams: number;
  recommendedGpuSku: string;
  allocatedActiveGpus: number;
  totalAllocatedGpus: number;
  allocatedServers: number;
  effectiveStreamsPerGpu: number | null;
  usableVramPerGpuGb: number | null;
  rentalCostMonthly: number | null;
  fullDeliveryCostMonthly: number | null;
  unitDeliveryCost: number | null;
  sellingPriceMonthly: number;
  sellingUnitPrice: number;
  grossMarginMonthly: number | null;
  achievedMarginPct: number | null;
  comparableBaselineMonthly: number;
  customerSavingsMonthly: number;
  customerSavingsPct: number;
  baselineIsConfirmedInvoice: boolean;
  costBreakdown: ApiCostLineItem[];
  powerEconomics: ApiPowerCalculationResult | null;
  productionCommitmentAuthorized: boolean;
  capexCommitmentAuthorized: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface SavedScenarioEntry {
  id: string;
  savedAtUtc: string;
  form: VoiceAIScenarioForm;
  summary: ComputedScenarioSummary;
}

// ---------------------------------------------------------------------------
// Synthetic E0 Fixtures (Explicitly Unverified, Neutral Site Labels)
// ---------------------------------------------------------------------------

export const DEFAULT_E0_TARIFF_COMPONENTS: TariffComponentForm[] = [
  {
    componentId: "e0_energy_charge",
    label: "Synthetic Energy Charge (E0)",
    ratePerKwh: 5.5,
    waiverFraction: 0.0,
    evidenceGrade: "E0",
  },
  {
    componentId: "e0_wheeling_transmission",
    label: "Synthetic Wheeling & Transmission (E0)",
    ratePerKwh: 1.4,
    waiverFraction: 0.0,
    evidenceGrade: "E0",
  },
  {
    componentId: "e0_css_surcharge",
    label: "Synthetic Cross-Subsidy Surcharge (E0)",
    ratePerKwh: 0.9,
    waiverFraction: 0.0,
    evidenceGrade: "E0",
  },
  {
    componentId: "e0_electricity_duty",
    label: "Synthetic Electricity Duty (E0)",
    ratePerKwh: 0.5,
    waiverFraction: 0.0,
    evidenceGrade: "E0",
  },
];

export const INITIAL_E0_FIXTURE: VoiceAIScenarioForm = {
  scenarioName: "E0-Synthetic-Pilot-Base",
  currency: "INR",
  deploymentModel: "THIRD_PARTY_RENTAL",
  monthlyAudioMinutes: 600000,
  operatingHoursPerMonth: 730,
  peakToAverageRatio: 3.0,
  demandEvidenceGrade: "E0",
  gpuSkuName: "E0-Synthetic-GPU-48G",
  gpuArchitecture: "E0-Synthetic-Arch",
  requiredPrecision: "FP8",
  gpuVramGb: 48,
  gpuBandwidthGbps: 864,
  gpuTdpWatts: 350,
  streamsPerGpuAtSla: 20,
  modelVramGb: 18,
  kvCacheGbPerStream: 0.25,
  vramHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyExtraGpus: 1,
  workloadEvidenceGrade: "E0",
  rentalIncludesPower: true,
  siteLabel: "E0-Synthetic-Site-Alpha",
  gpuLoadFactor: 0.78,
  hostOverheadWattsPerServer: 500,
  networkAndStorageKw: 1.2,
  basePue: 1.32,
  ambientTempC: 36,
  referenceTempC: 25,
  pueTempSlopePerC: 0.008,
  wueLitersPerKwh: 0.45,
  powerEvidenceGrade: "E0",
  tariffComponents: DEFAULT_E0_TARIFF_COMPONENTS.map((c) => ({ ...c })),
  egressStorageMonthly: 15000,
  platformFeeMonthly: 10000,
  telecomMonthly: 60000,
  opsSupportMonthly: 80000,
  providerLabel: "E0-Synthetic-Cloud-Vendor",
  gpuHourlyRate: 1.25,
  rateCurrency: "USD",
  fxRateToTarget: 84,
  billedHoursPerMonth: 730,
  committedDiscountFraction: 0.0,
  targetMarginFraction: 0.25,
  comparableBaselineMonthly: 1500000,
  baselineConfirmedInvoice: false,
  rentalEvidenceGrade: "E0",
  baselineEvidenceGrade: "E0",
};

export const SYNTHETIC_E0_PRESETS: VoiceAIScenarioForm[] = [
  INITIAL_E0_FIXTURE,
  {
    ...INITIAL_E0_FIXTURE,
    scenarioName: "E0-Synthetic-Committed-20pct",
    committedDiscountFraction: 0.2,
    tariffComponents: DEFAULT_E0_TARIFF_COMPONENTS.map((c) => ({ ...c })),
  },
  {
    ...INITIAL_E0_FIXTURE,
    scenarioName: "E0-Synthetic-Downside-Peak-4.5x",
    peakToAverageRatio: 4.5,
    streamsPerGpuAtSla: 15,
    tariffComponents: DEFAULT_E0_TARIFF_COMPONENTS.map((c) => ({ ...c })),
  },
];

export const INITIAL_E0_POWER_FORM: PowerScenarioForm = {
  siteLabel: "E0-Synthetic-Site-Alpha (Neutral Fixture)",
  currency: "INR",
  allocatedGpus: 16,
  gpuTdpWatts: 400,
  gpuLoadFactor: 0.78,
  hostOverheadWattsPerServer: 650,
  allocatedServers: 4,
  networkAndStorageKw: 2.5,
  basePue: 1.32,
  ambientTempC: 38,
  referenceTempC: 25,
  pueTempSlopePerC: 0.008,
  wueLitersPerKwh: 0.45,
  operatingHoursPerMonth: 730,
  tariffComponents: DEFAULT_E0_TARIFF_COMPONENTS.map((c) => ({ ...c })),
  evidenceGrade: "E0",
};

// ---------------------------------------------------------------------------
// Client-Side Input Validation
// ---------------------------------------------------------------------------

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validateVoiceAIForm(f: VoiceAIScenarioForm): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!f.scenarioName.trim()) {
    issues.push({ field: "scenarioName", message: "Scenario name is required." });
  }
  if (!Number.isFinite(f.monthlyAudioMinutes) || f.monthlyAudioMinutes <= 0) {
    issues.push({ field: "monthlyAudioMinutes", message: "Monthly audio minutes must be > 0." });
  }
  if (
    !Number.isFinite(f.operatingHoursPerMonth) ||
    f.operatingHoursPerMonth <= 0 ||
    f.operatingHoursPerMonth > 744
  ) {
    issues.push({
      field: "operatingHoursPerMonth",
      message: "Operating hours/month must be in (0, 744].",
    });
  }
  if (!Number.isFinite(f.peakToAverageRatio) || f.peakToAverageRatio < 1) {
    issues.push({ field: "peakToAverageRatio", message: "Peak/Average ratio must be >= 1.0." });
  }
  if (!f.gpuSkuName.trim()) {
    issues.push({ field: "gpuSkuName", message: "Candidate GPU SKU is required." });
  }
  if (!Number.isFinite(f.gpuVramGb) || f.gpuVramGb <= 0) {
    issues.push({ field: "gpuVramGb", message: "GPU VRAM (GB) must be > 0." });
  }
  if (!Number.isFinite(f.gpuTdpWatts) || f.gpuTdpWatts <= 0) {
    issues.push({ field: "gpuTdpWatts", message: "GPU TDP (W) must be > 0." });
  }
  if (!Number.isFinite(f.streamsPerGpuAtSla) || f.streamsPerGpuAtSla <= 0) {
    issues.push({ field: "streamsPerGpuAtSla", message: "Streams/GPU @ SLA must be > 0." });
  }
  if (!Number.isFinite(f.modelVramGb) || f.modelVramGb <= 0) {
    issues.push({ field: "modelVramGb", message: "Model VRAM footprint (GB) must be > 0." });
  }
  if (!Number.isFinite(f.kvCacheGbPerStream) || f.kvCacheGbPerStream < 0) {
    issues.push({ field: "kvCacheGbPerStream", message: "KV cache (GB/stream) must be >= 0." });
  }
  if (
    !Number.isFinite(f.vramHeadroomFraction) ||
    f.vramHeadroomFraction < 0 ||
    f.vramHeadroomFraction >= 0.9
  ) {
    issues.push({
      field: "vramHeadroomFraction",
      message: "VRAM safety headroom must be in [0, 0.90).",
    });
  }
  if (
    !Number.isFinite(f.targetUtilizationCap) ||
    f.targetUtilizationCap <= 0 ||
    f.targetUtilizationCap > 1
  ) {
    issues.push({ field: "targetUtilizationCap", message: "Utilization cap must be in (0, 1.0]." });
  }
  if (!Number.isInteger(f.gpusPerServer) || f.gpusPerServer < 1 || f.gpusPerServer > 16) {
    issues.push({ field: "gpusPerServer", message: "GPUs/server must be an integer in [1, 16]." });
  }
  if (!Number.isInteger(f.redundancyExtraGpus) || f.redundancyExtraGpus < 0) {
    issues.push({
      field: "redundancyExtraGpus",
      message: "Redundancy GPUs must be an integer >= 0.",
    });
  }
  if (!Number.isFinite(f.gpuHourlyRate) || f.gpuHourlyRate < 0) {
    issues.push({ field: "gpuHourlyRate", message: "GPU hourly rate must be >= 0." });
  }
  if (f.rateCurrency !== f.currency && (!Number.isFinite(f.fxRateToTarget) || f.fxRateToTarget <= 0)) {
    issues.push({
      field: "fxRateToTarget",
      message: "FX rate must be > 0 when rate currency differs from scenario currency.",
    });
  }
  if (
    !Number.isFinite(f.billedHoursPerMonth) ||
    f.billedHoursPerMonth <= 0 ||
    f.billedHoursPerMonth > 744
  ) {
    issues.push({ field: "billedHoursPerMonth", message: "Billed hours/month must be in (0, 744]." });
  }
  if (
    !Number.isFinite(f.committedDiscountFraction) ||
    f.committedDiscountFraction < 0 ||
    f.committedDiscountFraction >= 1
  ) {
    issues.push({
      field: "committedDiscountFraction",
      message: "Committed discount must be in [0, 1.0).",
    });
  }
  if (
    !Number.isFinite(f.targetMarginFraction) ||
    f.targetMarginFraction < 0 ||
    f.targetMarginFraction >= 1
  ) {
    issues.push({ field: "targetMarginFraction", message: "Target margin must be in [0, 1.0)." });
  }
  if (!Number.isFinite(f.comparableBaselineMonthly) || f.comparableBaselineMonthly <= 0) {
    issues.push({
      field: "comparableBaselineMonthly",
      message: "Comparable customer baseline monthly must be > 0.",
    });
  }
  if (
    f.egressStorageMonthly < 0 ||
    f.platformFeeMonthly < 0 ||
    f.telecomMonthly < 0 ||
    f.opsSupportMonthly < 0
  ) {
    issues.push({ field: "opsSupportMonthly", message: "Monthly non-compute cost items must be >= 0." });
  }

  if (!f.rentalIncludesPower) {
    const powerIssues = validatePowerForm({
      siteLabel: f.siteLabel,
      currency: f.currency,
      allocatedGpus: 1,
      gpuTdpWatts: f.gpuTdpWatts,
      gpuLoadFactor: f.gpuLoadFactor,
      hostOverheadWattsPerServer: f.hostOverheadWattsPerServer,
      allocatedServers: 1,
      networkAndStorageKw: f.networkAndStorageKw,
      basePue: f.basePue,
      ambientTempC: f.ambientTempC,
      referenceTempC: f.referenceTempC,
      pueTempSlopePerC: f.pueTempSlopePerC,
      wueLitersPerKwh: f.wueLitersPerKwh,
      operatingHoursPerMonth: f.operatingHoursPerMonth,
      tariffComponents: f.tariffComponents,
      evidenceGrade: f.powerEvidenceGrade,
    });
    issues.push(...powerIssues);
  }

  return issues;
}

export function validatePowerForm(p: PowerScenarioForm): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!p.siteLabel.trim()) {
    issues.push({ field: "siteLabel", message: "Site label is required." });
  }
  if (!Number.isInteger(p.allocatedGpus) || p.allocatedGpus < 0) {
    issues.push({ field: "allocatedGpus", message: "Allocated GPUs must be an integer >= 0." });
  }
  if (!Number.isInteger(p.allocatedServers) || p.allocatedServers < 0) {
    issues.push({
      field: "allocatedServers",
      message: "Allocated servers must be an integer >= 0.",
    });
  }
  if (p.allocatedGpus > 0 && p.allocatedServers === 0) {
    issues.push({
      field: "allocatedServers",
      message: "Allocated servers must be >= 1 when allocated GPUs > 0.",
    });
  }
  if (!Number.isFinite(p.gpuTdpWatts) || p.gpuTdpWatts <= 0) {
    issues.push({ field: "gpuTdpWatts", message: "GPU TDP (W) must be > 0." });
  }
  if (!Number.isFinite(p.gpuLoadFactor) || p.gpuLoadFactor <= 0 || p.gpuLoadFactor > 1) {
    issues.push({ field: "gpuLoadFactor", message: "GPU load factor must be in (0, 1.0]." });
  }
  if (!Number.isFinite(p.basePue) || p.basePue < 1) {
    issues.push({ field: "basePue", message: "Base PUE must be >= 1.0." });
  }
  if (!Number.isFinite(p.ambientTempC) || p.ambientTempC < -50 || p.ambientTempC > 65) {
    issues.push({ field: "ambientTempC", message: "Ambient temp (°C) must be in [-50, 65]." });
  }
  if (!Number.isFinite(p.referenceTempC) || p.referenceTempC < -50 || p.referenceTempC > 65) {
    issues.push({ field: "referenceTempC", message: "Reference temp (°C) must be in [-50, 65]." });
  }
  if (!Number.isFinite(p.pueTempSlopePerC) || p.pueTempSlopePerC < 0) {
    issues.push({ field: "pueTempSlopePerC", message: "PUE thermal slope must be >= 0." });
  }
  if (!Number.isFinite(p.wueLitersPerKwh) || p.wueLitersPerKwh < 0) {
    issues.push({ field: "wueLitersPerKwh", message: "WUE (L/kWh) must be >= 0." });
  }
  if (
    !Number.isFinite(p.operatingHoursPerMonth) ||
    p.operatingHoursPerMonth <= 0 ||
    p.operatingHoursPerMonth > 744
  ) {
    issues.push({
      field: "operatingHoursPerMonth",
      message: "Operating hours/month must be in (0, 744].",
    });
  }
  if (!p.tariffComponents.length) {
    issues.push({
      field: "tariffComponents",
      message: "At least one disaggregated tariff component is required.",
    });
  }
  const seen = new Set<string>();
  for (const c of p.tariffComponents) {
    const id = c.componentId.trim();
    if (!id) {
      issues.push({ field: "tariffComponents", message: "Every tariff component needs an ID." });
    } else if (seen.has(id)) {
      issues.push({
        field: "tariffComponents",
        message: `Duplicate tariff component_id detected: "${id}" (double-counting prohibited).`,
      });
    }
    seen.add(id);
    if (!c.label.trim()) {
      issues.push({ field: "tariffComponents", message: `Tariff "${id}" requires a label.` });
    }
    if (!Number.isFinite(c.ratePerKwh) || c.ratePerKwh < 0) {
      issues.push({
        field: "tariffComponents",
        message: `Tariff "${id}" rate/kWh must be >= 0.`,
      });
    }
    if (!Number.isFinite(c.waiverFraction) || c.waiverFraction < 0 || c.waiverFraction > 1) {
      issues.push({
        field: "tariffComponents",
        message: `Tariff "${id}" waiver fraction must be in [0, 1.0].`,
      });
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------
// FastAPI v1 Request Payload Builders (strictly adhering to extra="forbid")
// ---------------------------------------------------------------------------

export function buildPowerCalculationPayload(p: PowerScenarioForm) {
  return {
    site_label: p.siteLabel.trim(),
    currency: p.currency,
    allocated_gpus: p.allocatedGpus,
    gpu_tdp_watts: String(p.gpuTdpWatts),
    gpu_load_factor: String(p.gpuLoadFactor),
    host_overhead_watts_per_server: String(p.hostOverheadWattsPerServer),
    allocated_servers: p.allocatedServers,
    network_and_storage_kw: String(p.networkAndStorageKw),
    base_pue: String(p.basePue),
    ambient_temp_c: String(p.ambientTempC),
    reference_temp_c: String(p.referenceTempC),
    pue_temp_slope_per_c: String(p.pueTempSlopePerC),
    wue_liters_per_kwh: String(p.wueLitersPerKwh),
    operating_hours_per_month: String(p.operatingHoursPerMonth),
    tariff_components: p.tariffComponents.map((c) => ({
      component_id: c.componentId.trim(),
      label: c.label.trim(),
      rate_per_kwh: String(c.ratePerKwh),
      waiver_fraction: String(c.waiverFraction),
      evidence_grade: c.evidenceGrade,
    })),
    evidence_grade: p.evidenceGrade,
    ...(p.sourceId ? { source_id: p.sourceId } : {}),
  };
}

export function buildVoiceAIPilotPayload(f: VoiceAIScenarioForm) {
  const supportedPrecisions: PrecisionFormat[] = Array.from(
    new Set<PrecisionFormat>(["FP16", "BF16", "FP8", "INT8", f.requiredPrecision])
  );

  const separatePowerPayload = f.rentalIncludesPower
    ? null
    : buildPowerCalculationPayload({
        siteLabel: f.siteLabel,
        currency: f.currency,
        // FastAPI workflow automatically syncs allocated_gpus/servers/tdp from compute_sizing
        allocatedGpus: 1,
        gpuTdpWatts: f.gpuTdpWatts,
        gpuLoadFactor: f.gpuLoadFactor,
        hostOverheadWattsPerServer: f.hostOverheadWattsPerServer,
        allocatedServers: 1,
        networkAndStorageKw: f.networkAndStorageKw,
        basePue: f.basePue,
        ambientTempC: f.ambientTempC,
        referenceTempC: f.referenceTempC,
        pueTempSlopePerC: f.pueTempSlopePerC,
        wueLitersPerKwh: f.wueLitersPerKwh,
        operatingHoursPerMonth: f.operatingHoursPerMonth,
        tariffComponents: f.tariffComponents,
        evidenceGrade: f.powerEvidenceGrade,
      });

  return {
    scenario_name: f.scenarioName.trim(),
    currency: f.currency,
    deployment_model: f.deploymentModel,
    monthly_audio_minutes: String(f.monthlyAudioMinutes),
    operating_hours_per_month: String(f.operatingHoursPerMonth),
    peak_to_average_ratio: String(f.peakToAverageRatio),
    demand_evidence_grade: f.demandEvidenceGrade,
    candidate_gpu: {
      sku_name: f.gpuSkuName.trim(),
      architecture: f.gpuArchitecture.trim() || "E0-Synthetic-Arch",
      vram_gb: String(f.gpuVramGb),
      memory_bandwidth_gbps: String(f.gpuBandwidthGbps),
      tdp_watts: String(f.gpuTdpWatts),
      supported_precisions: supportedPrecisions,
      supports_mig: false,
      evidence_grade: f.workloadEvidenceGrade,
    },
    required_precision: f.requiredPrecision,
    streams_per_gpu_at_sla: String(f.streamsPerGpuAtSla),
    model_vram_footprint_gb: String(f.modelVramGb),
    kv_cache_gb_per_stream: String(f.kvCacheGbPerStream),
    vram_safety_headroom_fraction: String(f.vramHeadroomFraction),
    target_utilization_cap: String(f.targetUtilizationCap),
    gpus_per_server: f.gpusPerServer,
    redundancy_extra_gpus: f.redundancyExtraGpus,
    workload_evidence_grade: f.workloadEvidenceGrade,
    provider_label: f.providerLabel.trim() || "E0-Synthetic-Cloud-Vendor",
    gpu_hourly_rate: String(f.gpuHourlyRate),
    rate_currency: f.rateCurrency,
    fx_rate_to_target: f.rateCurrency === f.currency ? "1" : String(f.fxRateToTarget),
    billed_hours_per_month: String(f.billedHoursPerMonth),
    committed_discount_fraction: String(f.committedDiscountFraction),
    egress_and_storage_monthly: String(f.egressStorageMonthly),
    platform_fee_monthly: String(f.platformFeeMonthly),
    rental_includes_power: f.rentalIncludesPower,
    rental_evidence_grade: f.rentalEvidenceGrade,
    separate_power_input: separatePowerPayload,
    additional_cost_items: [
      {
        cost_id: "telecom_sip",
        category: "BANDWIDTH_TELECOM",
        description: "Telecom & SIP Trunking",
        monthly_amount: String(f.telecomMonthly),
        includes_power: false,
        evidence_grade: f.rentalEvidenceGrade,
      },
      {
        cost_id: "ops_sre",
        category: "OPERATIONS_SUPPORT",
        description: "Operations & SRE Support",
        monthly_amount: String(f.opsSupportMonthly),
        includes_power: false,
        evidence_grade: f.rentalEvidenceGrade,
      },
    ],
    target_margin_fraction: String(f.targetMarginFraction),
    customer_baseline: {
      currency: f.currency,
      projected_equivalent_monthly: String(f.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: f.baselineConfirmedInvoice,
      evidence_grade: f.baselineEvidenceGrade,
    },
  };
}

export interface ApiPricingInputPayload {
  scenario_name: string;
  currency: CurrencyCode;
  billing_unit_label: string;
  billable_units_monthly: string;
  cost_items: ApiCostLineItem[];
  target_margin_fraction: string;
  customer_baseline: {
    currency: CurrencyCode;
    projected_equivalent_monthly: string;
    baseline_is_confirmed_invoice: boolean;
    evidence_grade: EvidenceGrade;
  };
}

export function buildPricingInputPayload(
  form: VoiceAIScenarioForm,
  summary: ComputedScenarioSummary
): ApiPricingInputPayload {
  const costItems: ApiCostLineItem[] =
    summary.costBreakdown.length > 0
      ? summary.costBreakdown.map((item) => ({
          cost_id: item.cost_id,
          category: item.category,
          description: item.description,
          monthly_amount: String(item.monthly_amount),
          includes_power: item.includes_power,
          evidence_grade: item.evidence_grade,
          ...(item.source_id ? { source_id: item.source_id } : {}),
        }))
      : [
          {
            cost_id: "total_delivery_fallback",
            category: "GPU_RENTAL_ALL_IN",
            description: "Aggregated Delivery Cost",
            monthly_amount: String(summary.fullDeliveryCostMonthly ?? 0),
            includes_power: form.rentalIncludesPower,
            evidence_grade: form.rentalEvidenceGrade,
          },
        ];

  return {
    scenario_name: form.scenarioName.trim(),
    currency: form.currency,
    billing_unit_label: "audio_minute",
    billable_units_monthly: String(form.monthlyAudioMinutes),
    cost_items: costItems,
    target_margin_fraction: String(form.targetMarginFraction),
    customer_baseline: {
      currency: form.currency,
      projected_equivalent_monthly: String(form.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: form.baselineConfirmedInvoice,
      evidence_grade: form.baselineEvidenceGrade,
    },
  };
}

export function buildSensitivityRequestPayload(
  baseInput: ApiPricingInputPayload,
  costMultipliers: number[],
  marginTargets: number[]
) {
  return {
    base_input: baseInput,
    cost_multipliers: costMultipliers.map((m) => String(m)),
    margin_targets: marginTargets.map((m) => String(m)),
  };
}

// ---------------------------------------------------------------------------
// CSV & JSON Export Formatters (RFC-4180 compliant)
// ---------------------------------------------------------------------------

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatScenariosCsv(
  scenarios: ComputedScenarioSummary[],
  disclosureMode: DisclosureMode
): string {
  const isL4 = disclosureMode === "L4_CONFIDENTIAL_FOUNDER";
  const headers = [
    "scenario_name",
    "source_mode",
    "endpoint_used",
    "disclosure_tier",
    "feasible",
    "currency",
    "monthly_audio_minutes",
    "avg_concurrent_streams",
    "peak_concurrent_streams",
    "gpu_sku",
    "total_allocated_gpus",
    "allocated_servers",
    ...(isL4 ? ["full_delivery_cost_monthly", "unit_delivery_cost"] : []),
    "selling_price_monthly",
    "selling_unit_price",
    ...(isL4 ? ["gross_margin_monthly", "achieved_margin_pct"] : []),
    "comparable_baseline_monthly",
    "customer_savings_monthly",
    "customer_savings_pct",
    "lowest_evidence_grade",
    "math_gate",
    "engineering_gate",
    "commercial_gate",
    "founder_approval",
    "input_sha256",
  ];

  const rows = scenarios.map((s) => [
    s.scenarioName,
    s.sourceMode,
    s.endpointUsed,
    s.disclosureTier,
    s.feasible,
    s.currency,
    s.monthlyAudioMinutes,
    s.avgStreams.toFixed(4),
    s.peakStreams,
    s.recommendedGpuSku,
    s.totalAllocatedGpus,
    s.allocatedServers,
    ...(isL4
      ? [
          s.fullDeliveryCostMonthly !== null ? s.fullDeliveryCostMonthly.toFixed(2) : "",
          s.unitDeliveryCost !== null ? s.unitDeliveryCost.toFixed(4) : "",
        ]
      : []),
    s.sellingPriceMonthly.toFixed(2),
    s.sellingUnitPrice.toFixed(4),
    ...(isL4
      ? [
          s.grossMarginMonthly !== null ? s.grossMarginMonthly.toFixed(2) : "",
          s.achievedMarginPct !== null ? s.achievedMarginPct.toFixed(2) : "",
        ]
      : []),
    s.comparableBaselineMonthly.toFixed(2),
    s.customerSavingsMonthly.toFixed(2),
    s.customerSavingsPct.toFixed(2),
    s.audit.lowest_evidence_grade,
    s.governance.mathematical_validation,
    s.governance.engineering_validation,
    s.governance.commercial_validation,
    s.governance.founder_approval,
    s.audit.input_sha256,
  ]);

  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}

export function formatPowerResultCsv(results: ApiPowerCalculationResult[]): string {
  const headers = [
    "site_label",
    "currency",
    "gpu_it_load_kw",
    "host_it_load_kw",
    "total_it_load_kw",
    "effective_pue",
    "cooling_and_aux_load_kw",
    "total_facility_load_kw",
    "monthly_it_energy_kwh",
    "monthly_facility_energy_kwh",
    "monthly_water_liters",
    "gross_tariff_per_kwh",
    "net_landed_tariff_per_kwh",
    "monthly_electricity_cost",
    "electricity_cost_per_gpu_hour",
    "lowest_evidence_grade",
    "math_gate",
    "engineering_gate",
    "commercial_gate",
    "founder_approval",
    "input_sha256",
  ];
  const rows = results.map((r) => [
    r.site_label,
    r.currency,
    r.gpu_it_load_kw,
    r.host_it_load_kw,
    r.total_it_load_kw,
    r.effective_pue,
    r.cooling_and_aux_load_kw,
    r.total_facility_load_kw,
    r.monthly_it_energy_kwh,
    r.monthly_facility_energy_kwh,
    r.monthly_water_liters,
    r.gross_tariff_per_kwh,
    r.net_landed_tariff_per_kwh,
    r.monthly_electricity_cost,
    r.electricity_cost_per_gpu_hour,
    r.audit.lowest_evidence_grade,
    r.governance.mathematical_validation,
    r.governance.engineering_validation,
    r.governance.commercial_validation,
    r.governance.founder_approval,
    r.audit.input_sha256,
  ]);
  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}

export function buildAuditExportBundle(params: {
  exportedFrom: string;
  disclosureMode: DisclosureMode;
  activeForm?: VoiceAIScenarioForm;
  activeSummary?: ComputedScenarioSummary | null;
  savedScenarios?: SavedScenarioEntry[];
  sensitivity?: ApiSensitivityMatrixResult | null;
  powerResult?: ApiPowerCalculationResult | null;
}) {
  return {
    export_schema_version: "1.0.0",
    exported_at_utc: new Date().toISOString(),
    exported_from: params.exportedFrom,
    governance_notice:
      "TharScale Private Decision Lab export. Synthetic E0 inputs remain UNVERIFIED and do not authorize production or CAPEX commitments.",
    disclosure_projection_mode: params.disclosureMode,
    active_form: params.activeForm ?? null,
    active_result: params.activeSummary ?? null,
    saved_scenarios: params.savedScenarios ?? [],
    sensitivity_matrix: params.sensitivity ?? null,
    power_result: params.powerResult ?? null,
  };
}

// ---------------------------------------------------------------------------
// TSCL-DEV-010: AI Compute Economics Audit Contracts, Presets & Builders
// ---------------------------------------------------------------------------

export type WorkloadDomain =
  | "VOICE_AI"
  | "ENTERPRISE_LLM"
  | "RAG_DOCUMENT_INTELLIGENCE"
  | "COMPUTER_VISION"
  | "CUSTOM";

export type AuditOptionType = "EXTERNAL_API" | "THIRD_PARTY_GPU_RENTAL" | "COLOCATION_POD";
export type RedundancyMode = "NONE" | "GPU_N_PLUS_K" | "NODE_N_PLUS_1";

export interface AuditCandidateForm {
  optionId: string;
  optionLabel: string;
  optionType: AuditOptionType;
  providerLabel: string;
  evidenceGrade: EvidenceGrade;
  uncertaintyFraction: number;
  riskNote: string;

  // EXTERNAL_API fields
  apiUnitRate: number;
  apiFixedMonthlyFee: number;

  // GPU / Colocation fields
  gpuSkuName: string;
  gpuArchitecture: string;
  gpuVramGb: number;
  gpuBandwidthGbps: number;
  gpuTdpWatts: number;
  supportsMig: boolean;
  streamsPerGpuAtSla: number;
  modelVramFootprintGb: number;
  kvCacheGbPerStream: number;
  vramSafetyHeadroomFraction: number;
  targetUtilizationCap: number;
  gpusPerServer: number;
  redundancyMode: RedundancyMode;
  redundancyExtraGpus: number;
  allowTensorParallel: boolean;

  gpuHourlyRate: number;
  rateCurrency: CurrencyCode;
  fxRateToTarget: number;
  billedHoursPerMonth: number;
  committedDiscountFraction: number;
  availabilityFraction: number;
  occupancyFraction: number;
  egressAndStorageMonthly: number;
  platformFeeMonthly: number;
  rentalIncludesPower: boolean;
  additionalOpsMonthly: number;

  // Optional separate metered power (used only when rentalIncludesPower === false)
  powerSiteLabel: string;
  powerBasePue: number;
  powerAmbientTempC: number;
  powerReferenceTempC: number;
  powerPueSlopePerC: number;
  powerNetTariffPerKwh: number;
}

export interface ComputeAuditForm {
  auditId: string;
  clientLabel: string;
  workloadDomain: WorkloadDomain;
  currency: CurrencyCode;
  billingUnitLabel: string;
  monthlyBillableUnits: number;
  successfulWorkloadUnitsMonthly: number;
  peakConcurrentStreams: number;
  requiredPrecision: PrecisionFormat;
  targetAvailabilityFraction: number;
  maxP95LatencyMs: number | null;
  baselineUncertaintyFraction: number;
  comparableBaselineMonthly: number;
  baselineConfirmedInvoice: boolean;
  baselineEvidenceGrade: EvidenceGrade;
  demandEvidenceGrade: EvidenceGrade;
  tsclTargetMarginFraction: number;
  candidateOptions: AuditCandidateForm[];
}

export interface ApiAuditSensitivityPoint {
  cost_multiplier: string;
  shock_label: string;
  alternative_total_cost: string;
  cost_per_successful_unit: string;
  savings_or_additional_expenditure: string;
  savings_percentage: string;
  favorable_vs_baseline: boolean;
}

export interface ApiAuditEvidenceEntry {
  item_id: string;
  category: string;
  label: string;
  evidence_grade: EvidenceGrade;
  source_id: string | null;
  uncertainty_fraction: string;
  verified: boolean;
  notes: string;
}

export interface ApiAuditOptionEvaluationL2 {
  option_id: string;
  option_label: string;
  option_type: AuditOptionType;
  feasible: boolean;
  infeasibility_reasons: string[];
  rank: number | null;
  recommended_gpu_sku: string | null;
  total_allocated_gpus: number | null;
  allocated_servers: number | null;
  facility_load_kw: string | null;
  client_monthly_cost: string | null;
  client_unit_cost: string | null;
  cost_per_successful_unit: string | null;
  uncertainty_fraction: string;
  estimated_savings_vs_baseline_monthly: string | null;
  estimated_savings_vs_baseline_fraction: string | null;
  risk_flags: string[];
  lowest_evidence_grade: EvidenceGrade;
}

export interface ApiAuditOptionEvaluationL4 {
  option_id: string;
  option_label: string;
  option_type: AuditOptionType;
  provider_label: string;
  feasible: boolean;
  infeasibility_reasons: string[];
  rank: number | null;
  compute_sizing: ApiVoiceAIPilotL4Response["compute_sizing"] | null;
  rental_economics: ApiVoiceAIPilotL4Response["rental_economics"] | null;
  power_economics: ApiPowerCalculationResult | null;
  pricing_l4: ApiPricingResult | null;
  customer_offer_l2: ApiCustomerOfferProjection | null;
  internal_delivery_cost_monthly: string | null;
  proposed_client_monthly_cost: string | null;
  cost_per_delivered_unit: string | null;
  cost_per_successful_unit: string | null;
  uncertainty_fraction: string;
  estimated_savings_vs_baseline_monthly: string | null;
  estimated_savings_vs_baseline_fraction: string | null;
  risk_flags: string[];
  lowest_evidence_grade: EvidenceGrade;
}

export interface ApiComputeAuditL2Response {
  audit_id: string;
  client_label: string;
  workload_domain: WorkloadDomain;
  disclosure_tier: "L2_CUSTOMER_AUTHORIZED";
  currency: CurrencyCode;
  billing_unit_label: string;
  monthly_billable_units: string;
  successful_workload_units_monthly: string;
  peak_concurrent_streams: number;
  required_precision: PrecisionFormat;
  comparable_baseline_monthly: string;
  comparable_baseline_unit_rate: string;
  baseline_total_cost: string;
  baseline_cost_per_successful_unit: string;
  baseline_is_confirmed_invoice: boolean;
  evaluated_options: ApiAuditOptionEvaluationL2[];
  feasible_option_count: number;
  recommended_option_id: string | null;
  recommended_option_label: string | null;
  recommended_option_type: AuditOptionType | null;
  recommended_alternative_total_cost: string | null;
  recommended_cost_per_successful_unit: string | null;
  recommended_savings_or_additional_expenditure: string | null;
  recommended_savings_percentage: string | null;
  recommendation_rationale: string;
  vendor_neutral_external_api_preferred: boolean;
  cost_sensitivity: ApiAuditSensitivityPoint[];
  evidence_register: ApiAuditEvidenceEntry[];
  recommendation_limitations: string[];
  markdown_brief_l2: string;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ApiComputeAuditL4Response {
  audit_id: string;
  client_label: string;
  workload_domain: WorkloadDomain;
  disclosure_tier: "L4_CONFIDENTIAL_FOUNDER";
  currency: CurrencyCode;
  billing_unit_label: string;
  monthly_billable_units: string;
  successful_workload_units_monthly: string;
  peak_concurrent_streams: number;
  required_precision: PrecisionFormat;
  comparable_baseline_monthly: string;
  comparable_baseline_unit_rate: string;
  baseline_total_cost: string;
  baseline_cost_per_successful_unit: string;
  baseline_is_confirmed_invoice: boolean;
  tscl_target_margin_fraction: string;
  evaluated_options: ApiAuditOptionEvaluationL4[];
  feasible_option_count: number;
  recommended_option_id: string | null;
  recommended_option_label: string | null;
  recommended_option_type: AuditOptionType | null;
  recommended_alternative_total_cost: string | null;
  recommended_cost_per_successful_unit: string | null;
  recommended_savings_or_additional_expenditure: string | null;
  recommended_savings_percentage: string | null;
  recommendation_rationale: string;
  vendor_neutral_external_api_preferred: boolean;
  cost_sensitivity: ApiAuditSensitivityPoint[];
  evidence_register: ApiAuditEvidenceEntry[];
  recommendation_limitations: string[];
  markdown_brief_l2: string;
  production_commitment_authorized: boolean;
  capex_commitment_authorized: boolean;
  governance: ApiValidationGateStatus;
  audit: ApiAuditRecord;
}

export interface ComputeAuditPreset {
  id: string;
  label: string;
  description: string;
  form: ComputeAuditForm;
}

function makeDefaultOption(patch: Partial<AuditCandidateForm>): AuditCandidateForm {
  return {
    optionId: "opt_custom",
    optionLabel: "Candidate Option",
    optionType: "THIRD_PARTY_GPU_RENTAL",
    providerLabel: "E0-Synthetic-Provider",
    evidenceGrade: "E0",
    uncertaintyFraction: 0.15,
    riskNote: "",
    apiUnitRate: 2.5,
    apiFixedMonthlyFee: 0,
    gpuSkuName: "E0-GPU-48G-NoMIG",
    gpuArchitecture: "Synthetic-Ada",
    gpuVramGb: 48,
    gpuBandwidthGbps: 864,
    gpuTdpWatts: 350,
    supportsMig: false,
    streamsPerGpuAtSla: 20,
    modelVramFootprintGb: 18,
    kvCacheGbPerStream: 0.25,
    vramSafetyHeadroomFraction: 0.1,
    targetUtilizationCap: 0.85,
    gpusPerServer: 4,
    redundancyMode: "GPU_N_PLUS_K",
    redundancyExtraGpus: 1,
    allowTensorParallel: false,
    gpuHourlyRate: 1.25,
    rateCurrency: "USD",
    fxRateToTarget: 84,
    billedHoursPerMonth: 730,
    committedDiscountFraction: 0,
    availabilityFraction: 1,
    occupancyFraction: 1,
    egressAndStorageMonthly: 15000,
    platformFeeMonthly: 10000,
    rentalIncludesPower: true,
    additionalOpsMonthly: 140000,
    powerSiteLabel: "E0-Candidate-Colo-Site",
    powerBasePue: 1.25,
    powerAmbientTempC: 40,
    powerReferenceTempC: 35,
    powerPueSlopePerC: 0.012,
    powerNetTariffPerKwh: 5.5,
    ...patch,
  };
}

export const COMPUTE_AUDIT_E0_PRESETS: ComputeAuditPreset[] = [
  {
    id: "wl01_voice_ai",
    label: "WL-01 Voice AI E0",
    description:
      "High-volume Voice AI (600k audio min/mo, 42 peak streams): Dedicated 48GB GPU Cloud Pod beats External API.",
    form: {
      auditId: "AUDIT-E0-WL01-VOICE",
      clientLabel: "E0 Enterprise Voice AI Prospect",
      workloadDomain: "VOICE_AI",
      currency: "INR",
      billingUnitLabel: "audio_minute",
      monthlyBillableUnits: 600000,
      successfulWorkloadUnitsMonthly: 600000,
      peakConcurrentStreams: 42,
      requiredPrecision: "FP8",
      targetAvailabilityFraction: 0.995,
      maxP95LatencyMs: 400,
      baselineUncertaintyFraction: 0.15,
      comparableBaselineMonthly: 1500000,
      baselineConfirmedInvoice: false,
      baselineEvidenceGrade: "E0",
      demandEvidenceGrade: "E0",
      tsclTargetMarginFraction: 0.25,
      candidateOptions: [
        makeDefaultOption({
          optionId: "opt_ext_api",
          optionLabel: "External Managed Voice API",
          optionType: "EXTERNAL_API",
          providerLabel: "E0-External-Voice-API",
          apiUnitRate: 2.5,
          apiFixedMonthlyFee: 0,
          additionalOpsMonthly: 0,
          riskNote: "Cross-border audio transit & per-minute API rate variability.",
        }),
        makeDefaultOption({
          optionId: "opt_gpu_rental_48g",
          optionLabel: "Dedicated 48GB GPU Cloud Pod (N+1)",
          optionType: "THIRD_PARTY_GPU_RENTAL",
          providerLabel: "E0-Cloud-GPU-Provider-A",
          gpuSkuName: "E0-GPU-48G-NoMIG",
          gpuArchitecture: "Synthetic-Ada",
          gpuVramGb: 48,
          gpuTdpWatts: 350,
          streamsPerGpuAtSla: 20,
          modelVramFootprintGb: 18,
          kvCacheGbPerStream: 0.25,
          redundancyExtraGpus: 1,
          gpuHourlyRate: 1.25,
          rateCurrency: "USD",
          fxRateToTarget: 84,
          egressAndStorageMonthly: 15000,
          platformFeeMonthly: 10000,
          rentalIncludesPower: true,
          additionalOpsMonthly: 140000,
          riskNote: "Requires E4 latency/jitter load test at 42 concurrent streams.",
        }),
        makeDefaultOption({
          optionId: "opt_colo_141g_mig",
          optionLabel: "High-VRAM 141GB Colocation Pod (Metered Power)",
          optionType: "COLOCATION_POD",
          providerLabel: "E0-Colo-Partner-B",
          gpuSkuName: "E0-GPU-141G-MIG",
          gpuArchitecture: "Synthetic-Hopper",
          gpuVramGb: 141,
          gpuBandwidthGbps: 4800,
          gpuTdpWatts: 700,
          supportsMig: true,
          streamsPerGpuAtSla: 55,
          modelVramFootprintGb: 18,
          kvCacheGbPerStream: 0.25,
          redundancyExtraGpus: 1,
          gpuHourlyRate: 3.6,
          rateCurrency: "USD",
          fxRateToTarget: 84,
          committedDiscountFraction: 0.1,
          egressAndStorageMonthly: 20000,
          platformFeeMonthly: 15000,
          rentalIncludesPower: false,
          additionalOpsMonthly: 95000,
          powerSiteLabel: "E0-Neutral-Colo-Facility",
          powerBasePue: 1.28,
          powerAmbientTempC: 42,
          powerReferenceTempC: 35,
          powerPueSlopePerC: 0.012,
          powerNetTariffPerKwh: 6.2,
          riskNote: "Metered electricity subject to seasonal ambient PUE derating.",
        }),
      ],
    },
  },
  {
    id: "wl02_llm_70b",
    label: "WL-02 Enterprise 70B LLM E0",
    description:
      "70B LLM inference (4,000M tokens/mo, 16 peak streams): 48GB GPU without tensor parallel is screened INFEASIBLE; 141GB pod wins.",
    form: {
      auditId: "AUDIT-E0-WL02-LLM70B",
      clientLabel: "E0 Enterprise 70B LLM Knowledge Assistant",
      workloadDomain: "ENTERPRISE_LLM",
      currency: "USD",
      billingUnitLabel: "1M_tokens",
      monthlyBillableUnits: 4000,
      successfulWorkloadUnitsMonthly: 4000,
      peakConcurrentStreams: 16,
      requiredPrecision: "FP8",
      targetAvailabilityFraction: 0.995,
      maxP95LatencyMs: 1500,
      baselineUncertaintyFraction: 0.15,
      comparableBaselineMonthly: 12000,
      baselineConfirmedInvoice: false,
      baselineEvidenceGrade: "E0",
      demandEvidenceGrade: "E0",
      tsclTargetMarginFraction: 0.25,
      candidateOptions: [
        makeDefaultOption({
          optionId: "opt_ext_llm_api",
          optionLabel: "External Frontier LLM API",
          optionType: "EXTERNAL_API",
          providerLabel: "E0-External-LLM-Vendor",
          apiUnitRate: 2.75,
          apiFixedMonthlyFee: 0,
          additionalOpsMonthly: 0,
          riskNote: "Zero-data-retention enterprise contract required for internal documents.",
        }),
        makeDefaultOption({
          optionId: "opt_48g_no_tp",
          optionLabel: "48GB GPU Pod (No Tensor Parallel — VRAM Test)",
          optionType: "THIRD_PARTY_GPU_RENTAL",
          providerLabel: "E0-Cloud-GPU-48G",
          gpuSkuName: "E0-GPU-48G-NoMIG",
          gpuArchitecture: "Synthetic-Ada",
          gpuVramGb: 48,
          gpuTdpWatts: 350,
          streamsPerGpuAtSla: 8,
          modelVramFootprintGb: 70,
          kvCacheGbPerStream: 1.5,
          allowTensorParallel: false,
          redundancyExtraGpus: 1,
          gpuHourlyRate: 1.25,
          rateCurrency: "USD",
          fxRateToTarget: 1,
          egressAndStorageMonthly: 200,
          platformFeeMonthly: 150,
          rentalIncludesPower: true,
          additionalOpsMonthly: 600,
          riskNote: "Expected to fail VRAM feasibility without multi-GPU tensor parallelism.",
        }),
        makeDefaultOption({
          optionId: "opt_141g_pod",
          optionLabel: "141GB High-VRAM GPU Pod (N+1)",
          optionType: "THIRD_PARTY_GPU_RENTAL",
          providerLabel: "E0-Cloud-GPU-141G",
          gpuSkuName: "E0-GPU-141G-MIG",
          gpuArchitecture: "Synthetic-Hopper",
          gpuVramGb: 141,
          gpuBandwidthGbps: 4800,
          gpuTdpWatts: 700,
          supportsMig: true,
          streamsPerGpuAtSla: 12,
          modelVramFootprintGb: 70,
          kvCacheGbPerStream: 1.5,
          allowTensorParallel: false,
          redundancyExtraGpus: 1,
          gpuHourlyRate: 2.8,
          rateCurrency: "USD",
          fxRateToTarget: 1,
          egressAndStorageMonthly: 250,
          platformFeeMonthly: 200,
          rentalIncludesPower: true,
          additionalOpsMonthly: 500,
          riskNote: "Verify TTFT and tokens/sec SLA on E4 benchmark before migration.",
        }),
      ],
    },
  },
  {
    id: "low_volume_ext_api_wins",
    label: "Low-Volume External API Wins E0",
    description:
      "Vendor-neutrality proof (50k audio min/mo, 6 peak streams): Staying on External API is strictly cheaper than dedicated GPUs.",
    form: {
      auditId: "AUDIT-E0-LOWVOL-EXTAPI",
      clientLabel: "E0 Early-Stage Voice Pilot (Low Volume)",
      workloadDomain: "VOICE_AI",
      currency: "INR",
      billingUnitLabel: "audio_minute",
      monthlyBillableUnits: 50000,
      successfulWorkloadUnitsMonthly: 50000,
      peakConcurrentStreams: 6,
      requiredPrecision: "FP8",
      targetAvailabilityFraction: 0.995,
      maxP95LatencyMs: 400,
      baselineUncertaintyFraction: 0.15,
      comparableBaselineMonthly: 150000,
      baselineConfirmedInvoice: false,
      baselineEvidenceGrade: "E0",
      demandEvidenceGrade: "E0",
      tsclTargetMarginFraction: 0.25,
      candidateOptions: [
        makeDefaultOption({
          optionId: "opt_ext_api_low",
          optionLabel: "External Managed API (Pay-Per-Use)",
          optionType: "EXTERNAL_API",
          providerLabel: "E0-External-API-PayGo",
          apiUnitRate: 2.5,
          apiFixedMonthlyFee: 0,
          additionalOpsMonthly: 0,
          riskNote: "Ideal for low/bursty pilot volume; zero fixed GPU commitment.",
        }),
        makeDefaultOption({
          optionId: "opt_gpu_rental_low",
          optionLabel: "Dedicated 48GB GPU Cloud Pod (N+1)",
          optionType: "THIRD_PARTY_GPU_RENTAL",
          providerLabel: "E0-Cloud-GPU-Provider-A",
          gpuSkuName: "E0-GPU-48G-NoMIG",
          gpuArchitecture: "Synthetic-Ada",
          gpuVramGb: 48,
          gpuTdpWatts: 350,
          streamsPerGpuAtSla: 20,
          modelVramFootprintGb: 18,
          kvCacheGbPerStream: 0.25,
          redundancyExtraGpus: 1,
          gpuHourlyRate: 1.25,
          rateCurrency: "USD",
          fxRateToTarget: 84,
          egressAndStorageMonthly: 15000,
          platformFeeMonthly: 10000,
          rentalIncludesPower: true,
          additionalOpsMonthly: 65000,
          riskNote: "Dedicated capacity is heavily underutilized at 6 peak streams.",
        }),
        makeDefaultOption({
          optionId: "opt_colo_low",
          optionLabel: "Colocation 141GB Pod (Metered Power)",
          optionType: "COLOCATION_POD",
          providerLabel: "E0-Colo-Partner-B",
          gpuSkuName: "E0-GPU-141G-MIG",
          gpuArchitecture: "Synthetic-Hopper",
          gpuVramGb: 141,
          gpuBandwidthGbps: 4800,
          gpuTdpWatts: 700,
          supportsMig: true,
          streamsPerGpuAtSla: 55,
          modelVramFootprintGb: 18,
          kvCacheGbPerStream: 0.25,
          redundancyExtraGpus: 1,
          gpuHourlyRate: 3.6,
          rateCurrency: "USD",
          fxRateToTarget: 84,
          egressAndStorageMonthly: 20000,
          platformFeeMonthly: 15000,
          rentalIncludesPower: false,
          additionalOpsMonthly: 80000,
          powerSiteLabel: "E0-Neutral-Colo-Facility",
          powerBasePue: 1.28,
          powerAmbientTempC: 40,
          powerReferenceTempC: 35,
          powerPueSlopePerC: 0.012,
          powerNetTariffPerKwh: 6.0,
          riskNote: "Fixed colocation and GPU commitment exceeds low-volume API spend.",
        }),
      ],
    },
  },
];

export function validateComputeAuditForm(f: ComputeAuditForm): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!f.auditId.trim()) issues.push({ field: "auditId", message: "Audit ID is required." });
  if (!f.clientLabel.trim())
    issues.push({ field: "clientLabel", message: "Client label is required." });
  if (!f.billingUnitLabel.trim())
    issues.push({ field: "billingUnitLabel", message: "Billing unit label is required." });
  if (!Number.isFinite(f.monthlyBillableUnits) || f.monthlyBillableUnits < 0) {
    issues.push({ field: "monthlyBillableUnits", message: "Monthly billable units must be >= 0." });
  }
  if (
    !Number.isFinite(f.successfulWorkloadUnitsMonthly) ||
    f.successfulWorkloadUnitsMonthly < 0 ||
    f.successfulWorkloadUnitsMonthly > f.monthlyBillableUnits
  ) {
    issues.push({
      field: "successfulWorkloadUnitsMonthly",
      message: "Successful workload units/mo must be in [0, monthlyBillableUnits].",
    });
  }
  if (
    !Number.isFinite(f.targetAvailabilityFraction) ||
    f.targetAvailabilityFraction <= 0 ||
    f.targetAvailabilityFraction > 1
  ) {
    issues.push({
      field: "targetAvailabilityFraction",
      message: "Target availability SLA fraction must be in (0, 1.0].",
    });
  }
  if (
    f.maxP95LatencyMs !== null &&
    (!Number.isFinite(f.maxP95LatencyMs) || f.maxP95LatencyMs <= 0)
  ) {
    issues.push({
      field: "maxP95LatencyMs",
      message: "Max p95 latency (ms) must be > 0 when specified.",
    });
  }
  if (
    !Number.isFinite(f.baselineUncertaintyFraction) ||
    f.baselineUncertaintyFraction < 0 ||
    f.baselineUncertaintyFraction > 1
  ) {
    issues.push({
      field: "baselineUncertaintyFraction",
      message: "Baseline uncertainty fraction must be in [0, 1.0].",
    });
  }
  if (!Number.isInteger(f.peakConcurrentStreams) || f.peakConcurrentStreams < 0) {
    issues.push({
      field: "peakConcurrentStreams",
      message: "Peak concurrent streams must be an integer >= 0.",
    });
  }
  if (!Number.isFinite(f.comparableBaselineMonthly) || f.comparableBaselineMonthly <= 0) {
    issues.push({
      field: "comparableBaselineMonthly",
      message: "Comparable baseline monthly spend must be > 0.",
    });
  }
  if (
    !Number.isFinite(f.tsclTargetMarginFraction) ||
    f.tsclTargetMarginFraction < 0 ||
    f.tsclTargetMarginFraction >= 1
  ) {
    issues.push({
      field: "tsclTargetMarginFraction",
      message: "TSCL target margin fraction must be in [0, 1.0).",
    });
  }
  if (!f.candidateOptions.length) {
    issues.push({
      field: "candidateOptions",
      message: "At least one candidate compute option is required.",
    });
  }
  const seenIds = new Set<string>();
  for (const opt of f.candidateOptions) {
    const id = opt.optionId.trim();
    if (!id) {
      issues.push({ field: "candidateOptions", message: "Every candidate option needs an option_id." });
    } else if (seenIds.has(id)) {
      issues.push({ field: "candidateOptions", message: `Duplicate option_id: "${id}".` });
    }
    seenIds.add(id);

    if (
      !Number.isFinite(opt.uncertaintyFraction) ||
      opt.uncertaintyFraction < 0 ||
      opt.uncertaintyFraction > 1
    ) {
      issues.push({ field: id, message: `Option "${id}" uncertainty fraction must be in [0, 1.0].` });
    }

    if (opt.optionType === "EXTERNAL_API") {
      if (!Number.isFinite(opt.apiUnitRate) || opt.apiUnitRate < 0) {
        issues.push({ field: id, message: `Option "${id}" API unit rate must be >= 0.` });
      }
      if (!Number.isFinite(opt.apiFixedMonthlyFee) || opt.apiFixedMonthlyFee < 0) {
        issues.push({ field: id, message: `Option "${id}" API fixed fee must be >= 0.` });
      }
    } else {
      if (!Number.isFinite(opt.gpuVramGb) || opt.gpuVramGb <= 0) {
        issues.push({ field: id, message: `Option "${id}" GPU VRAM must be > 0.` });
      }
      if (!Number.isFinite(opt.streamsPerGpuAtSla) || opt.streamsPerGpuAtSla <= 0) {
        issues.push({ field: id, message: `Option "${id}" streams/GPU must be > 0.` });
      }
      if (!Number.isFinite(opt.modelVramFootprintGb) || opt.modelVramFootprintGb <= 0) {
        issues.push({ field: id, message: `Option "${id}" model VRAM must be > 0.` });
      }
      if (!Number.isFinite(opt.gpuHourlyRate) || opt.gpuHourlyRate < 0) {
        issues.push({ field: id, message: `Option "${id}" GPU hourly rate must be >= 0.` });
      }
      if (
        opt.rateCurrency !== f.currency &&
        (!Number.isFinite(opt.fxRateToTarget) || opt.fxRateToTarget <= 0)
      ) {
        issues.push({ field: id, message: `Option "${id}" FX rate must be > 0.` });
      }
    }
  }
  return issues;
}

export function buildComputeAuditPayload(f: ComputeAuditForm) {
  const supportedPrecisions: PrecisionFormat[] = Array.from(
    new Set<PrecisionFormat>(["FP16", "BF16", "FP8", "INT8", f.requiredPrecision])
  );

  return {
    audit_id: f.auditId.trim(),
    client_label: f.clientLabel.trim(),
    workload_domain: f.workloadDomain,
    currency: f.currency,
    billing_unit_label: f.billingUnitLabel.trim(),
    monthly_billable_units: String(f.monthlyBillableUnits),
    successful_workload_units_monthly: String(f.successfulWorkloadUnitsMonthly),
    peak_concurrent_streams: f.peakConcurrentStreams,
    required_precision: f.requiredPrecision,
    customer_baseline: {
      currency: f.currency,
      projected_equivalent_monthly: String(f.comparableBaselineMonthly),
      baseline_is_confirmed_invoice: f.baselineConfirmedInvoice,
      evidence_grade: f.baselineEvidenceGrade,
    },
    baseline_uncertainty_fraction: String(f.baselineUncertaintyFraction),
    performance_and_availability_requirements: {
      target_availability_fraction: String(f.targetAvailabilityFraction),
      ...(f.maxP95LatencyMs !== null ? { max_p95_latency_ms: String(f.maxP95LatencyMs) } : {}),
    },
    tscl_target_margin_fraction: String(f.tsclTargetMarginFraction),
    demand_evidence_grade: f.demandEvidenceGrade,
    candidate_options: f.candidateOptions.map((opt) => {
      const riskNotes = opt.riskNote.trim() ? [opt.riskNote.trim()] : [];
      const additionalCostItems =
        opt.additionalOpsMonthly > 0
          ? [
              {
                cost_id: `${opt.optionId.trim()}_ops_support`,
                category: "OPERATIONS_SUPPORT",
                description: "Managed operations, telemetry & support",
                monthly_amount: String(opt.additionalOpsMonthly),
                includes_power: false,
                evidence_grade: opt.evidenceGrade,
              },
            ]
          : [];

      if (opt.optionType === "EXTERNAL_API") {
        return {
          option_id: opt.optionId.trim(),
          option_label: opt.optionLabel.trim(),
          option_type: opt.optionType,
          provider_label: opt.providerLabel.trim() || "External-API-Vendor",
          evidence_grade: opt.evidenceGrade,
          uncertainty_fraction: String(opt.uncertaintyFraction),
          risk_notes: riskNotes,
          api_unit_rate: String(opt.apiUnitRate),
          api_fixed_monthly_fee: String(opt.apiFixedMonthlyFee),
          additional_cost_items: additionalCostItems,
        };
      }

      const separatePowerInput = opt.rentalIncludesPower
        ? null
        : {
            site_label: opt.powerSiteLabel.trim() || "E0-Neutral-Colo-Facility",
            currency: f.currency,
            allocated_gpus: 1,
            gpu_tdp_watts: String(opt.gpuTdpWatts),
            gpu_load_factor: "0.80",
            host_overhead_watts_per_server: "500",
            allocated_servers: 1,
            network_and_storage_kw: "0.50",
            base_pue: String(opt.powerBasePue),
            ambient_temp_c: String(opt.powerAmbientTempC),
            reference_temp_c: String(opt.powerReferenceTempC),
            pue_temp_slope_per_c: String(opt.powerPueSlopePerC),
            wue_liters_per_kwh: "0.0",
            operating_hours_per_month: String(opt.billedHoursPerMonth),
            tariff_components: [
              {
                component_id: `${opt.optionId.trim()}_landed_tariff`,
                label: "Synthetic Net Metered Tariff (E0)",
                rate_per_kwh: String(opt.powerNetTariffPerKwh),
                waiver_fraction: "0",
                evidence_grade: opt.evidenceGrade,
              },
            ],
            evidence_grade: opt.evidenceGrade,
          };

      return {
        option_id: opt.optionId.trim(),
        option_label: opt.optionLabel.trim(),
        option_type: opt.optionType,
        provider_label: opt.providerLabel.trim() || "E0-GPU-Provider",
        evidence_grade: opt.evidenceGrade,
        uncertainty_fraction: String(opt.uncertaintyFraction),
        risk_notes: riskNotes,
        candidate_gpu: {
          sku_name: opt.gpuSkuName.trim(),
          architecture: opt.gpuArchitecture.trim() || "Synthetic-Arch",
          vram_gb: String(opt.gpuVramGb),
          memory_bandwidth_gbps: String(opt.gpuBandwidthGbps),
          tdp_watts: String(opt.gpuTdpWatts),
          supported_precisions: supportedPrecisions,
          supports_mig: opt.supportsMig,
          mig_profiles: opt.supportsMig ? { "1g.18gb": "18", "7g.141gb": String(opt.gpuVramGb) } : {},
          evidence_grade: opt.evidenceGrade,
        },
        streams_per_gpu_at_sla: String(opt.streamsPerGpuAtSla),
        model_vram_footprint_gb: String(opt.modelVramFootprintGb),
        kv_cache_gb_per_stream: String(opt.kvCacheGbPerStream),
        vram_safety_headroom_fraction: String(opt.vramSafetyHeadroomFraction),
        target_utilization_cap: String(opt.targetUtilizationCap),
        gpus_per_server: opt.gpusPerServer,
        redundancy_mode: opt.redundancyMode,
        redundancy_extra_gpus: opt.redundancyExtraGpus,
        allow_tensor_parallel: opt.allowTensorParallel,
        gpu_hourly_rate: String(opt.gpuHourlyRate),
        rate_currency: opt.rateCurrency,
        fx_rate_to_target: opt.rateCurrency === f.currency ? "1" : String(opt.fxRateToTarget),
        billed_hours_per_month: String(opt.billedHoursPerMonth),
        committed_discount_fraction: String(opt.committedDiscountFraction),
        availability_fraction: String(opt.availabilityFraction),
        occupancy_fraction: String(opt.occupancyFraction),
        egress_and_storage_monthly: String(opt.egressAndStorageMonthly),
        platform_fee_monthly: String(opt.platformFeeMonthly),
        rental_includes_power: opt.rentalIncludesPower,
        separate_power_input: separatePowerInput,
        additional_cost_items: additionalCostItems,
      };
    }),
  };
}

export function formatComputeAuditCsv(
  result: ApiComputeAuditL4Response | ApiComputeAuditL2Response
): string {
  const isL4 = result.disclosure_tier === "L4_CONFIDENTIAL_FOUNDER";
  const headers = [
    "audit_id",
    "client_label",
    "disclosure_tier",
    "rank",
    "option_id",
    "option_label",
    "option_type",
    "feasible",
    "gpu_sku",
    "total_allocated_gpus",
    "allocated_servers",
    "facility_load_kw",
    ...(isL4 ? ["internal_delivery_cost_monthly"] : []),
    "client_monthly_cost",
    "client_unit_cost",
    "cost_per_successful_unit",
    "uncertainty_fraction",
    "estimated_savings_vs_baseline_monthly",
    "estimated_savings_vs_baseline_fraction",
    "lowest_evidence_grade",
    "recommended",
    "input_sha256",
  ];

  const rows = result.evaluated_options.map((opt) => {
    if (isL4) {
      const l4Opt = opt as ApiAuditOptionEvaluationL4;
      return [
        result.audit_id,
        result.client_label,
        result.disclosure_tier,
        l4Opt.rank ?? "",
        l4Opt.option_id,
        l4Opt.option_label,
        l4Opt.option_type,
        l4Opt.feasible,
        l4Opt.compute_sizing?.sku_name ?? "",
        l4Opt.compute_sizing?.total_allocated_gpus ?? "",
        l4Opt.compute_sizing?.allocated_servers ?? "",
        l4Opt.power_economics?.total_facility_load_kw ?? "",
        l4Opt.internal_delivery_cost_monthly ?? "",
        l4Opt.proposed_client_monthly_cost ?? "",
        l4Opt.cost_per_delivered_unit ?? "",
        l4Opt.cost_per_successful_unit ?? "",
        l4Opt.uncertainty_fraction,
        l4Opt.estimated_savings_vs_baseline_monthly ?? "",
        l4Opt.estimated_savings_vs_baseline_fraction ?? "",
        l4Opt.lowest_evidence_grade,
        l4Opt.option_id === result.recommended_option_id,
        result.audit.input_sha256,
      ];
    }
    const l2Opt = opt as ApiAuditOptionEvaluationL2;
    return [
      result.audit_id,
      result.client_label,
      result.disclosure_tier,
      l2Opt.rank ?? "",
      l2Opt.option_id,
      l2Opt.option_label,
      l2Opt.option_type,
      l2Opt.feasible,
      l2Opt.recommended_gpu_sku ?? "",
      l2Opt.total_allocated_gpus ?? "",
      l2Opt.allocated_servers ?? "",
      l2Opt.facility_load_kw ?? "",
      l2Opt.client_monthly_cost ?? "",
      l2Opt.client_unit_cost ?? "",
      l2Opt.cost_per_successful_unit ?? "",
      l2Opt.uncertainty_fraction,
      l2Opt.estimated_savings_vs_baseline_monthly ?? "",
      l2Opt.estimated_savings_vs_baseline_fraction ?? "",
      l2Opt.lowest_evidence_grade,
      l2Opt.option_id === result.recommended_option_id,
      result.audit.input_sha256,
    ];
  });

  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}
