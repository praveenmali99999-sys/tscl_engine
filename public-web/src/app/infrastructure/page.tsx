import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";

export const metadata: Metadata = {
  title: "Infrastructure Engineering & Facility Feasibility",
  description:
    "Electricity resilience, renewable procurement options, Indian summer thermal cooling, water management, fibre diversity, and neutral facility feasibility methodology.",
};

const INFRA_PILLARS = [
  {
    code: "INF-01",
    title: "Electricity Supply & Grid Resilience",
    status: "in_validation" as const,
    points: [
      "Joint developer, DISCOM, and State Transmission Utility (STU) Power Readiness & Ramp-up verification.",
      "Load-flow validation covering feeder thermal limits, voltage sags, power factor, and substation headroom.",
      "Redundant power distribution paths paired with Battery Energy Storage Systems (BESS) or microgrids to reduce diesel reliance.",
    ],
  },
  {
    code: "INF-02",
    title: "Renewable Electricity Procurement Options",
    status: "exploratory_planned" as const,
    points: [
      "Architectural comparison of utility green tariffs, captive solar/wind-hybrid PPAs, and Green Energy Open Access pathways.",
      "Matching 24×7 AI compute baseload profiles against intermittent renewable generation and banking/wheeling rules.",
      "Commercial tariff rates and PPA eligibility vary by Indian state and must be verified via live utility quotes (E3).",
    ],
  },
  {
    code: "INF-03",
    title: "Cooling Technologies & Indian Thermal Engineering",
    status: "demo_e0" as const,
    points: [
      "High-ambient summer PUE derating (38 °C–50 °C) rather than temperate-climate datasheet averages.",
      "Rack-density evaluation across air cooling, direct-to-chip liquid cooling (DLC), and single/two-phase immersion.",
      "Thermal rejection headroom mapped directly to GPU TDP and failure-domain redundancy.",
    ],
  },
  {
    code: "INF-04",
    title: "Water Requirements & Zero-Freshwater Stress",
    status: "demo_e0" as const,
    points: [
      "Separate fit-for-use water quality and quantity specifications for facility-level vs rack-level cooling.",
      "Peak-summer Water Usage Effectiveness (WUE) modelling for water-constrained Indian industrial zones.",
      "Preference for closed-loop dry/liquid cooling or contracted recycled municipal / grey water supplies.",
    ],
  },
  {
    code: "INF-05",
    title: "Fibre, Interconnection & Network Diversity",
    status: "in_validation" as const,
    points: [
      "Multi-carrier, carrier-neutral interconnection with physically diverse fibre entry paths.",
      "Latency budgeting between subsea cable landing metros (Mumbai/Chennai) and inland enterprise corridors.",
      "Workload-specific routing separating latency-sensitive Voice AI (<300 ms) from batch training or QA pipelines.",
    ],
  },
  {
    code: "INF-06",
    title: "Facility Engineering & Site Feasibility Gates",
    status: "exploratory_planned" as const,
    points: [
      "Land title, zoning classification, climate/hazard screening (heat, flood, cyclone, seismic), and expansion headroom.",
      "Lifecycle asset and e-waste decommissioning planning aligned with Indian environmental clearances.",
      "Strict governance gate: physical infrastructure investment occurs only after validated customer demand and E3/E4 feasibility.",
    ],
  },
];

export default function InfrastructurePage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Infrastructure · Power, Cooling, Fibre &amp; Facility Feasibility</span>
        <h1 className="page-title">AI Infrastructure Engineering for Indian Operating Conditions</h1>
        <p className="page-lead">
          AI compute economics cannot be separated from electrical engineering, summer thermal
          physics, water availability, and fibre latency. TharScale documents and models these
          physical constraints transparently before any facility or colocation decision.
        </p>
      </div>

      <DemoBanner
        scopeLabel="INFRASTRUCTURE ENGINEERING METHODOLOGY (NO APPROVED SITE OR FACILITY)"
        detail="TharScale does not currently own or operate data-centre facilities, grid sanctions, power purchase agreements, or approved land sites. All technical criteria below represent neutral engineering methodology and demand-gated evaluation standards."
      />

      <section style={{ marginBottom: 32 }} aria-labelledby="sec-infra-pillars">
        <SectionHeader
          id="sec-infra-pillars"
          eyebrow="Six Physical Infrastructure Domains"
          title="Electrical, Thermal, Water & Connectivity Discipline"
          lead="Aligned with structured Indian edge and enterprise data-centre feasibility criteria — zero invented tariffs, grid sanctions, or site claims."
        />

        <div className="grid-2">
          {INFRA_PILLARS.map((pillar) => (
            <article key={pillar.code} className="card stack-sm">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="mono" style={{ fontSize: 12, color: "var(--gold-400)", fontWeight: 700 }}>
                  {pillar.code}
                </span>
                <StatusBadge status={pillar.status} />
              </div>
              <h3 className="card-heading" style={{ margin: "2px 0" }}>
                {pillar.title}
              </h3>
              <ul className="clean-list text-secondary">
                {pillar.points.map((pt) => (
                  <li key={pt}>{pt}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* Link Existing Interactive Sandboxes Without Duplication */}
      <section className="card" aria-labelledby="sec-infra-tools">
        <div className="section-head-row" style={{ marginBottom: 14 }}>
          <div className="section-head-copy">
            <span className="eyebrow">Connected Interactive Demonstrators (E0)</span>
            <h2 id="sec-infra-tools" className="section-heading">
              Test Thermal, Cooling &amp; Regional Site Trade-Offs Live
            </h2>
            <p className="section-lead">
              Rather than duplicating calculators, jump directly into our existing browser-local
              modelling tools to test ambient PUE derating, cooling constraints, and neutral Indian
              state rankings.
            </p>
          </div>
        </div>
        <div className="btn-row">
          <Link href="/decision-lab/" className="btn btn-gold">
            Open Decision Lab (PUE, kW &amp; WUE) →
          </Link>
          <Link href="/optimization-studio/" className="btn btn-teal">
            Screen Cooling Architectures →
          </Link>
          <Link href="/india-compute-intelligence/" className="btn">
            Compare Indian Regions Neutrally →
          </Link>
          <Link href="/contact/" className="btn">
            Discuss Facility Feasibility →
          </Link>
        </div>
      </section>
    </div>
  );
}
