"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDecisionLab } from "./DecisionLabContext";

const NAV_ITEMS = [
  { href: "/", label: "Decision Lab" },
  { href: "/workloads/", label: "Workloads" },
  { href: "/audit/", label: "Compute Audit" },
  { href: "/scenarios/", label: "Scenarios & Sensitivity" },
  { href: "/power-cooling/", label: "Power & Cooling" },
  { href: "/status/", label: "Integration & Status" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    apiBaseUrl,
    setApiBaseUrl,
    bearerToken,
    setBearerToken,
    healthState,
    healthData,
    refreshHealth,
    savedScenarios,
  } = useDecisionLab();
  const [configOpen, setConfigOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname?.startsWith(href.replace(/\/$/, ""));
  };

  return (
    <div className="app-shell">
      <nav className="topbar">
        <div className="topbar-inner">
          <div className="brand-block">
            <Link href="/" className="brand-link">
              <span className="brand-mark" aria-hidden="true">
                TS
              </span>
              <span>
                <span className="brand-title">TharScale Decision Lab</span>
                <span className="brand-sub">PRIVATE STAGE · TSCL ENGINEERING &amp; COMMERCIAL</span>
              </span>
            </Link>
          </div>

          <div className="nav-links" role="navigation" aria-label="Primary Decision Lab routes">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link ${isActive(item.href) ? "active" : ""}`}
              >
                {item.label}
                {item.href === "/scenarios/" && savedScenarios.length > 0 && (
                  <span className="nav-count">{savedScenarios.length}</span>
                )}
              </Link>
            ))}
          </div>

          <div className="topbar-controls">
            <button
              type="button"
              className={`health-pill ${healthState}`}
              onClick={() => void refreshHealth()}
              title="Click to re-check FastAPI GET /health"
              data-testid="api-health-pill"
            >
              <span className="dot" />
              {healthState === "online" && healthData
                ? `FastAPI ${healthData.api_version} · v${healthData.engine_version}`
                : healthState === "checking"
                ? "Checking FastAPI..."
                : "FastAPI Offline"}
            </button>

            <button
              type="button"
              className={`ghost-btn ${configOpen ? "active" : ""}`}
              onClick={() => setConfigOpen((v) => !v)}
              aria-expanded={configOpen}
              data-testid="btn-api-auth-drawer"
            >
              API &amp; Auth (WS-04)
            </button>
          </div>
        </div>

        {configOpen && (
          <div className="config-drawer">
            <div className="config-drawer-inner">
              <div className="field">
                <label htmlFor="tscl-api-base">FastAPI Base URL (`NEXT_PUBLIC_TSCL_API_URL`)</label>
                <input
                  id="tscl-api-base"
                  type="url"
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="http://localhost:8000"
                />
              </div>
              <div className="field">
                <label htmlFor="tscl-bearer-token">
                  Optional Bearer Token — In-Memory React State Only (Never Persisted; WS-04 Auth
                  Readiness)
                </label>
                <div className="inline-input-row">
                  <input
                    id="tscl-bearer-token"
                    type="password"
                    autoComplete="off"
                    value={bearerToken}
                    onChange={(e) => setBearerToken(e.target.value)}
                    placeholder="Leave blank when running local unauthenticated FastAPI"
                  />
                  {bearerToken && (
                    <button type="button" onClick={() => setBearerToken("")}>
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="config-note">
                Bearer token is held exclusively in volatile React memory (zero{" "}
                <code>localStorage</code>/<code>sessionStorage</code> writes) and is only sent in{" "}
                <code>Authorization: Bearer</code> headers when non-empty. Server-side token
                validation &amp; CORS enforcement are gated on <strong>WS-04</strong>.
              </div>
            </div>
          </div>
        )}
      </nav>

      <div className="main-content">{children}</div>

      <footer className="footer">
        <div className="footer-inner">
          <span>
            Thar Sovereign Compute Labs Pvt. Ltd. (TSCL) · Private Decision Lab ·{" "}
            <code>tscl_engine</code> FastAPI v1 Consumer
          </span>
          <span>
            Synthetic <code>E0</code> defaults only · Authoritative calculations execute in Python ·
            Zero CAPEX / production authorization
          </span>
        </div>
      </footer>
    </div>
  );
}
