/**
 * Canonical L1 Public Solutions & Customer-Segment Catalog (TSCL-WEB-007 / TSCL-WEB-IA-001).
 *
 * Strictly L1 PUBLIC safe:
 * - Zero invented pricing, internal margins, vendor quotes, or unverified customer claims.
 * - Explicit availability/maturity status on every solution.
 */

import { MaturityStatusKey } from "@/lib/companyConfig";

export type CustomerSegmentId =
  | "ALL"
  | "VOICE_AI"
  | "ENTERPRISE_LLM_RAG"
  | "BPO_CX"
  | "BFSI_REGULATED"
  | "AI_SAAS"
  | "INFRA_INVESTORS";

export interface CustomerSegmentSpec {
  id: CustomerSegmentId;
  label: string;
  shortLabel: string;
  typicalWorkloads: string;
  primaryPain: string;
  keyDecision: string;
}

export interface SolutionCategorySpec {
  id: string;
  code: string;
  title: string;
  problem: string;
  approach: string;
  deliverable: string;
  businessValue: string;
  status: MaturityStatusKey;
  nextActionLabel: string;
  nextActionHref: string;
  relevantSegments: CustomerSegmentId[];
}

export const CUSTOMER_SEGMENTS: CustomerSegmentSpec[] = [
  {
    id: "VOICE_AI",
    label: "Voice AI Startups & Platform Operators",
    shortLabel: "Voice AI",
    typicalWorkloads: "Real-time STT + LLM + TTS pipelines, sub-300–700 ms conversational turn SLAs, bursty daytime concurrency.",
    primaryPain: "External voice/LLM API stacking compresses per-minute gross margins, while naive dedicated GPUs sit idle off-peak.",
    keyDecision: "Exact per-minute break-even between external APIs, hybrid routing, and dedicated Indian GPU pools.",
  },
  {
    id: "ENTERPRISE_LLM_RAG",
    label: "Enterprise LLM & RAG Teams",
    shortLabel: "Enterprise LLM & RAG",
    typicalWorkloads: "Internal copilots, document extraction, embedding + vector retrieval + reranking + 7B–70B generation.",
    primaryPain: "Unpredictable token bills, KV-cache memory bottlenecks, and uncertainty on SLM vs frontier LLM trade-offs.",
    keyDecision: "Hardware-feasible GPU precision/VRAM sizing and cost-per-1M-tokens / cost-per-1k-queries optimization.",
  },
  {
    id: "BPO_CX",
    label: "BPO & Customer-Experience Providers",
    shortLabel: "BPO & CX",
    typicalWorkloads: "High-volume call QA summarization, live agent assist, multilingual voice/WhatsApp automation.",
    primaryPain: "Fixed-outcome or per-seat CX contracts turn unoptimized AI inference directly into negative contract margins.",
    keyDecision: "Separating latency-critical real-time voice from batch QA workloads across cost-optimal compute tiers.",
  },
  {
    id: "BFSI_REGULATED",
    label: "BFSI & Regulated Enterprises",
    shortLabel: "BFSI & Regulated",
    typicalWorkloads: "KYC/document intelligence, underwriting memos, compliance RAG, fraud detection under India residency rules.",
    primaryPain: "Data-residency and auditability mandates restrict cross-border APIs while vendor quotes lack transparent TCO math.",
    keyDecision: "Auditable, India-pinned hybrid/onshore compute architecture with explicit E0–E5 evidence governance.",
  },
  {
    id: "AI_SAAS",
    label: "AI SaaS Companies",
    shortLabel: "AI SaaS",
    typicalWorkloads: "Multi-tenant inference APIs, multimodal/vision pipelines, customer-facing vertical AI features.",
    primaryPain: "Cloud startup credits expiring into an unexpected COGS cliff without unit-level compute visibility.",
    keyDecision: "Post-credit-cliff multi-cloud and Indian neocloud architecture sizing before signing annual commitments.",
  },
  {
    id: "INFRA_INVESTORS",
    label: "Infrastructure Investors & Data-Centre Developers",
    shortLabel: "Infra & DC Developers",
    typicalWorkloads: "AI-ready rack density, high-ambient Indian cooling, renewable power & multi-state site screening.",
    primaryPain: "Temperate-climate PUE assumptions, water stress, and unverified power/fibre timelines derail AI DC economics.",
    keyDecision: "Thermal-derated facility power/WUE modelling and neutral multi-criteria Indian site feasibility screening.",
  },
];

export const SOLUTION_CATEGORIES: SolutionCategorySpec[] = [
  {
    id: "compute-economics",
    code: "SOL-01",
    title: "AI Compute Economics & Cost Optimization",
    problem:
      "AI teams scale API or cloud GPU spend without knowing true cost per successful workload unit or when dedicated compute beats managed APIs.",
    approach:
      "Model canonical workload units, peak-to-average utilization cliffs, redundancy overhead, and deployment alternatives using deterministic, vendor-neutral engineering math.",
    deliverable:
      "Executive Compute Economics Brief, sensitivity stress tests, break-even volume thresholds, and an explicit E0–E5 evidence register.",
    businessValue:
      "Gives CTOs and CFOs an auditable decision basis before signing multi-quarter GPU reservations or scaling unbounded API spend.",
    status: "available_scoping",
    nextActionLabel: "Explore Compute Audit →",
    nextActionHref: "/audit/",
    relevantSegments: ["VOICE_AI", "ENTERPRISE_LLM_RAG", "BPO_CX", "BFSI_REGULATED", "AI_SAAS"],
  },
  {
    id: "workload-gpu-engineering",
    code: "SOL-02",
    title: "Workload & GPU Infrastructure Engineering",
    problem:
      "Proposals routinely fail when spreadsheets hide fractional GPUs, ignore hardware MIG constraints, or under-size KV-cache VRAM and N+1 failover.",
    approach:
      "Screen candidate accelerators against hard precision (FP8/BF16/INT8/FP64), static weights + dynamic KV-cache VRAM, tensor-parallel ceilings, and failure-domain redundancy.",
    deliverable:
      "Deterministic GPU & server allocation bill of quantities, feasibility rejection log, and workload-to-hardware sizing specification.",
    businessValue:
      "Eliminates physically infeasible deployments and prevents over-provisioning high-cost GPUs where mid-tier accelerators meet SLA.",
    status: "available_scoping",
    nextActionLabel: "Launch Compute Explorer →",
    nextActionHref: "/compute-explorer/",
    relevantSegments: ["VOICE_AI", "ENTERPRISE_LLM_RAG", "BFSI_REGULATED", "AI_SAAS"],
  },
  {
    id: "voice-ai-optimization",
    code: "SOL-03",
    title: "Voice AI Infrastructure Optimization",
    problem:
      "Real-time Indic Voice AI stacks combine telephony, STT, LLM, and TTS under strict sub-second latency while facing steep daytime concurrency spikes.",
    approach:
      "Decompose end-to-end audio-minute pipelines, separate real-time vs batch QA tiers, and model peak-to-average GPU occupancy against external voice APIs.",
    deliverable:
      "Voice AI concurrency sizing blueprint, per-audio-minute architectural trade-off study, and E4 load-test verification checklist.",
    businessValue:
      "Protects per-minute product gross margins and latency SLAs as Indian voice call volumes scale.",
    status: "available_scoping",
    nextActionLabel: "Prepare Voice AI Brief →",
    nextActionHref: "/audit/enquiry/",
    relevantSegments: ["VOICE_AI", "BPO_CX"],
  },
  {
    id: "dc-engineering-feasibility",
    code: "SOL-04",
    title: "Data Centre Engineering & Feasibility",
    problem:
      "High-density AI clusters in India face extreme summer ambient temperatures, water scarcity, and DISCOM/STU grid energisation bottlenecks.",
    approach:
      "Apply thermal-derated PUE, fit-for-use water/WUE modelling, air vs direct-liquid vs immersion cooling trade-offs, and structured facility feasibility gates.",
    deliverable:
      "Thermal-aware power & cooling profile, water-resilience screening, and technical site-readiness gap checklist.",
    businessValue:
      "Prevents under-estimated power/cooling OPEX and surface-level facility assumptions before capital commitments.",
    status: "in_validation",
    nextActionLabel: "Open Decision Lab Sandbox →",
    nextActionHref: "/decision-lab/",
    relevantSegments: ["INFRA_INVESTORS", "BFSI_REGULATED"],
  },
  {
    id: "vendor-neutral-procurement",
    code: "SOL-05",
    title: "Vendor-Neutral Compute Procurement Advisory",
    problem:
      "Hyperscalers, Indian neoclouds, hardware OEMs, and cloud resellers all provide free sizing designed to steer buyers onto their own platforms.",
    approach:
      "Benchmark vendor quotations side-by-side on identical unit economics, SLA boundaries, and residency constraints with zero vendor commissions or kickbacks.",
    deliverable:
      "Normalized multi-vendor RFP evaluation matrix and risk-adjusted architecture recommendation (including recommending staying on APIs when APIs win).",
    businessValue:
      "Removes sales-incentive bias from high-stakes cloud, GPU rental, and colocation negotiations.",
    status: "available_scoping",
    nextActionLabel: "Scope Procurement Review →",
    nextActionHref: "/contact/",
    relevantSegments: ["VOICE_AI", "ENTERPRISE_LLM_RAG", "BPO_CX", "BFSI_REGULATED", "AI_SAAS"],
  },
  {
    id: "india-policy-intelligence",
    code: "SOL-06",
    title: "India Compute, Energy & Policy Intelligence",
    problem:
      "Indian buyers and infrastructure developers must navigate multi-state DC policies, data-residency expectations, renewable open-access rules, and public compute programmes.",
    approach:
      "Maintain an unbiased, user-weighted multi-state regional framework alongside structured regulatory and eligibility verification criteria without presuming a winning state.",
    deliverable:
      "Neutral multi-state screening matrix, India residency architecture checklist, and evidence-gated policy verification roadmap.",
    businessValue:
      "Replaces anecdote-driven site or scheme assumptions with transparent, auditable regional comparison.",
    status: "in_validation",
    nextActionLabel: "Explore India Site Matrix →",
    nextActionHref: "/india-compute-intelligence/",
    relevantSegments: ["BFSI_REGULATED", "INFRA_INVESTORS", "ENTERPRISE_LLM_RAG"],
  },
];
