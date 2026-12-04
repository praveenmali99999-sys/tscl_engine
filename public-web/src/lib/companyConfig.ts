/**
 * Centralized L1 Public Brand & Legal Identity Configuration for TharScale (TSCL).
 *
 * GOVERNANCE NOTE (TSCL-WEB-IA-001 / TSCL-CDD-003):
 * - Legal incorporation status is kept in one single constant so it can be updated
 *   atomically once MCA incorporation (CIN) and GSTIN are finalized.
 * - Strictly L1 PUBLIC safe: zero L2/L3/L4 pricing, margins, or private URLs.
 */

export const COMPANY_CONFIG = {
  brandName: "TharScale",
  brandTagline: "AI Compute • Engineering • Economics • Infrastructure",
  /**
   * Per TSCL-CDD-003 (DEC-001 Rev 05), Thar Sovereign Compute Labs is currently
   * recorded as a proposed entity prior to formal corporate incorporation.
   */
  legalEntityDisplay: "Thar Sovereign Compute Labs (Proposed)",
  shortEntity: "TSCL",
  contactEmail: "contact@tharscl.in",
  publicSurfaceVersion: "V1.0 PUBLIC",
  disclosureTier: "L1_PUBLIC" as const,
};

export type MaturityStatusKey =
  | "available_scoping"
  | "demo_e0"
  | "in_validation"
  | "exploratory_planned";

export interface MaturityStatusMeta {
  key: MaturityStatusKey;
  label: string;
  chipClass: "pass" | "gold" | "warn" | "teal";
  description: string;
}

export const MATURITY_STATUSES: Record<MaturityStatusKey, MaturityStatusMeta> = {
  available_scoping: {
    key: "available_scoping",
    label: "Available Now · Scoping",
    chipClass: "pass",
    description:
      "Public methodology, sample deliverables, and structured local scoping briefs are live for customer engagements.",
  },
  demo_e0: {
    key: "demo_e0",
    label: "Interactive Demo · E0",
    chipClass: "gold",
    description:
      "Browser-local deterministic engineering models using synthetic E0 defaults for illustration only.",
  },
  in_validation: {
    key: "in_validation",
    label: "In Technical Validation",
    chipClass: "warn",
    description:
      "Under private engineering validation, lab telemetry collection (E4), or commercial scoping review.",
  },
  exploratory_planned: {
    key: "exploratory_planned",
    label: "Future · Demand-Gated",
    chipClass: "teal",
    description:
      "Subject to verified customer demand, technical feasibility, legal, and investment approval gates. Not currently operational.",
  },
};
