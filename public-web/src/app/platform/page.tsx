"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import { EngineeringWorkflowRail } from "@/components/EngineeringWorkflowRail";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";

const ENGINEERING_MODULES = [
  {
    code: "ENG-01",
    title: "Workload Selector",
    href: "/solutions/#workload-configurator",
    status: "demo_e0" as const,
    summary:
      "Start with Voice AI, Enterprise LLM, RAG, Vision, or FP64 HPC presets, edit concurrency and KV-cache parameters, and pass directly to GPU screening.",
  },
  {
    code: "ENG-02",
    title: "GPU Capacity & VRAM (Compute Explorer)",
    href: "/compute-explorer/",
    status: "demo_e0" as const,
    summary:
      "Deterministic precision compatibility, hardware MIG partitioning, VRAM headroom, and exact integer GPU & server chassis sizing.",
  },
  {
    code: "ENG-03",
    title: "Thermal, Power & Water (Decision Lab)",
    href: "/decision-lab/",
    status: "demo_e0" as const,
    summary:
      "Demand-to-concurrency sizing, Indian ambient temperature PUE derating, facility kW, monthly energy, and water usage effectiveness (WUE).",
  },
  {
    code: "ENG-04",
    title: "Architecture Comparison (Optimization Studio)",
    href: "/optimization-studio/",
    status: "demo_e0" as const,
    summary:
      "Explicit multi-objective trade-off screening across discrete compute and cooling architectures under hard power, ambient, and zero-water constraints.",
  },
  {
    code: "ENG-05",
    title: "Evidence & Telemetry Schema (Benchmark Lab)",
    href: "/benchmark-lab/",
    status: "in_validation" as const,
    summary:
      "Structured benchmark comparison harness separating synthetic E0 fixtures from physical E4 lab telemetry without fabricating throughput numbers.",
  },
];

export default function PlatformPage() {
  // Simple vs Advanced mode for the hypothetical L1 economics explainer
  const [viewMode, setViewMode] = useState<"simple" | "advanced">("simple");

  // Strictly hypothetical user-entered placeholders (zero TSCL prices or vendor rates!)
  const [monthlyUnits, setMonthlyUnits] = useState<number>(100000);
  const [hypoApiCostPerUnit, setHypoApiCostPerUnit] = useState<number>(2.5);
  const [hypoDedicatedMonthlyCost, setHypoDedicatedMonthlyCost] = useState<number>(180000);
  const [commercialUtilizationPct, setCommercialUtilizationPct] = useState<number>(35);
  const [technicalAvailabilityPct, setTechnicalAvailabilityPct] = useState<number>(99.5);
  const [pueMultiplier, setPueMultiplier] = useState<number>(1.38);

  const econ = useMemo(() => {
    const safeUnits = Math.max(1, monthlyUnits);
    const safeUtil = Math.min(100, Math.max(5, commercialUtilizationPct));
    const safeAvail = Math.min(100, Math.max(50, technicalAvailabilityPct));
    const safePue = Math.max(1.05, pueMultiplier);

    const monthlyApiSpend = safeUnits * Math.max(0, hypoApiCostPerUnit);
    // Utilization adjustment: lower occupancy spreads fixed cluster cost over fewer useful units
    const effectiveCapacityRatio = (safeUtil / 100) * (safeAvail / 100);
    const overheadAdjustedMonthly =
      Math.max(0, hypoDedicatedMonthlyCost) * (1 + (safePue - 1) * 0.25);
    const dedicatedCostPerUsefulUnit = overheadAdjustedMonthly / safeUnits;
    const nominalFullOccupancyUnit =
      (overheadAdjustedMonthly / safeUnits) * effectiveCapacityRatio;
    const utilizationPenaltyMultiplier = 1 / Math.max(0.05, effectiveCapacityRatio);
    const breakEvenUnits =
      hypoApiCostPerUnit > 0 ? Math.ceil(overheadAdjustedMonthly / hypoApiCostPerUnit) : 0;
    const apiWins = monthlyApiSpend <= overheadAdjustedMonthly;

    return {
      monthlyApiSpend,
      overheadAdjustedMonthly,
      dedicatedCostPerUsefulUnit,
      nominalFullOccupancyUnit,
      utilizationPenaltyMultiplier,
      breakEvenUnits,
      apiWins,
    };
  }, [
    monthlyUnits,
    hypoApiCostPerUnit,
    hypoDedicatedMonthlyCost,
    commercialUtilizationPct,
    technicalAvailabilityPct,
    pueMultiplier,
  ]);

  const fmt = (n: number, digits = 2) =>
    n.toLocaleString("en-IN", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Platform · Compute Engineering &amp; Compute Economics</span>
        <h1 className="page-title">TharScale Engineering &amp; Economics Platform</h1>
        <p className="page-lead">
          Simple on the outside, deterministic inside. Progress logically from workload
          requirements to physical GPU screening, thermal/power feasibility, and transparent
          unit-cost trade-offs — with explicit synthetic <span className="mono">E0</span> evidence
          boundaries.
        </p>
      </div>

      <DemoBanner
        scopeLabel="PUBLIC ENGINEERING & ECONOMICS HUB (L1)"
        detail="All public calculators execute locally in your browser with editable hypothetical E0 inputs. No confidential TSCL pricing, vendor quotations, or private backend APIs are exposed on this surface."
      />

      {/* 1. PROGRESSIVE 6-STEP WORKFLOW */}
      <section style={{ marginBottom: 32 }} aria-labelledby="sec-workflow">
        <SectionHeader
          id="sec-workflow"
          eyebrow="Compute Engineering · Progressive Workflow"
          title="Six-Step Engineering Decision Flow"
          lead="Move step by step from canonical workload definition through hardware feasibility, thermal power modelling, and structured audit scoping."
        />
        <EngineeringWorkflowRail currentStep={1} />

        <div className="grid-3">
          {ENGINEERING_MODULES.map((mod) => (
            <article key={mod.code} className="card card-interactive stack-sm">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span className="mono" style={{ fontSize: 11.5, color: "var(--gold-400)", fontWeight: 700 }}>
                  {mod.code}
                </span>
                <StatusBadge status={mod.status} />
              </div>
              <h3 className="card-heading" style={{ fontSize: 17, margin: "2px 0" }}>
                {mod.title}
              </h3>
              <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                {mod.summary}
              </p>
              <Link href={mod.href} className="btn btn-sm btn-teal" style={{ alignSelf: "flex-start" }}>
                Open Tool →
              </Link>
            </article>
          ))}
        </div>
      </section>

      {/* 2. COMPUTE ECONOMICS INTERACTIVE EXPLAINER (BUSINESS LANGUAGE, ZERO L4 DATA) */}
      <section
        id="compute-economics"
        style={{ paddingTop: 32, borderTop: "1px solid var(--border-subtle)" }}
        aria-labelledby="sec-econ"
      >
        <SectionHeader
          id="sec-econ"
          eyebrow="Compute Economics · Business Decision Sandbox (Hypothetical User Inputs Only)"
          title="Unit Economics, Utilization Cliffs & Break-Even Explorer"
          lead="Enter your own hypothetical workload volume and placeholder unit rates (arbitrary currency units) to see why utilization, availability, and cooling overhead shift the break-even between Managed APIs and Dedicated GPUs."
          action={
            <div className="tab-strip" style={{ marginBottom: 0 }} role="tablist" aria-label="Economics view mode">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "simple"}
                className={`tab-btn${viewMode === "simple" ? " active" : ""}`}
                onClick={() => setViewMode("simple")}
              >
                Simple Mode
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "advanced"}
                className={`tab-btn${viewMode === "advanced" ? " active" : ""}`}
                onClick={() => setViewMode("advanced")}
              >
                Advanced Mode
              </button>
            </div>
          }
        />

        <div className="workspace-grid">
          <div className="card stack-sm">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 className="card-title" style={{ margin: 0 }}>
                Hypothetical User Inputs
              </h3>
              <span className="status-chip gold">E0 PLACEHOLDER</span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>
              Currency-neutral placeholder figures for methodological exploration only — not TSCL
              commercial pricing or live vendor quotes.
            </p>

            <div className="field">
              <label htmlFor="econ-units">
                Monthly Useful Workload Units <span className="unit-hint">e.g. audio min / 1k queries</span>
              </label>
              <input
                id="econ-units"
                type="number"
                min={1000}
                step={5000}
                value={monthlyUnits}
                onChange={(e) => setMonthlyUnits(Math.max(1000, Number(e.target.value) || 1000))}
              />
            </div>

            <div className="field">
              <label htmlFor="econ-api">
                Hypothetical External API Rate <span className="unit-hint">units / workload unit</span>
              </label>
              <input
                id="econ-api"
                type="number"
                min={0.1}
                step={0.1}
                value={hypoApiCostPerUnit}
                onChange={(e) => setHypoApiCostPerUnit(Math.max(0.1, Number(e.target.value) || 0.1))}
              />
            </div>

            <div className="field">
              <label htmlFor="econ-ded">
                Hypothetical Dedicated Pool Monthly Cost <span className="unit-hint">base cluster / mo</span>
              </label>
              <input
                id="econ-ded"
                type="number"
                min={10000}
                step={10000}
                value={hypoDedicatedMonthlyCost}
                onChange={(e) =>
                  setHypoDedicatedMonthlyCost(Math.max(10000, Number(e.target.value) || 10000))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="econ-util">
                Commercial Occupancy / Utilization <span className="unit-hint">% of peak capacity</span>
              </label>
              <input
                id="econ-util"
                type="number"
                min={5}
                max={100}
                step={5}
                value={commercialUtilizationPct}
                onChange={(e) =>
                  setCommercialUtilizationPct(Math.min(100, Math.max(5, Number(e.target.value) || 5)))
                }
              />
            </div>

            {viewMode === "advanced" ? (
              <div className="field-grid">
                <div className="field">
                  <label htmlFor="econ-avail">
                    Technical Availability <span className="unit-hint">% uptime</span>
                  </label>
                  <input
                    id="econ-avail"
                    type="number"
                    min={50}
                    max={100}
                    step={0.1}
                    value={technicalAvailabilityPct}
                    onChange={(e) =>
                      setTechnicalAvailabilityPct(
                        Math.min(100, Math.max(50, Number(e.target.value) || 50))
                      )
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="econ-pue">
                    Thermal PUE Factor <span className="unit-hint">ratio</span>
                  </label>
                  <input
                    id="econ-pue"
                    type="number"
                    min={1.05}
                    max={2.2}
                    step={0.02}
                    value={pueMultiplier}
                    onChange={(e) =>
                      setPueMultiplier(Math.min(2.2, Math.max(1.05, Number(e.target.value) || 1.05)))
                    }
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div className="stack-md">
            <div className="kpi-grid">
              <div className="kpi-tile">
                <div className="kpi-label">External API Monthly Total</div>
                <div className="kpi-value">{fmt(econ.monthlyApiSpend, 0)}</div>
                <div className="kpi-sub">Rate: {fmt(hypoApiCostPerUnit)} / useful unit</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Dedicated Pool Monthly Total</div>
                <div className="kpi-value gold">{fmt(econ.overheadAdjustedMonthly, 0)}</div>
                <div className="kpi-sub">Effective: {fmt(econ.dedicatedCostPerUsefulUnit)} / useful unit</div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Utilization Inflation Multiplier</div>
                <div className="kpi-value teal">{fmt(econ.utilizationPenaltyMultiplier, 2)}×</div>
                <div className="kpi-sub">
                  At {commercialUtilizationPct}% occupancy vs 100% nominal capacity
                </div>
              </div>
              <div className="kpi-tile">
                <div className="kpi-label">Break-Even Volume</div>
                <div className="kpi-value">{econ.breakEvenUnits.toLocaleString("en-IN")}</div>
                <div className="kpi-sub">Useful units/mo where Dedicated matches API</div>
              </div>
            </div>

            <div className="card stack-sm">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h3 className="card-heading" style={{ margin: 0 }}>
                  Methodological Interpretation
                </h3>
                <span className={`status-chip ${econ.apiWins ? "gold" : "pass"}`}>
                  {econ.apiWins
                    ? "HYPOTHETICAL RESULT: EXTERNAL API WINS"
                    : "HYPOTHETICAL RESULT: DEDICATED POOL WINS"}
                </span>
              </div>
              <p className="text-secondary" style={{ margin: 0, fontSize: 14 }}>
                {econ.apiWins
                  ? `Under your hypothetical inputs, External APIs remain more economical until volume exceeds ${econ.breakEvenUnits.toLocaleString("en-IN")} useful units/month. This illustrates why TharScale explicitly recommends staying on APIs when dedicated cluster utilization cannot clear break-even.`
                  : `Under your hypothetical inputs, volume exceeds the ${econ.breakEvenUnits.toLocaleString("en-IN")} useful units/month break-even threshold — making dedicated GPU evaluation worthwhile subject to E3 verified vendor quotes and E4 lab concurrency benchmarks.`}
              </p>
              <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                <strong>Availability ≠ Commercial Utilization:</strong> Even at{" "}
                {technicalAvailabilityPct}% technical uptime, {commercialUtilizationPct}% commercial
                occupancy increases effective per-unit infrastructure cost by{" "}
                {fmt(econ.utilizationPenaltyMultiplier, 2)}× compared to nominal full-load
                spreadsheets.
              </p>
              <div className="btn-row" style={{ marginTop: 8 }}>
                <Link href="/audit/" className="btn btn-gold btn-sm">
                  Replace Placeholders With an NDA Audit →
                </Link>
                <Link href="/audit/sample-report/" className="btn btn-teal btn-sm">
                  Inspect E0 Sample Audit Report
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
