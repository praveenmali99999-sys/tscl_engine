#!/usr/bin/env node
/**
 * WS-03 Real End-to-End Integration Test (`frontend/scripts/test-e2e-api.mjs`)
 *
 * Proves the complete live chain: FastAPI (Python tscl_engine) -> Next.js Frontend -> Headless Chrome DOM
 *
 * 1. Launches real Python FastAPI (`tscl_engine.api.app:app`) from `/tmp/venv-ws03` on port 8000.
 * 2. Launches built Next.js (`next start`) on `http://localhost:3000`.
 * 3. Verifies live FastAPI endpoints directly through the compiled TypeScript client:
 *    - GET /health
 *    - POST /api/v1/workflows/voice-ai-pilot (L4, bundled & separate metered power)
 *    - POST /api/v1/workflows/voice-ai-pilot/offer-l2 (L2, zero internal cost/margin fields)
 *    - POST /api/v1/power/calculate
 *    - POST /api/v1/commercial/scenarios/compare
 *    - POST /api/v1/commercial/scenarios/sensitivity
 *    - Intentional 422 validation error (verifies EngineApiError, zero silent fallback)
 * 4. Launches headless Google Chrome against `http://localhost:3000/` via CDP:
 *    - Asserts live Python FastAPI data renders in DOM (`VERIFIED · API_V1_PYTHON_ENGINE`, KPIs, Sensitivity table, online health pill)
 *    - Captures screenshot `ws03_decision_lab_e2e.png` in the artifact directory
 *    - Verifies `/scenarios/`, `/power-cooling/`, and `/status/` routes render live FastAPI outputs cleanly.
 */

import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..");

const PYTHON_VENV = process.env.WS03_VENV || "/tmp/venv-ws03";
const UVICORN_BIN = path.join(PYTHON_VENV, "bin", "uvicorn");
const API_PORT = Number(process.env.WS03_API_PORT || 8000);
const WEB_PORT = Number(process.env.WS03_WEB_PORT || 3000);
const CDP_PORT = Number(process.env.WS03_CDP_PORT || 9229);
const ARTIFACT_DIR =
  process.env.WS03_ARTIFACT_DIR ||
  "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e24cef0-33dd-4d25-96a5-0d7353fb0a3e";
const SCREENSHOT_PATH = path.join(ARTIFACT_DIR, "ws03_decision_lab_e2e.png");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const resp = await fetch(url);
      if (resp.ok) return resp;
    } catch {
      // keep polling
    }
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function compileLibModules() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws03-e2e-lib-"));
  const tscBin = path.join(frontendDir, "node_modules", ".bin", "tsc");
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
      path.join(frontendDir, "src", "lib", "contracts.ts"),
      path.join(frontendDir, "src", "lib", "engineClient.ts"),
    ],
    { cwd: frontendDir, stdio: "pipe" }
  );
  fs.writeFileSync(path.join(tmpDir, "package.json"), JSON.stringify({ type: "commonjs" }));
  return tmpDir;
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJs(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Browser JS error: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function waitForSelectorText(cdp, selector, regex, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const text = await cdp.evalJs(
      `document.querySelector(${JSON.stringify(selector)})?.textContent?.trim() ?? null`
    );
    if (typeof text === "string" && regex.test(text)) {
      return text;
    }
    await sleep(250);
  }
  const bodySnippet = await cdp.evalJs(`document.body?.innerText?.slice(0, 600) ?? ""`);
  throw new Error(
    `Timed out waiting for ${selector} matching ${regex}. Page text snippet:\n${bodySnippet}`
  );
}

const children = [];
const libTmpDir = compileLibModules();
let chromeUserDataDir = null;

function stopProcess(proc) {
  if (proc && !proc.killed) {
    try {
      proc.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
}

async function main() {
  console.log("\n=== WS-03 Real FastAPI -> Python -> Next.js UI End-to-End Integration Test ===\n");

  const apiBase = `http://localhost:${API_PORT}`;
  const webBase = `http://localhost:${WEB_PORT}`;

  const TEST_FOUNDER_TOKEN = "tscl-e2e-test-founder-token-2026";
  const TEST_ENGINEER_TOKEN = "tscl-e2e-test-engineer-token-2026";
  const founderOpts = { apiBaseUrl: apiBase, bearerToken: TEST_FOUNDER_TOKEN };
  const engineerOpts = { apiBaseUrl: apiBase, bearerToken: TEST_ENGINEER_TOKEN };
  const anonOpts = { apiBaseUrl: apiBase };

  // 1. Start Python FastAPI server with WS-04 server-enforced tokens
  console.log(`[1/4] Starting live auth-protected Python FastAPI (${UVICORN_BIN}) on ${apiBase} ...`);
  const apiProc = spawn(
    UVICORN_BIN,
    ["tscl_engine.api.app:app", "--host", "127.0.0.1", "--port", String(API_PORT)],
    {
      cwd: repoRoot,
      env: {
        ...process.env,
        TSCL_FOUNDER_API_TOKEN: TEST_FOUNDER_TOKEN,
        TSCL_ENGINEER_API_TOKEN: TEST_ENGINEER_TOKEN,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  children.push(apiProc);
  await waitForHttp(`${apiBase}/health`, 20000);
  console.log("      FastAPI /health online (WS-04 RBAC active).");

  // 2. Direct live client contract & RBAC checks against running FastAPI
  console.log("[2/4] Executing frontend TypeScript client against live auth-protected FastAPI v1 ...");
  const contracts = await import(pathToFileURL(path.join(libTmpDir, "contracts.js")).href);
  const client = await import(pathToFileURL(path.join(libTmpDir, "engineClient.js")).href);

  const health = await client.checkApiHealth(anonOpts);
  assert.equal(health.status, "ok");
  assert.equal(health.api_version, "v1");
  console.log(`      GET /health -> ${health.engine} v${health.engine_version} (${health.api_version})`);

  // Verify WS-04 server-enforced denial: anonymous (401), invalid token (401) & engineer (403) cannot access L4 routes
  await assert.rejects(
    () => client.runVoiceAIPilotL4(contracts.INITIAL_E0_FIXTURE, anonOpts),
    (err) => err.name === "EngineApiError" && err.status === 401
  );
  await assert.rejects(
    () =>
      client.runVoiceAIPilotL4(contracts.INITIAL_E0_FIXTURE, {
        apiBaseUrl: apiBase,
        bearerToken: "invalid-forged-token-999",
      }),
    (err) => err.name === "EngineApiError" && err.status === 401
  );
  await assert.rejects(
    () => client.runVoiceAIPilotL4(contracts.INITIAL_E0_FIXTURE, engineerOpts),
    (err) => err.name === "EngineApiError" && err.status === 403
  );
  console.log(
    "      WS-04 RBAC verified -> anonymous L4 = 401, invalid token = 401, engineer L4 = 403 (zero silent fallback)."
  );

  const l4 = await client.runVoiceAIPilotL4(contracts.INITIAL_E0_FIXTURE, founderOpts);
  assert.equal(l4.summary.sourceMode, "API_V1_PYTHON_ENGINE");
  assert.equal(l4.summary.feasible, true);
  assert.equal(l4.summary.productionCommitmentAuthorized, false);
  assert.equal(l4.summary.governance.mathematical_validation, "PASSED");
  assert.equal(l4.summary.governance.founder_approval, "PENDING");
  assert.ok(l4.summary.sellingPriceMonthly > 0);
  console.log(
    `      POST /api/v1/workflows/voice-ai-pilot (Founder Bearer) -> peak=${l4.summary.peakStreams} streams, gpus=${l4.summary.totalAllocatedGpus}, price=${l4.summary.sellingPriceMonthly}, sha256=${l4.summary.audit.input_sha256.slice(0, 12)}`
  );

  // Separate metered power workflow (Founder Bearer)
  const l4Metered = await client.runVoiceAIPilotL4(
    { ...contracts.INITIAL_E0_FIXTURE, rentalIncludesPower: false },
    founderOpts
  );
  assert.ok(l4Metered.summary.powerEconomics !== null);
  assert.ok(Number(l4Metered.summary.powerEconomics.monthly_electricity_cost) > 0);
  console.log(
    `      POST /api/v1/workflows/voice-ai-pilot (separate power) -> PUE=${l4Metered.summary.powerEconomics.effective_pue}, elec=${l4Metered.summary.powerEconomics.monthly_electricity_cost}`
  );

  // L2 offer endpoint (anonymous allowed; zero internal cost/margin)
  const l2 = await client.runVoiceAIPilotL2(contracts.INITIAL_E0_FIXTURE, anonOpts);
  assert.equal(l2.summary.disclosureTier, "L2_CUSTOMER_AUTHORIZED");
  assert.equal(l2.summary.fullDeliveryCostMonthly, null);
  assert.equal(l2.summary.grossMarginMonthly, null);
  assert.equal("pricing_l4" in l2.raw, false);
  console.log(
    `      POST /api/v1/workflows/voice-ai-pilot/offer-l2 (anon) -> proposed_price=${l2.summary.sellingPriceMonthly} (zero L4 leakage)`
  );

  // Power endpoint (non-confidential L3 engineering)
  const powerRes = await client.calculatePowerAndElectricity(
    contracts.INITIAL_E0_POWER_FORM,
    anonOpts
  );
  assert.ok(Number(powerRes.effective_pue) > 1.32);
  console.log(
    `      POST /api/v1/power/calculate -> IT=${powerRes.total_it_load_kw}kW, PUE=${powerRes.effective_pue}, cost=${powerRes.monthly_electricity_cost}`
  );

  // Scenarios compare & sensitivity endpoints (Founder Bearer)
  const pricingInputs = [];
  for (const preset of contracts.SYNTHETIC_E0_PRESETS) {
    const res = await client.runVoiceAIPilotL4(preset, founderOpts);
    pricingInputs.push(contracts.buildPricingInputPayload(preset, res.summary));
  }
  const cmp = await client.compareCommercialScenarios(pricingInputs, founderOpts);
  assert.equal(cmp.scenarios.length, 3);
  console.log(
    `      POST /api/v1/commercial/scenarios/compare -> lowest_cost=${cmp.lowest_unit_cost_scenario}, highest_savings=${cmp.highest_savings_scenario}`
  );

  const sens = await client.runSensitivityMatrix(
    pricingInputs[0],
    [0.85, 1.0, 1.15, 1.3],
    [0.15, 0.25, 0.35],
    founderOpts
  );
  assert.equal(sens.total_cell_count, 12);
  console.log(
    `      POST /api/v1/commercial/scenarios/sensitivity -> ${sens.viable_cell_count}/${sens.total_cell_count} viable cells`
  );

  // Intentional 422 error check with Founder token (proves zero silent fallback against real FastAPI)
  await assert.rejects(
    () =>
      client.runVoiceAIPilotL4(
        { ...contracts.INITIAL_E0_FIXTURE, monthlyAudioMinutes: -100 },
        founderOpts
      ),
    (err) => err.name === "EngineApiError" && err.status === 422
  );
  console.log("      Intentional 422 test -> raised EngineApiError(422) with zero silent fallback.");

  // 3. Start built Next.js server
  console.log(`[3/4] Starting Next.js production server on ${webBase} ...`);
  const nextBin = path.join(frontendDir, "node_modules", ".bin", "next");
  const webProc = spawn(nextBin, ["start", "-H", "127.0.0.1", "-p", String(WEB_PORT)], {
    cwd: frontendDir,
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(webProc);
  await waitForHttp(webBase, 20000);
  console.log("      Next.js server online.");

  // 4. Headless Chrome E2E verification + Screenshot capture
  console.log("[4/4] Running Headless Chrome against live UI -> Auth FastAPI -> Python chain ...");
  chromeUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ws03-chrome-"));
  const chromeProc = spawn(
    "/usr/bin/google-chrome",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${chromeUserDataDir}`,
      "--window-size=1440,1280",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );
  children.push(chromeProc);

  await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 15000);
  const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === "page");
  assert.ok(pageTarget && pageTarget.webSocketDebuggerUrl, "Chrome page target not found");

  const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1280,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // Navigate to `/` Decision Lab (unauthenticated initial load must surface HTTP 401 clearly!)
  await cdp.send("Page.navigate", { url: `${webBase}/` });

  const healthPill = await waitForSelectorText(
    cdp,
    '[data-testid="api-health-pill"]',
    /FastAPI v1/i
  );
  const unauthErrText = await waitForSelectorText(cdp, '[role="alert"]', /401|authentication|unauthorized/i);
  console.log(`      UI '/' unauthenticated L4 blocked as expected: "${unauthErrText.slice(0, 90)}"`);

  // Enter volatile in-memory Founder Bearer token via API & Auth (WS-04) drawer and recalculate
  await cdp.evalJs(`document.querySelector('[data-testid="btn-api-auth-drawer"]').click()`);
  await sleep(250);
  await cdp.evalJs(`(() => {
    const input = document.getElementById('tscl-bearer-token');
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(TEST_FOUNDER_TOKEN)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(200);
  await cdp.evalJs(`document.querySelector('[data-testid="btn-api-auth-drawer"]').click()`);
  await sleep(200);
  await cdp.evalJs(`(() => {
    const btns = [...document.querySelectorAll('button')];
    const recalc = btns.find((b) => /Recalculate via FastAPI/i.test(b.textContent || ''));
    if (recalc) recalc.click();
  })()`);

  const sourceBadge = await waitForSelectorText(
    cdp,
    '[data-testid="source-mode-badge"]',
    /VERIFIED · API_V1_PYTHON_ENGINE/
  );
  const peakStreamsText = await waitForSelectorText(
    cdp,
    '[data-testid="kpi-peak-streams"]',
    new RegExp(`${l4.summary.peakStreams} streams`)
  );
  const totalGpusText = await waitForSelectorText(
    cdp,
    '[data-testid="kpi-total-gpus"]',
    new RegExp(`${l4.summary.totalAllocatedGpus} GPUs`)
  );
  const sensTableText = await waitForSelectorText(
    cdp,
    '[data-testid="sensitivity-matrix-table"]',
    /85% of base cost/
  );
  const projBoxText = await waitForSelectorText(
    cdp,
    '[data-testid="projection-selector-box"]',
    /Not a Security Control/i
  );
  assert.ok(sensTableText.includes("130% of base cost"));
  assert.ok(projBoxText.includes("WS-04"));
  console.log(
    `      UI '/' authenticated verified: [${healthPill}] | [${sourceBadge}] | [${peakStreamsText}] | [${totalGpusText}]`
  );

  // Capture high-res screenshot of the verified authenticated Decision Lab UI
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
  });
  fs.writeFileSync(SCREENSHOT_PATH, Buffer.from(shot.data, "base64"));
  console.log(`      Captured E2E screenshot: ${SCREENSHOT_PATH}`);

  // Navigate client-side (preserving volatile in-memory Bearer token!) to `/power-cooling`, `/scenarios`, `/status`
  await cdp.evalJs(`document.querySelector('a[href^="/power-cooling"]').click()`);
  const effPueText = await waitForSelectorText(cdp, '[data-testid="kpi-effective-pue"]', /1\.424/);
  console.log(`      UI '/power-cooling' verified: Effective PUE = ${effPueText}`);

  await cdp.evalJs(`document.querySelector('a[href^="/scenarios"]').click()`);
  await waitForSelectorText(cdp, '[data-testid="btn-seed-e0-scenarios"]', /Synthetic E0/i);
  await cdp.evalJs(`document.querySelector('[data-testid="btn-seed-e0-scenarios"]').click()`);
  await sleep(1200);
  await cdp.evalJs(`document.querySelector('[data-testid="btn-compare-scenarios"]').click()`);
  const cmpCardText = await waitForSelectorText(
    cdp,
    '[data-testid="api-comparison-card"]',
    /VERIFIED · API_V1_PYTHON_ENGINE/
  );
  assert.ok(cmpCardText.includes("E0-Synthetic-Committed-20pct"));

  // Phase 5 Security Check: Verify localStorage contains ZERO L4 confidential fields
  const rawStored = await cdp.evalJs(
    `window.localStorage.getItem("tscl_decision_lab_scenarios_v1")`
  );
  assert.ok(typeof rawStored === "string" && rawStored.length > 0, "Expected saved scenarios in localStorage");
  const storedEntries = JSON.parse(rawStored);
  assert.ok(storedEntries.length >= 3, "Expected >= 3 saved scenario entries in localStorage");
  for (const item of storedEntries) {
    assert.equal(item.summary.disclosureTier, "L2_CUSTOMER_AUTHORIZED");
    assert.equal(item.summary.fullDeliveryCostMonthly, null);
    assert.equal(item.summary.unitDeliveryCost, null);
    assert.equal(item.summary.grossMarginMonthly, null);
    assert.equal(item.summary.achievedMarginPct, null);
    assert.equal(item.summary.rentalCostMonthly, null);
    assert.deepEqual(item.summary.costBreakdown, []);
  }
  console.log(
    "      UI '/scenarios' verified: Authenticated FastAPI /scenarios/compare rendered & localStorage has ZERO L4 confidential data."
  );

  await cdp.evalJs(`document.querySelector('a[href^="/status"]').click()`);
  const statusHeading = await waitForSelectorText(cdp, "h1", /Integration & Readiness Matrix/);
  console.log(`      UI '/status' verified: "${statusHeading}"`);

  cdp.close();
  console.log("\nALL WS-02 + WS-04 + WS-03 AUTHENTICATED E2E API -> PYTHON -> UI CHECKS PASSED!\n");
}

try {
  await main();
} catch (err) {
  console.error("\nE2E TEST FAILED:", err);
  process.exitCode = 1;
} finally {
  for (const proc of children) {
    stopProcess(proc);
  }
  await sleep(400);
  try {
    fs.rmSync(libTmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  } catch {
    // best-effort temp cleanup
  }
  if (chromeUserDataDir) {
    try {
      fs.rmSync(chromeUserDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // best-effort temp cleanup
    }
  }
}
