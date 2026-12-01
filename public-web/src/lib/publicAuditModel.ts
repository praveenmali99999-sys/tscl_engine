/**
 * Strict L1 Public Compute Audit Domain Model, Enquiry Brief Builder,
 * and Synthetic E0 Sample Audit Report Generator.
 *
 * SECURITY & DISCLOSURE BOUNDARY (L1 PUBLIC):
 * - Contains ONLY public methodology, workload units, performance requirements,
 *   evidence classifications (E0-E5), browser-local scoping brief helpers,
 *   and clearly labelled synthetic E0 sample audit illustrations.
 * - Intentionally excludes ALL Founder L4 economics, internal delivery costs,
 *   gross margins, vendor hourly rates, vendor discounts, customer records,
 *   and private FastAPI URLs or credentials.
 * - Browser-local enquiry generation NEVER submits data to any server.
 */

export type AuditWorkloadDomain =
  | "VOICE_AI"
  | "ENTERPRISE_LLM"
  | "RAG_DOCUMENT_INTELLIGENCE"
  | "COMPUTER_VISION"
  | "CUSTOM";

export type AuditEvidenceGrade = "E0" | "E1" | "E2" | "E3" | "E4" | "E5";

export type AuditRedundancyMode = "NONE" | "GPU_N_PLUS_K" | "NODE_N_PLUS_1";

export type AuditArchitectureType =
  | "EXTERNAL_API"
  | "DEDICATED_GPU_POOL"
  | "COLOCATION_POD";

export interface WorkloadDomainSpec {
  domain: AuditWorkloadDomain;
  label: string;
  canonicalUnit: string;
  unitDescription: string;
  primarySlaMetric: string;
  defaultLatencyMs: number;
  typicalInputsRequired: string[];
}

export interface EvidenceGradeSpec {
  grade: AuditEvidenceGrade;
  label: string;
  scope: string;
  allowedUse: string;
}

export interface AuditEnquiryForm {
  organization: string;
  contactName: string;
  workEmail: string;
  workloadDomain: AuditWorkloadDomain;
  billingUnitLabel: string;
  monthlyVolume: number;
  peakToAverageRatio: number;
  maxP95LatencyMs: number;
  targetAvailabilityPct: number;
  dataResidencyRequirement: string;
  redundancyRequirement: AuditRedundancyMode;
  currentArchitecture: string;
  baselineEvidenceReadiness: "E0_ESTIMATE" | "E1_PUBLIC_LIST" | "E3_INVOICE_UNDER_NDA";
  technicalNotes: string;
}

export interface AuditEnquiryValidationError {
  field: string;
  message: string;
}

export interface AuditEnquiryBrief {
  referenceId: string;
  generatedAtUtc: string;
  disclosureTier: "L1_PUBLIC";
  deliveryStatus: "NOT_SUBMITTED_BROWSER_LOCAL_ONLY";
  dispatchEmail: "contact@tharscl.in";
  organization: string;
  contactName: string;
  workEmail: string;
  workloadDomain: AuditWorkloadDomain;
  workloadDomainLabel: string;
  billingUnitLabel: string;
  monthlyVolume: number;
  peakToAverageRatio: number;
  performanceRequirements: {
    maxP95LatencyMs: number;
    targetAvailabilityPct: number;
    dataResidencyRequirement: string;
    redundancyRequirement: AuditRedundancyMode;
  };
  currentArchitecture: string;
  baselineEvidenceReadiness: AuditEnquiryForm["baselineEvidenceReadiness"];
  technicalNotes: string;
  privacyNotice: string;
  nextSteps: string[];
}

export interface SampleAuditOption {
  optionId: string;
  optionLabel: string;
  architectureType: AuditArchitectureType;
  feasible: boolean;
  infeasibilityReasons: string[];
  rank: number | null;
  referenceGpuSku: string | null;
  allocatedActiveGpus: number | null;
  redundancyGpus: number | null;
  totalAllocatedGpus: number | null;
  allocatedServers: number | null;
  indicativeFacilityLoadKw: number | null;
  /**
   * Relative client budget index (100.0 = Synthetic E0 Current Baseline).
   * Pure L1 illustrative comparison — NOT a commercial quote or internal cost.
   */
  relativeCostIndex: number | null;
  illustrativeSavingsPct: number | null;
  uncertaintyBandPct: number;
  evidenceGrade: AuditEvidenceGrade;
  engineeringNotes: string[];
}

export interface SampleSensitivityRow {
  multiplier: number;
  shockLabel: string;
  recommendedIndex: number;
  deltaVsBaselinePct: number;
  favorableVsBaseline: boolean;
}

export interface SampleEvidenceItem {
  itemId: string;
  category: string;
  parameter: string;
  currentGrade: AuditEvidenceGrade;
  requiredGradeForCommercialSignoff: AuditEvidenceGrade;
  uncertaintyPct: number;
  notes: string;
}

export interface SampleAuditScenario {
  scenarioId: string;
  title: string;
  shortLabel: string;
  disclosureTier: "L1_PUBLIC";
  evidenceGrade: "E0";
  isBindingQuote: false;
  releaseBlocked: true;
  workloadDomain: AuditWorkloadDomain;
  billingUnitLabel: string;
  monthlyBillableUnits: number;
  successfulWorkloadUnitsMonthly: number;
  peakConcurrentStreams: number;
  requiredPrecision: "FP8" | "BF16" | "FP16";
  performanceRequirements: {
    maxP95LatencyMs: number;
    targetAvailabilityPct: number;
    dataResidencyRequirement: string;
    redundancyRequirement: AuditRedundancyMode;
  };
  executiveSummary: string;
  recommendedOptionId: string;
  recommendedOptionLabel: string;
  recommendedArchitectureType: AuditArchitectureType;
  vendorNeutralExternalApiPreferred: boolean;
  recommendationRationale: string;
  options: SampleAuditOption[];
  sensitivity: SampleSensitivityRow[];
  evidenceRegister: SampleEvidenceItem[];
  assumptions: string[];
  limitations: string[];
}

export const TSCL_AUDIT_CONTACT_EMAIL = "contact@tharscl.in" as const;

export const WORKLOAD_DOMAIN_SPECS: WorkloadDomainSpec[] = [
  {
    domain: "VOICE_AI",
    label: "Voice AI (STT · LLM · TTS)",
    canonicalUnit: "audio_minute",
    unitDescription: "Billable duplex conversational audio minutes per month",
    primarySlaMetric: "End-to-end turn latency (ms)",
    defaultLatencyMs: 800,
    typicalInputsRequired: [
      "Monthly audio minutes & operating hours",
      "Peak-to-average concurrency ratio",
      "STT + LLM + TTS model footprints & KV-cache bounds",
      "Turn-latency SLA & telephony/SIP requirements",
    ],
  },
  {
    domain: "ENTERPRISE_LLM",
    label: "Enterprise LLM Inference",
    canonicalUnit: "1M_tokens",
    unitDescription: "Millions of combined input + output tokens per month",
    primarySlaMetric: "TTFT (ms) & min decode tok/s",
    defaultLatencyMs: 1000,
    typicalInputsRequired: [
      "Monthly requests, average input/output tokens & max context",
      "Parameter count, weight precision & GQA KV-cache dimensions",
      "TTFT SLA and minimum user decode speed (tok/s)",
      "Single-GPU vs. multi-GPU tensor-parallel policy",
    ],
  },
  {
    domain: "RAG_DOCUMENT_INTELLIGENCE",
    label: "RAG & Document Intelligence",
    canonicalUnit: "1k_rag_queries",
    unitDescription: "Thousands of grounded retrieval-augmented queries per month",
    primarySlaMetric: "End-to-end query latency (ms)",
    defaultLatencyMs: 3500,
    typicalInputsRequired: [
      "Indexed corpus document count, chunk size & update rate",
      "Embedding dimensions, HNSW index RAM & reranker selection",
      "Top-K retrieved chunks, reranked context tokens & output length",
      "Retrieval + rerank + generation latency budget",
    ],
  },
  {
    domain: "COMPUTER_VISION",
    label: "Computer Vision & Industrial QA",
    canonicalUnit: "1k_frames",
    unitDescription: "Thousands of inspected frames / camera streams per month",
    primarySlaMetric: "p95 frame inference latency (ms)",
    defaultLatencyMs: 120,
    typicalInputsRequired: [
      "Concurrent camera feeds, FPS & image resolution",
      "Model precision (FP16/INT8) & batching tolerance",
      "Edge vs. regional onshore processing boundary",
      "Continuous duty-cycle & failover expectations",
    ],
  },
  {
    domain: "CUSTOM",
    label: "Custom Enterprise AI Workload",
    canonicalUnit: "workload_units",
    unitDescription: "Customer-defined monthly successful workload units",
    primarySlaMetric: "Target p95 completion latency (ms)",
    defaultLatencyMs: 1500,
    typicalInputsRequired: [
      "Primary workload volume & canonical unit definition",
      "Peak concurrency, VRAM footprint & precision constraints",
      "Data residency, availability & redundancy requirements",
      "Current architecture spend baseline (shared under NDA)",
    ],
  },
];

export const EVIDENCE_GRADE_LADDER: EvidenceGradeSpec[] = [
  {
    grade: "E0",
    label: "Synthetic Fixture",
    scope: "Public website sandboxes & sample reports",
    allowedUse: "Methodology illustration only — NEVER commercial quoting",
  },
  {
    grade: "E1",
    label: "Published Datasheet / List Rate",
    scope: "Vendor technical sheets & public list catalogues",
    allowedUse: "Initial physical feasibility screening (precision, MIG, VRAM)",
  },
  {
    grade: "E2",
    label: "Independent Benchmark",
    scope: "Reproducible third-party or published benchmark suites",
    allowedUse: "Indicative throughput bounding prior to customer load tests",
  },
  {
    grade: "E3",
    label: "Confirmed Quote / Customer Invoice",
    scope: "Written vendor proposals & verified client billing under NDA",
    allowedUse: "Required minimum grade for commercial audit comparisons",
  },
  {
    grade: "E4",
    label: "Measured Lab Load-Test Telemetry",
    scope: "Instrumented GPU load testing on exact target model & SLA",
    allowedUse: "Required minimum grade for production GPU capacity sign-off",
  },
  {
    grade: "E5",
    label: "Verified Production Audit",
    scope: "Metered live production utilization, power & unit-cost telemetry",
    allowedUse: "Ongoing optimization & contractual SLA governance",
  },
];

export const INITIAL_AUDIT_ENQUIRY_FORM: AuditEnquiryForm = {
  organization: "",
  contactName: "",
  workEmail: "",
  workloadDomain: "VOICE_AI",
  billingUnitLabel: "audio_minute",
  monthlyVolume: 600000,
  peakToAverageRatio: 2.5,
  maxP95LatencyMs: 800,
  targetAvailabilityPct: 99.5,
  dataResidencyRequirement: "India Onshore Only (Strict Residency)",
  redundancyRequirement: "GPU_N_PLUS_K",
  currentArchitecture: "External Managed APIs",
  baselineEvidenceReadiness: "E3_INVOICE_UNDER_NDA",
  technicalNotes: "",
};

const SECRET_DETECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "API secret key (sk-...)", regex: /\bsk-[A-Za-z0-9_-]{12,}\b/ },
  { label: "AWS access key (AKIA...)", regex: /\bAKIA[0-9A-Z]{16,}\b/ },
  { label: "GitHub token (ghp_/github_pat_)", regex: /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
  { label: "Private key block", regex: /BEGIN [A-Z ]*PRIVATE KEY/i },
  { label: "Bearer authorization header", regex: /Authorization\s*:\s*Bearer\s+\S+/i },
  { label: "Inline password assignment", regex: /\bpassword\s*[:=]\s*\S+/i },
];

export function getWorkloadDomainSpec(domain: AuditWorkloadDomain): WorkloadDomainSpec {
  return (
    WORKLOAD_DOMAIN_SPECS.find((item) => item.domain === domain) ?? WORKLOAD_DOMAIN_SPECS[0]
  );
}

export function detectSensitiveCredentials(text: string): string[] {
  const hits: string[] = [];
  for (const rule of SECRET_DETECTION_PATTERNS) {
    if (rule.regex.test(text)) {
      hits.push(rule.label);
    }
  }
  return hits;
}

export function validateAuditEnquiry(form: AuditEnquiryForm): AuditEnquiryValidationError[] {
  const errors: AuditEnquiryValidationError[] = [];

  if (!form.organization.trim()) {
    errors.push({ field: "organization", message: "Organization name is required." });
  }
  if (!form.contactName.trim()) {
    errors.push({ field: "contactName", message: "Contact name is required." });
  }
  if (!form.workEmail.trim()) {
    errors.push({ field: "workEmail", message: "Work email address is required." });
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.workEmail.trim())) {
    errors.push({ field: "workEmail", message: "Please enter a valid work email address." });
  }
  if (!form.billingUnitLabel.trim()) {
    errors.push({ field: "billingUnitLabel", message: "Workload billing unit label is required." });
  }
  if (!Number.isFinite(form.monthlyVolume) || form.monthlyVolume <= 0) {
    errors.push({
      field: "monthlyVolume",
      message: "Estimated monthly workload volume must be greater than 0.",
    });
  }
  if (!Number.isFinite(form.peakToAverageRatio) || form.peakToAverageRatio < 1) {
    errors.push({
      field: "peakToAverageRatio",
      message: "Peak-to-average concurrency ratio must be >= 1.0.",
    });
  }
  if (!Number.isFinite(form.maxP95LatencyMs) || form.maxP95LatencyMs <= 0) {
    errors.push({
      field: "maxP95LatencyMs",
      message: "Target p95 latency SLA must be greater than 0 ms.",
    });
  }
  if (
    !Number.isFinite(form.targetAvailabilityPct) ||
    form.targetAvailabilityPct <= 0 ||
    form.targetAvailabilityPct > 100
  ) {
    errors.push({
      field: "targetAvailabilityPct",
      message: "Target availability must be between 0 and 100%.",
    });
  }

  const combinedText = [
    form.organization,
    form.contactName,
    form.billingUnitLabel,
    form.technicalNotes,
  ].join("\n");
  const secretHits = detectSensitiveCredentials(combinedText);
  if (secretHits.length > 0) {
    errors.push({
      field: "technicalNotes",
      message: `Remove sensitive credentials or keys before generating a brief (${secretHits.join(", ")}). Do not enter API keys, passwords, or private invoices on this public static site.`,
    });
  }

  return errors;
}

export function buildAuditEnquiryBrief(
  form: AuditEnquiryForm,
  nowIso: string = new Date().toISOString(),
  randomSuffix: number = Math.floor(1000 + Math.random() * 9000)
): AuditEnquiryBrief {
  const domainSpec = getWorkloadDomainSpec(form.workloadDomain);
  const datePart = nowIso.slice(0, 10).replace(/-/g, "");
  const referenceId = `TSCL-AUD-${datePart}-${randomSuffix}`;

  return {
    referenceId,
    generatedAtUtc: nowIso,
    disclosureTier: "L1_PUBLIC",
    deliveryStatus: "NOT_SUBMITTED_BROWSER_LOCAL_ONLY",
    dispatchEmail: TSCL_AUDIT_CONTACT_EMAIL,
    organization: form.organization.trim(),
    contactName: form.contactName.trim(),
    workEmail: form.workEmail.trim(),
    workloadDomain: form.workloadDomain,
    workloadDomainLabel: domainSpec.label,
    billingUnitLabel: form.billingUnitLabel.trim(),
    monthlyVolume: form.monthlyVolume,
    peakToAverageRatio: form.peakToAverageRatio,
    performanceRequirements: {
      maxP95LatencyMs: form.maxP95LatencyMs,
      targetAvailabilityPct: form.targetAvailabilityPct,
      dataResidencyRequirement: form.dataResidencyRequirement,
      redundancyRequirement: form.redundancyRequirement,
    },
    currentArchitecture: form.currentArchitecture,
    baselineEvidenceReadiness: form.baselineEvidenceReadiness,
    technicalNotes: form.technicalNotes.trim() || "No additional technical notes provided.",
    privacyNotice:
      "BROWSER-LOCAL DOCUMENT ONLY: This brief was generated locally on your device. No data was transmitted to TSCL servers, stored in a database, or tracked via cookies.",
    nextSteps: [
      `Send this scoping brief by email to ${TSCL_AUDIT_CONTACT_EMAIL} with subject "[${referenceId}] AI Compute Economics Audit Scoping".`,
      "Do NOT attach raw API keys or unredacted customer PII. Confirmed vendor invoices (E3) and benchmark telemetry (E4) are exchanged only after mutual NDA execution.",
      "TSCL will respond to schedule a technical scoping call and confirm audit scope, evidence requirements, and timeline.",
    ],
  };
}

export function formatAuditEnquiryMarkdown(brief: AuditEnquiryBrief): string {
  return [
    `# TharScale AI Compute Economics Audit — Scoping Brief`,
    ``,
    `- **Reference ID:** \`${brief.referenceId}\``,
    `- **Generated (UTC):** \`${brief.generatedAtUtc}\``,
    `- **Delivery Status:** \`${brief.deliveryStatus}\` *(Not transmitted by website — send directly to ${brief.dispatchEmail})*`,
    `- **Classification:** \`${brief.disclosureTier}\``,
    ``,
    `## 1. Organization & Contact`,
    `- **Organization:** ${brief.organization}`,
    `- **Contact Name:** ${brief.contactName}`,
    `- **Work Email:** ${brief.workEmail}`,
    ``,
    `## 2. Workload Profile & Units`,
    `- **Workload Domain:** ${brief.workloadDomainLabel} (\`${brief.workloadDomain}\`)`,
    `- **Canonical Billing Unit:** \`${brief.billingUnitLabel}\``,
    `- **Estimated Monthly Volume:** ${brief.monthlyVolume.toLocaleString("en-US")} ${brief.billingUnitLabel}`,
    `- **Peak-to-Average Concurrency Ratio:** ${brief.peakToAverageRatio}x`,
    `- **Current Architecture:** ${brief.currentArchitecture}`,
    `- **Baseline Evidence Readiness:** \`${brief.baselineEvidenceReadiness}\``,
    ``,
    `## 3. Performance, Availability & Residency Requirements`,
    `- **Target p95 Latency SLA:** ${brief.performanceRequirements.maxP95LatencyMs} ms`,
    `- **Target Availability:** ${brief.performanceRequirements.targetAvailabilityPct}%`,
    `- **Data Residency Posture:** ${brief.performanceRequirements.dataResidencyRequirement}`,
    `- **Hardware Redundancy Requirement:** \`${brief.performanceRequirements.redundancyRequirement}\``,
    ``,
    `## 4. Technical Notes`,
    brief.technicalNotes,
    ``,
    `## 5. Privacy Notice & Next Steps`,
    `> ${brief.privacyNotice}`,
    ``,
    ...brief.nextSteps.map((step, i) => `${i + 1}. ${step}`),
    ``,
    `*Non-Binding Notice: This scoping brief initiates a technical discovery discussion only and does not constitute a commercial quotation or service commitment.*`,
  ].join("\n");
}

export function buildAuditEnquiryMailto(brief: AuditEnquiryBrief): string {
  const subject = `[${brief.referenceId}] AI Compute Economics Audit Scoping — ${brief.organization}`;
  const body = formatAuditEnquiryMarkdown(brief);
  return `mailto:${brief.dispatchEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// =========================================================================
// SYNTHETIC E0 SAMPLE AUDIT REPORT SCENARIOS (STRICT L1 PUBLIC ONLY)
// =========================================================================

function buildSensitivityRows(baseIndex: number): SampleSensitivityRow[] {
  const shocks: Array<{ multiplier: number; label: string }> = [
    { multiplier: 0.85, label: "-15% favorable utilization / energy" },
    { multiplier: 1.0, label: "Base synthetic E0 case (1.00x)" },
    { multiplier: 1.15, label: "+15% adverse utilization / tariff" },
    { multiplier: 1.3, label: "+30% severe shock" },
  ];
  return shocks.map((s) => {
    const idx = Number((baseIndex * s.multiplier).toFixed(1));
    const deltaPct = Number((100 - idx).toFixed(1));
    return {
      multiplier: s.multiplier,
      shockLabel: s.label,
      recommendedIndex: idx,
      deltaVsBaselinePct: deltaPct,
      favorableVsBaseline: idx < 100,
    };
  });
}

export const PUBLIC_SAMPLE_AUDIT_SCENARIOS: SampleAuditScenario[] = [
  {
    scenarioId: "voice-ai-high-volume-e0",
    title: "Synthetic Sample A — High-Volume Real-Time Voice AI (E0)",
    shortLabel: "Voice AI · High Volume (Dedicated Pool)",
    disclosureTier: "L1_PUBLIC",
    evidenceGrade: "E0",
    isBindingQuote: false,
    releaseBlocked: true,
    workloadDomain: "VOICE_AI",
    billingUnitLabel: "audio_minute",
    monthlyBillableUnits: 600000,
    successfulWorkloadUnitsMonthly: 588000,
    peakConcurrentStreams: 50,
    requiredPrecision: "FP8",
    performanceRequirements: {
      maxP95LatencyMs: 800,
      targetAvailabilityPct: 99.5,
      dataResidencyRequirement: "India Onshore Only",
      redundancyRequirement: "GPU_N_PLUS_K",
    },
    executiveSummary:
      "Illustrative E0 walkthrough for an Indian enterprise contact-center Voice AI workload (STT + LLM + TTS) operating at 600,000 audio_minutes/month (50 peak concurrent streams). Demonstrates how sustained concurrency amortizes a 4-GPU dedicated inference pool below an illustrative External API baseline index.",
    recommendedOptionId: "opt-dedicated-48gb",
    recommendedOptionLabel: "Managed Dedicated 48GB GPU Pool (N+1 GPU)",
    recommendedArchitectureType: "DEDICATED_GPU_POOL",
    vendorNeutralExternalApiPreferred: false,
    recommendationRationale:
      "In this synthetic E0 illustration, sustained peak concurrency (50 streams) yields an integer allocation of 4 GPUs (3 active + 1 failover, 1 chassis), reducing the illustrative client cost index to 52.4 vs. 100.0 for the baseline External API. Even under a +30% adverse cost shock (index 68.1), the dedicated architecture remains below the baseline index — subject to E3 invoice and E4 load-test verification.",
    options: [
      {
        optionId: "opt-dedicated-48gb",
        optionLabel: "Managed Dedicated 48GB GPU Pool (N+1 GPU)",
        architectureType: "DEDICATED_GPU_POOL",
        feasible: true,
        infeasibilityReasons: [],
        rank: 1,
        referenceGpuSku: "Reference 48GB Inference GPU (E0)",
        allocatedActiveGpus: 3,
        redundancyGpus: 1,
        totalAllocatedGpus: 4,
        allocatedServers: 1,
        indicativeFacilityLoadKw: 2.32,
        relativeCostIndex: 52.4,
        illustrativeSavingsPct: 47.6,
        uncertaintyBandPct: 18,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Passes FP8 precision and 48GB VRAM headroom screening (18 GB pipeline + KV cache).",
          "Requires E4 lab load test on customer STT+LLM+TTS stack before production sizing lock.",
        ],
      },
      {
        optionId: "opt-colo-pod-48gb",
        optionLabel: "Onshore Colocation Pod (48GB GPU + Metered Power)",
        architectureType: "COLOCATION_POD",
        feasible: true,
        infeasibilityReasons: [],
        rank: 2,
        referenceGpuSku: "Reference 48GB Inference GPU (E0)",
        allocatedActiveGpus: 3,
        redundancyGpus: 1,
        totalAllocatedGpus: 4,
        allocatedServers: 1,
        indicativeFacilityLoadKw: 2.32,
        relativeCostIndex: 61.8,
        illustrativeSavingsPct: 38.2,
        uncertaintyBandPct: 22,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Separate metered facility electricity modelled with Indian ambient thermal PUE derating.",
          "Longer colocation lead time; economically attractive only with multi-year demand certainty.",
        ],
      },
      {
        optionId: "opt-external-api",
        optionLabel: "Continue on External Managed Voice APIs",
        architectureType: "EXTERNAL_API",
        feasible: true,
        infeasibilityReasons: [],
        rank: 3,
        referenceGpuSku: null,
        allocatedActiveGpus: null,
        redundancyGpus: null,
        totalAllocatedGpus: null,
        allocatedServers: null,
        indicativeFacilityLoadKw: null,
        relativeCostIndex: 100.0,
        illustrativeSavingsPct: 0.0,
        uncertaintyBandPct: 12,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Zero infrastructure commitment and elastic scaling; highest linear unit spend at 600k min/mo.",
          "Verify onshore data residency & voice-recording retention clauses.",
        ],
      },
    ],
    sensitivity: buildSensitivityRows(52.4),
    evidenceRegister: [
      {
        itemId: "EV-01",
        category: "Demand & Concurrency",
        parameter: "Monthly audio minutes (600,000) & 2.5x peak burst factor",
        currentGrade: "E0",
        requiredGradeForCommercialSignoff: "E3",
        uncertaintyPct: 15,
        notes: "Replace synthetic profile with 90-day CDR / call-volume logs under NDA.",
      },
      {
        itemId: "EV-02",
        category: "GPU Throughput @ SLA",
        parameter: "20 streams/GPU meeting <= 800 ms turn latency",
        currentGrade: "E0",
        requiredGradeForCommercialSignoff: "E4",
        uncertaintyPct: 20,
        notes: "Must be validated via instrumented load test on exact STT/LLM/TTS pipeline.",
      },
      {
        itemId: "EV-03",
        category: "Baseline Spend",
        parameter: "Current External API baseline (Index = 100.0)",
        currentGrade: "E0",
        requiredGradeForCommercialSignoff: "E3",
        uncertaintyPct: 12,
        notes: "Replace list-rate assumption with confirmed monthly invoices under NDA.",
      },
    ],
    assumptions: [
      "All numeric values are synthetic E0 demonstration fixtures indexed to Baseline = 100.0.",
      "Successful delivered units assume 98.0% call completion rate (588,000 / 600,000 audio_minutes).",
      "Integer GPU ceiling allocation enforces 85% maximum utilization cap plus N+1 failover GPU.",
      "Public sample intentionally omits internal delivery cost structures, vendor rates, and margins.",
    ],
    limitations: [
      "NOT A COMMERCIAL QUOTATION: E0 sample outputs cannot be used for procurement or contracting.",
      "Actual savings depend on verified customer invoices (E3), written infrastructure quotes (E3), and lab latency benchmarks (E4).",
      "Release approval and infrastructure commitment remain BLOCKED until Founder and technical sign-off.",
    ],
  },
  {
    scenarioId: "low-volume-external-api-wins-e0",
    title: "Synthetic Sample B — Low-Volume Pilot: Stay on External API (E0)",
    shortLabel: "Low Volume · Vendor-Neutral (Stay on API)",
    disclosureTier: "L1_PUBLIC",
    evidenceGrade: "E0",
    isBindingQuote: false,
    releaseBlocked: true,
    workloadDomain: "VOICE_AI",
    billingUnitLabel: "audio_minute",
    monthlyBillableUnits: 50000,
    successfulWorkloadUnitsMonthly: 49000,
    peakConcurrentStreams: 5,
    requiredPrecision: "FP8",
    performanceRequirements: {
      maxP95LatencyMs: 800,
      targetAvailabilityPct: 99.0,
      dataResidencyRequirement: "India Onshore Preferred",
      redundancyRequirement: "GPU_N_PLUS_K",
    },
    executiveSummary:
      "Demonstrates TSCL's strict Vendor-Neutrality rule: at 50,000 audio_minutes/month (5 peak concurrent streams), fixed monthly capacity for even a minimum 2-GPU redundant dedicated pool costs far more per unit than staying on metered External APIs.",
    recommendedOptionId: "opt-external-api-low",
    recommendedOptionLabel: "Stay on External Managed API (Vendor-Neutral Recommendation)",
    recommendedArchitectureType: "EXTERNAL_API",
    vendorNeutralExternalApiPreferred: true,
    recommendationRationale:
      "VENDOR-NEUTRAL VERDICT: Dedicated GPU capacity is under-utilized at 5 peak streams (minimum 2 GPUs with N+1 failover yields relative cost index 265.0 vs. 100.0 for External API). TSCL recommends staying on External APIs and re-auditing only when sustained monthly volume crosses the dedicated-utilization inflection band.",
    options: [
      {
        optionId: "opt-external-api-low",
        optionLabel: "Stay on External Managed API (Vendor-Neutral Recommendation)",
        architectureType: "EXTERNAL_API",
        feasible: true,
        infeasibilityReasons: [],
        rank: 1,
        referenceGpuSku: null,
        allocatedActiveGpus: null,
        redundancyGpus: null,
        totalAllocatedGpus: null,
        allocatedServers: null,
        indicativeFacilityLoadKw: null,
        relativeCostIndex: 100.0,
        illustrativeSavingsPct: 0.0,
        uncertaintyBandPct: 10,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Lowest total monthly and per-unit cost at low/intermittent utilization.",
          "Zero idle GPU capacity penalty during off-peak hours.",
        ],
      },
      {
        optionId: "opt-dedicated-48gb-low",
        optionLabel: "Managed Dedicated 48GB GPU Pool (1 Active + 1 Failover)",
        architectureType: "DEDICATED_GPU_POOL",
        feasible: true,
        infeasibilityReasons: [],
        rank: 2,
        referenceGpuSku: "Reference 48GB Inference GPU (E0)",
        allocatedActiveGpus: 1,
        redundancyGpus: 1,
        totalAllocatedGpus: 2,
        allocatedServers: 1,
        indicativeFacilityLoadKw: 1.54,
        relativeCostIndex: 265.0,
        illustrativeSavingsPct: -165.0,
        uncertaintyBandPct: 18,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Physically feasible but economically unfavorable (-165% vs. External API) due to low occupancy.",
          "Re-evaluate only if strict air-gapped sovereignty overrides unit economics.",
        ],
      },
    ],
    sensitivity: buildSensitivityRows(100.0),
    evidenceRegister: [
      {
        itemId: "EV-B1",
        category: "Demand Trajectory",
        parameter: "50,000 audio_minutes/mo pilot demand",
        currentGrade: "E0",
        requiredGradeForCommercialSignoff: "E3",
        uncertaintyPct: 25,
        notes: "Track monthly growth rate to identify break-even crossover window.",
      },
      {
        itemId: "EV-B2",
        category: "Compliance Override Check",
        parameter: "Whether regulatory residency mandates dedicated isolation regardless of cost",
        currentGrade: "E0",
        requiredGradeForCommercialSignoff: "E3",
        uncertaintyPct: 10,
        notes: "Confirm legal/infosec requirements with enterprise compliance team.",
      },
    ],
    assumptions: [
      "Synthetic E0 demonstration proving TSCL recommends staying on External APIs when dedicated GPUs lose on unit economics.",
      "Minimum N+1 redundancy requires 2 physical GPUs even though active peak load fits on 1 GPU.",
    ],
    limitations: [
      "NOT A COMMERCIAL QUOTATION: Synthetic E0 break-even illustration only.",
      "If strict regulatory data isolation prohibits external APIs, dedicated architecture becomes a compliance-driven decision rather than a cost-savings optimization.",
    ],
  },
  {
    scenarioId: "llm-70b-vram-feasibility-e0",
    title: "Synthetic Sample C — Enterprise 70B LLM Hardware Feasibility Screen (E0)",
    shortLabel: "70B LLM · Physical VRAM Feasibility Gate",
    disclosureTier: "L1_PUBLIC",
    evidenceGrade: "E0",
    isBindingQuote: false,
    releaseBlocked: true,
    workloadDomain: "ENTERPRISE_LLM",
    billingUnitLabel: "1M_tokens",
    monthlyBillableUnits: 3600,
    successfulWorkloadUnitsMonthly: 3564,
    peakConcurrentStreams: 28,
    requiredPrecision: "BF16",
    performanceRequirements: {
      maxP95LatencyMs: 1200,
      targetAvailabilityPct: 99.5,
      dataResidencyRequirement: "Dedicated Single-Tenant India VPC",
      redundancyRequirement: "NODE_N_PLUS_1",
    },
    executiveSummary:
      "Illustrative E0 engineering-first screening for a 70B-parameter BF16 LLM workload (~130+ GiB static weights). Demonstrates how TharScale rejects physically infeasible 48GB single-GPU configurations BEFORE pricing, recommending a feasible High-VRAM / Tensor-Parallel architecture.",
    recommendedOptionId: "opt-highvram-141gb",
    recommendedOptionLabel: "High-VRAM 141GB Multi-GPU Pool (Tensor-Parallel Feasible)",
    recommendedArchitectureType: "DEDICATED_GPU_POOL",
    vendorNeutralExternalApiPreferred: false,
    recommendationRationale:
      "Single-GPU 48GB deployment is physically INFEASIBLE (70B BF16 static weights exceed usable 48GB VRAM without tensor parallelism) and is disqualified before cost ranking. Among physically feasible options meeting dedicated onshore VPC residency, the High-VRAM 141GB architecture ranks #1 (illustrative index 74.0 vs. 100.0 baseline), subject to E4 TTFT/decode telemetry.",
    options: [
      {
        optionId: "opt-highvram-141gb",
        optionLabel: "High-VRAM 141GB Multi-GPU Pool (Tensor-Parallel Feasible)",
        architectureType: "DEDICATED_GPU_POOL",
        feasible: true,
        infeasibilityReasons: [],
        rank: 1,
        referenceGpuSku: "Reference 141GB High-VRAM GPU (E1)",
        allocatedActiveGpus: 4,
        redundancyGpus: 4,
        totalAllocatedGpus: 8,
        allocatedServers: 2,
        indicativeFacilityLoadKw: 9.8,
        relativeCostIndex: 74.0,
        illustrativeSavingsPct: 26.0,
        uncertaintyBandPct: 20,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Satisfies BF16 weights + GQA KV cache + 10% VRAM safety headroom with NODE_N_PLUS_1 failover.",
          "Requires E4 lab benchmarking of TTFT (<= 1200 ms) and decode tok/s under 28 concurrent users.",
        ],
      },
      {
        optionId: "opt-external-api-llm",
        optionLabel: "External Managed 70B LLM API (Baseline)",
        architectureType: "EXTERNAL_API",
        feasible: true,
        infeasibilityReasons: [],
        rank: 2,
        referenceGpuSku: null,
        allocatedActiveGpus: null,
        redundancyGpus: null,
        totalAllocatedGpus: null,
        allocatedServers: null,
        indicativeFacilityLoadKw: null,
        relativeCostIndex: 100.0,
        illustrativeSavingsPct: 0.0,
        uncertaintyBandPct: 12,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Feasible fallback if zero-data-retention API terms satisfy internal security review.",
        ],
      },
      {
        optionId: "opt-infeasible-48gb",
        optionLabel: "Single-GPU 48GB Replica (No Tensor Parallel)",
        architectureType: "DEDICATED_GPU_POOL",
        feasible: false,
        infeasibilityReasons: [
          "70B BF16 static weights (~130.4 GiB) exceed usable per-GPU VRAM (43.2 GiB after 10% safety headroom) with tensor parallelism disabled.",
        ],
        rank: null,
        referenceGpuSku: "Reference 48GB Inference GPU (E0)",
        allocatedActiveGpus: 0,
        redundancyGpus: 0,
        totalAllocatedGpus: 0,
        allocatedServers: 0,
        indicativeFacilityLoadKw: null,
        relativeCostIndex: null,
        illustrativeSavingsPct: null,
        uncertaintyBandPct: 0,
        evidenceGrade: "E0",
        engineeringNotes: [
          "Rejected automatically by physical VRAM feasibility screening — zero GPUs allocated and excluded from commercial ranking.",
        ],
      },
    ],
    sensitivity: buildSensitivityRows(74.0),
    evidenceRegister: [
      {
        itemId: "EV-C1",
        category: "Model Weights & KV Cache",
        parameter: "70B BF16 weights + GQA KV-cache memory profile",
        currentGrade: "E1",
        requiredGradeForCommercialSignoff: "E4",
        uncertaintyPct: 10,
        notes: "Verify quantized FP8/INT4 quality trade-offs with customer evaluation harness.",
      },
      {
        itemId: "EV-C2",
        category: "Latency SLA (TTFT & Decode)",
        parameter: "TTFT <= 1,200 ms at 28 concurrent users",
        currentGrade: "E0",
        requiredGradeForCommercialSignoff: "E4",
        uncertaintyPct: 22,
        notes: "Prompt length distribution strongly affects prefill TTFT; require real prompt telemetry.",
      },
    ],
    assumptions: [
      "Synthetic E0 demonstration illustrating engineering-first VRAM infeasibility screening.",
      "NODE_N_PLUS_1 allocates a full failover server (4 active + 4 failover GPUs = 8 GPUs across 2 servers).",
    ],
    limitations: [
      "NOT A COMMERCIAL QUOTATION: Synthetic E0 sample report for methodology inspection only.",
      "Quantization (e.g., FP8/INT4) could alter GPU requirements if validated against customer accuracy gates.",
    ],
  },
];

export function getSampleAuditScenario(scenarioId: string): SampleAuditScenario {
  return (
    PUBLIC_SAMPLE_AUDIT_SCENARIOS.find((s) => s.scenarioId === scenarioId) ??
    PUBLIC_SAMPLE_AUDIT_SCENARIOS[0]
  );
}

export function formatSampleReportMarkdown(scenario: SampleAuditScenario): string {
  const lines: string[] = [
    `# ${scenario.title}`,
    ``,
    `> **UNVERIFIED DEMONSTRATION — E0 SYNTHETIC SAMPLE REPORT (${scenario.disclosureTier})**  `,
    `> **NOT A COMMERCIAL QUOTATION.** All figures are synthetic \`E0\` illustrative indices (Baseline = \`100.0\`). No internal delivery costs, vendor rates, or margins are disclosed on this public surface.`,
    ``,
    `## 1. Workload Profile & Performance Requirements`,
    `- **Workload Domain:** \`${scenario.workloadDomain}\``,
    `- **Canonical Unit:** \`${scenario.billingUnitLabel}\``,
    `- **Monthly Modelled Volume:** ${scenario.monthlyBillableUnits.toLocaleString("en-US")} ${scenario.billingUnitLabel} (Successful units: ${scenario.successfulWorkloadUnitsMonthly.toLocaleString("en-US")})`,
    `- **Peak Concurrency:** ${scenario.peakConcurrentStreams} concurrent streams`,
    `- **Required Precision:** \`${scenario.requiredPrecision}\``,
    `- **Latency SLA:** <= ${scenario.performanceRequirements.maxP95LatencyMs} ms p95`,
    `- **Target Availability:** ${scenario.performanceRequirements.targetAvailabilityPct}%`,
    `- **Data Residency:** ${scenario.performanceRequirements.dataResidencyRequirement}`,
    `- **Redundancy Mode:** \`${scenario.performanceRequirements.redundancyRequirement}\``,
    ``,
    `## 2. Vendor-Neutral Recommendation`,
    `- **Recommended Option:** ${scenario.recommendedOptionLabel} (\`${scenario.recommendedArchitectureType}\`)`,
    `- **External API Preferred:** ${scenario.vendorNeutralExternalApiPreferred ? "YES (Vendor-Neutral: Stay on External API)" : "NO"}`,
    `- **Rationale:** ${scenario.recommendationRationale}`,
    ``,
    `## 3. Architecture Comparison (Indexed to Baseline = 100.0)`,
    `| Rank | Option | Type | Feasible | GPUs (Active+Red) | Facility kW | Rel. Cost Index | Illustrative Delta | Evidence |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |`,
  ];

  for (const opt of scenario.options) {
    const gpuStr =
      opt.totalAllocatedGpus !== null
        ? `${opt.totalAllocatedGpus} (${opt.allocatedActiveGpus}+${opt.redundancyGpus})`
        : "Metered API";
    const kwStr = opt.indicativeFacilityLoadKw !== null ? `${opt.indicativeFacilityLoadKw} kW` : "N/A";
    const idxStr = opt.relativeCostIndex !== null ? `${opt.relativeCostIndex.toFixed(1)}` : "N/A";
    const savStr =
      opt.illustrativeSavingsPct !== null
        ? `${opt.illustrativeSavingsPct >= 0 ? "+" : ""}${opt.illustrativeSavingsPct.toFixed(1)}%`
        : "INFEASIBLE";
    lines.push(
      `| ${opt.rank ?? "—"} | ${opt.optionLabel} | \`${opt.architectureType}\` | ${opt.feasible ? "YES" : "NO"} | ${gpuStr} | ${kwStr} | ${idxStr} | ${savStr} | \`${opt.evidenceGrade}\` |`
    );
  }

  lines.push(
    ``,
    `## 4. Cost-Shock Sensitivity (Recommended Option vs. Baseline = 100.0)`,
    `| Shock Scenario | Multiplier | Recommended Index | Delta vs. Baseline | Favorable |`,
    `| :--- | :--- | :--- | :--- | :--- |`
  );
  for (const row of scenario.sensitivity) {
    lines.push(
      `| ${row.shockLabel} | ${row.multiplier.toFixed(2)}x | ${row.recommendedIndex.toFixed(1)} | ${row.deltaVsBaselinePct >= 0 ? "+" : ""}${row.deltaVsBaselinePct.toFixed(1)}% | ${row.favorableVsBaseline ? "YES" : "NO"} |`
    );
  }

  lines.push(
    ``,
    `## 5. Evidence & Uncertainty Register`,
    `| ID | Category | Parameter | Current | Required | Uncertainty | Notes |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- | :--- |`
  );
  for (const ev of scenario.evidenceRegister) {
    lines.push(
      `| ${ev.itemId} | ${ev.category} | ${ev.parameter} | \`${ev.currentGrade}\` | \`${ev.requiredGradeForCommercialSignoff}\` | ±${ev.uncertaintyPct}% | ${ev.notes} |`
    );
  }

  lines.push(``, `## 6. Key Assumptions`);
  for (const a of scenario.assumptions) lines.push(`- ${a}`);

  lines.push(``, `## 7. Explicit Limitations & Release Gate`);
  for (const l of scenario.limitations) lines.push(`- ${l}`);

  lines.push(
    ``,
    `---`,
    `*Generated locally from TharScale L1 Public Sample Data (TSCL). Contact ${TSCL_AUDIT_CONTACT_EMAIL} to scope an NDA-protected E3/E4 Compute Economics Audit.*`
  );

  return lines.join("\n");
}
