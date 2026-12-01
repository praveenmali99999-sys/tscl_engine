"use client";

import React, { useState } from "react";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import { SectionHeader } from "@/components/SectionHeader";
import { StatusBadge } from "@/components/StatusBadge";
import {
  PrecisionFormat,
  PUBLIC_WORKLOAD_PROFILES,
  WorkloadProfile,
} from "@/lib/publicModels";
import {
  CUSTOMER_SEGMENTS,
  CustomerSegmentId,
  SOLUTION_CATEGORIES,
} from "@/lib/solutionsCatalog";

export default function SolutionsPage() {
  const [selectedSegment, setSelectedSegment] = useState<CustomerSegmentId>("ALL");

  // Retained existing interactive workload configurator state
  const [selectedId, setSelectedId] = useState<string>(PUBLIC_WORKLOAD_PROFILES[0].workloadId);
  const selectedProfile: WorkloadProfile =
    PUBLIC_WORKLOAD_PROFILES.find((w) => w.workloadId === selectedId) ??
    PUBLIC_WORKLOAD_PROFILES[0];

  const [peakStreams, setPeakStreams] = useState<number>(selectedProfile.defaultPeakStreams);
  const [streamsPerGpu, setStreamsPerGpu] = useState<number>(
    selectedProfile.defaultStreamsPerGpuAtSla
  );
  const [modelVramGb, setModelVramGb] = useState<number>(selectedProfile.defaultModelVramGb);
  const [kvCacheGb, setKvCacheGb] = useState<number>(selectedProfile.defaultKvCacheGbPerStream);
  const [precision, setPrecision] = useState<PrecisionFormat>(selectedProfile.requiredPrecision);
  const [allowTp, setAllowTp] = useState<boolean>(selectedProfile.allowTensorParallel);

  const selectWorkload = (wl: WorkloadProfile) => {
    setSelectedId(wl.workloadId);
    setPeakStreams(wl.defaultPeakStreams);
    setStreamsPerGpu(wl.defaultStreamsPerGpuAtSla);
    setModelVramGb(wl.defaultModelVramGb);
    setKvCacheGb(wl.defaultKvCacheGbPerStream);
    setPrecision(wl.requiredPrecision);
    setAllowTp(wl.allowTensorParallel);
  };

  const explorerHref = `/compute-explorer/?workload=${encodeURIComponent(
    selectedProfile.workloadId
  )}&precision=${encodeURIComponent(precision)}&streams=${peakStreams}&sla=${streamsPerGpu}&vram=${modelVramGb}&kv=${kvCacheGb}&tp=${
    allowTp ? "1" : "0"
  }`;

  const activeSegmentObj = CUSTOMER_SEGMENTS.find((s) => s.id === selectedSegment) ?? null;
  const filteredSolutions =
    selectedSegment === "ALL"
      ? SOLUTION_CATEGORIES
      : SOLUTION_CATEGORIES.filter((s) => s.relevantSegments.includes(selectedSegment));

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Solutions · Customer Problems &amp; Service Offerings</span>
        <h1 className="page-title">AI Compute, Engineering &amp; Infrastructure Solutions</h1>
        <p className="page-lead">
          Explore what organizations can obtain from TharScale across compute economics, GPU
          engineering, Voice AI optimization, procurement advisory, and Indian facility
          feasibility. Every offering clearly states its current maturity status.
        </p>
      </div>

      {/* 1. CUSTOMER SEGMENT FILTER */}
      <section style={{ marginBottom: 32 }} aria-labelledby="customer-segments">
        <SectionHeader
          id="customer-segments"
          eyebrow="Filter by Organization Type"
          title="Who TharScale Serves"
          lead="Select your organization profile to highlight relevant workload economics and infrastructure solutions."
        />

        <div className="tab-strip" role="tablist" aria-label="Customer segments">
          <button
            type="button"
            role="tab"
            aria-selected={selectedSegment === "ALL"}
            className={`tab-btn${selectedSegment === "ALL" ? " active" : ""}`}
            onClick={() => setSelectedSegment("ALL")}
          >
            All Solutions ({SOLUTION_CATEGORIES.length})
          </button>
          {CUSTOMER_SEGMENTS.map((seg) => (
            <button
              key={seg.id}
              type="button"
              role="tab"
              aria-selected={selectedSegment === seg.id}
              className={`tab-btn${selectedSegment === seg.id ? " active" : ""}`}
              onClick={() => setSelectedSegment(seg.id)}
            >
              {seg.shortLabel}
            </button>
          ))}
        </div>

        {activeSegmentObj ? (
          <div className="card" style={{ marginBottom: 22, borderColor: "var(--gold-border)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <h3 className="card-heading" style={{ margin: 0 }}>
                {activeSegmentObj.label}
              </h3>
              <span className="status-chip teal">
                {filteredSolutions.length} Matching Solution{filteredSolutions.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="grid-3">
              <div className="solution-meta-box">
                <div className="solution-meta-label">Typical Workloads</div>
                <p className="solution-meta-text">{activeSegmentObj.typicalWorkloads}</p>
              </div>
              <div className="solution-meta-box">
                <div className="solution-meta-label">Primary Compute Pain</div>
                <p className="solution-meta-text">{activeSegmentObj.primaryPain}</p>
              </div>
              <div className="solution-meta-box">
                <div className="solution-meta-label">Core Decision Supported</div>
                <p className="solution-meta-text">{activeSegmentObj.keyDecision}</p>
              </div>
            </div>
          </div>
        ) : null}

        {/* 2. SIX SOLUTION CATEGORIES */}
        <div className="grid-2">
          {filteredSolutions.map((sol) => (
            <article key={sol.id} className="card stack-sm">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span className="mono" style={{ fontSize: 12, color: "var(--gold-400)", fontWeight: 700 }}>
                  {sol.code}
                </span>
                <StatusBadge status={sol.status} />
              </div>

              <h3 className="card-heading" style={{ margin: "2px 0" }}>
                {sol.title}
              </h3>

              <div className="solution-meta-grid">
                <div className="solution-meta-box">
                  <div className="solution-meta-label">Customer Problem</div>
                  <p className="solution-meta-text">{sol.problem}</p>
                </div>
                <div className="solution-meta-box">
                  <div className="solution-meta-label">Our Approach</div>
                  <p className="solution-meta-text">{sol.approach}</p>
                </div>
                <div className="solution-meta-box">
                  <div className="solution-meta-label">Deliverable</div>
                  <p className="solution-meta-text">{sol.deliverable}</p>
                </div>
                <div className="solution-meta-box">
                  <div className="solution-meta-label">Business Value</div>
                  <p className="solution-meta-text">{sol.businessValue}</p>
                </div>
              </div>

              <div className="btn-row" style={{ marginTop: 8 }}>
                <Link href={sol.nextActionHref} className="btn btn-sm btn-teal">
                  {sol.nextActionLabel}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 3. RETAINED INTERACTIVE WORKLOAD CONFIGURATOR (SUPPORTING TOOL) */}
      <section id="workload-configurator" style={{ paddingTop: 28, borderTop: "1px solid var(--border-subtle)" }}>
        <SectionHeader
          eyebrow="Supporting Engineering Tool · E0 Interactive Demo"
          title="Interactive Workload Requirements Configurator"
          lead="Select an enterprise workload preset, adjust concurrency and VRAM parameters, and send your specification directly into Compute Explorer for deterministic GPU screening."
        />

        <DemoBanner
          scopeLabel="WORKLOAD PROFILES"
          detail="Preset concurrency and VRAM values are synthetic E0 engineering starting points. Edit any parameter below to match your target model and SLA before screening candidate GPUs."
        />

        <div className="grid-3" style={{ marginBottom: 24 }}>
          {PUBLIC_WORKLOAD_PROFILES.map((wl) => {
            const isSelected = wl.workloadId === selectedProfile.workloadId;
            return (
              <article
                key={wl.workloadId}
                className="card card-interactive stack-sm"
                style={{
                  borderColor: isSelected ? "var(--gold-500)" : undefined,
                  boxShadow: isSelected ? "0 0 0 1px rgba(212,168,67,0.35)" : undefined,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <span className="mono" style={{ color: "var(--gold-400)", fontSize: 12 }}>
                    {wl.workloadId} · {wl.requiredPrecision}
                  </span>
                  <span className="status-chip teal">{wl.readinessLabel}</span>
                </div>
                <h3 className="card-heading" style={{ margin: "2px 0", fontSize: 17 }}>
                  {wl.name}
                </h3>
                <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                  {wl.summary}
                </p>
                <ul className="clean-list muted" style={{ fontSize: 12.5, gap: 4 }}>
                  {wl.sovereignUseCases.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={`btn btn-sm ${isSelected ? "btn-gold" : "btn-teal"}`}
                  onClick={() => selectWorkload(wl)}
                >
                  {isSelected ? "Selected in Configurator" : "Configure Requirements"}
                </button>
              </article>
            );
          })}
        </div>

        <div className="card" aria-label="Editable workload requirements configurator">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              marginBottom: 18,
            }}
          >
            <div>
              <span className="eyebrow">Editable Workload Specification</span>
              <h3 className="section-heading" style={{ margin: 0 }}>
                {selectedProfile.workloadId}: {selectedProfile.name}
              </h3>
            </div>
            <span className="status-chip gold">E0 Editable Input</span>
          </div>

          <div className="field-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
            <div className="field">
              <label htmlFor="sol-precision">Required Precision Format</label>
              <select
                id="sol-precision"
                value={precision}
                onChange={(e) => setPrecision(e.target.value as PrecisionFormat)}
              >
                <option value="FP8">FP8</option>
                <option value="BF16">BF16</option>
                <option value="FP16">FP16</option>
                <option value="INT8">INT8</option>
                <option value="FP32">FP32</option>
                <option value="FP64">FP64</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="sol-streams">
                Peak Concurrent Streams <span className="unit-hint">count</span>
              </label>
              <input
                id="sol-streams"
                type="number"
                min={0}
                max={10000}
                value={peakStreams}
                onChange={(e) => setPeakStreams(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>
            <div className="field">
              <label htmlFor="sol-sla">
                Target Streams / GPU @ SLA <span className="unit-hint">streams/GPU</span>
              </label>
              <input
                id="sol-sla"
                type="number"
                min={0.5}
                step={0.5}
                value={streamsPerGpu}
                onChange={(e) => setStreamsPerGpu(Math.max(0.5, Number(e.target.value) || 0.5))}
              />
            </div>
            <div className="field">
              <label htmlFor="sol-vram">
                Static Model VRAM Footprint <span className="unit-hint">GB</span>
              </label>
              <input
                id="sol-vram"
                type="number"
                min={1}
                step={1}
                value={modelVramGb}
                onChange={(e) => setModelVramGb(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <div className="field">
              <label htmlFor="sol-kv">
                KV Cache / Buffer per Stream <span className="unit-hint">GB/stream</span>
              </label>
              <input
                id="sol-kv"
                type="number"
                min={0}
                step={0.05}
                value={kvCacheGb}
                onChange={(e) => setKvCacheGb(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>
            <div className="field" style={{ justifyContent: "flex-end" }}>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={allowTp}
                  onChange={(e) => setAllowTp(e.target.checked)}
                />
                Allow Multi-GPU Tensor Parallelism
              </label>
            </div>
          </div>

          <div className="btn-row" style={{ marginTop: 22 }}>
            <Link href={explorerHref} className="btn btn-gold">
              Screen GPUs in Compute Explorer →
            </Link>
            <Link href="/audit/" className="btn btn-teal" data-testid="solutions-cta-audit">
              AI Compute Economics Audit →
            </Link>
            <Link href="/audit/sample-report/" className="btn">
              View E0 Sample Audit Report
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => selectWorkload(selectedProfile)}
            >
              Reset to Profile Defaults
            </button>
            <Link href="/contact/" className="btn">
              Request Custom Architecture Review
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
