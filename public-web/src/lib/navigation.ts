/**
 * Canonical Public Website Navigation Architecture (TSCL-WEB-IA-001 / Issue #27).
 *
 * Maps the 8 Founder-approved canonical content domains into 5 intuitive
 * customer-facing top-level menus + 1 prominent Compute Audit CTA:
 *   Solutions | Platform | Infrastructure | Intelligence | Company | [Compute Audit]
 *
 * All existing live URLs are preserved with zero removals.
 */

export interface NavSubItem {
  href: string;
  label: string;
  description: string;
  badge?: string;
}

export interface NavGroup {
  id: string;
  label: string;
  primaryHref: string;
  items: NavSubItem[];
}

export interface PublicNavItem {
  href: string;
  label: string;
  shortLabel: string;
}

export const PRIMARY_NAV_GROUPS: NavGroup[] = [
  {
    id: "solutions",
    label: "Solutions",
    primaryHref: "/solutions/",
    items: [
      {
        href: "/solutions/",
        label: "Solutions Overview",
        description: "Six customer-focused AI compute, workload, and feasibility offerings.",
      },
      {
        href: "/solutions/#customer-segments",
        label: "Industries & Buyer Segments",
        description: "Voice AI, enterprise LLM/RAG, BPO/CX, BFSI, AI SaaS, and infra investors.",
      },
      {
        href: "/solutions/#workload-configurator",
        label: "Interactive Workload Configurator",
        description: "Define concurrency and memory parameters and pass them to Compute Explorer.",
        badge: "E0 Demo",
      },
    ],
  },
  {
    id: "platform",
    label: "Platform",
    primaryHref: "/platform/",
    items: [
      {
        href: "/platform/",
        label: "Platform Overview & Workflow",
        description: "Six-step Compute Engineering & Economics hub linking all public labs.",
        badge: "Hub",
      },
      {
        href: "/platform/#compute-economics",
        label: "Compute Economics Explorer",
        description: "Unit economics, utilization cliffs & break-even with hypothetical user inputs.",
        badge: "E0",
      },
      {
        href: "/compute-explorer/",
        label: "Compute Explorer (GPU & VRAM)",
        description: "Deterministic GPU precision, hardware MIG, and VRAM feasibility screening.",
        badge: "E0/E1",
      },
      {
        href: "/decision-lab/",
        label: "Decision Lab (Power & Thermal)",
        description: "Demand-to-concurrency, Indian ambient PUE derating, kW, and water usage.",
        badge: "E0",
      },
      {
        href: "/optimization-studio/",
        label: "Optimization Studio",
        description: "Multi-objective screening across compute and cooling architectures.",
        badge: "E0",
      },
      {
        href: "/benchmark-lab/",
        label: "Benchmark Lab",
        description: "Evidence-graded schema distinguishing E0 fixtures from E4 lab telemetry.",
        badge: "Schema",
      },
    ],
  },
  {
    id: "infrastructure",
    label: "Infrastructure",
    primaryHref: "/infrastructure/",
    items: [
      {
        href: "/infrastructure/",
        label: "Infrastructure Engineering Hub",
        description: "Power, renewables, cooling, water, fibre, and facility feasibility framework.",
        badge: "Hub",
      },
      {
        href: "/decision-lab/",
        label: "Power, Cooling & Thermal Modelling",
        description: "Ambient-derated PUE, facility kW, cooling modes, and water usage sandbox.",
        badge: "E0",
      },
      {
        href: "/optimization-studio/",
        label: "Facility & Cooling Trade-Offs",
        description: "Screen air, liquid, and zero-water cooling under hard ambient constraints.",
        badge: "E0",
      },
    ],
  },
  {
    id: "intelligence",
    label: "Intelligence",
    primaryHref: "/india-compute-intelligence/",
    items: [
      {
        href: "/india-compute-intelligence/",
        label: "India Compute Intelligence",
        description: "Unbiased, user-weighted multi-criteria regional evaluation across 6 Indian states.",
        badge: "Neutral E0",
      },
      {
        href: "/india-compute-intelligence/#policy-eligibility",
        label: "Policy & Incentive Eligibility Framework",
        description: "IndiaAI compute context, data residency, and evidence-gated state policy checks.",
      },
      {
        href: "/audit/sample-report/",
        label: "Synthetic E0 Sample Audit Report",
        description: "Full walkthrough of evidence grading, unit economics framing, and limitations.",
        badge: "E0 Sample",
      },
    ],
  },
  {
    id: "company",
    label: "Company",
    primaryHref: "/about/",
    items: [
      {
        href: "/about/",
        label: "About TSCL & Governance",
        description: "Engineering philosophy, E0–E5 evidence ladder, and capability readiness.",
      },
      {
        href: "/security/",
        label: "Security & L1–L4 Disclosure",
        description: "Strict public/private separation, zero-PII audit policy, and trust architecture.",
      },
      {
        href: "/contact/",
        label: "Contact & Scoping Enquiries",
        description: "Prepare a browser-local technical, audit, or ecosystem partner scoping brief.",
      },
    ],
  },
];

export const HEADER_PRIMARY_CTA = {
  href: "/audit/",
  label: "Compute Audit",
};

/**
 * Flat list retained for backward compatibility with footer/tooling helpers.
 */
export const PUBLIC_NAV_ITEMS: PublicNavItem[] = [
  { href: "/", label: "Home", shortLabel: "Home" },
  { href: "/solutions/", label: "Solutions", shortLabel: "Solutions" },
  { href: "/audit/", label: "Compute Audit", shortLabel: "Compute Audit" },
  { href: "/compute-explorer/", label: "Compute Explorer", shortLabel: "Compute" },
  { href: "/decision-lab/", label: "Decision Lab", shortLabel: "Decision Lab" },
  { href: "/benchmark-lab/", label: "Benchmark Lab", shortLabel: "Benchmarks" },
  { href: "/optimization-studio/", label: "Optimization Studio", shortLabel: "Optimization" },
  {
    href: "/india-compute-intelligence/",
    label: "India Compute Intelligence",
    shortLabel: "India Sites",
  },
  { href: "/about/", label: "About TSCL", shortLabel: "About" },
  { href: "/contact/", label: "Contact", shortLabel: "Contact" },
];
