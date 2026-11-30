#!/usr/bin/env node
/**
 * Unit tests for public-web synthetic L1 engineering demonstration formulas.
 * Runs natively on Node.js 22+.
 */
import assert from "node:assert/strict";
import {
  evaluateGpuSizingDemo,
  evaluatePublicDecisionDemo,
  INITIAL_DECISION_DEMO,
  PUBLIC_GPU_CATALOGUE,
} from "../src/lib/publicModels.ts";

const gpu48 = PUBLIC_GPU_CATALOGUE.find((g) => g.skuId === "e0-ada-48g");
const gpu141 = PUBLIC_GPU_CATALOGUE.find((g) => g.skuId === "e1-hopper-141g");
assert.ok(gpu48 && gpu141, "Expected reference GPUs in catalogue");

// 1. Integer GPU ceiling & GPU N+1
const r1 = evaluateGpuSizingDemo(gpu48, {
  requiredPrecision: "FP8",
  peakConcurrentStreams: 50,
  streamsPerGpuAtSla: 20,
  modelVramFootprintGb: 18,
  kvCacheGbPerStream: 0.25,
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85, // 17 streams/GPU -> ceil(50/17) = 3 active + 1 = 4 GPUs
  gpusPerServer: 4,
  redundancyMode: "GPU_N_PLUS_K",
  redundancyExtraGpus: 1,
  requireMigProfile: "NONE",
  allowTensorParallel: false,
});
assert.equal(r1.feasible, true);
assert.equal(r1.allocatedActiveGpus, 3);
assert.equal(r1.redundancyGpus, 1);
assert.equal(r1.totalAllocatedGpus, 4);
assert.equal(r1.allocatedServers, 1);
console.log("PASS  Integer GPU ceiling + GPU N+k");

// 2. Node N+1 failure-domain redundancy
const rNode = evaluateGpuSizingDemo(gpu48, {
  requiredPrecision: "FP8",
  peakConcurrentStreams: 50,
  streamsPerGpuAtSla: 20,
  modelVramFootprintGb: 18,
  kvCacheGbPerStream: 0.25,
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "NODE_N_PLUS_1",
  redundancyExtraGpus: 0,
  requireMigProfile: "NONE",
  allowTensorParallel: false,
});
assert.equal(rNode.feasible, true);
assert.equal(rNode.activeServers, 1);
assert.equal(rNode.redundancyServers, 1);
assert.equal(rNode.allocatedServers, 2);
assert.equal(rNode.redundancyGpus, 4);
assert.equal(rNode.totalAllocatedGpus, 7);
console.log("PASS  Node N+1 failure-domain server allocation");

// 3. Zero-demand allocates 0 active and 0 redundancy GPUs
const rZero = evaluateGpuSizingDemo(gpu48, {
  requiredPrecision: "FP8",
  peakConcurrentStreams: 0,
  streamsPerGpuAtSla: 20,
  modelVramFootprintGb: 18,
  kvCacheGbPerStream: 0.25,
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 0.85,
  gpusPerServer: 4,
  redundancyMode: "NODE_N_PLUS_1",
  redundancyExtraGpus: 2,
  requireMigProfile: "NONE",
  allowTensorParallel: false,
});
assert.equal(rZero.feasible, true);
assert.equal(rZero.allocatedActiveGpus, 0);
assert.equal(rZero.redundancyGpus, 0);
assert.equal(rZero.totalAllocatedGpus, 0);
assert.equal(rZero.allocatedServers, 0);
console.log("PASS  Zero-demand allocates zero active & redundancy GPUs");

// 4. MIG rejected on non-MIG GPU
const rMig = evaluateGpuSizingDemo(gpu48, {
  requiredPrecision: "FP16",
  peakConcurrentStreams: 10,
  streamsPerGpuAtSla: 10,
  modelVramFootprintGb: 10,
  kvCacheGbPerStream: 0.1,
  vramSafetyHeadroomFraction: 0.1,
  targetUtilizationCap: 1.0,
  gpusPerServer: 4,
  redundancyMode: "NONE",
  redundancyExtraGpus: 0,
  requireMigProfile: "1g.18gb",
  allowTensorParallel: false,
});
assert.equal(rMig.feasible, false);
assert.equal(rMig.totalAllocatedGpus, 0);
console.log("PASS  MIG profile rejected on non-MIG GPU");

// 5. Thermal PUE derating in Decision Lab
const dRes = evaluatePublicDecisionDemo(INITIAL_DECISION_DEMO);
assert.equal(dRes.feasible, true);
assert.equal(dRes.peakConcurrentStreams, 42);
assert.equal(dRes.totalAllocatedGpus, 4);
// Base PUE 1.28 + (42 - 35) * 0.012 = 1.28 + 0.084 = 1.364
assert.equal(dRes.effectivePue, 1.364);
assert.equal(dRes.monthlyWaterLiters, 0);
console.log("PASS  Public Decision Lab thermal PUE derating & zero-water WUE");
