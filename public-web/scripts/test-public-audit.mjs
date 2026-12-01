#!/usr/bin/env node
/**
 * TSCL-DEV-012 Automated Validation, Engineering Reconciliation & L1 Confidentiality Test Suite
 * (`public-web/scripts/test-public-audit.mjs`)
 *
 * Executes 37 meaningful automated checks covering:
 *  - Workload domain specs & canonical unit contracts
 *  - DEC-025 E0-E5 evidence ladder & non-binding commercial gates
 *  - Synthetic E0 sample audit scenarios (Dedicated Pool, Vendor-Neutral Stay-on-API, 70B VRAM Infeasible)
 *  - Cross-reconciliation with publicModels.ts integer GPU sizing engine
 *  - Sensitivity shock monotonicity & break-even logic
 *  - Enquiry form validation bounds & secret/credential rejection guard
 *  - Honest browser-local brief semantics (never claims server submission)
 *  - Strict L1 confidentiality scan across all generated sample reports & enquiry outputs
 */

import assert from "node:assert/strict";
import {
  EVIDENCE_GRADE_LADDER,
  INITIAL_AUDIT_ENQUIRY_FORM,
  PUBLIC_SAMPLE_AUDIT_SCENARIOS,
  TSCL_AUDIT_CONTACT_EMAIL,
  WORKLOAD_DOMAIN_SPECS,
  buildAuditEnquiryBrief,
  buildAuditEnquiryMailto,
  detectSensitiveCredentials,
  formatAuditEnquiryMarkdown,
  formatSampleReportMarkdown,
  getSampleAuditScenario,
  getWorkloadDomainSpec,
  validateAuditEnquiry,
} from "../src/lib/publicAuditModel.ts";
import { evaluateGpuSizingDemo, PUBLIC_GPU_CATALOGUE } from "../src/lib/publicModels.ts";

let passed = 0;
let failed = 0;

function testCase(id, label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS  [${String(id).padStart(2, "0")}] ${label}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  [${String(id).padStart(2, "0")}] ${label}`);
    console.error(`      ${err instanceof Error ? err.message : String(err)}`);
  }
}

const VALID_ENQUIRY = {
  ...INITIAL_AUDIT_ENQUIRY_FORM,
  organization: "Synthetic Enterprise India Pvt. Ltd.",
  contactName: "Engineering Lead",
  workEmail: "lead@example-enterprise.in",
  technicalNotes: "Evaluating 600k audio minutes/month under Indian onshore residency.",
};

const FORBIDDEN_L4_TOKENS = [
  "L4_CONFIDENTIAL_FOUNDER",
  "full_delivery_cost_monthly",
  "gross_margin_monthly",
  "target_margin_fraction",
  "rental_economics",
  "pricing_l4",
  "selling_price_monthly",
  "gpu_hourly_rate",
  "committed_discount_fraction",
  "TSCL_FOUNDER_API_TOKEN",
  "localhost:8000",
  "127.0.0.1:8000",
];

console.log("\n=== TSCL-DEV-012 Public Compute Audit Validation & Confidentiality Suite ===\n");

// --- Group 1: Workload Domains & Canonical Units (01-06) ---
testCase(1, "Defines all 5 canonical enterprise AI workload domains", () => {
  const domains = WORKLOAD_DOMAIN_SPECS.map((d) => d.domain);
  assert.deepEqual(domains, [
    "VOICE_AI",
    "ENTERPRISE_LLM",
    "RAG_DOCUMENT_INTELLIGENCE",
    "COMPUTER_VISION",
    "CUSTOM",
  ]);
});

testCase(2, "Voice AI domain maps to audio_minute canonical unit and <= 800 ms default SLA", () => {
  const spec = getWorkloadDomainSpec("VOICE_AI");
  assert.equal(spec.canonicalUnit, "audio_minute");
  assert.equal(spec.defaultLatencyMs, 800);
});

testCase(3, "Enterprise LLM domain maps to 1M_tokens canonical unit", () => {
  const spec = getWorkloadDomainSpec("ENTERPRISE_LLM");
  assert.equal(spec.canonicalUnit, "1M_tokens");
  assert.ok(spec.primarySlaMetric.includes("TTFT"));
});

testCase(4, "RAG domain maps to 1k_rag_queries canonical unit", () => {
  const spec = getWorkloadDomainSpec("RAG_DOCUMENT_INTELLIGENCE");
  assert.equal(spec.canonicalUnit, "1k_rag_queries");
});

testCase(5, "Computer Vision domain maps to 1k_frames canonical unit", () => {
  const spec = getWorkloadDomainSpec("COMPUTER_VISION");
  assert.equal(spec.canonicalUnit, "1k_frames");
});

testCase(6, "Every workload domain declares at least 4 required audit intake inputs", () => {
  for (const spec of WORKLOAD_DOMAIN_SPECS) {
    assert.ok(spec.typicalInputsRequired.length >= 4, `${spec.domain} missing required inputs`);
  }
});

// --- Group 2: DEC-025 Evidence Ladder & Non-Binding Gates (07-10) ---
testCase(7, "Evidence classification ladder covers exact E0 through E5 hierarchy", () => {
  assert.deepEqual(
    EVIDENCE_GRADE_LADDER.map((e) => e.grade),
    ["E0", "E1", "E2", "E3", "E4", "E5"]
  );
});

testCase(8, "E0 classification explicitly prohibits commercial quoting", () => {
  const e0 = EVIDENCE_GRADE_LADDER[0];
  assert.equal(e0.grade, "E0");
  assert.match(e0.allowedUse, /NEVER commercial quoting/i);
});

testCase(9, "All 3 public sample scenarios enforce L1_PUBLIC, E0, isBindingQuote=false, releaseBlocked=true", () => {
  assert.equal(PUBLIC_SAMPLE_AUDIT_SCENARIOS.length, 3);
  for (const s of PUBLIC_SAMPLE_AUDIT_SCENARIOS) {
    assert.equal(s.disclosureTier, "L1_PUBLIC");
    assert.equal(s.evidenceGrade, "E0");
    assert.equal(s.isBindingQuote, false);
    assert.equal(s.releaseBlocked, true);
  }
});

testCase(10, "Every sample scenario enforces successfulWorkloadUnitsMonthly <= monthlyBillableUnits", () => {
  for (const s of PUBLIC_SAMPLE_AUDIT_SCENARIOS) {
    assert.ok(s.successfulWorkloadUnitsMonthly > 0);
    assert.ok(s.successfulWorkloadUnitsMonthly <= s.monthlyBillableUnits);
  }
});

// --- Group 3: Sample Scenario Physics, Vendor Neutrality & Sizing Reconciliation (11-18) ---
testCase(11, "Sample A (High-Volume Voice AI) recommends Dedicated 48GB GPU Pool ranked #1", () => {
  const s = getSampleAuditScenario("voice-ai-high-volume-e0");
  assert.equal(s.recommendedArchitectureType, "DEDICATED_GPU_POOL");
  assert.equal(s.vendorNeutralExternalApiPreferred, false);
  const rank1 = s.options.find((o) => o.rank === 1);
  assert.equal(rank1?.optionId, s.recommendedOptionId);
  assert.ok((rank1?.relativeCostIndex ?? 999) < 100);
});

testCase(12, "Sample A GPU allocation (3 active + 1 red = 4 GPUs / 1 srv) reconciles with publicModels.ts", () => {
  const s = getSampleAuditScenario("voice-ai-high-volume-e0");
  const opt = s.options.find((o) => o.optionId === "opt-dedicated-48gb");
  const gpu48 = PUBLIC_GPU_CATALOGUE.find((g) => g.skuId === "e0-ada-48g");
  assert.ok(opt && gpu48);
  const sized = evaluateGpuSizingDemo(gpu48, {
    requiredPrecision: "FP8",
    peakConcurrentStreams: s.peakConcurrentStreams,
    streamsPerGpuAtSla: 20,
    modelVramFootprintGb: 18,
    kvCacheGbPerStream: 0.25,
    vramSafetyHeadroomFraction: 0.1,
    targetUtilizationCap: 0.85,
    gpusPerServer: 4,
    redundancyMode: "GPU_N_PLUS_K",
    redundancyExtraGpus: 1,
    requireMigProfile: "NONE",
    allowTensorParallel: false,
  });
  assert.equal(sized.feasible, true);
  assert.equal(opt.allocatedActiveGpus, sized.allocatedActiveGpus);
  assert.equal(opt.redundancyGpus, sized.redundancyGpus);
  assert.equal(opt.totalAllocatedGpus, sized.totalAllocatedGpus);
  assert.equal(opt.allocatedServers, sized.allocatedServers);
});

testCase(13, "Sample B (Low-Volume Pilot) enforces Vendor Neutrality: Stay on External API wins #1", () => {
  const s = getSampleAuditScenario("low-volume-external-api-wins-e0");
  assert.equal(s.vendorNeutralExternalApiPreferred, true);
  assert.equal(s.recommendedArchitectureType, "EXTERNAL_API");
  const apiOpt = s.options.find((o) => o.architectureType === "EXTERNAL_API");
  const gpuOpt = s.options.find((o) => o.architectureType === "DEDICATED_GPU_POOL");
  assert.equal(apiOpt?.rank, 1);
  assert.equal(gpuOpt?.rank, 2);
  assert.ok((gpuOpt?.relativeCostIndex ?? 0) > 100);
  assert.ok((gpuOpt?.illustrativeSavingsPct ?? 0) < 0);
});

testCase(14, "Sample C (70B LLM) disqualifies single 48GB GPU as physically INFEASIBLE before ranking", () => {
  const s = getSampleAuditScenario("llm-70b-vram-feasibility-e0");
  const badOpt = s.options.find((o) => o.optionId === "opt-infeasible-48gb");
  assert.ok(badOpt);
  assert.equal(badOpt.feasible, false);
  assert.equal(badOpt.rank, null);
  assert.equal(badOpt.totalAllocatedGpus, 0);
  assert.equal(badOpt.relativeCostIndex, null);
  assert.ok(badOpt.infeasibilityReasons.length >= 1);
});

testCase(15, "Sample C 70B BF16 on 48GB GPU infeasibility reconciles with publicModels.ts", () => {
  const gpu48 = PUBLIC_GPU_CATALOGUE.find((g) => g.skuId === "e0-ada-48g");
  assert.ok(gpu48);
  const sized = evaluateGpuSizingDemo(gpu48, {
    requiredPrecision: "BF16",
    peakConcurrentStreams: 28,
    streamsPerGpuAtSla: 8,
    modelVramFootprintGb: 130.4,
    kvCacheGbPerStream: 0.4,
    vramSafetyHeadroomFraction: 0.1,
    targetUtilizationCap: 0.85,
    gpusPerServer: 4,
    redundancyMode: "NODE_N_PLUS_1",
    redundancyExtraGpus: 0,
    requireMigProfile: "NONE",
    allowTensorParallel: false,
  });
  assert.equal(sized.feasible, false);
  assert.equal(sized.totalAllocatedGpus, 0);
});

testCase(16, "Sample C High-VRAM 141GB option allocates NODE_N_PLUS_1 (4 active + 4 red = 8 GPUs / 2 srv)", () => {
  const s = getSampleAuditScenario("llm-70b-vram-feasibility-e0");
  const goodOpt = s.options.find((o) => o.optionId === "opt-highvram-141gb");
  assert.ok(goodOpt);
  assert.equal(goodOpt.feasible, true);
  assert.equal(goodOpt.rank, 1);
  assert.equal(goodOpt.allocatedActiveGpus, 4);
  assert.equal(goodOpt.redundancyGpus, 4);
  assert.equal(goodOpt.totalAllocatedGpus, 8);
  assert.equal(goodOpt.allocatedServers, 2);
});

testCase(17, "Sensitivity shock rows are strictly monotonic across 0.85x, 1.00x, 1.15x, 1.30x", () => {
  for (const s of PUBLIC_SAMPLE_AUDIT_SCENARIOS) {
    assert.equal(s.sensitivity.length, 4);
    assert.deepEqual(
      s.sensitivity.map((r) => r.multiplier),
      [0.85, 1.0, 1.15, 1.3]
    );
    for (let i = 1; i < s.sensitivity.length; i += 1) {
      assert.ok(s.sensitivity[i].recommendedIndex > s.sensitivity[i - 1].recommendedIndex);
      assert.ok(s.sensitivity[i].deltaVsBaselinePct < s.sensitivity[i - 1].deltaVsBaselinePct);
    }
  }
});

testCase(18, "getSampleAuditScenario falls back safely to first scenario for unknown IDs", () => {
  const fallback = getSampleAuditScenario("non-existent-id");
  assert.equal(fallback.scenarioId, PUBLIC_SAMPLE_AUDIT_SCENARIOS[0].scenarioId);
});

// --- Group 4: Enquiry Validation & Edge Cases (19-26) ---
testCase(19, "Valid scoping enquiry passes validation with zero errors", () => {
  assert.deepEqual(validateAuditEnquiry(VALID_ENQUIRY), []);
});

testCase(20, "Blank organization, contact name, and work email are rejected", () => {
  const errs = validateAuditEnquiry(INITIAL_AUDIT_ENQUIRY_FORM);
  const fields = errs.map((e) => e.field);
  assert.ok(fields.includes("organization"));
  assert.ok(fields.includes("contactName"));
  assert.ok(fields.includes("workEmail"));
});

testCase(21, "Malformed email address is rejected", () => {
  const errs = validateAuditEnquiry({ ...VALID_ENQUIRY, workEmail: "not-an-email" });
  assert.ok(errs.some((e) => e.field === "workEmail"));
});

testCase(22, "Zero or negative monthly volume is rejected", () => {
  assert.ok(validateAuditEnquiry({ ...VALID_ENQUIRY, monthlyVolume: 0 }).some((e) => e.field === "monthlyVolume"));
  assert.ok(validateAuditEnquiry({ ...VALID_ENQUIRY, monthlyVolume: -500 }).some((e) => e.field === "monthlyVolume"));
});

testCase(23, "Peak-to-average ratio below 1.0 is rejected", () => {
  const errs = validateAuditEnquiry({ ...VALID_ENQUIRY, peakToAverageRatio: 0.75 });
  assert.ok(errs.some((e) => e.field === "peakToAverageRatio"));
});

testCase(24, "Non-positive latency SLA is rejected", () => {
  const errs = validateAuditEnquiry({ ...VALID_ENQUIRY, maxP95LatencyMs: 0 });
  assert.ok(errs.some((e) => e.field === "maxP95LatencyMs"));
});

testCase(25, "Availability outside (0, 100] is rejected", () => {
  assert.ok(validateAuditEnquiry({ ...VALID_ENQUIRY, targetAvailabilityPct: 0 }).some((e) => e.field === "targetAvailabilityPct"));
  assert.ok(validateAuditEnquiry({ ...VALID_ENQUIRY, targetAvailabilityPct: 100.5 }).some((e) => e.field === "targetAvailabilityPct"));
});

testCase(26, "Blank canonical billing unit label is rejected", () => {
  const errs = validateAuditEnquiry({ ...VALID_ENQUIRY, billingUnitLabel: "   " });
  assert.ok(errs.some((e) => e.field === "billingUnitLabel"));
});

// --- Group 5: Privacy & Credential Rejection Guard (27-31) ---
testCase(27, "Credential guard blocks OpenAI-style sk-... API keys in notes", () => {
  const errs = validateAuditEnquiry({
    ...VALID_ENQUIRY,
    technicalNotes: "Our key is sk-live1234567890abcdef",
  });
  assert.ok(errs.some((e) => e.field === "technicalNotes"));
});

testCase(28, "Credential guard blocks AWS AKIA access keys", () => {
  const hits = detectSensitiveCredentials("AWS key AKIAIOSFODNN7EXAMPLE");
  assert.ok(hits.length > 0);
});

testCase(29, "Credential guard blocks GitHub personal access tokens (ghp_)", () => {
  const hits = detectSensitiveCredentials("token ghp_1234567890abcdefghijklmnop");
  assert.ok(hits.length > 0);
});

testCase(30, "Credential guard blocks private key PEM blocks and inline passwords", () => {
  assert.ok(detectSensitiveCredentials("-----BEGIN RSA PRIVATE KEY-----").length > 0);
  assert.ok(detectSensitiveCredentials("db password=supersecretvalue").length > 0);
});

testCase(31, "Credential guard permits normal enterprise technical notes without false positives", () => {
  assert.deepEqual(
    detectSensitiveCredentials(
      "Running 70B BF16 inference at 25 tok/s with India onshore VPC residency and 99.5% SLA."
    ),
    []
  );
});

// --- Group 6: Honest Local Brief Semantics, Exports & Zero L4 Leakage (32-37) ---
testCase(32, "Generated enquiry brief explicitly sets deliveryStatus=NOT_SUBMITTED_BROWSER_LOCAL_ONLY", () => {
  const brief = buildAuditEnquiryBrief(VALID_ENQUIRY, "2026-12-01T12:00:00.000Z", 4321);
  assert.equal(brief.referenceId, "TSCL-AUD-20261201-4321");
  assert.equal(brief.deliveryStatus, "NOT_SUBMITTED_BROWSER_LOCAL_ONLY");
  assert.equal(brief.disclosureTier, "L1_PUBLIC");
  assert.equal(brief.dispatchEmail, TSCL_AUDIT_CONTACT_EMAIL);
  assert.match(brief.privacyNotice, /No data was transmitted/i);
});

testCase(33, "Enquiry Markdown brief includes explicit not-transmitted notice and non-binding disclaimer", () => {
  const brief = buildAuditEnquiryBrief(VALID_ENQUIRY, "2026-12-01T12:00:00.000Z", 4321);
  const md = formatAuditEnquiryMarkdown(brief);
  assert.match(md, /NOT_SUBMITTED_BROWSER_LOCAL_ONLY/);
  assert.match(md, /contact@tharscl\.in/);
  assert.match(md, /Non-Binding Notice/i);
  assert.doesNotMatch(md, /successfully submitted to our servers/i);
});

testCase(34, "Enquiry mailto URL targets contact@tharscl.in with encoded reference ID subject", () => {
  const brief = buildAuditEnquiryBrief(VALID_ENQUIRY, "2026-12-01T12:00:00.000Z", 4321);
  const href = buildAuditEnquiryMailto(brief);
  assert.ok(href.startsWith("mailto:contact@tharscl.in?subject="));
  assert.ok(href.includes("TSCL-AUD-20261201-4321"));
});

testCase(35, "Sample report Markdown exports include E0 synthetic banner, evidence register, and limitations", () => {
  for (const s of PUBLIC_SAMPLE_AUDIT_SCENARIOS) {
    const md = formatSampleReportMarkdown(s);
    assert.match(md, /UNVERIFIED DEMONSTRATION — E0 SYNTHETIC SAMPLE REPORT/);
    assert.match(md, /NOT A COMMERCIAL QUOTATION/);
    assert.match(md, /Evidence & Uncertainty Register/);
    assert.match(md, /Explicit Limitations & Release Gate/);
  }
});

testCase(36, "Zero Founder L4 confidential fields or private API URLs exist in any sample scenario JSON/Markdown", () => {
  for (const s of PUBLIC_SAMPLE_AUDIT_SCENARIOS) {
    const blob = JSON.stringify(s) + "\n" + formatSampleReportMarkdown(s);
    for (const token of FORBIDDEN_L4_TOKENS) {
      assert.equal(blob.includes(token), false, `Forbidden L4 token "${token}" leaked in ${s.scenarioId}`);
    }
  }
});

testCase(37, "Zero Founder L4 confidential fields or private API URLs exist in generated enquiry briefs", () => {
  const brief = buildAuditEnquiryBrief(VALID_ENQUIRY, "2026-12-01T12:00:00.000Z", 9999);
  const blob = JSON.stringify(brief) + "\n" + formatAuditEnquiryMarkdown(brief);
  for (const token of FORBIDDEN_L4_TOKENS) {
    assert.equal(blob.includes(token), false, `Forbidden L4 token "${token}" leaked in enquiry brief`);
  }
});

console.log(`\nSummary: ${passed}/${passed + failed} TSCL-DEV-012 audit tests passed.\n`);
if (failed > 0) {
  process.exit(1);
}
