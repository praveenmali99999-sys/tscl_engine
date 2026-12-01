"use client";

import React, { useMemo, useState } from "react";
import { DemoBanner } from "@/components/DemoBanner";
import { downloadCsvFile, downloadJsonFile } from "@/lib/exportUtils";

type CriterionKey =
  | "power"
  | "fibre"
  | "cooling"
  | "land"
  | "demand"
  | "feasibility"
  | "policy"
  | "risk";

interface CriterionMeta {
  key: CriterionKey;
  label: string;
  shortLabel: string;
}

const CRITERIA: CriterionMeta[] = [
  { key: "power", label: "Grid Reliability & Renewable Access", shortLabel: "Power" },
  { key: "fibre", label: "Subsea / Domestic Fibre & Latency", shortLabel: "Fibre" },
  { key: "cooling", label: "Ambient Climate & Cooling Efficiency", shortLabel: "Cooling" },
  { key: "land", label: "Land & Industrial Park Readiness", shortLabel: "Land" },
  { key: "demand", label: "Enterprise Customer Demand Proximity", shortLabel: "Demand" },
  { key: "feasibility", label: "Infrastructure Buildability Index (Qualitative)", shortLabel: "Buildability" },
  { key: "policy", label: "State DC Policy & Regulatory Clarity", shortLabel: "Policy" },
  { key: "risk", label: "Water & Environmental Risk Resilience", shortLabel: "Env Risk" },
];

interface StateProfile {
  stateId: string;
  stateName: string;
  corridor: string;
  notes: string;
  scores: Record<CriterionKey, number>;
}

/**
 * Neutral illustrative E0 initial matrix across 6 Indian regions.
 * Governance check: Rajasthan is NOT automatically ranked #1; rankings emerge strictly
 * from user-editable criterion weights and scores.
 */
const INITIAL_STATES: StateProfile[] = [
  {
    stateId: "MH",
    stateName: "Maharashtra",
    corridor: "Navi Mumbai / Pune",
    notes: "Primary subsea cable landing & BFSI enterprise demand; higher land congestion and coastal humidity.",
    scores: { power: 7.5, fibre: 9.5, cooling: 6.5, land: 6.5, demand: 9.5, feasibility: 8.0, policy: 8.0, risk: 6.5 },
  },
  {
    stateId: "TN",
    stateName: "Tamil Nadu",
    corridor: "Chennai / Ambattur",
    notes: "Strong subsea landing diversity and wind/solar mix; coastal heat/humidity & cyclone resilience required.",
    scores: { power: 8.0, fibre: 9.0, cooling: 6.0, land: 7.5, demand: 8.0, feasibility: 8.0, policy: 8.0, risk: 6.5 },
  },
  {
    stateId: "KA",
    stateName: "Karnataka",
    corridor: "Bengaluru / Tumakuru",
    notes: "Deep AI engineering talent and moderate ambient climate; metro power & water constraints need careful siting.",
    scores: { power: 7.0, fibre: 8.0, cooling: 8.5, land: 6.5, demand: 9.0, feasibility: 7.5, policy: 7.5, risk: 6.5 },
  },
  {
    stateId: "TG",
    stateName: "Telangana",
    corridor: "Hyderabad",
    notes: "Strong industrial land availability, hyperscaler ecosystem, and central domestic fibre connectivity.",
    scores: { power: 7.5, fibre: 8.0, cooling: 7.0, land: 8.5, demand: 8.0, feasibility: 8.5, policy: 8.5, risk: 7.0 },
  },
  {
    stateId: "UP",
    stateName: "Uttar Pradesh",
    corridor: "Noida / Greater Noida (NCR)",
    notes: "Proximity to NCR enterprise & public-sector workloads; summer heat peaks and grid distribution quality vary.",
    scores: { power: 7.0, fibre: 8.0, cooling: 6.0, land: 8.0, demand: 8.5, feasibility: 8.0, policy: 8.5, risk: 6.5 },
  },
  {
    stateId: "RJ",
    stateName: "Rajasthan",
    corridor: "Jaipur / Western Solar Belt",
    notes: "High solar generation potential and land availability; extreme summer ambient temperatures (>45 °C), water scarcity (dry cooling mandatory), and longer latency to subsea landings.",
    scores: { power: 8.5, fibre: 6.5, cooling: 4.5, land: 9.0, demand: 6.0, feasibility: 7.0, policy: 7.5, risk: 5.5 },
  },
];

const DEFAULT_WEIGHTS: Record<CriterionKey, number> = {
  power: 8,
  fibre: 8,
  cooling: 7,
  land: 6,
  demand: 9,
  feasibility: 7,
  policy: 6,
  risk: 7,
};

const PRESETS: Array<{ name: string; weights: Record<CriterionKey, number> }> = [
  { name: "Balanced Enterprise (Default)", weights: DEFAULT_WEIGHTS },
  {
    name: "Low-Latency Voice / BFSI Inference",
    weights: { power: 8, fibre: 10, cooling: 6, land: 5, demand: 10, feasibility: 7, policy: 6, risk: 6 },
  },
  {
    name: "Renewable-Led Batch Training",
    weights: { power: 10, fibre: 5, cooling: 7, land: 10, demand: 4, feasibility: 8, policy: 7, risk: 8 },
  },
  {
    name: "Climate & Water Conservative",
    weights: { power: 7, fibre: 7, cooling: 10, land: 6, demand: 7, feasibility: 7, policy: 6, risk: 10 },
  },
];

export default function IndiaComputeIntelligencePage() {
  const [weights, setWeights] = useState<Record<CriterionKey, number>>(DEFAULT_WEIGHTS);
  const [states, setStates] = useState<StateProfile[]>(INITIAL_STATES);
  const [editingStateId, setEditingStateId] = useState<string>("MH");

  const ranked = useMemo(() => {
    const sumWeights = Math.max(
      1,
      Object.values(weights).reduce((acc, v) => acc + v, 0)
    );
    return states
      .map((st) => {
        const weighted =
          CRITERIA.reduce((acc, c) => acc + st.scores[c.key] * weights[c.key], 0) /
          sumWeights;
        return {
          ...st,
          weightedScore: Number(weighted.toFixed(2)),
        };
      })
      .sort((a, b) => b.weightedScore - a.weightedScore);
  }, [states, weights]);

  const updateStateScore = (stateId: string, key: CriterionKey, val: number) => {
    const clamped = Math.min(10, Math.max(1, val));
    setStates((prev) =>
      prev.map((s) =>
        s.stateId === stateId ? { ...s, scores: { ...s.scores, [key]: clamped } } : s
      )
    );
  };

  const editingState = states.find((s) => s.stateId === editingStateId) ?? states[0];

  const handleExportCsv = () => {
    downloadCsvFile(
      "tharscale-india-compute-site-matrix.csv",
      ["Rank", "State", "Corridor", "Weighted Score (/10)", ...CRITERIA.map((c) => c.shortLabel)],
      ranked.map((r, i) => [
        i + 1,
        r.stateName,
        r.corridor,
        r.weightedScore,
        ...CRITERIA.map((c) => r.scores[c.key]),
      ])
    );
  };

  const handleExportJson = () => {
    downloadJsonFile("tharscale-india-compute-site-matrix.json", {
      classification: "L1_PUBLIC_E0_SITE_EVALUATION",
      note: "All scores are editable qualitative E0 inputs. No site is hardcoded as preferred.",
      weights,
      rankedStates: ranked,
    });
  };

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 06 · Evidence-Based Regional Siting Matrix</span>
        <h1 className="page-title">India Compute Intelligence</h1>
        <p className="page-lead">
          Evaluate Indian compute corridors across power, fibre latency, ambient climate, land
          readiness, customer proximity, buildability, policy, and environmental risk. Every
          criterion weight and state score is fully editable — no state is hardcoded as first.
        </p>
      </div>

      <DemoBanner
        scopeLabel="NEUTRAL E0 SITE MATRIX (NO HARDCODED SITE BIAS)"
        detail="Initial scores are qualitative E0 placeholders illustrating trade-offs across 6 Indian regions. Adjust weights or click any state to edit individual criteria before citing in siting studies."
      />

      {/* Preset Bar */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div className="btn-row">
            <span className="mono muted" style={{ fontSize: 11.5 }}>
              WORKLOAD PRESETS:
            </span>
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="btn btn-sm"
                onClick={() => setWeights({ ...p.weights })}
              >
                {p.name}
              </button>
            ))}
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
              Export CSV
            </button>
            <button type="button" className="btn btn-sm" onClick={handleExportJson}>
              Export JSON
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setWeights(DEFAULT_WEIGHTS);
                setStates(INITIAL_STATES);
              }}
            >
              Reset Neutral Matrix
            </button>
          </div>
        </div>
      </div>

      <div className="workspace-grid">
        {/* Left: Weights + Selected State Score Editor */}
        <section className="stack-md">
          <div className="card stack-sm">
            <h2 className="card-title">1. Criterion Weights (0–10)</h2>
            {CRITERIA.map((c) => (
              <div key={c.key} className="field">
                <label htmlFor={`w-${c.key}`}>
                  {c.label} <span className="unit-hint">{weights[c.key]}/10</span>
                </label>
                <input
                  id={`w-${c.key}`}
                  type="range"
                  min={0}
                  max={10}
                  value={weights[c.key]}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [c.key]: Number(e.target.value) }))
                  }
                />
              </div>
            ))}
          </div>

          <div className="card stack-sm">
            <h2 className="card-title">2. Edit State Scores (1–10)</h2>
            <div className="field">
              <label htmlFor="edit-state-select">Select State to Edit</label>
              <select
                id="edit-state-select"
                value={editingStateId}
                onChange={(e) => setEditingStateId(e.target.value)}
              >
                {states.map((s) => (
                  <option key={s.stateId} value={s.stateId}>
                    {s.stateName} ({s.corridor})
                  </option>
                ))}
              </select>
            </div>
            <div className="field-grid">
              {CRITERIA.map((c) => (
                <div key={c.key} className="field">
                  <label htmlFor={`sc-${c.key}`}>{c.shortLabel}</label>
                  <input
                    id={`sc-${c.key}`}
                    type="number"
                    min={1}
                    max={10}
                    step={0.5}
                    value={editingState.scores[c.key]}
                    onChange={(e) =>
                      updateStateScore(editingState.stateId, c.key, Number(e.target.value) || 1)
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Live Ranked Chart + Matrix Table */}
        <section className="stack-md">
          <div className="card">
            <h2 className="card-title">Live Weighted Regional Ranking (0–10)</h2>
            <svg
              viewBox="0 0 640 280"
              role="img"
              aria-label="Ranked bar chart of Indian compute regions by weighted score"
              style={{ width: "100%", height: "auto", display: "block" }}
            >
              {ranked.map((r, idx) => {
                const y = idx * 44 + 10;
                const width = Math.max(6, (r.weightedScore / 10) * 340);
                return (
                  <g key={r.stateId} transform={`translate(0, ${y})`}>
                    <text x="0" y="18" fill="#f1f5f9" fontSize="12.5" fontWeight={idx === 0 ? 700 : 500}>
                      #{idx + 1} {r.stateName}
                    </text>
                    <rect
                      x="185"
                      y="5"
                      width="340"
                      height="20"
                      rx="4"
                      fill="#091426"
                      stroke="rgba(148,174,214,0.18)"
                    />
                    <rect
                      x="185"
                      y="5"
                      width={width}
                      height="20"
                      rx="4"
                      fill={idx === 0 ? "#d4a843" : "#14b8a6"}
                      opacity={idx === 0 ? 0.95 : 0.8}
                    />
                    <text
                      x="536"
                      y="19"
                      fill="#f1f5f9"
                      fontSize="12.5"
                      fontFamily="var(--font-mono)"
                    >
                      {r.weightedScore.toFixed(2)} / 10
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="card">
            <h2 className="card-title">Multi-Criteria Comparison Matrix</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Rank &amp; Region</th>
                    <th className="num">Score</th>
                    {CRITERIA.map((c) => (
                      <th key={c.key} className="num">
                        {c.shortLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((r, idx) => (
                    <tr key={r.stateId}>
                      <td>
                        <div style={{ fontWeight: 700 }}>
                          #{idx + 1} {r.stateName}{" "}
                          <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>
                            ({r.corridor})
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                          {r.notes}
                        </div>
                      </td>
                      <td className="num" style={{ color: "var(--gold-400)", fontWeight: 700 }}>
                        {r.weightedScore.toFixed(2)}
                      </td>
                      {CRITERIA.map((c) => (
                        <td key={c.key} className="num">
                          {r.scores[c.key].toFixed(1)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Neutral Site-Selection Methodology & Policy Eligibility Framework */}
      <section
        id="policy-eligibility"
        style={{ marginTop: 32, paddingTop: 28, borderTop: "1px solid var(--border-subtle)" }}
        aria-labelledby="sec-policy-title"
      >
        <div className="section-head-row">
          <div className="section-head-copy">
            <span className="eyebrow">India Intelligence · Neutrality &amp; Policy Verification</span>
            <h2 id="sec-policy-title" className="section-heading">
              Site-Selection Neutrality &amp; Government Policy Eligibility
            </h2>
            <p className="section-lead">
              State rankings emerge strictly from workload priorities and editable weights.
              Rajasthan is evaluated as one candidate among six regions — never assumed winner — and
              no government subsidy or incentive eligibility is claimed without primary circular
              verification.
            </p>
          </div>
        </div>

        <div className="grid-3">
          <article className="card stack-sm">
            <span className="status-chip teal">NEUTRAL METHODOLOGY</span>
            <h3 className="card-heading" style={{ fontSize: 17 }}>
              Five-Gate Site Feasibility Discipline
            </h3>
            <ul className="clean-list text-secondary">
              <li>Verified DISCOM/STU power load-flow and energisation schedule.</li>
              <li>Peak-summer thermal PUE and sustainable/recycled water source validation.</li>
              <li>Diverse multi-carrier fibre routing and enterprise latency checks.</li>
              <li>Land title, industrial zoning, and forward-looking climate hazard review.</li>
              <li>Time-bound single-window NOC and environmental clearance tracking.</li>
            </ul>
          </article>

          <article className="card stack-sm">
            <span className="status-chip gold">CENTRAL PROGRAMMES &amp; COMPLIANCE</span>
            <h3 className="card-heading" style={{ fontSize: 17 }}>
              IndiaAI Compute &amp; Data-Residency Context
            </h3>
            <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
              Indian AI organizations increasingly weigh commercial clouds against public compute
              initiatives (such as the IndiaAI Compute Portal for eligible startups/researchers) and
              onshore residency expectations aligned with India&apos;s Digital Personal Data
              Protection framework and sectoral BFSI guidelines.
            </p>
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
              Eligibility windows, production SLAs, and legal compliance requirements must always be
              confirmed directly against official MeitY/sectoral circulars and qualified counsel.
            </p>
          </article>

          <article className="card stack-sm">
            <span className="status-chip warn">EVIDENCE REQUIRED · NOT VERIFIED HERE</span>
            <h3 className="card-heading" style={{ fontSize: 17 }}>
              State Data-Centre Policy &amp; Incentive Checks
            </h3>
            <p className="text-secondary" style={{ margin: 0, fontSize: 13.5 }}>
              Multiple Indian states publish data-centre incentives (power duty waivers, capital
              subsidies, land rebates, or renewable banking terms), typically tied to investment
              thresholds, PUE/WUE efficiency, or local employment milestones.
            </p>
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
              TharScale intentionally excludes unverified state subsidy percentages from this public
              tool. Any project financial model defaults to zero subsidies until verified via
              official state policy notifications and written approvals.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}
