#!/usr/bin/env node
/**
 * Automated build, route, link, accessibility, and L1 confidentiality verifier
 * for TharScale public-web static export (`out/`).
 */
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");
const outDir = path.join(rootDir, "out");
const srcDir = path.join(rootDir, "src");

const REQUIRED_FILES = [
  "index.html",
  "solutions/index.html",
  "platform/index.html",
  "audit/index.html",
  "audit/enquiry/index.html",
  "audit/sample-report/index.html",
  "compute-explorer/index.html",
  "decision-lab/index.html",
  "benchmark-lab/index.html",
  "optimization-studio/index.html",
  "infrastructure/index.html",
  "india-compute-intelligence/index.html",
  "about/index.html",
  "contact/index.html",
  "privacy/index.html",
  "terms/index.html",
  "security/index.html",
  "404.html",
  "favicon.ico",
  "_headers",
];

const FORBIDDEN_PATTERNS = [
  "L4_CONFIDENTIAL_FOUNDER",
  "full_delivery_cost_monthly",
  "gross_margin_monthly",
  "target_margin_fraction",
  "rental_economics",
  "pricing_l4",
  "selling_price_monthly",
  "capex_commitment_authorized",
  "internal_delivery_cost",
  "gpu_hourly_rate",
  "committed_discount_fraction",
  "provider_label",
  "TSCL_FOUNDER_API_TOKEN",
  "BEGIN PRIVATE KEY",
  "Authorization: Bearer",
  "localhost:8000",
  "127.0.0.1:8000",
];

let failures = 0;
function check(label, condition, detail = "") {
  if (condition) {
    console.log(`PASS  ${label}`);
  } else {
    failures += 1;
    console.error(`FAIL  ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

// 1. Verify required static export artifacts exist
check("out/ directory exists", fs.existsSync(outDir));
for (const rel of REQUIRED_FILES) {
  const full = path.join(outDir, rel);
  check(`Static artifact exists: out/${rel}`, fs.existsSync(full));
}

// 1b. Verify required Cloudflare security headers are present in out/_headers
const headersPath = path.join(outDir, "_headers");
if (fs.existsSync(headersPath)) {
  const headersContent = fs.readFileSync(headersPath, "utf8");
  for (const requiredHeader of [
    "X-Content-Type-Options: nosniff",
    "X-Frame-Options: DENY",
    "Referrer-Policy: strict-origin-when-cross-origin",
    "Permissions-Policy:",
    "Strict-Transport-Security:",
    "Content-Security-Policy:",
    "X-TSCL-Disclosure-Tier: L1_PUBLIC",
  ]) {
    check(`Security header configured: ${requiredHeader}`, headersContent.includes(requiredHeader));
  }
}

// 2. Recursive confidentiality scan across src/ and out/
function walkFiles(dir, exts) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (!exts || exts.some((e) => entry.name.endsWith(e))) {
      results.push(full);
    }
  }
  return results;
}

const filesToScan = [
  ...walkFiles(srcDir, [".ts", ".tsx", ".css"]),
  ...walkFiles(outDir, [".html", ".js", ".css", ".txt"]),
];

const leaks = [];
for (const file of filesToScan) {
  const content = fs.readFileSync(file, "utf8");
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (content.includes(pattern)) {
      leaks.push(`${path.relative(rootDir, file)} contains "${pattern}"`);
    }
  }
}
check(
  `Confidentiality scan (${filesToScan.length} files, ${FORBIDDEN_PATTERNS.length} forbidden L4/secret patterns)`,
  leaks.length === 0,
  leaks.join("; ")
);

// 3. HTML link integrity & accessibility basics across all 9 public pages
const PAGE_HTML_FILES = REQUIRED_FILES.filter(
  (f) => f.endsWith(".html") && f !== "404.html"
);

const brokenLinks = [];
for (const rel of PAGE_HTML_FILES) {
  const html = fs.readFileSync(path.join(outDir, rel), "utf8");
  check(`A11y lang="en" in out/${rel}`, html.includes('lang="en"'));
  check(`A11y <main id="main-content"> in out/${rel}`, html.includes('id="main-content"'));
  check(`A11y skip link in out/${rel}`, html.includes("Skip to main content"));
  const h1Count = (html.match(/<h1\b/g) || []).length;
  check(`A11y single <h1> in out/${rel} (found ${h1Count})`, h1Count === 1);

  const hrefMatches = [...html.matchAll(/href="(\/[^"#?]*)"/g)];
  for (const m of hrefMatches) {
    const href = m[1];
    if (href.startsWith("/_next/")) continue;
    const candidateFile =
      href === "/"
        ? path.join(outDir, "index.html")
        : path.join(outDir, href.replace(/^\//, ""), "index.html");
    const directFile = path.join(outDir, href.replace(/^\//, ""));
    if (!fs.existsSync(candidateFile) && !fs.existsSync(directFile)) {
      brokenLinks.push(`${rel} -> ${href}`);
    }
  }
}
check(
  `Internal navigation link integrity across all ${PAGE_HTML_FILES.length} pages`,
  brokenLinks.length === 0,
  brokenLinks.join("; ")
);

// 4. Honest static-hosting & E0 non-binding disclosures on Compute Audit routes
const enquiryHtml = fs.readFileSync(path.join(outDir, "audit/enquiry/index.html"), "utf8");
check(
  "Enquiry page discloses zero-backend browser-local behavior & contact@tharscl.in",
  enquiryHtml.includes("does not submit forms to a server") &&
    enquiryHtml.includes("contact@tharscl.in")
);

const sampleHtml = fs.readFileSync(path.join(outDir, "audit/sample-report/index.html"), "utf8");
check(
  "Sample report page labels E0 synthetic data as NOT A COMMERCIAL QUOTATION",
  sampleHtml.includes("NOT A COMMERCIAL QUOTATION") && sampleHtml.includes("E0 SYNTHETIC")
);

console.log(
  `\nVerification summary: ${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`
);
process.exit(failures === 0 ? 0 : 1);
