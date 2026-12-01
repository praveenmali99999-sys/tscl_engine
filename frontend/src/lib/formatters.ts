/**
 * Formatting, browser file downloads and legacy scenario-storage cleanup.
 * Private scenario forms contain confidential vendor rates and target margins.
 * Until authenticated server-side persistence exists, keep scenarios in React memory ONLY.
 */

import { CurrencyCode, SavedScenarioEntry } from "./contracts";

export const SAVED_SCENARIOS_STORAGE_KEY = "tscl_decision_lab_scenarios_v1";

export function currencySymbol(currency: CurrencyCode): string {
  if (currency === "INR") return "₹";
  if (currency === "EUR") return "€";
  return "$";
}

export function fmtMoney(val: number | string | null | undefined, currency: CurrencyCode): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = typeof val === "string" ? Number(val) : val;
  if (!Number.isFinite(num)) return "—";
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return `${currencySymbol(currency)}${num.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function fmtRate(val: number | string | null | undefined, currency: CurrencyCode): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = typeof val === "string" ? Number(val) : val;
  if (!Number.isFinite(num)) return "—";
  return `${currencySymbol(currency)}${num.toFixed(4)}`;
}

export function fmtNumber(val: number | string | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || val === "") return "—";
  const num = typeof val === "string" ? Number(val) : val;
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function downloadJsonFile(filename: string, data: unknown): void {
  downloadTextFile(filename, JSON.stringify(data, null, 2), "application/json;charset=utf-8");
}

export function downloadCsvFile(filename: string, csvText: string): void {
  downloadTextFile(filename, csvText, "text/csv;charset=utf-8");
}

/**
 * Phase 5 Security Hardening: Strip ALL L4 Confidential Founder financial fields
 * before persisting scenario entries to unsecured browser `localStorage`.
 * Full L4 outputs stay strictly in volatile React memory during the active session.
 */
export function sanitizeScenarioEntryForBrowserStorage(
  entry: SavedScenarioEntry
): SavedScenarioEntry {
  return {
    ...entry,
    summary: {
      ...entry.summary,
      disclosureTier: "L2_CUSTOMER_AUTHORIZED",
      rentalCostMonthly: null,
      fullDeliveryCostMonthly: null,
      unitDeliveryCost: null,
      grossMarginMonthly: null,
      achievedMarginPct: null,
      costBreakdown: [],
      audit: {
        ...entry.summary.audit,
        disclosure_tier: "L2_CUSTOMER_AUTHORIZED",
      },
    },
  };
}

/** Purge legacy browser storage which may contain unredacted L4 form fields. */
export function loadSavedScenarios(): SavedScenarioEntry[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SAVED_SCENARIOS_STORAGE_KEY);
    } catch {
      // Private browsing/storage access denial: no durable scenario storage is used.
    }
  }
  return [];
}

/** Legacy API retained for compatibility; confidential scenarios are session-memory only. */
export function persistSavedScenarios(_entries: SavedScenarioEntry[]): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(SAVED_SCENARIOS_STORAGE_KEY);
    } catch {
      // No browser persistence is attempted.
    }
  }
}
