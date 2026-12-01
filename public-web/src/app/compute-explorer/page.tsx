"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DemoBanner } from "@/components/DemoBanner";
import { EngineeringWorkflowRail } from "@/components/EngineeringWorkflowRail";
import { downloadCsvFile, downloadJsonFile } from "@/lib/exportUtils";
import {
  ComputeSizingInput,
  evaluateGpuSizingDemo,
  PrecisionFormat,
  PUBLIC_GPU_CATALOGUE,
  RedundancyMode,
} from "@/lib/publicModels";

const DEFAULT_SIZING: ComputeSizingInput = {
  requiredPrecision: "FP8",
  peakConcurrentStreams: 42,
  streamsPerGpuAtSla: 20,
  modelVramFootprintGb: 18,
  kvCacheGbPerStream: 0.25,
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "GPU_N_PLUS_K",
  redundancyExtraGpus: 1,
  requireMigProfile: "NONE",
  allowTensorParallel: false,
};

function ComputeExplorerWorkspace() {
  const searchParams = useSearchParams();
  const [workloadLabel, setWorkloadLabel] = useState<string>("WL-01");
  const [input, setInput] = useState<ComputeSizingInput>(DEFAULT_SIZING);
  const [migFilter, setMigFilter] = useState<"ALL" | "MIG_ONLY" | "NON_MIG">("ALL");

  useEffect(() => {
    const wl = searchParams.get("workload");
    const prec = searchParams.get("precision") as PrecisionFormat | null;
    const streams = searchParams.get("streams");
    const sla = searchParams.get("sla");
    const vram = searchParams.get("vram");
    const kv = searchParams.get("kv");
    const tp = searchParams.get("tp");

    if (wl || prec || streams || sla || vram || kv || tp) {
      if (wl) setWorkloadLabel(wl);
      setInput((prev) => ({
        ...prev,
        requiredPrecision:
          prec && ["FP64", "FP32", "FP16", "BF16", "FP8", "INT8"].includes(prec)
            ? prec
            : prev.requiredPrecision,
        peakConcurrentStreams:
          streams !== null && !Number.isNaN(Number(streams))
            ? Math.max(0, Number(streams))
            : prev.peakConcurrentStreams,
        streamsPerGpuAtSla:
          sla !== null && Number(sla) > 0 ? Number(sla) : prev.streamsPerGpuAtSla,
        modelVramFootprintGb:
          vram !== null && Number(vram) > 0 ? Number(vram) : prev.modelVramFootprintGb,
        kvCacheGbPerStream:
          kv !== null && Number(kv) >= 0 ? Number(kv) : prev.kvCacheGbPerStream,
        allowTensorParallel: tp === "1" ? true : tp === "0" ? false : prev.allowTensorParallel,
      }));
    }
  }, [searchParams]);

  const filteredCatalogue = useMemo(() => {
    return PUBLIC_GPU_CATALOGUE.filter((g) => {
      if (migFilter === "MIG_ONLY") return g.supportsMig;
      if (migFilter === "NON_MIG") return !g.supportsMig;
      return true;
    });
  }, [migFilter]);

  const rankedResults = useMemo(() => {
    const results = filteredCatalogue.map((gpu) => ({
      gpu,
      sizing: evaluateGpuSizingDemo(gpu, input),
    }));
    return results.sort((a, b) => {
      if (a.sizing.feasible !== b.sizing.feasible) return a.sizing.feasible ? -1 : 1;
      if (a.sizing.totalAllocatedGpus !== b.sizing.totalAllocatedGpus) {
        return a.sizing.totalAllocatedGpus - b.sizing.totalAllocatedGpus;
      }
      return a.sizing.totalGpuTdpKw - b.sizing.totalGpuTdpKw;
    });
  }, [filteredCatalogue, input]);

  const bestFeasible = rankedResults.find((r) => r.sizing.feasible);

  const updateField = <K extends keyof ComputeSizingInput>(
    key: K,
    value: ComputeSizingInput[K]
  ) => {
    setInput((prev) => ({ ...prev, [key]: value }));
  };

  const handleExportJson = () => {
    downloadJsonFile(`tharscale-compute-explorer-${workloadLabel.toLowerCase()}.json`, {
      classification: "L1_PUBLIC_UNVERIFIED_DEMONSTRATION",
      workloadLabel,
      inputs: input,
      rankedResults: rankedResults.map((r) => r.sizing),
    });
  };

  const handleExportCsv = () => {
    downloadCsvFile(
      `tharscale-compute-explorer-${workloadLabel.toLowerCase()}.csv`,
      [
        "GPU SKU",
        "Evidence",
        "Feasible",
        "Usable VRAM (GB)",
        "Eff Streams/GPU",
        "Active GPUs",
        "Redundancy GPUs",
        "Total GPUs",
        "Servers",
        "Total GPU TDP (kW)",
        "Infeasibility Reason",
      ],
      rankedResults.map(({ sizing }) => [
        sizing.skuName,
        sizing.evidenceGrade,
        sizing.feasible ? "FEASIBLE" : "INFEASIBLE",
        sizing.usableVramPerGpuGb,
        sizing.effectiveStreamsPerGpu,
        sizing.allocatedActiveGpus,
        sizing.redundancyGpus,
        sizing.totalAllocatedGpus,
        sizing.allocatedServers,
        sizing.totalGpuTdpKw,
        sizing.infeasibilityReasons.join(" | "),
      ])
    );
  };

  return (
    <>
      <div className="workspace-grid">
        {/* Left Inputs */}
        <section className="card stack-md" aria-label="Workload requirements inputs">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              Workload Inputs ({workloadLabel})
            </h2>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setWorkloadLabel("WL-01");
                setInput(DEFAULT_SIZING);
              }}
            >
              Reset Defaults
            </button>
          </div>

          <div className="field-grid">
            <div className="field">
              <label htmlFor="ce-precision">Precision</label>
              <select
                id="ce-precision"
                value={input.requiredPrecision}
                onChange={(e) =>
                  updateField("requiredPrecision", e.target.value as PrecisionFormat)
                }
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
              <label htmlFor="ce-streams">
                Peak Streams <span className="unit-hint">count</span>
              </label>
              <input
                id="ce-streams"
                type="number"
                min={0}
                value={input.peakConcurrentStreams}
                onChange={(e) =>
                  updateField("peakConcurrentStreams", Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ce-sla">
                Streams / GPU @ SLA <span className="unit-hint">str/GPU</span>
              </label>
              <input
                id="ce-sla"
                type="number"
                min={0.5}
                step={0.5}
                value={input.streamsPerGpuAtSla}
                onChange={(e) =>
                  updateField("streamsPerGpuAtSla", Math.max(0.5, Number(e.target.value) || 0.5))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ce-vram">
                Model VRAM <span className="unit-hint">GB</span>
              </label>
              <input
                id="ce-vram"
                type="number"
                min={1}
                step={1}
                value={input.modelVramFootprintGb}
                onChange={(e) =>
                  updateField("modelVramFootprintGb", Math.max(1, Number(e.target.value) || 1))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ce-kv">
                KV Cache / Stream <span className="unit-hint">GB</span>
              </label>
              <input
                id="ce-kv"
                type="number"
                min={0}
                step={0.05}
                value={input.kvCacheGbPerStream}
                onChange={(e) =>
                  updateField("kvCacheGbPerStream", Math.max(0, Number(e.target.value) || 0))
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ce-headroom">
                VRAM Headroom <span className="unit-hint">0–0.50</span>
              </label>
              <input
                id="ce-headroom"
                type="number"
                min={0}
                max={0.5}
                step={0.05}
                value={input.vramSafetyHeadroomFraction}
                onChange={(e) =>
                  updateField(
                    "vramSafetyHeadroomFraction",
                    Math.min(0.5, Math.max(0, Number(e.target.value) || 0))
                  )
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ce-util">
                Utilization Cap <span className="unit-hint">0.1–1.0</span>
              </label>
              <input
                id="ce-util"
                type="number"
                min={0.1}
                max={1.0}
                step={0.05}
                value={input.targetUtilizationCap}
                onChange={(e) =>
                  updateField(
                    "targetUtilizationCap",
                    Math.min(1, Math.max(0.1, Number(e.target.value) || 0.1))
                  )
                }
              />
            </div>

            <div className="field">
              <label htmlFor="ce-gps">
                GPUs / Server <span className="unit-hint">1–16</span>
              </label>
              <input
                id="ce-gps"
                type="number"
                min={1}
                max={16}
                value={input.gpusPerServer}
                onChange={(e) =>
                  updateField(
                    "gpusPerServer",
                    Math.min(16, Math.max(1, Math.floor(Number(e.target.value) || 1)))
                  )
                }
              />
            </div>

            <div className="field full">
              <label htmlFor="ce-red-mode">Failure-Domain Redundancy Mode</label>
              <select
                id="ce-red-mode"
                value={input.redundancyMode}
                onChange={(e) =>
                  updateField("redundancyMode", e.target.value as RedundancyMode)
                }
              >
                <option value="NONE">None (N active only)</option>
                <option value="GPU_N_PLUS_K">GPU-Level N+k (Extra spare GPUs)</option>
                <option value="NODE_N_PLUS_1">
                  Node-Level N+1 (Full spare server chassis failure domain)
                </option>
              </select>
            </div>

            {input.redundancyMode === "GPU_N_PLUS_K" && (
              <div className="field">
                <label htmlFor="ce-red-k">
                  Spare GPUs (k) <span className="unit-hint">integer</span>
                </label>
                <input
                  id="ce-red-k"
                  type="number"
                  min={0}
                  max={16}
                  value={input.redundancyExtraGpus}
                  onChange={(e) =>
                    updateField(
                      "redundancyExtraGpus",
                      Math.max(0, Math.floor(Number(e.target.value) || 0))
                    )
                  }
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="ce-mig">Required MIG Profile</label>
              <select
                id="ce-mig"
                value={input.requireMigProfile}
                onChange={(e) => updateField("requireMigProfile", e.target.value)}
              >
                <option value="NONE">None (Full GPU)</option>
                <option value="1g.10gb">1g.10gb (10 GB slice)</option>
                <option value="1g.18gb">1g.18gb (18 GB slice)</option>
                <option value="2g.20gb">2g.20gb (20 GB slice)</option>
                <option value="1g.24gb">1g.24gb (24 GB slice)</option>
                <option value="3g.40gb">3g.40gb (40 GB slice)</option>
                <option value="3g.71gb">3g.71gb (71 GB slice)</option>
              </select>
            </div>

            <div className="field full">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={input.allowTensorParallel}
                  onChange={(e) => updateField("allowTensorParallel", e.target.checked)}
                />
                Allow Tensor Parallelism (split static model weights across multiple GPUs)
              </label>
            </div>
          </div>
        </section>

        {/* Right Screening Results */}
        <section className="stack-md" aria-label="GPU screening and ranking results">
          {/* Top KPI Summary */}
          <div className="kpi-grid" style={{ marginBottom: 0 }}>
            <div className="kpi-tile">
              <div className="kpi-label">Feasible GPU Classes</div>
              <div className="kpi-value teal">
                {rankedResults.filter((r) => r.sizing.feasible).length} / {rankedResults.length}
              </div>
              <div className="kpi-sub">Screened against physical &amp; precision limits</div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Top-Ranked Candidate</div>
              <div className="kpi-value gold" style={{ fontSize: 15 }}>
                {bestFeasible ? bestFeasible.sizing.skuName : "None Feasible"}
              </div>
              <div className="kpi-sub">
                {bestFeasible
                  ? `${bestFeasible.sizing.totalAllocatedGpus} GPUs · ${bestFeasible.sizing.allocatedServers} server(s)`
                  : "Adjust VRAM, MIG, or precision inputs"}
              </div>
            </div>
            <div className="kpi-tile">
              <div className="kpi-label">Peak GPU TDP Load</div>
              <div className="kpi-value">
                {bestFeasible ? `${bestFeasible.sizing.totalGpuTdpKw.toFixed(2)} kW` : "0.00 kW"}
              </div>
              <div className="kpi-sub">Accelerator nameplate TDP before PUE</div>
            </div>
          </div>

          {/* Filter & Actions */}
          <div className="card stack-md">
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
                <button
                  type="button"
                  className={`btn btn-sm ${migFilter === "ALL" ? "btn-gold" : ""}`}
                  onClick={() => setMigFilter("ALL")}
                >
                  All SKUs ({PUBLIC_GPU_CATALOGUE.length})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${migFilter === "MIG_ONLY" ? "btn-gold" : ""}`}
                  onClick={() => setMigFilter("MIG_ONLY")}
                >
                  MIG-Capable Only
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${migFilter === "NON_MIG" ? "btn-gold" : ""}`}
                  onClick={() => setMigFilter("NON_MIG")}
                >
                  Non-MIG Only
                </button>
              </div>
              <div className="btn-row">
                <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                  Export CSV
                </button>
                <button type="button" className="btn btn-sm" onClick={handleExportJson}>
                  Export JSON
                </button>
                {bestFeasible && (
                  <Link
                    href={`/decision-lab/?sku=${encodeURIComponent(bestFeasible.gpu.skuId)}`}
                    className="btn btn-sm btn-teal"
                  >
                    Model Power in Decision Lab →
                  </Link>
                )}
              </div>
            </div>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Candidate GPU SKU</th>
                    <th>Status</th>
                    <th className="num">Usable VRAM</th>
                    <th className="num">Active GPUs</th>
                    <th className="num">Redundancy</th>
                    <th className="num">Total GPUs</th>
                    <th className="num">Servers</th>
                    <th className="num">GPU TDP</th>
                  </tr>
                </thead>
                <tbody>
                  {rankedResults.map(({ gpu, sizing }) => (
                    <tr key={gpu.skuId}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{gpu.skuName}</div>
                        <div className="muted" style={{ fontSize: 11.5 }}>
                          {gpu.vramGb} GB · {gpu.memoryBandwidthGbps} GB/s ·{" "}
                          {gpu.supportsMig ? "MIG Supported" : "No MIG"} ·{" "}
                          <span className="mono">{gpu.evidenceGrade}</span>
                        </div>
                        {sizing.infeasibilityReasons.map((reason) => (
                          <div
                            key={reason}
                            style={{ color: "#fca5a5", fontSize: 12, marginTop: 4 }}
                          >
                            ✗ {reason}
                          </div>
                        ))}
                        {sizing.warnings.map((w) => (
                          <div
                            key={w}
                            style={{ color: "#fde68a", fontSize: 12, marginTop: 4 }}
                          >
                            ⚠ {w}
                          </div>
                        ))}
                      </td>
                      <td>
                        <span className={`status-chip ${sizing.feasible ? "pass" : "fail"}`}>
                          {sizing.feasible ? "FEASIBLE" : "INFEASIBLE"}
                        </span>
                      </td>
                      <td className="num">{sizing.usableVramPerGpuGb.toFixed(1)} GB</td>
                      <td className="num">{sizing.allocatedActiveGpus}</td>
                      <td className="num">{sizing.redundancyGpus}</td>
                      <td className="num" style={{ fontWeight: 700, color: "var(--gold-400)" }}>
                        {sizing.totalAllocatedGpus}
                      </td>
                      <td className="num">
                        {sizing.allocatedServers}
                        {sizing.redundancyServers > 0
                          ? ` (${sizing.activeServers}+${sizing.redundancyServers})`
                          : ""}
                      </td>
                      <td className="num">{sizing.totalGpuTdpKw.toFixed(2)} kW</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Hardware Specification Reference Table */}
          <div className="card">
            <h2 className="card-title">Reference GPU Catalogue Provenance</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SKU Reference</th>
                    <th>Precisions</th>
                    <th>MIG Profiles</th>
                    <th>Evidence Source</th>
                  </tr>
                </thead>
                <tbody>
                  {PUBLIC_GPU_CATALOGUE.map((gpu) => (
                    <tr key={gpu.skuId}>
                      <td style={{ fontWeight: 600 }}>{gpu.skuName}</td>
                      <td className="mono" style={{ fontSize: 11.5 }}>
                        {gpu.supportedPrecisions.join(", ")}
                      </td>
                      <td className="mono" style={{ fontSize: 11.5 }}>
                        {gpu.supportsMig
                          ? Object.keys(gpu.migProfiles).join(", ")
                          : "Unsupported"}
                      </td>
                      <td className="muted" style={{ fontSize: 12 }}>
                        <span className="status-chip gold" style={{ marginRight: 6 }}>
                          {gpu.evidenceGrade}
                        </span>
                        {gpu.sourceLabel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}

export default function ComputeExplorerPage() {
  return (
    <div className="container page-section">
      <div className="page-header">
        <span className="eyebrow">Module 02 · Hardware Screening &amp; Integer Sizing</span>
        <h1 className="page-title">Compute Explorer</h1>
        <p className="page-lead">
          Screen candidate GPU classes against precision support, hardware MIG capability,
          VRAM safety headroom, and integer GPU/server allocation under GPU-level N+k or
          Node-level N+1 failure-domain redundancy.
        </p>
      </div>

      <EngineeringWorkflowRail currentStep={2} />
      <DemoBanner scopeLabel="COMPUTE EXPLORER" />

      <Suspense fallback={<div className="card">Loading Compute Explorer…</div>}>
        <ComputeExplorerWorkspace />
      </Suspense>
    </div>
  );
}
