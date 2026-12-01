"use client";

import React, { useMemo, useState } from "react";
import { DemoBanner } from "@/components/DemoBanner";
import { EngineeringWorkflowRail } from "@/components/EngineeringWorkflowRail";
import { downloadCsvFile, downloadJsonFile } from "@/lib/exportUtils";

interface CandidateArchitecture {
  archId: string;
  name: string;
  coolingTopology: string;
  redundancyModel: string;
  gpusTotal: number;
  serversTotal: number;
  facilityLoadKw: number;
  maxRatedAmbientC: number;
  wueLitersPerKwh: number;
  resilienceScore: number; // 1-10 qualitative failure-domain score
  supportsFp64: boolean;
  evidenceGrade: string;
}

const CANDIDATE_ARCHITECTURES: CandidateArchitecture[] = [
  {
    archId: "ARCH-A",
    name: "Air-Cooled Dense 48G Pod (GPU N+1)",
    coolingTopology: "Air-cooled adiabatic hybrid",
    redundancyModel: "GPU N+1",
    gpusTotal: 4,
    serversTotal: 1,
    facilityLoadKw: 2.85,
    maxRatedAmbientC: 42,
    wueLitersPerKwh: 0.45,
    resilienceScore: 6.0,
    supportsFp64: false,
    evidenceGrade: "E0",
  },
  {
    archId: "ARCH-B",
    name: "Dry-Cooled Closed-Loop 80G Pod (GPU N+1)",
    coolingTopology: "Zero-water closed-loop dry cooler",
    redundancyModel: "GPU N+1",
    gpusTotal: 3,
    serversTotal: 1,
    facilityLoadKw: 3.65,
    maxRatedAmbientC: 48,
    wueLitersPerKwh: 0.0,
    resilienceScore: 7.0,
    supportsFp64: true,
    evidenceGrade: "E0",
  },
  {
    archId: "ARCH-C",
    name: "High-VRAM 141G MIG Cluster (Node N+1)",
    coolingTopology: "Direct-to-chip liquid + dry heat rejection",
    redundancyModel: "Node N+1",
    gpusTotal: 6,
    serversTotal: 2,
    facilityLoadKw: 5.9,
    maxRatedAmbientC: 50,
    wueLitersPerKwh: 0.0,
    resilienceScore: 9.5,
    supportsFp64: true,
    evidenceGrade: "E0",
  },
  {
    archId: "ARCH-D",
    name: "Dual-Node 48G Resilient Cluster (Node N+1)",
    coolingTopology: "Closed-loop dry-cooled air",
    redundancyModel: "Node N+1",
    gpusTotal: 8,
    serversTotal: 2,
    facilityLoadKw: 5.4,
    maxRatedAmbientC: 46,
    wueLitersPerKwh: 0.0,
    resilienceScore: 9.0,
    supportsFp64: false,
    evidenceGrade: "E0",
  },
];

export default function OptimizationStudioPage() {
  // Explicit weights (0-10)
  const [wPower, setWPower] = useState(8);
  const [wFootprint, setWFootprint] = useState(6);
  const [wWater, setWWater] = useState(8);
  const [wResilience, setWResilience] = useState(7);

  // Explicit hard constraints
  const [maxFacilityKw, setMaxFacilityKw] = useState(6.5);
  const [requiredAmbientC, setRequiredAmbientC] = useState(44);
  const [requireZeroWater, setRequireZeroWater] = useState(false);
  const [requireFp64, setRequireFp64] = useState(false);

  const evaluated = useMemo(() => {
    const totalWeight = Math.max(1, wPower + wFootprint + wWater + wResilience);
    const maxKwRef = Math.max(...CANDIDATE_ARCHITECTURES.map((a) => a.facilityLoadKw));
    const maxServersRef = Math.max(...CANDIDATE_ARCHITECTURES.map((a) => a.serversTotal));

    return CANDIDATE_ARCHITECTURES.map((arch) => {
      const violations: string[] = [];
      if (arch.facilityLoadKw > maxFacilityKw) {
        violations.push(`Facility load (${arch.facilityLoadKw} kW) exceeds cap (${maxFacilityKw} kW).`);
      }
      if (arch.maxRatedAmbientC < requiredAmbientC) {
        violations.push(
          `Rated ambient (${arch.maxRatedAmbientC} °C) is below site requirement (${requiredAmbientC} °C).`
        );
      }
      if (requireZeroWater && arch.wueLitersPerKwh > 0) {
        violations.push(`Uses evaporative water (WUE ${arch.wueLitersPerKwh} L/kWh); zero-water required.`);
      }
      if (requireFp64 && !arch.supportsFp64) {
        violations.push("Does not support native FP64 precision.");
      }

      // Normalized 0..10 subscores across the discrete 4-candidate set
      const powerSub = (1 - arch.facilityLoadKw / (maxKwRef + 1)) * 10;
      const footprintSub = (1 - arch.serversTotal / (maxServersRef + 1)) * 10;
      const waterSub = arch.wueLitersPerKwh === 0 ? 10 : Math.max(0, 10 - arch.wueLitersPerKwh * 12);
      const resilienceSub = arch.resilienceScore;

      const compositeScore = Number(
        (
          (powerSub * wPower +
            footprintSub * wFootprint +
            waterSub * wWater +
            resilienceSub * wResilience) /
          totalWeight
        ).toFixed(2)
      );

      return {
        arch,
        feasible: violations.length === 0,
        violations,
        compositeScore,
      };
    }).sort((a, b) => {
      if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
      return b.compositeScore - a.compositeScore;
    });
  }, [wPower, wFootprint, wWater, wResilience, maxFacilityKw, requiredAmbientC, requireZeroWater, requireFp64]);

  const topCandidate = evaluated.find((e) => e.feasible);

  const handleExportCsv = () => {
    downloadCsvFile(
      "tharscale-optimization-screening.csv",
      ["Architecture", "Feasible", "Composite Score (/10)", "Facility kW", "Servers", "WUE (L/kWh)", "Resilience", "Constraint Violations"],
      evaluated.map((e) => [
        e.arch.name,
        e.feasible ? "FEASIBLE" : "REJECTED",
        e.compositeScore,
        e.arch.facilityLoadKw,
        e.arch.serversTotal,
        e.arch.wueLitersPerKwh,
        e.arch.resilienceScore,
        e.violations.join(" | "),
      ])
    );
  };

  const handleExportJson = () => {
    downloadJsonFile("tharscale-optimization-screening.json", {
      classification: "L1_PUBLIC_DISCRETE_TRADEOFF_SCREENING",
      methodologyNote:
        "Deterministic weighted-sum screening over 4 synthetic candidate architectures. Does not claim global mathematical optimization.",
      weights: { wPower, wFootprint, wWater, wResilience },
      constraints: { maxFacilityKw, requiredAmbientC, requireZeroWater, requireFp64 },
      results: evaluated,
    });
  };

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 05 · Discrete Multi-Objective Trade-Off Screening</span>
        <h1 className="page-title">Optimization Studio</h1>
        <p className="page-lead">
          Compare discrete infrastructure topologies under explicit engineering constraints and
          user-defined objective weights. This tool performs transparent alternative screening
          over a bounded candidate set and does not claim global mathematical optimization.
        </p>
      </div>

      <EngineeringWorkflowRail currentStep={4} />
      <DemoBanner
        scopeLabel="DISCRETE ALTERNATIVE SCREENER (NOT GLOBAL OPTIMIZATION)"
        detail="Evaluates 4 synthetic E0 infrastructure topologies against your hard constraints and weighted trade-offs. Commercial CAPEX/OPEX optimization is excluded from this L1 public release."
      />

      <div className="workspace-grid">
        <section className="card stack-md" aria-label="Objectives and hard constraints">
          <h2 className="card-title" style={{ margin: 0 }}>
            1. Objective Weights (0–10)
          </h2>
          <div className="stack-sm">
            <div className="field">
              <label htmlFor="opt-w-pwr">
                Power Efficiency (Lower kW) <span className="unit-hint">{wPower}/10</span>
              </label>
              <input
                id="opt-w-pwr"
                type="range"
                min={0}
                max={10}
                value={wPower}
                onChange={(e) => setWPower(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="opt-w-fp">
                Compact Footprint (Fewer Servers) <span className="unit-hint">{wFootprint}/10</span>
              </label>
              <input
                id="opt-w-fp"
                type="range"
                min={0}
                max={10}
                value={wFootprint}
                onChange={(e) => setWFootprint(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="opt-w-wat">
                Water Conservation (Low WUE) <span className="unit-hint">{wWater}/10</span>
              </label>
              <input
                id="opt-w-wat"
                type="range"
                min={0}
                max={10}
                value={wWater}
                onChange={(e) => setWWater(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="opt-w-res">
                Failure-Domain Resilience <span className="unit-hint">{wResilience}/10</span>
              </label>
              <input
                id="opt-w-res"
                type="range"
                min={0}
                max={10}
                value={wResilience}
                onChange={(e) => setWResilience(Number(e.target.value))}
              />
            </div>
          </div>

          <h2 className="card-title" style={{ margin: "8px 0 0" }}>
            2. Hard Engineering Constraints
          </h2>
          <div className="field-grid">
            <div className="field">
              <label htmlFor="opt-max-kw">
                Max Facility Load <span className="unit-hint">kW</span>
              </label>
              <input
                id="opt-max-kw"
                type="number"
                min={1}
                step={0.5}
                value={maxFacilityKw}
                onChange={(e) => setMaxFacilityKw(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="field">
              <label htmlFor="opt-amb">
                Site Peak Ambient <span className="unit-hint">°C</span>
              </label>
              <input
                id="opt-amb"
                type="number"
                min={20}
                max={55}
                value={requiredAmbientC}
                onChange={(e) => setRequiredAmbientC(Number(e.target.value) || 20)}
              />
            </div>
            <div className="field full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={requireZeroWater}
                  onChange={(e) => setRequireZeroWater(e.target.checked)}
                />
                Enforce Zero-Water Dry Cooling (WUE = 0.0 L/kWh)
              </label>
            </div>
            <div className="field full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={requireFp64}
                  onChange={(e) => setRequireFp64(e.target.checked)}
                />
                Require Native FP64 Support
              </label>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setWPower(8);
              setWFootprint(6);
              setWWater(8);
              setWResilience(7);
              setMaxFacilityKw(6.5);
              setRequiredAmbientC(44);
              setRequireZeroWater(false);
              setRequireFp64(false);
            }}
          >
            Reset Screening Parameters
          </button>
        </section>

        <section className="stack-md" aria-label="Screened architecture ranking">
          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            <div className="kpi-tile">
              <div className="kpi-label">Feasible Alternatives</div>
              <div className="kpi-value teal">
                {evaluated.filter((e) => e.feasible).length} / {evaluated.length}
              </div>
              <div className="kpi-sub">Pass all hard site &amp; precision constraints</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Highest-Ranked Candidate</div>
              <div className="kpi-value gold" style={{ fontSize: 15 }}>
                {topCandidate ? topCandidate.arch.name : "No Candidate Passes"}
              </div>
              <div className="kpi-sub">
                {topCandidate
                  ? `Weighted Score ${topCandidate.compositeScore} / 10.0`
                  : "Relax one or more hard constraints"}
              </div>
            </div>
          </div>

          {/* Score Bar Visualization */}
          <div className="card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 12,
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              <h2 className="card-title" style={{ margin: 0 }}>
                Weighted Trade-Off Score Comparison (0–10)
              </h2>
              <div className="btn-row">
                <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                  Export CSV
                </button>
                <button type="button" className="btn btn-sm" onClick={handleExportJson}>
                  Export JSON
                </button>
              </div>
            </div>

            <svg
              viewBox="0 0 640 205"
              role="img"
              aria-label="Bar chart of composite weighted scores across candidate architectures"
              style={{ width: "100%", height: "auto", display: "block" }}
            >
              {evaluated.map((item, idx) => {
                const y = idx * 48 + 10;
                const barW = Math.max(4, (item.compositeScore / 10) * 310);
                return (
                  <g key={item.arch.archId} transform={`translate(0, ${y})`}>
                    <text x="0" y="18" fill="#cbd5e1" fontSize="12">
                      {item.arch.archId} · {item.arch.name.slice(0, 26)}
                    </text>
                    <rect
                      x="250"
                      y="5"
                      width="310"
                      height="20"
                      rx="4"
                      fill="#091426"
                      stroke="rgba(148,174,214,0.18)"
                    />
                    <rect
                      x="250"
                      y="5"
                      width={barW}
                      height="20"
                      rx="4"
                      fill={item.feasible ? (idx === 0 ? "#d4a843" : "#14b8a6") : "#ef4444"}
                      opacity={item.feasible ? 0.92 : 0.45}
                    />
                    <text
                      x="570"
                      y="19"
                      fill={item.feasible ? "#f1f5f9" : "#fca5a5"}
                      fontSize="12"
                      fontFamily="var(--font-mono)"
                    >
                      {item.compositeScore.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="card">
            <h2 className="card-title">Detailed Candidate Comparison</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Architecture</th>
                    <th>Status</th>
                    <th className="num">Score</th>
                    <th className="num">Facility kW</th>
                    <th className="num">Max Ambient</th>
                    <th className="num">WUE</th>
                  </tr>
                </thead>
                <tbody>
                  {evaluated.map(({ arch, feasible, violations, compositeScore }) => (
                    <tr key={arch.archId}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{arch.name}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {arch.coolingTopology} · {arch.redundancyModel} · {arch.gpusTotal} GPUs /{" "}
                          {arch.serversTotal} server(s)
                        </div>
                        {violations.map((v) => (
                          <div key={v} style={{ color: "#fca5a5", fontSize: 12, marginTop: 3 }}>
                            ✗ {v}
                          </div>
                        ))}
                      </td>
                      <td>
                        <span className={`status-chip ${feasible ? "pass" : "fail"}`}>
                          {feasible ? "FEASIBLE" : "REJECTED"}
                        </span>
                      </td>
                      <td className="num" style={{ color: "var(--gold-400)", fontWeight: 700 }}>
                        {compositeScore.toFixed(2)}
                      </td>
                      <td className="num">{arch.facilityLoadKw.toFixed(2)} kW</td>
                      <td className="num">{arch.maxRatedAmbientC} °C</td>
                      <td className="num">{arch.wueLitersPerKwh.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
