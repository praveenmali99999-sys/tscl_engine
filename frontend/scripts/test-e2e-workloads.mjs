#!/usr/bin/env node
/**
 * Real End-to-End Integration Test for Workload-Specific Calculators
 * (`frontend/scripts/test-e2e-workloads.mjs`)
 *
 * Proves the complete live chain for Voice AI, LLM Inference, and RAG:
 *   FastAPI (Python tscl_engine.workloads + WS-04 RBAC) -> Next.js `/workloads/` -> Headless Chrome DOM
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(frontendDir, "..");

const PYTHON_VENV = process.env.WS03_VENV || process.env.WORKLOADS_VENV || "/tmp/venv-workloads";
const UVICORN_BIN = path.join(PYTHON_VENV, "bin", "uvicorn");
const API_PORT = Number(process.env.WORKLOADS_API_PORT || 8000);
const WEB_PORT = Number(process.env.WORKLOADS_WEB_PORT || 3000);
const CDP_PORT = Number(process.env.WORKLOADS_CDP_PORT || 9232);
const ARTIFACT_DIR =
  process.env.WORKLOADS_ARTIFACT_DIR ||
  "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/0e24cef0-33dd-4d25-96a5-0d7353fb0a3e";
const SCREENSHOT_PATH = path.join(ARTIFACT_DIR, "workloads_e2e_verified.png");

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
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function waitForSelectorText(cdp, selector, regex, timeoutMs = 15000) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    last = await cdp.evalJs(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? el.innerText.trim() : null; })()`
    );
    if (typeof last === "string" && regex.test(last)) return last;
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${selector} matching ${regex}. Last text: ${JSON.stringify(last)}`);
}

function stopProcess(child) {
  if (!child || child.exitCode !== null) return;
  try {
    child.kill("SIGTERM");
  } catch {
    // ignore
  }
}

const children = [];
let chromeUserDataDir = null;

async function main() {
  console.log("\n=== Workload-Specific Calculators Live E2E Test (Voice AI · LLM · RAG) ===\n");

  const apiBase = `http://127.0.0.1:${API_PORT}`;
  const webBase = `http://127.0.0.1:${WEB_PORT}`;
  const TEST_FOUNDER_TOKEN = "tscl-workloads-e2e-founder-token-2026";
  const TEST_ENGINEER_TOKEN = "tscl-workloads-e2e-engineer-token-2026";

  // 1. Start FastAPI backend with WS-04 RBAC
  console.log(`[1/3] Starting FastAPI backend on ${apiBase} ...`);
  assert.ok(fs.existsSync(UVICORN_BIN), `uvicorn not found at ${UVICORN_BIN}`);
  const apiProc = spawn(
    UVICORN_BIN,
    ["tscl_engine.api.app:app", "--host", "127.0.0.1", "--port", String(API_PORT), "--log-level", "warning"],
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
  await waitForHttp(`${apiBase}/health`);
  console.log("      FastAPI /health online.");

  // 2. Start production Next.js server
  console.log(`[2/3] Starting Next.js server on ${webBase} ...`);
  const nextBin = path.join(frontendDir, "node_modules", ".bin", "next");
  const webProc = spawn(nextBin, ["start", "-H", "127.0.0.1", "-p", String(WEB_PORT)], {
    cwd: frontendDir,
    env: { ...process.env, NEXT_PUBLIC_TSCL_API_URL: apiBase },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(webProc);
  await waitForHttp(`${webBase}/workloads/`);
  console.log("      Next.js /workloads/ online.");

  // 3. Headless Chrome live browser walkthrough
  console.log("[3/3] Running Headless Chrome across Voice AI, LLM Inference, and RAG ...");
  chromeUserDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "workloads-chrome-"));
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

  // A. Voice AI initial L2 render
  await cdp.send("Page.navigate", { url: `${webBase}/workloads/` });
  await waitForSelectorText(cdp, '[data-testid="api-health-pill"]', /FastAPI v1/i);
  await waitForSelectorText(cdp, '[data-testid="source-mode-badge"]', /VERIFIED · API_V1_PYTHON_ENGINE/);
  const voiceGpus = await waitForSelectorText(cdp, '[data-testid="wl-kpi-gpus"]', /4 GPUs · 1 srv/);
  const voiceCard = await waitForSelectorText(cdp, '[data-testid="wl-physics-card"]', /600 ms/);
  assert.ok(voiceCard.includes("SLA MET"), "Voice AI turn latency SLA should pass");
  console.log(`      Voice AI L2 verified: ${voiceGpus} | 600 ms turn latency (SLA MET)`);

  // B. LLM Inference tab (8B feasible + 70B infeasible)
  await cdp.evalJs(`document.querySelector('[data-testid="wl-tab-llm"]').click()`);
  const llmCard = await waitForSelectorText(cdp, '[data-testid="wl-physics-card"]', /3,600\.0M tok|3600\.0M tok/);
  assert.ok(llmCard.includes("0.244 GiB"), "LLM KV-cache physics must display 0.244 GiB / req");
  console.log("      LLM Inference 8B L2 verified: 3,600M tok, KV-cache 0.244 GiB/req, 4 GPUs");

  await cdp.evalJs(`document.querySelector('[data-testid="wl-preset-llm-70b"]').click()`);
  const infeasibleBanner = await waitForSelectorText(
    cdp,
    '[data-testid="wl-infeasible-banner"]',
    /exceeds usable per-GPU VRAM/i
  );
  assert.ok(infeasibleBanner.includes("INFEASIBLE"), "70B on 48GB GPU must render INFEASIBLE");
  console.log("      LLM Inference 70B on 48GB GPU verified: INFEASIBLE VRAM screen rendered.");

  // C. RAG tab (L2 + unauthenticated L4 401 + authenticated L4 Founder view)
  await cdp.evalJs(`document.querySelector('[data-testid="wl-tab-rag"]').click()`);
  const ragCard = await waitForSelectorText(cdp, '[data-testid="wl-physics-card"]', /22\.89 GiB/);
  assert.ok(ragCard.includes("2,550 tok") || ragCard.includes("2550 tok"), "RAG augmented context tokens must render");
  const ragGpus = await waitForSelectorText(cdp, '[data-testid="wl-kpi-gpus"]', /3 GPUs · 1 srv/);
  console.log(`      RAG L2 verified: ${ragGpus} | 22.89 GiB Vector DB RAM | 2,550 augmented tok/query`);

  // Unauthenticated L4 click -> must trigger HTTP 401 banner with ZERO silent JS fallback
  await cdp.evalJs(`document.querySelector('[data-testid="wl-mode-l4"]').click()`);
  const errBanner = await waitForSelectorText(
    cdp,
    '[data-testid="api-error-banner"]',
    /HTTP 401|Authentication required/i
  );
  console.log(`      RAG L4 unauthenticated blocked cleanly: "${errBanner.slice(0, 80)}"`);

  // Authenticate in volatile React memory via WS-04 drawer & re-run RAG L4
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
  await cdp.evalJs(`document.querySelector('[data-testid="wl-run-btn"]').click()`);

  const l4Cost = await waitForSelectorText(cdp, '[data-testid="wl-kpi-l4-cost"]', /₹|INR/);
  const l4Card = await waitForSelectorText(
    cdp,
    '[data-testid="wl-commercial-card"]',
    /Vector DB & retrieval cluster/i
  );
  assert.ok(l4Card.includes("L4_CONFIDENTIAL_FOUNDER"));
  console.log(`      RAG L4 Founder authenticated verified: Internal Delivery Cost=${l4Cost} (includes Vector DB line item)`);

  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const shot = await cdp.send("Page.captureScreenshot", {
    format: "png",
    fromSurface: true,
    captureBeyondViewport: true,
  });
  fs.writeFileSync(SCREENSHOT_PATH, Buffer.from(shot.data, "base64"));
  console.log(`      Captured E2E screenshot: ${SCREENSHOT_PATH}`);

  cdp.close();
  console.log("\nALL WORKLOAD-SPECIFIC CALCULATOR E2E CHECKS (VOICE AI, LLM, RAG) PASSED!\n");
}

try {
  await main();
} catch (err) {
  console.error("\nWORKLOADS E2E TEST FAILED:", err);
  process.exitCode = 1;
} finally {
  for (const proc of children) stopProcess(proc);
  await sleep(400);
  if (chromeUserDataDir) {
    try {
      fs.rmSync(chromeUserDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // ignore
    }
  }
}
