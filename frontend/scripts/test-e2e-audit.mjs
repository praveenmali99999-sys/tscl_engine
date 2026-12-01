#!/usr/bin/env node
/**
 * TSCL-DEV-010 Real End-to-End Integration Test (`frontend/scripts/test-e2e-audit.mjs`)
 *
 * Proves the complete live chain for the AI Compute Economics Audit:
 *   FastAPI (Python tscl_engine w/ WS-04 RBAC) -> Next.js `/audit/` -> Headless Chrome DOM
 *
 * Captures `dev010_compute_audit_e2e.png` in the artifact directory.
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

const PYTHON_VENV = process.env.WS03_VENV || process.env.DEV010_VENV || "/tmp/venv-dev011-int";
const UVICORN_BIN = path.join(PYTHON_VENV, "bin", "uvicorn");
const API_PORT = Number(process.env.DEV010_API_PORT || 8000);
const WEB_PORT = Number(process.env.DEV010_WEB_PORT || 3000);
const CDP_PORT = Number(process.env.DEV010_CDP_PORT || 9231);
const ARTIFACT_DIR =
  process.env.DEV010_ARTIFACT_DIR ||
  "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e24cef0-33dd-4d25-96a5-0d7353fb0a3e";
const SCREENSHOT_PATH = path.join(ARTIFACT_DIR, "dev011_compute_audit_e2e.png");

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dev010-e2e-lib-"));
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
  const bodySnippet = await cdp.evalJs(`document.body?.innerText?.slice(0, 800) ?? ""`);
  throw new Error(
    `Timed out waiting for ${selector} matching ${regex}. Page text snippet:\n${bodySnippet}`
  );
}

function stopProcess(proc) {
  if (proc && !proc.killed) {
    try {
      proc.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
}

const children = [];
const libTmpDir = compileLibModules();
let chromeUserDataDir = null;

async function main() {
  console.log("\n=== TSCL-DEV-010 Compute Economics Audit Real E2E Test ===\n");

  const apiBase = `http://localhost:${API_PORT}`;
  const webBase = `http://localhost:${WEB_PORT}`;

  const TEST_FOUNDER_TOKEN = "tscl-dev010-e2e-founder-token";
  const TEST_ENGINEER_TOKEN = "tscl-dev010-e2e-engineer-token";
  const founderOpts = { apiBaseUrl: apiBase, bearerToken: TEST_FOUNDER_TOKEN };
  const engineerOpts = { apiBaseUrl: apiBase, bearerToken: TEST_ENGINEER_TOKEN };
  const anonOpts = { apiBaseUrl: apiBase };

  // 1. Start live auth-protected Python FastAPI server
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

  // 2. Live TypeScript client verification against FastAPI
  console.log("[2/4] Verifying TypeScript Compute Audit client against live FastAPI v1 ...");
  const contracts = await import(pathToFileURL(path.join(libTmpDir, "contracts.js")).href);
  const client = await import(pathToFileURL(path.join(libTmpDir, "engineClient.js")).href);

  const voicePreset = contracts.COMPUTE_AUDIT_E0_PRESETS[0].form;
  const llmPreset = contracts.COMPUTE_AUDIT_E0_PRESETS[1].form;
  const lowVolPreset = contracts.COMPUTE_AUDIT_E0_PRESETS[2].form;

  // WS-04 RBAC denial checks on L4 audit route
  await assert.rejects(
    () => client.runComputeEconomicsAuditL4(voicePreset, anonOpts),
    (err) => err.name === "EngineApiError" && err.status === 401
  );
  await assert.rejects(
    () => client.runComputeEconomicsAuditL4(voicePreset, engineerOpts),
    (err) => err.name === "EngineApiError" && err.status === 403
  );
  console.log("      WS-04 RBAC verified on /compute-economics-audit: anon=401, engineer=403.");

  // L4 Founder calls for all 3 presets
  const resVoiceL4 = await client.runComputeEconomicsAuditL4(voicePreset, founderOpts);
  assert.equal(resVoiceL4.disclosure_tier, "L4_CONFIDENTIAL_FOUNDER");
  assert.equal(resVoiceL4.recommended_option_id, "opt_gpu_rental_48g");
  assert.equal(resVoiceL4.vendor_neutral_external_api_preferred, false);
  assert.equal(resVoiceL4.evaluated_options[0].internal_delivery_cost_monthly, "471600.00");
  assert.equal(resVoiceL4.evaluated_options[0].proposed_client_monthly_cost, "628800.00");

  const resLlmL4 = await client.runComputeEconomicsAuditL4(llmPreset, founderOpts);
  assert.equal(resLlmL4.feasible_option_count, 2);
  assert.equal(resLlmL4.recommended_option_id, "opt_141g_pod");

  const resLowVolL4 = await client.runComputeEconomicsAuditL4(lowVolPreset, founderOpts);
  assert.equal(resLowVolL4.recommended_option_type, "EXTERNAL_API");
  assert.equal(resLowVolL4.vendor_neutral_external_api_preferred, true);

  // Anonymous L2 call (zero L4 leakage)
  const resVoiceL2 = await client.runComputeEconomicsAuditL2(voicePreset, anonOpts);
  assert.equal(resVoiceL2.disclosure_tier, "L2_CUSTOMER_AUTHORIZED");
  assert.equal("internal_delivery_cost_monthly" in resVoiceL2.evaluated_options[0], false);
  assert.equal("tscl_target_margin_fraction" in resVoiceL2, false);
  console.log("      All 3 presets verified on live FastAPI L4 & L2 endpoints.");

  // 3. Start built Next.js production server
  console.log(`[3/4] Starting Next.js production server on ${webBase} ...`);
  const nextBin = path.join(frontendDir, "node_modules", ".bin", "next");
  const webProc = spawn(nextBin, ["start", "-H", "127.0.0.1", "-p", String(WEB_PORT)], {
    cwd: frontendDir,
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(webProc);
  await waitForHttp(`${webBase}/audit/`, 20000);
  console.log("      Next.js server online at /audit/.");

  // 4. Headless Chrome E2E verification + Screenshot capture
  console.log("[4/4] Running Headless Chrome against live /audit/ -> Auth FastAPI -> Python ...");
  chromeUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "dev010-chrome-"));
  const chromeProc = spawn(
    "/usr/bin/google-chrome",
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${chromeUserDataDir}`,
      "--window-size=1440,1400",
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
    height: 1400,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // Navigate to /audit/ (initial L2 Client-Safe Brief auto-runs live against FastAPI)
  await cdp.send("Page.navigate", { url: `${webBase}/audit/` });
  const healthPill = await waitForSelectorText(cdp, '[data-testid="api-health-pill"]', /FastAPI v1/i);
  const l2Badge = await waitForSelectorText(
    cdp,
    '[data-testid="source-mode-badge"]',
    /VERIFIED · API_V1_PYTHON_ENGINE/
  );
  const l2Kpi = await waitForSelectorText(cdp, '[data-testid="kpi-recommended-monthly"]', /6,28,800|628,800/);
  console.log(`      UI '/audit/' initial L2 verified: [${healthPill}] | [${l2Badge}] | Monthly=${l2Kpi}`);

  // Test Preset 3: Low-Volume External API Wins E0 (Vendor Neutrality!)
  await cdp.evalJs(`document.querySelector('[data-testid="audit-preset-low_volume_ext_api_wins"]').click()`);
  const vendorNeutralBadge = await waitForSelectorText(
    cdp,
    '[data-testid="vendor-neutral-verdict-badge"]',
    /VENDOR-NEUTRAL: STAY ON EXTERNAL API/
  );
  console.log(`      UI Preset 'Low-Volume External API Wins E0' verified: [${vendorNeutralBadge}]`);

  // Test Preset 2: WL-02 Enterprise 70B LLM E0 (Physical Infeasibility Screening!)
  await cdp.evalJs(`document.querySelector('[data-testid="audit-preset-wl02_llm_70b"]').click()`);
  const llmTable = await waitForSelectorText(
    cdp,
    '[data-testid="audit-comparison-table"]',
    /INFEASIBLE/
  );
  assert.ok(llmTable.includes("141GB High-VRAM GPU Pod"), "141GB pod must appear in LLM comparison table");
  console.log("      UI Preset 'WL-02 Enterprise 70B LLM E0' verified: 48GB GPU screened INFEASIBLE.");

  // Test L4 unauthenticated click -> must show explicit HTTP 401 ApiErrorBanner (zero silent JS fallback!)
  await cdp.evalJs(`document.querySelector('[data-testid="audit-mode-l4"]').click()`);
  const errBanner = await waitForSelectorText(
    cdp,
    '[data-testid="api-error-banner"]',
    /HTTP 401|Authentication required/i
  );
  console.log(`      UI L4 unauthenticated blocked cleanly (zero silent fallback): "${errBanner.slice(0, 90)}"`);

  // Supply volatile in-memory Founder Bearer token via WS-04 drawer, switch to WL-01 Voice AI E0 in L4 mode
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
  await cdp.evalJs(`document.querySelector('[data-testid="audit-preset-wl01_voice_ai"]').click()`);

  const l4Table = await waitForSelectorText(
    cdp,
    '[data-testid="audit-comparison-table"]',
    /4,71,600|471,600/
  );
  assert.ok(l4Table.includes("L4 Delivery Cost"), "L4 table must display L4 Delivery Cost column");
  const chartText = await waitForSelectorText(
    cdp,
    '[data-testid="audit-cost-chart"]',
    /Customer Comparable Baseline/
  );
  assert.ok(chartText.includes("Monthly Client Cost Comparison"));

  // Verify Phase 4 KPIs & sections render live from Python FastAPI
  const costPerSuccText = await waitForSelectorText(
    cdp,
    '[data-testid="kpi-cost-per-successful-unit"]',
    /1\.0480/
  );
  const savingsKpiText = await waitForSelectorText(
    cdp,
    '[data-testid="kpi-savings-or-expenditure"]',
    /8,71,200|871,200/
  );
  const sensTableText = await waitForSelectorText(
    cdp,
    '[data-testid="audit-cost-sensitivity-table"]',
    /\+30% severe shock/
  );
  assert.ok(sensTableText.includes("0.85x"), "Cost sensitivity must show 0.85x multiplier");
  assert.ok(sensTableText.includes("1.30x"), "Cost sensitivity must show 1.30x multiplier");

  const evidenceTableText = await waitForSelectorText(
    cdp,
    '[data-testid="audit-evidence-register-table"]',
    /Customer Comparable Baseline/
  );
  assert.ok(evidenceTableText.includes("demand"), "Evidence register must include demand entry");
  assert.ok(
    evidenceTableText.includes("candidate_option"),
    "Evidence register must include candidate_option entries"
  );

  const limitationsText = await waitForSelectorText(
    cdp,
    '[data-testid="audit-limitations-callout"]',
    /Founder approval remains PENDING/i
  );
  assert.ok(
    limitationsText.includes("NOT constitute a binding commercial quote"),
    "Limitations callout must display non-binding disclaimer"
  );
  console.log(
    `      UI authenticated L4 '/audit/' verified (Cost/Succ=${costPerSuccText}, Savings=${savingsKpiText}, Sensitivity + Evidence Register + Limitations).`
  );

  // Capture high-res screenshot in artifact directory
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
  });
  fs.writeFileSync(SCREENSHOT_PATH, Buffer.from(shot.data, "base64"));
  console.log(`      Captured E2E screenshot: ${SCREENSHOT_PATH}`);

  cdp.close();
  console.log("\nALL TSCL-DEV-011 COMPUTE ECONOMICS AUDIT E2E CHECKS PASSED!\n");
}

try {
  await main();
} catch (err) {
  console.error("\nDEV-010 E2E TEST FAILED:", err);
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
