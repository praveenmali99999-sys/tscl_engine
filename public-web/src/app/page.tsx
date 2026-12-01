import React from "react";
import Link from "next/link";
import { PUBLIC_WORKLOAD_PROFILES } from "@/lib/publicModels";

const PLATFORM_MODULES = [
  {
    href: "/solutions/",
    code: "01",
    name: "Solutions Architecture",
    status: "Interactive Configurator",
    statusClass: "teal",
    summary:
      "Workload-first specifications for Indian enterprise Voice AI, sovereign 70B LLM inference, RAG, industrial vision, and FP64 HPC.",
  },
  {
    href: "/compute-explorer/",
    code: "02",
    name: "Compute Explorer",
    status: "Interactive Demo (E0/E1)",
    statusClass: "gold",
    summary:
      "Deterministic GPU precision, hardware MIG, and VRAM feasibility screening with exact integer GPU and server chassis allocation.",
  },
  {
    href: "/decision-lab/",
    code: "03",
    name: "Decision Lab (Public Sandbox)",
    status: "Interactive Demo (E0)",
    statusClass: "gold",
    summary:
      "Variable-driven demand-to-concurrency, thermal-derated PUE, facility power, energy, and water usage modelling with multi-scenario comparison.",
  },
  {
    href: "/benchmark-lab/",
    code: "04",
    name: "Benchmark Lab",
    status: "Schema & Telemetry Harness",
    statusClass: "warn",
    summary:
      "Evidence-graded benchmark comparison framework distinguishing synthetic fixtures (E0) from lab load telemetry (E4). Zero fabricated throughput.",
  },
  {
    href: "/optimization-studio/",
    code: "05",
    name: "Optimization Studio",
    status: "Trade-Off Screener (E0)",
    statusClass: "gold",
    summary:
      "Explicit multi-objective screening across discrete compute and cooling architectures with hard power, ambient, and zero-water constraints.",
  },
  {
    href: "/india-compute-intelligence/",
    code: "06",
    name: "India Compute Intelligence",
    status: "Editable Site Matrix (E0)",
    statusClass: "teal",
    summary:
      "Unbiased, user-weighted multi-criteria regional evaluation across Maharashtra, Tamil Nadu, Karnataka, Telangana, UP/NCR, and Rajasthan.",
  },
];

export default function HomePage() {
  return (
    <div className="container">
      {/* Hero */}
      <section className="hero-block">
        <div className="stack-md">
          <div>
            <span className="eyebrow">
              Thar Sovereign Compute Labs Pvt. Ltd. · TharScale V0.9.2
            </span>
            <h1 className="hero-title">
              Sovereign AI Compute,{" "}
              <span className="gold-accent">Engineered from First Principles.</span>
            </h1>
          </div>
          <p className="page-lead" style={{ marginTop: 0 }}>
            TharScale turns enterprise AI workload requirements into physically feasible GPU
            allocations, thermal-derated facility power profiles, and evidence-graded
            deployment architectures built for Indian operating conditions.
          </p>
          <div className="btn-row">
            <Link href="/audit/" className="btn btn-gold" data-testid="home-cta-audit">
              AI Compute Economics Audit →
            </Link>
            <Link href="/compute-explorer/" className="btn btn-teal">
              Launch Compute Explorer
            </Link>
            <Link href="/decision-lab/" className="btn">
              Open Decision Lab Sandbox
            </Link>
            <Link href="/contact/" className="btn">
              Scope a Sovereign Workload
            </Link>
          </div>
        </div>

        {/* Right Architectural Summary Panel */}
        <aside className="card" aria-label="Engineering discipline summary">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 14,
            }}
          >
            <h2 className="card-title" style={{ margin: 0 }}>
              Verification Discipline
            </h2>
            <span className="status-chip teal">L1 PUBLIC SURFACE</span>
          </div>

          <div className="stack-sm">
            <div className="kpi-tile">
              <div className="kpi-label">Evidence Hierarchy (DEC-025)</div>
              <div className="kpi-value gold">E0 → E5</div>
              <div className="kpi-sub">
                Synthetic fixtures, datasheets, independent benchmarks, lab telemetry, and
                production audits are never conflated.
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Physical Feasibility First</div>
              <div className="kpi-value teal">100% Integer</div>
              <div className="kpi-sub">
                Exact precision support, hardware MIG checks, VRAM safety headroom, and integer
                GPU/server ceiling allocation.
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Security &amp; Disclosure Separation</div>
              <div className="kpi-value">Strict L1</div>
              <div className="kpi-sub">
                Public web calculators run synthetic engineering demos only; private commercial
                models remain isolated off-public.
              </div>
            </div>
          </div>
        </aside>
      </section>

      {/* AI Compute Economics Audit Entry Point */}
      <section className="card" style={{ marginBottom: 28 }} aria-label="AI Compute Economics Audit">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
          }}
        >
          <div className="stack-sm" style={{ maxWidth: "66ch" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span className="eyebrow" style={{ margin: 0 }}>
                Compute Economics First · Vendor-Neutral Advisory
              </span>
              <span className="status-chip teal">NEW · L1 PUBLIC OVERVIEW</span>
            </div>
            <h2 className="section-heading" style={{ margin: 0 }}>
              AI Compute Economics Audit
            </h2>
            <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
              Compare External Managed APIs, Dedicated GPU Pools, and Onshore Colocation on
              identical unit economics — backed by physical VRAM/thermal feasibility gates and{" "}
              <span className="mono">E0–E5</span> evidence tracking. If staying on External APIs
              wins, we recommend staying on External APIs.
            </p>
          </div>
          <div className="btn-row">
            <Link href="/audit/" className="btn btn-sm btn-gold">
              Audit Methodology →
            </Link>
            <Link href="/audit/sample-report/" className="btn btn-sm btn-teal">
              E0 Sample Report
            </Link>
            <Link href="/audit/enquiry/" className="btn btn-sm">
              Build Local Scoping Brief
            </Link>
          </div>
        </div>
      </section>

      {/* Platform Capabilities Grid */}
      <section className="page-section" style={{ paddingBottom: 28 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <span className="eyebrow">Integrated Platform Architecture</span>
            <h2 className="section-heading">Explore TharScale Public Modules</h2>
          </div>
          <Link href="/about/" className="btn btn-sm">
            Read Governance &amp; Readiness Matrix →
          </Link>
        </div>

        <div className="grid-3">
          {PLATFORM_MODULES.map((mod) => (
            <Link key={mod.href} href={mod.href} className="card card-interactive stack-sm">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span className="mono" style={{ fontSize: 12, color: "var(--gold-400)" }}>
                  MODULE {mod.code}
                </span>
                <span className={`status-chip ${mod.statusClass}`}>{mod.status}</span>
              </div>
              <h3 className="card-heading" style={{ margin: "2px 0 4px" }}>
                {mod.name}
              </h3>
              <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                {mod.summary}
              </p>
              <div
                style={{
                  marginTop: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  color: "var(--gold-400)",
                }}
              >
                Open Module →
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Featured Sovereign Workloads */}
      <section className="page-section" style={{ paddingTop: 24 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div>
            <span className="eyebrow">Workload-Driven Sizing</span>
            <h2 className="section-heading">Sovereign Enterprise AI Workloads</h2>
          </div>
          <Link href="/solutions/" className="btn btn-sm btn-teal">
            Compare All 6 Workload Profiles →
          </Link>
        </div>

        <div className="grid-3">
          {PUBLIC_WORKLOAD_PROFILES.slice(0, 3).map((wl) => (
            <article key={wl.workloadId} className="card stack-sm">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span className="mono" style={{ color: "var(--teal-400)", fontSize: 12 }}>
                  {wl.workloadId} · {wl.requiredPrecision}
                </span>
                <span className="status-chip">{wl.category}</span>
              </div>
              <h3 className="card-heading" style={{ margin: "4px 0" }}>
                {wl.name}
              </h3>
              <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                {wl.summary}
              </p>
              <div className="btn-row" style={{ marginTop: 10 }}>
                <Link
                  href={`/compute-explorer/?workload=${wl.workloadId}&precision=${wl.requiredPrecision}&streams=${wl.defaultPeakStreams}&sla=${wl.defaultStreamsPerGpuAtSla}&vram=${wl.defaultModelVramGb}&kv=${wl.defaultKvCacheGbPerStream}&tp=${wl.allowTensorParallel ? "1" : "0"}`}
                  className="btn btn-sm btn-gold"
                >
                  Size in Compute Explorer →
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
