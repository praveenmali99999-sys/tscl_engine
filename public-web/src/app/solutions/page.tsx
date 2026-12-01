"use client";

import React, { useState } from "react";
import Link from "next/link";
import { DemoBanner } from "@/components/DemoBanner";
import {
  PrecisionFormat,
  PUBLIC_WORKLOAD_PROFILES,
  WorkloadProfile,
} from "@/lib/publicModels";

export default function SolutionsPage() {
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

  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 01 · Sovereign AI Solutions</span>
        <h1 className="page-title">Workload-Driven Infrastructure Solutions</h1>
        <p className="page-lead">
          Select an enterprise AI workload profile, customize concurrency and memory parameters,
          and pass your specification directly into Compute Explorer for deterministic GPU
          feasibility screening.
        </p>
      </div>

      <DemoBanner
        scopeLabel="WORKLOAD PROFILES"
        detail="Preset concurrency and VRAM values are synthetic E0 engineering starting points. Edit any parameter below to match your target model and SLA before screening candidate GPUs."
      />

      <div className="grid-3" style={{ marginBottom: 28 }}>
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
              <h2 className="card-heading" style={{ margin: "2px 0" }}>
                {wl.name}
              </h2>
              <p className="text-secondary" style={{ margin: 0, fontSize: 13.5, flex: 1 }}>
                {wl.summary}
              </p>
              <ul
                style={{
                  margin: "6px 0 10px",
                  paddingLeft: 18,
                  color: "var(--text-muted)",
                  fontSize: 12.5,
                }}
              >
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

      {/* Interactive Requirements Configurator */}
      <section className="card" aria-label="Editable workload requirements configurator">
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
            <h2 className="section-heading" style={{ margin: 0 }}>
              {selectedProfile.workloadId}: {selectedProfile.name}
            </h2>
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
      </section>
    </div>
  );
}
