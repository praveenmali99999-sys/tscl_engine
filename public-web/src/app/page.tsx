import React from "react";
import Link from "next/link";
import { COMPANY_CONFIG, MATURITY_STATUSES } from "@/lib/companyConfig";
import { SOLUTION_CATEGORIES } from "@/lib/solutionsCatalog";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";

const CUSTOMER_PROBLEMS = [
  {
    title: "Unpredictable API & Token Spend",
    detail:
      "Managed LLM, STT, and TTS APIs accelerate prototypes, but unit costs erode gross margins once enterprise call or document volume scales.",
  },
  {
    title: "Under-Utilized Dedicated GPUs",
    detail:
      "Peak-sized GPU clusters without concurrency and utilization modelling frequently sit idle off-peak, costing more per useful unit than APIs.",
  },
  {
    title: "Vendor-Biased Sizing Proposals",
    detail:
      "Cloud providers, neoclouds, and hardware vendors offer free sizing designed to win commitments on their own stack — not to find your lowest-risk option.",
  },
  {
    title: "Indian Thermal, Power & Residency Reality",
    detail:
      "Temperate-climate PUE spreadsheets ignore 45 °C Indian summer derating, water stress, fibre diversity, and domestic data-residency requirements.",
  },
];

const WORKLOAD_DOMAINS = [
  {
    code: "VOICE AI",
    title: "Real-Time Voice & Speech",
    unit: "Per 1,000 audio minutes",
    detail:
      "Telephony + STT + LLM + TTS concurrency sizing under strict sub-second turn latency and bursty daytime peaks.",
    href: "/solutions/#workload-configurator",
  },
  {
    code: "LLM INFERENCE",
    title: "Enterprise LLM Serving",
    unit: "Per 1M input / output tokens",
    detail:
      "Precision (FP8/BF16), static weights + KV-cache VRAM headroom, TTFT/TPOT latency budgets, and tensor parallelism.",
    href: "/solutions/#workload-configurator",
  },
  {
    code: "RAG & DOC AI",
    title: "RAG & Document Intelligence",
    unit: "Per 1,000 queries / pages",
    detail:
      "Hybrid SLM/LLM routing, embedding + vector retrieval + reranking pipelines for regulated BFSI and enterprise knowledge.",
    href: "/solutions/#workload-configurator",
  },
  {
    code: "VISION & HPC",
    title: "Computer Vision & Scientific Compute",
    unit: "Per 1,000 frames / GPU-hours",
    detail:
      "Batch vs real-time inference separation, MIG partitioning, and FP64 scientific workload hardware screening.",
    href: "/compute-explorer/",
  },
];

const DEPLOYMENT_APPROACHES = [
  {
    approach: "External Managed APIs",
    costBehavior: "Variable per token / audio minute; zero idle hardware",
    residency: "Depends on provider region & data-retention terms",
    bestFit: "Bursty, early-stage, or low-occupancy workloads where utilization cannot justify reserved GPUs",
  },
  {
    approach: "Hyperscaler GPU Clouds (India Regions)",
    costBehavior: "Higher on-demand hourly rates; commitment discounts available",
    residency: "India regions available (Mumbai / Hyderabad / Pune / Chennai)",
    bestFit: "Teams deeply coupled to existing hyperscaler IAM, data pipelines, or active cloud credits",
  },
  {
    approach: "Indian Sovereign Neoclouds",
    costBehavior: "Dedicated GPU rental often below hyperscaler list rates (quote-verified)",
    residency: "Onshore Indian data centres",
    bestFit: "Sustained production inference workloads seeking onshore GPUs without full facility ownership",
  },
  {
    approach: "Public Subsidized Compute (e.g. IndiaAI Portal)",
    costBehavior: "Subsidized hourly compute subject to eligibility & allocation windows",
    residency: "Empanelled Indian compute providers",
    bestFit: "Eligible Indian startups/researchers for training, R&D, or approved programme workloads",
  },
  {
    approach: "Dedicated Colocation / Owned Infrastructure",
    costBehavior: "High upfront CAPEX + power/cooling OPEX; lowest unit cost only at high sustained utilization",
    residency: "Full physical & jurisdictional control",
    bestFit: "Mature, high-occupancy, predictable workloads validated by E4 load benchmarks and facility feasibility",
  },
];

export default function HomePage() {
  return (
    <div>
      {/* 1. HERO & PRIMARY VALUE PROPOSITION */}
      <section className="hero-enterprise">
        <div className="container hero-enterprise-grid">
          <div className="stack-md">
            <div>
              <span className="eyebrow">
                {COMPANY_CONFIG.brandName} · {COMPANY_CONFIG.legalEntityDisplay}
              </span>
              <h1 className="hero-title">
                Make Better <span className="gold-accent">AI Compute Decisions.</span>
              </h1>
            </div>
            <p className="page-lead" style={{ marginTop: 0 }}>
              TharScale helps organizations evaluate AI workload requirements, compare compute
              alternatives, and engineer technically feasible, economically informed infrastructure
              strategies.
            </p>
            <div className="hero-pillars-strip" aria-label="Core TharScale domains">
              <span className="hero-pillar-tag">AI Compute</span>
              <span className="hero-pillar-tag">Engineering</span>
              <span className="hero-pillar-tag">Economics</span>
              <span className="hero-pillar-tag">Infrastructure</span>
            </div>
            <div className="btn-row" style={{ marginTop: 6 }}>
              <Link href="/audit/" className="btn btn-gold" data-testid="home-cta-audit">
                Explore Compute Audit →
              </Link>
              <Link href="/solutions/" className="btn btn-teal" data-testid="home-cta-solutions">
                Explore Solutions
              </Link>
            </div>
          </div>

          <aside className="card stack-sm" aria-label="TharScale engineering principles">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                Decision Discipline
              </h2>
              <span className="status-chip teal">VENDOR-NEUTRAL</span>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Core Operating Principle</div>
              <div className="kpi-value gold" style={{ fontSize: 18 }}>
                Compute Economics First
              </div>
              <div className="kpi-sub">
                Physical hardware feasibility and unit-level economics before any infrastructure
                commitment. Zero cloud or GPU vendor commissions.
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Evidence Hierarchy (E0 → E5)</div>
              <div className="kpi-value teal" style={{ fontSize: 18 }}>
                Zero Black Boxes
              </div>
              <div className="kpi-sub">
                Synthetic public demos (E0), datasheets (E1), client quotes (E3), and lab telemetry
                (E4) are strictly separated.
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Current Scope Transparency</div>
              <div className="kpi-sub" style={{ marginTop: 4, color: "var(--text-secondary)" }}>
                Public scoping &amp; advisory methodology are live today. TharScale does{" "}
                <strong>not</strong> operate owned GPU data centres today; infrastructure delivery
                is strictly demand- and feasibility-gated.
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* 2. CUSTOMER PROBLEMS WE SOLVE */}
      <section className="section-band alt" aria-labelledby="sec-problems">
        <div className="container">
          <SectionHeader
            id="sec-problems"
            eyebrow="01 · The Challenge"
            title="Customer Problems We Solve"
            lead="Between rapid AI prototyping and production scale, compute architecture mistakes silently destroy margins, latency SLAs, and compliance posture."
          />
          <div className="grid-4">
            {CUSTOMER_PROBLEMS.map((item) => (
              <article key={item.title} className="card stack-sm">
                <h3 className="card-heading" style={{ fontSize: 17 }}>
                  {item.title}
                </h3>
                <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
                  {item.detail}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 3. SOLUTIONS OVERVIEW */}
      <section className="section-band" aria-labelledby="sec-solutions">
        <div className="container">
          <SectionHeader
            id="sec-solutions"
            eyebrow="02 · Solutions"
            title="Six Customer-Focused Capability Areas"
            lead="Clear separation between immediately scopeable advisory engagements and engineering capabilities under technical validation."
            action={
              <Link href="/solutions/" className="btn btn-teal btn-sm">
                View Full Solutions &amp; Segments →
              </Link>
            }
          />
          <div className="grid-3">
            {SOLUTION_CATEGORIES.map((sol) => (
              <article key={sol.id} className="card card-interactive stack-sm">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--gold-400)" }}>
                    {sol.code}
                  </span>
                  <StatusBadge status={sol.status} />
                </div>
                <h3 className="card-heading" style={{ fontSize: 17.5, margin: "2px 0" }}>
                  {sol.title}
                </h3>
                <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                  {sol.problem}
                </p>
                <div style={{ paddingTop: 8 }}>
                  <Link href={sol.nextActionHref} className="inline-link" style={{ fontSize: 13, fontWeight: 600 }}>
                    {sol.nextActionLabel}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 4. WORKLOAD CATEGORIES */}
      <section className="section-band alt" aria-labelledby="sec-workloads">
        <div className="container">
          <SectionHeader
            id="sec-workloads"
            eyebrow="03 · Workload-First Modelling"
            title="Start From Your Workload, Not a GPU Catalogue"
            lead="Every infrastructure decision begins with canonical workload units, concurrency profiles, and latency SLAs."
          />
          <div className="grid-4">
            {WORKLOAD_DOMAINS.map((wl) => (
              <article key={wl.code} className="card card-interactive stack-sm">
                <span className="mono" style={{ fontSize: 11, color: "var(--teal-400)", fontWeight: 700 }}>
                  {wl.code}
                </span>
                <h3 className="card-heading" style={{ fontSize: 17 }}>
                  {wl.title}
                </h3>
                <div className="mono" style={{ fontSize: 12, color: "var(--gold-400)" }}>
                  Unit: {wl.unit}
                </div>
                <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                  {wl.detail}
                </p>
                <Link href={wl.href} className="inline-link" style={{ fontSize: 13, fontWeight: 600 }}>
                  Configure workload →
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 5. ENGINEERING & ECONOMICS PLATFORM CAPABILITIES */}
      <section className="section-band" aria-labelledby="sec-platform">
        <div className="container">
          <SectionHeader
            id="sec-platform"
            eyebrow="04 · Platform & Interactive Labs"
            title="Simple on the Outside. Deterministic Engineering Inside."
            lead="Explore our public browser-local E0 engineering demonstrators — no login required, zero server-side tracking, and transparent physical formulas."
          />
          <div className="grid-2">
            <article className="card stack-sm">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h3 className="card-title" style={{ margin: 0 }}>
                  Compute Engineering
                </h3>
                <StatusBadge status="demo_e0" />
              </div>
              <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
                Screen GPU precision, MIG slices, static model weights + KV-cache VRAM headroom,
                integer server allocation, and Indian summer thermal-derated PUE.
              </p>
              <div className="btn-row" style={{ marginTop: 8 }}>
                <Link href="/compute-explorer/" className="btn btn-sm btn-teal">
                  Compute Explorer
                </Link>
                <Link href="/decision-lab/" className="btn btn-sm">
                  Decision Lab
                </Link>
                <Link href="/benchmark-lab/" className="btn btn-sm">
                  Benchmark Lab
                </Link>
              </div>
            </article>

            <article className="card stack-sm">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h3 className="card-title" style={{ margin: 0 }}>
                  Compute Economics &amp; Optimization
                </h3>
                <StatusBadge status="demo_e0" />
              </div>
              <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
                Evaluate cost per useful workload unit, utilization vs availability gaps, cooling
                and power overhead, and multi-objective architecture trade-offs without hidden
                commercial assumptions.
              </p>
              <div className="btn-row" style={{ marginTop: 8 }}>
                <Link href="/optimization-studio/" className="btn btn-sm btn-teal">
                  Optimization Studio
                </Link>
                <Link href="/audit/sample-report/" className="btn btn-sm">
                  E0 Sample Audit Report
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 6. COMPARE DEPLOYMENT APPROACHES */}
      <section className="section-band alt" aria-labelledby="sec-deployments">
        <div className="container">
          <SectionHeader
            id="sec-deployments"
            eyebrow="05 · Deployment Alternatives"
            title="Compare Indian AI Compute Approaches Objectively"
            lead="No single architecture wins every workload. We evaluate each deployment model on identical workload units, latency constraints, and residency rules."
          />
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Deployment Model</th>
                    <th>Cost &amp; Utilization Behavior</th>
                    <th>India Residency Posture</th>
                    <th>Typical Best-Fit Profile</th>
                  </tr>
                </thead>
                <tbody>
                  {DEPLOYMENT_APPROACHES.map((row) => (
                    <tr key={row.approach}>
                      <td style={{ fontWeight: 700, color: "var(--text-primary)" }}>{row.approach}</td>
                      <td className="text-secondary">{row.costBehavior}</td>
                      <td className="text-secondary">{row.residency}</td>
                      <td className="muted">{row.bestFit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* 7. INFRASTRUCTURE & INDIA INTELLIGENCE */}
      <section className="section-band" aria-labelledby="sec-infra">
        <div className="container">
          <SectionHeader
            id="sec-infra"
            eyebrow="06 · Infrastructure & India Intelligence"
            title="Engineered for Indian Climate, Grid, Water & Policy Realities"
            lead="Physical data-centre viability depends on local electrical readiness, water-smart cooling, carrier-neutral fibre, and unbiased multi-state comparison."
          />
          <div className="grid-2">
            <article className="card stack-sm">
              <h3 className="card-heading">Power, Renewables, Cooling &amp; Fibre</h3>
              <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
                Model ambient summer PUE derating, facility kW, air vs direct-liquid vs zero-water
                cooling, WUE, and DISCOM/renewable resilience factors before assuming facility
                feasibility.
              </p>
              <div className="btn-row" style={{ marginTop: 6 }}>
                <Link href="/decision-lab/" className="btn btn-sm btn-teal">
                  Model Thermal &amp; Water Load →
                </Link>
                <Link href="/optimization-studio/" className="btn btn-sm">
                  Screen Cooling Modes
                </Link>
              </div>
            </article>

            <article className="card stack-sm">
              <h3 className="card-heading">Neutral Indian Site &amp; Policy Intelligence</h3>
              <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
                Compare Maharashtra, Tamil Nadu, Karnataka, Telangana, Uttar Pradesh (NCR), and
                Rajasthan using user-editable weights. Rajasthan is evaluated strictly as one
                candidate among alternatives — never presumed winner.
              </p>
              <div className="btn-row" style={{ marginTop: 6 }}>
                <Link href="/india-compute-intelligence/" className="btn btn-sm btn-gold">
                  Open Neutral Site Matrix →
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* 8. EVIDENCE, TRUST & GOVERNANCE */}
      <section className="section-band alt" aria-labelledby="sec-trust">
        <div className="container">
          <SectionHeader
            id="sec-trust"
            eyebrow="07 · Trust & Governance"
            title="Transparent Maturity & Evidence Grading"
            lead="We explicitly distinguish operational scoping, synthetic E0 demonstrations, private development, and unapproved future infrastructure."
            action={
              <Link href="/security/" className="btn btn-sm">
                Security &amp; L1–L4 Charter →
              </Link>
            }
          />
          <div className="grid-4">
            {Object.values(MATURITY_STATUSES).map((item) => (
              <article key={item.key} className="card stack-sm">
                <div>
                  <span className={`status-chip ${item.chipClass}`}>{item.label}</span>
                </div>
                <p className="text-secondary" style={{ margin: 0, fontSize: 13 }}>
                  {item.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 9. COMPUTE AUDIT ENGAGEMENT */}
      <section className="section-band" style={{ borderBottom: "none" }} aria-labelledby="sec-audit-cta">
        <div className="container">
          <div className="card" style={{ padding: 28 }}>
            <div className="section-head-row" style={{ marginBottom: 16 }}>
              <div className="section-head-copy">
                <span className="eyebrow">08 · Commercial Entry Offering</span>
                <h2 id="sec-audit-cta" className="section-heading">
                  Start With a Vendor-Neutral AI Compute Economics Audit
                </h2>
                <p className="section-lead">
                  Before committing to multi-quarter GPU reservations, colocation contracts, or
                  runaway API spend, inspect our methodology and sample E0 report — or prepare a
                  local scoping brief for technical review.
                </p>
              </div>
              <div className="btn-row">
                <Link href="/audit/" className="btn btn-gold">
                  Explore Compute Audit →
                </Link>
                <Link href="/audit/sample-report/" className="btn btn-teal">
                  Inspect E0 Sample Report
                </Link>
                <Link href="/audit/enquiry/" className="btn">
                  Prepare Local Scoping Brief
                </Link>
              </div>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
              Compute Audit is TharScale&apos;s initial commercial entry offering — part of a
              broader engineering, economics, and demand-gated infrastructure platform. Public
              enquiries generate browser-local briefs and are never transmitted automatically.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
