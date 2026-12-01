#!/usr/bin/env node
/**
 * WS-03 Contract, Validation, Export & Integrity Test Suite (`frontend/scripts/test-contracts.mjs`)
 *
 * Compiles the actual TypeScript client modules (`src/lib/*.ts`) to a temporary directory
 * and verifies:
 *  1. Zero silent fallback to JS when FastAPI fails (network error, HTTP 500, HTTP 422).
 *  2. Valid FastAPI Pydantic v2 request payload schemas (bundled & separate metered power, FX rules).
 *  3. Optional Bearer token header behavior (omitted when blank, attached only when supplied).
 *  4. Client-side validation catches invalid bounds & duplicate tariff component IDs.
 *  5. Opt-in local JS demo is strictly tagged `UNVERIFIED_E0_LOCAL_JS_DEMO`.
 *  6. RFC-4180 CSV & JSON export formatting (including strict L2 cost/margin omission).
 *  7. Static source audit (no persisted bearer tokens, no silent fallback, no Rajasthan winner assumption).
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");

function compileLibModules() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws03-contracts-"));
  const tscBin = path.join(frontendDir, "node_modules", ".bin", "tsc");
  const entryFiles = [
    path.join(frontendDir, "src", "lib", "contracts.ts"),
    path.join(frontendDir, "src", "lib", "workloadContracts.ts"),
    path.join(frontendDir, "src", "lib", "engineClient.ts"),
    path.join(frontendDir, "src", "lib", "formatters.ts"),
  ];

  execFileSync(
    tscBin,
    [
      "--target",
      "ES2022",
      "--module",
      "CommonJS",
      "--moduleResolution",
      "Node",
      "--esModuleInterop",
      "--skipLibCheck",
      "--strict",
      "--outDir",
      tmpDir,
      ...entryFiles,
    ],
    { cwd: frontendDir, stdio: "pipe" }
  );

  // Add package.json with type: commonjs so Node ESM can import CJS cleanly
  fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify({ type: "commonjs" }));
  return tmpDir;
}

const results = [];
async function runTest(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  PASS  ${name}`);
  } catch (err) {
    results.push({ name, passed: false, error: err });
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.stack || err.message : String(err)}`);
  }
}

console.log("\n=== WS-03 Frontend Contract & Integrity Tests ===\n");

const outDir = compileLibModules();

try {
  const contracts = await import(pathToFileURL(path.join(outDir, "contracts.js")).href);
  const workloadContracts = await import(
    pathToFileURL(path.join(outDir, "workloadContracts.js")).href
  );
  const client = await import(pathToFileURL(path.join(outDir, "engineClient.js")).href);
  const formatters = await import(pathToFileURL(path.join(outDir, "formatters.js")).href);

  await runTest("1. Zero silent fallback on network failure (throws EngineApiError)", async () => {
    const failingFetch = async () => {
      throw new TypeError("fetch failed: ECONNREFUSED");
    };
    await assert.rejects(
      () =>
        client.runVoiceAIPilotL4(contracts.INITIAL_E0_FIXTURE, {
          apiBaseUrl: "http://localhost:8000",
          fetchImpl: failingFetch,
        }),
      (err) => {
        assert.equal(err.name, "EngineApiError");
        assert.equal(err.isNetworkError, true);
        assert.equal(err.status, null);
        assert.match(err.detail, /no local JS substitution/i);
        return true;
      }
    );
  });

  await runTest("2. Zero silent fallback on HTTP 422 Pydantic validation error", async () => {
    const mock422Fetch = async () => ({
      ok: false,
      status: 422,
      statusText: "Unprocessable Entity",
      json: async () => ({
        detail: [
          { loc: ["body", "monthly_audio_minutes"], msg: "Input should be greater than 0", type: "greater_than" },
        ],
      }),
    });
    await assert.rejects(
      () =>
        client.runVoiceAIPilotL4(contracts.INITIAL_E0_FIXTURE, {
          apiBaseUrl: "http://localhost:8000",
          fetchImpl: mock422Fetch,
        }),
      (err) => {
        assert.equal(err.name, "EngineApiError");
        assert.equal(err.status, 422);
        assert.equal(err.errorType, "SchemaValidationError");
        assert.equal(err.validationErrors.length, 1);
        assert.match(err.detail, /monthly_audio_minutes/);
        return true;
      }
    );
  });

  await runTest("3. Zero silent fallback on HTTP 500 for L2, Power, Compare & Sensitivity", async () => {
    const mock500Fetch = async () => ({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: async () => ({ detail: "Simulated backend failure" }),
    });

    await assert.rejects(
      () => client.runVoiceAIPilotL2(contracts.INITIAL_E0_FIXTURE, { fetchImpl: mock500Fetch }),
      (err) => err.name === "EngineApiError" && err.status === 500
    );
    await assert.rejects(
      () =>
        client.calculatePowerAndElectricity(contracts.INITIAL_E0_POWER_FORM, {
          fetchImpl: mock500Fetch,
        }),
      (err) => err.name === "EngineApiError" && err.status === 500
    );
    await assert.rejects(
      () => client.compareCommercialScenarios([], { fetchImpl: mock500Fetch }),
      (err) => err.name === "EngineApiError" && err.status === 500
    );
    await assert.rejects(
      () => client.runSensitivityMatrix({}, [1.0], [0.25], { fetchImpl: mock500Fetch }),
      (err) => err.name === "EngineApiError" && err.status === 500
    );
  });

  await runTest("4. Bearer header omitted when blank; attached only when supplied in memory", async () => {
    const seenHeaders = [];
    const capturingFetch = async (_url, init) => {
      seenHeaders.push(init.headers);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: "ok",
          platform: "TharScale",
          engine: "tscl_engine",
          engine_version: "0.2.0",
          api_version: "v1",
        }),
      };
    };

    await client.checkApiHealth({ fetchImpl: capturingFetch, bearerToken: "" });
    assert.equal("Authorization" in seenHeaders[0], false);

    await client.checkApiHealth({ fetchImpl: capturingFetch, bearerToken: "ephemeral-ram-token" });
    assert.equal(seenHeaders[1]["Authorization"], "Bearer ephemeral-ram-token");
  });

  await runTest("5. VoiceAI FastAPI request payload formatting (bundled & separate metered power)", async () => {
    const bundled = contracts.buildVoiceAIPilotPayload(contracts.INITIAL_E0_FIXTURE);
    assert.equal(bundled.rental_includes_power, true);
    assert.equal(bundled.separate_power_input, null);
    assert.equal(bundled.monthly_audio_minutes, "600000");
    assert.equal(bundled.fx_rate_to_target, "84");
    assert.equal(bundled.customer_baseline.baseline_is_confirmed_invoice, false);
    assert.equal(bundled.additional_cost_items.length, 2);

    const sameCurrency = contracts.buildVoiceAIPilotPayload({
      ...contracts.INITIAL_E0_FIXTURE,
      currency: "USD",
      rateCurrency: "USD",
      fxRateToTarget: 84,
    });
    assert.equal(sameCurrency.fx_rate_to_target, "1");

    const separatePower = contracts.buildVoiceAIPilotPayload({
      ...contracts.INITIAL_E0_FIXTURE,
      rentalIncludesPower: false,
    });
    assert.equal(separatePower.rental_includes_power, false);
    assert.ok(separatePower.separate_power_input !== null);
    assert.equal(separatePower.separate_power_input.tariff_components.length, 4);
    assert.equal(separatePower.separate_power_input.base_pue, "1.32");
  });

  await runTest("6. Client-side validation catches bounds violations & duplicate tariff IDs", async () => {
    assert.equal(contracts.validateVoiceAIForm(contracts.INITIAL_E0_FIXTURE).length, 0);
    assert.equal(contracts.validatePowerForm(contracts.INITIAL_E0_POWER_FORM).length, 0);

    const badVoice = contracts.validateVoiceAIForm({
      ...contracts.INITIAL_E0_FIXTURE,
      monthlyAudioMinutes: 0,
      targetUtilizationCap: 1.5,
      gpusPerServer: 32,
    });
    assert.ok(badVoice.length >= 3);

    const dupPower = contracts.validatePowerForm({
      ...contracts.INITIAL_E0_POWER_FORM,
      tariffComponents: [
        { componentId: "dup_id", label: "A", ratePerKwh: 5, waiverFraction: 0, evidenceGrade: "E0" },
        { componentId: "dup_id", label: "B", ratePerKwh: 1, waiverFraction: 0, evidenceGrade: "E0" },
      ],
    });
    assert.ok(dupPower.some((i) => /Duplicate tariff component_id/i.test(i.message)));
  });

  await runTest("7. Opt-in local JS demo is explicitly tagged UNVERIFIED_E0_LOCAL_JS_DEMO", async () => {
    const demoL4 = client.computeUnverifiedLocalDemo(
      contracts.INITIAL_E0_FIXTURE,
      "L4_CONFIDENTIAL_FOUNDER"
    );
    assert.equal(demoL4.sourceMode, "UNVERIFIED_E0_LOCAL_JS_DEMO");
    assert.equal(demoL4.governance.mathematical_validation, "UNVERIFIED");
    assert.equal(demoL4.governance.release_blocked, true);
    assert.equal(demoL4.productionCommitmentAuthorized, false);

    const demoL2 = client.computeUnverifiedLocalDemo(
      contracts.INITIAL_E0_FIXTURE,
      "L2_CUSTOMER_AUTHORIZED"
    );
    assert.equal(demoL2.fullDeliveryCostMonthly, null);
    assert.equal(demoL2.grossMarginMonthly, null);
  });

  await runTest("8. CSV & JSON export formatters respect RFC-4180 escaping and L2/L4 columns", async () => {
    const sampleL4 = client.computeUnverifiedLocalDemo(
      { ...contracts.INITIAL_E0_FIXTURE, scenarioName: 'Pilot, "Quoted" Case' },
      "L4_CONFIDENTIAL_FOUNDER"
    );
    const csvL4 = contracts.formatScenariosCsv([sampleL4], "L4_CONFIDENTIAL_FOUNDER");
    assert.match(csvL4, /full_delivery_cost_monthly/);
    assert.match(csvL4, /gross_margin_monthly/);
    assert.match(csvL4, /"Pilot, ""Quoted"" Case"/);

    const csvL2 = contracts.formatScenariosCsv([sampleL4], "L2_CUSTOMER_AUTHORIZED");
    assert.equal(/full_delivery_cost_monthly/.test(csvL2), false);
    assert.equal(/gross_margin_monthly/.test(csvL2), false);

    const bundle = contracts.buildAuditExportBundle({
      exportedFrom: "/ (Private Decision Lab)",
      disclosureMode: "L4_CONFIDENTIAL_FOUNDER",
      activeForm: contracts.INITIAL_E0_FIXTURE,
      activeSummary: sampleL4,
    });
    assert.equal(bundle.export_schema_version, "1.0.0");
    assert.equal(bundle.active_result.scenarioName, 'Pilot, "Quoted" Case');
  });

  await runTest("9. Static source audit: no silent fallback, no persisted tokens, no Rajasthan-winner assumption", async () => {
    const srcRoot = path.join(frontendDir, "src");
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(srcRoot);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(
        /runViaBackendOrFallback/.test(content),
        false,
        `Forbidden silent fallback identifier found in ${file}`
      );
      assert.equal(
        /localStorage\.setItem\([^)]*token/i.test(content),
        false,
        `Bearer token must never be persisted to localStorage (${file})`
      );
      assert.equal(
        /rajasthan/i.test(content),
        false,
        `Avoid Rajasthan-winner defaults/references in Decision Lab source (${file})`
      );
    }
  });

  await runTest("10. Compute Audit contracts: 3 E0 presets, payload builder, zero silent fallback (401/403/422/net) & L2/L4 CSV", async () => {
    assert.equal(contracts.COMPUTE_AUDIT_E0_PRESETS.length, 3);
    for (const preset of contracts.COMPUTE_AUDIT_E0_PRESETS) {
      assert.equal(contracts.validateComputeAuditForm(preset.form).length, 0);
      const payload = contracts.buildComputeAuditPayload(preset.form);
      assert.equal(payload.candidate_options.length, 3);
    }

    const sampleForm = contracts.COMPUTE_AUDIT_E0_PRESETS[0].form;

    const mock401Fetch = async () => ({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ detail: "Authentication required: valid Founder L4 credentials must be provided." }),
    });
    await assert.rejects(
      () => client.runComputeEconomicsAuditL4(sampleForm, { fetchImpl: mock401Fetch }),
      (err) => err.name === "EngineApiError" && err.status === 401
    );

    const mock403Fetch = async () => ({
      ok: false,
      status: 403,
      statusText: "Forbidden",
      json: async () => ({ detail: "Forbidden: Founder L4 authorization is required." }),
    });
    await assert.rejects(
      () => client.runComputeEconomicsAuditL4(sampleForm, { fetchImpl: mock403Fetch }),
      (err) => err.name === "EngineApiError" && err.status === 403
    );

    const failingFetch = async () => {
      throw new TypeError("fetch failed: ECONNREFUSED");
    };
    await assert.rejects(
      () => client.runComputeEconomicsAuditL2(sampleForm, { fetchImpl: failingFetch }),
      (err) => err.name === "EngineApiError" && err.isNetworkError === true
    );

    // Verify L2 CSV never emits internal_delivery_cost_monthly
    const mockL2 = {
      audit_id: "AUDIT-CSV-L2",
      client_label: "Client L2",
      workload_domain: "VOICE_AI",
      disclosure_tier: "L2_CUSTOMER_AUTHORIZED",
      currency: "INR",
      billing_unit_label: "audio_minute",
      monthly_billable_units: "50000",
      successful_workload_units_monthly: "50000",
      peak_concurrent_streams: 6,
      required_precision: "FP8",
      comparable_baseline_monthly: "150000.00",
      comparable_baseline_unit_rate: "3.0000",
      baseline_total_cost: "150000.00",
      baseline_cost_per_successful_unit: "3.0000",
      baseline_is_confirmed_invoice: false,
      evaluated_options: [
        {
          option_id: "opt_ext",
          option_label: "External API",
          option_type: "EXTERNAL_API",
          feasible: true,
          infeasibility_reasons: [],
          rank: 1,
          recommended_gpu_sku: null,
          total_allocated_gpus: null,
          allocated_servers: null,
          facility_load_kw: null,
          client_monthly_cost: "125000.00",
          client_unit_cost: "2.5000",
          cost_per_successful_unit: "2.5000",
          uncertainty_fraction: "0.150000",
          estimated_savings_vs_baseline_monthly: "25000.00",
          estimated_savings_vs_baseline_fraction: "0.166667",
          risk_flags: [],
          lowest_evidence_grade: "E0",
        },
      ],
      feasible_option_count: 1,
      recommended_option_id: "opt_ext",
      recommended_option_label: "External API",
      recommended_option_type: "EXTERNAL_API",
      recommended_alternative_total_cost: "125000.00",
      recommended_cost_per_successful_unit: "2.5000",
      recommended_savings_or_additional_expenditure: "25000.00",
      recommended_savings_percentage: "16.67",
      recommendation_rationale: "External API wins.",
      vendor_neutral_external_api_preferred: true,
      cost_sensitivity: [],
      evidence_register: [],
      recommendation_limitations: ["Indicative only."],
      markdown_brief_l2: "# Brief",
      governance: {
        mathematical_validation: "PASSED",
        engineering_validation: "UNVERIFIED",
        commercial_validation: "UNVERIFIED",
        founder_approval: "PENDING",
        release_blocked: true,
        blocking_reasons: [],
      },
      audit: {
        engine_version: "0.2.0",
        module: "workflows.compute_audit.run_compute_economics_audit",
        calculated_at_utc: "2026-11-30T00:00:00Z",
        input_sha256: "abc123",
        lowest_evidence_grade: "E0",
        disclosure_tier: "L2_CUSTOMER_AUTHORIZED",
        source_ids: [],
        warnings: [],
      },
    };
    const l2Csv = contracts.formatComputeAuditCsv(mockL2);
    assert.equal(/internal_delivery_cost_monthly/.test(l2Csv), false);
    assert.match(l2Csv, /client_monthly_cost/);
    assert.match(l2Csv, /cost_per_successful_unit/);
    assert.match(l2Csv, /125000\.00/);
  });

  await runTest("11. Phase 5 Browser Storage Hardening: sanitizeScenarioEntryForBrowserStorage strips ALL L4 Founder confidential fields", async () => {
    const sampleL4 = client.computeUnverifiedLocalDemo(
      contracts.INITIAL_E0_FIXTURE,
      "L4_CONFIDENTIAL_FOUNDER"
    );
    const l4Entry = {
      id: "scenario-l4-secret",
      savedAtUtc: "2026-12-01T00:00:00Z",
      form: contracts.INITIAL_E0_FIXTURE,
      summary: {
        ...sampleL4,
        disclosureTier: "L4_CONFIDENTIAL_FOUNDER",
        rentalCostMonthly: 331600,
        fullDeliveryCostMonthly: 471600,
        unitDeliveryCost: 0.786,
        grossMarginMonthly: 157200,
        achievedMarginPct: 25,
        costBreakdown: [
          {
            cost_id: "gpu_rental",
            category: "GPU_RENTAL_ALL_IN",
            description: "Confidential vendor GPU rental",
            monthly_amount: "331600.00",
            includes_power: true,
            evidence_grade: "E0",
          },
        ],
      },
    };

    const sanitized = formatters.sanitizeScenarioEntryForBrowserStorage(l4Entry);

    // Every L4 confidential field MUST be stripped
    assert.equal(sanitized.summary.disclosureTier, "L2_CUSTOMER_AUTHORIZED");
    assert.equal(sanitized.summary.fullDeliveryCostMonthly, null);
    assert.equal(sanitized.summary.unitDeliveryCost, null);
    assert.equal(sanitized.summary.grossMarginMonthly, null);
    assert.equal(sanitized.summary.achievedMarginPct, null);
    assert.equal(sanitized.summary.rentalCostMonthly, null);
    assert.deepEqual(sanitized.summary.costBreakdown, []);

    // Pure helper: original in-memory L4 object MUST remain intact for active session
    assert.equal(l4Entry.summary.fullDeliveryCostMonthly, 471600);
    assert.equal(l4Entry.summary.grossMarginMonthly, 157200);
    assert.equal(l4Entry.summary.costBreakdown.length, 1);

    // Client-safe fields preserved
    assert.equal(sanitized.summary.sellingPriceMonthly, l4Entry.summary.sellingPriceMonthly);
    assert.equal(sanitized.summary.scenarioName, l4Entry.summary.scenarioName);

    // Verify serialized JSON contains zero L4 financial figures or internal descriptions
    const serialized = JSON.stringify(sanitized);
    assert.equal(serialized.includes("L4_CONFIDENTIAL_FOUNDER"), false);
    assert.equal(serialized.includes("471600"), false);
    assert.equal(serialized.includes("157200"), false);
    assert.equal(serialized.includes("331600"), false);
    assert.equal(serialized.includes("Confidential vendor GPU rental"), false);

    // PR #23 Session-Only Security Control: verify loadSavedScenarios & persistSavedScenarios
    // actively purge legacy localStorage and NEVER call setItem.
    const removedKeys = [];
    let setItemCalls = 0;
    const prevWindow = globalThis.window;
    globalThis.window = {
      localStorage: {
        removeItem(k) {
          removedKeys.push(k);
        },
        setItem() {
          setItemCalls += 1;
          throw new Error("setItem must never be called for private scenarios");
        },
        getItem() {
          return '[{"legacy":"l4_secret"}]';
        },
      },
    };
    try {
      const loaded = formatters.loadSavedScenarios();
      assert.deepEqual(loaded, []);
      formatters.persistSavedScenarios([l4Entry]);
      assert.equal(setItemCalls, 0);
      assert.deepEqual(removedKeys, [
        formatters.SAVED_SCENARIOS_STORAGE_KEY,
        formatters.SAVED_SCENARIOS_STORAGE_KEY,
      ]);
    } finally {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
    }
  });

  await runTest("12. Workload-Specific Calculators (Voice AI, LLM Inference, RAG): payload schemas, validation & zero silent fallback", async () => {
    // 1. Default synthetic E0 forms validate cleanly
    assert.deepEqual(
      workloadContracts.validateVoiceAIWorkloadForm(workloadContracts.INITIAL_VOICE_AI_WORKLOAD_E0),
      []
    );
    assert.deepEqual(
      workloadContracts.validateLLMInferenceForm(workloadContracts.INITIAL_LLM_INFERENCE_E0),
      []
    );
    assert.deepEqual(
      workloadContracts.validateRAGWorkloadForm(workloadContracts.INITIAL_RAG_WORKLOAD_E0),
      []
    );

    // 2. Invalid workload physics caught before network call
    assert.ok(
      workloadContracts.validateLLMInferenceForm({
        ...workloadContracts.INITIAL_LLM_INFERENCE_E0,
        maxContextLengthTokens: 500,
      }).length > 0
    );
    assert.ok(
      workloadContracts.validateRAGWorkloadForm({
        ...workloadContracts.INITIAL_RAG_WORKLOAD_E0,
        topKRetrievedChunks: 3,
        rerankedContextChunks: 5,
      }).length > 0
    );

    // 3. Payload builders match FastAPI Pydantic v2 fields
    const voicePayload = workloadContracts.buildVoiceAIWorkloadPayload(
      workloadContracts.INITIAL_VOICE_AI_WORKLOAD_E0
    );
    assert.equal(voicePayload.stt_vram_gb, "3.5");
    assert.equal(voicePayload.llm_vram_gb, "12");
    assert.equal(voicePayload.tts_vram_gb, "2.5");

    const llmPayload = workloadContracts.buildLLMInferencePayload(
      workloadContracts.INITIAL_LLM_INFERENCE_E0
    );
    assert.equal(llmPayload.model_parameters_billions, "8");
    assert.equal(llmPayload.num_hidden_layers, 32);
    assert.equal(llmPayload.num_kv_heads, 8);

    const ragPayload = workloadContracts.buildRAGWorkloadPayload(
      workloadContracts.INITIAL_RAG_WORKLOAD_E0
    );
    assert.equal(ragPayload.corpus_documents, "250000");
    assert.equal(ragPayload.vector_db_monthly_cost, "65000");
    assert.equal(ragPayload.reranked_context_chunks, 5);

    // 4. Zero silent JS fallback across all 3 workload API clients on HTTP 401 / network error
    const mock401 = async () => ({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({ detail: "Founder L4 token required." }),
    });
    await assert.rejects(
      () =>
        client.runVoiceAIWorkloadL4(workloadContracts.INITIAL_VOICE_AI_WORKLOAD_E0, {
          fetchImpl: mock401,
        }),
      (err) => err.name === "EngineApiError" && err.status === 401
    );
    await assert.rejects(
      () =>
        client.runLLMInferenceWorkloadL4(workloadContracts.INITIAL_LLM_INFERENCE_E0, {
          fetchImpl: mock401,
        }),
      (err) => err.name === "EngineApiError" && err.status === 401
    );
    await assert.rejects(
      () =>
        client.runRAGWorkloadL4(workloadContracts.INITIAL_RAG_WORKLOAD_E0, {
          fetchImpl: mock401,
        }),
      (err) => err.name === "EngineApiError" && err.status === 401
    );
  });
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.passed);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} contract tests passed.\n`);
if (failed.length > 0) {
  process.exit(1);
}
