"use client";

import React from "react";
import {
  ApiAuditRecord,
  ApiValidationGateStatus,
  CalculationSourceMode,
  EvidenceGrade,
  GateState,
} from "@/lib/contracts";
import { EngineApiError } from "@/lib/engineClient";

function gateClass(state: GateState): string {
  if (state === "PASSED") return "pass";
  if (state === "FAILED" || state === "BLOCKED") return "fail";
  if (state === "PENDING") return "gold";
  return "warn";
}

export function EvidenceBadge({ grade, label }: { grade: EvidenceGrade; label?: string }) {
  const cls = grade === "E4" || grade === "E5" ? "pass" : grade === "E3" ? "teal" : "warn";
  return (
    <span className={`badge ${cls}`} title={`TSCL DEC-025 Evidence Grade: ${grade}`}>
      {label ? `${label}: ${grade}` : `Evidence ${grade}`}
    </span>
  );
}

export function SourceModeBadge({ sourceMode }: { sourceMode: CalculationSourceMode }) {
  if (sourceMode === "API_V1_PYTHON_ENGINE") {
    return (
      <span className="badge teal" data-testid="source-mode-badge">
        VERIFIED · API_V1_PYTHON_ENGINE
      </span>
    );
  }
  return (
    <span className="badge demo-warn" data-testid="source-mode-badge">
      UNVERIFIED DEMONSTRATION (E0 LOCAL JS)
    </span>
  );
}

export function GovernanceGateRow({
  governance,
  lowestEvidence,
}: {
  governance: ApiValidationGateStatus;
  lowestEvidence?: EvidenceGrade;
}) {
  return (
    <div className="gate-row" data-testid="governance-gate-row">
      <span className={`badge ${gateClass(governance.mathematical_validation)}`}>
        Math Gate: {governance.mathematical_validation}
      </span>
      <span className={`badge ${gateClass(governance.engineering_validation)}`}>
        Engineering Gate: {governance.engineering_validation}
      </span>
      <span className={`badge ${gateClass(governance.commercial_validation)}`}>
        Commercial Gate: {governance.commercial_validation}
      </span>
      <span className={`badge ${gateClass(governance.founder_approval)}`}>
        Founder Approval: {governance.founder_approval}
      </span>
      {lowestEvidence && <EvidenceBadge grade={lowestEvidence} label="Lowest Evidence" />}
      <span className={`badge ${governance.release_blocked ? "fail" : "pass"}`}>
        Release: {governance.release_blocked ? "BLOCKED" : "AUTHORIZED"}
      </span>
    </div>
  );
}

export function AuditProvenanceBar({
  sourceMode,
  endpointUsed,
  audit,
  governance,
}: {
  sourceMode: CalculationSourceMode;
  endpointUsed: string;
  audit: ApiAuditRecord;
  governance: ApiValidationGateStatus;
}) {
  return (
    <div
      className={`provenance-card ${
        sourceMode === "UNVERIFIED_E0_LOCAL_JS_DEMO" ? "is-unverified" : ""
      }`}
    >
      <div className="provenance-top">
        <div className="badge-group">
          <SourceModeBadge sourceMode={sourceMode} />
          <span className="badge neutral">Endpoint: {endpointUsed}</span>
          <span className="badge neutral">Engine: {audit.engine_version}</span>
          <span className="badge neutral" title={audit.input_sha256}>
            SHA-256: {audit.input_sha256.slice(0, 12)}…
          </span>
        </div>
        <span className="muted-xs">Calculated: {audit.calculated_at_utc}</span>
      </div>

      <GovernanceGateRow
        governance={governance}
        lowestEvidence={audit.lowest_evidence_grade}
      />

      {governance.blocking_reasons.length > 0 && (
        <details className="audit-details">
          <summary>
            Governance Blocking Reasons ({governance.blocking_reasons.length}) &amp; Audit Warnings (
            {audit.warnings.length})
          </summary>
          <ul>
            {governance.blocking_reasons.map((r, i) => (
              <li key={`b-${i}`}>
                <strong>Blocker:</strong> {r}
              </li>
            ))}
            {audit.warnings.map((w, i) => (
              <li key={`w-${i}`}>
                <strong>Caveat:</strong> {w}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function ApiErrorBanner({
  error,
  onRetry,
  onRunOptInDemo,
}: {
  error: EngineApiError;
  onRetry?: () => void;
  onRunOptInDemo?: () => void;
}) {
  return (
    <div className="error-banner" role="alert" data-testid="api-error-banner">
      <div className="error-banner-head">
        <div>
          <span className="badge fail">
            {error.isNetworkError ? "FASTAPI UNREACHABLE" : `API ERROR · ${error.errorType}`}
          </span>{" "}
          <strong style={{ marginLeft: 6 }}>
            Authoritative Python Calculation Failed ({error.endpoint})
          </strong>
        </div>
        {error.status !== null && <span className="mono-pill">HTTP {error.status}</span>}
      </div>

      <p className="error-detail">{error.detail}</p>

      {error.validationErrors.length > 0 && (
        <ul className="error-list">
          {error.validationErrors.map((ve, idx) => (
            <li key={idx}>
              <code>{Array.isArray(ve.loc) ? ve.loc.join(".") : "payload"}</code>: {ve.msg}
            </li>
          ))}
        </ul>
      )}

      <div className="error-policy-note">
        <strong>Calculation Integrity Policy (WS-03):</strong> Local JavaScript numbers are{" "}
        <strong>never silently substituted</strong> when FastAPI returns an error or is offline.
      </div>

      <div className="btn-row" style={{ marginTop: 10 }}>
        {onRetry && (
          <button type="button" className="primary" onClick={onRetry}>
            Retry Live FastAPI Request
          </button>
        )}
        {onRunOptInDemo && (
          <button
            type="button"
            className="warn-outline"
            onClick={onRunOptInDemo}
            data-testid="opt-in-local-demo-btn"
          >
            Opt-In: Run UNVERIFIED DEMONSTRATION (E0 LOCAL JS)
          </button>
        )}
      </div>
    </div>
  );
}
