"""Unit tests for tscl_engine.compute module."""

from decimal import Decimal
import pytest

from tscl_engine.compute import (
    demand_to_peak_concurrency,
    rank_candidate_gpus,
    size_gpu_capacity,
)
from tscl_engine.core import EvidenceGrade, GPUSpec, PrecisionFormat, WorkloadRequirement


def _sample_gpu_48g() -> GPUSpec:
    return GPUSpec(
        sku_name="Synthetic-48G-NoMIG",
        architecture="Ada-Synthetic",
        vram_gb=Decimal("48"),
        memory_bandwidth_gbps=Decimal("864"),
        tdp_watts=Decimal("350"),
        supported_precisions=[PrecisionFormat.FP16, PrecisionFormat.FP8, PrecisionFormat.INT8],
        supports_mig=False,
        evidence_grade=EvidenceGrade.E0,
    )


def _sample_gpu_141g_mig() -> GPUSpec:
    return GPUSpec(
        sku_name="Synthetic-141G-MIG",
        architecture="Hopper-Synthetic",
        vram_gb=Decimal("141"),
        memory_bandwidth_gbps=Decimal("4800"),
        tdp_watts=Decimal("700"),
        supported_precisions=[
            PrecisionFormat.FP64,
            PrecisionFormat.FP32,
            PrecisionFormat.FP16,
            PrecisionFormat.BF16,
            PrecisionFormat.FP8,
        ],
        supports_mig=True,
        mig_profiles={"1g.18gb": Decimal("18"), "3g.54gb": Decimal("54")},
        evidence_grade=EvidenceGrade.E0,
    )


def test_integer_gpu_ceiling_and_server_rounding() -> None:
    gpu = _sample_gpu_48g()
    wl = WorkloadRequirement(
        workload_id="WL-01",
        workload_name="Voice AI E0",
        required_precision=PrecisionFormat.FP8,
        peak_concurrent_streams=50,
        streams_per_gpu_at_sla=Decimal("20"),
        model_vram_footprint_gb=Decimal("18"),
        kv_cache_gb_per_stream=Decimal("0.25"),
        vram_safety_headroom_fraction=Decimal("0.10"),
        target_utilization_cap=Decimal("0.85"),  # 20 * 0.85 = 17 streams/GPU -> ceil(50/17) = 3 GPUs
        gpus_per_server=4,
        redundancy_extra_gpus=1,
    )
    res = size_gpu_capacity(gpu, wl)
    assert res.feasible is True
    assert res.allocated_active_gpus == 3
    assert res.redundancy_gpus == 1
    assert res.total_allocated_gpus == 4
    assert res.allocated_servers == 1
    assert res.total_gpu_tdp_kw == Decimal("1.400000")


def test_mig_rejected_on_non_mig_gpu() -> None:
    gpu = _sample_gpu_48g()
    wl = WorkloadRequirement(
        workload_id="WL-01",
        workload_name="Voice AI MIG Request",
        required_precision=PrecisionFormat.FP16,
        peak_concurrent_streams=10,
        streams_per_gpu_at_sla=Decimal("10"),
        model_vram_footprint_gb=Decimal("10"),
        require_mig_profile="1g.18gb",
    )
    res = size_gpu_capacity(gpu, wl)
    assert res.feasible is False
    assert any("does not support MIG" in r for r in res.infeasibility_reasons)
    assert res.total_allocated_gpus == 0


def test_vram_infeasibility_without_tensor_parallel() -> None:
    gpu = _sample_gpu_48g()
    wl = WorkloadRequirement(
        workload_id="WL-02",
        workload_name="70B LLM Single-GPU Check",
        required_precision=PrecisionFormat.FP16,
        peak_concurrent_streams=5,
        streams_per_gpu_at_sla=Decimal("5"),
        model_vram_footprint_gb=Decimal("65"),
        allow_tensor_parallel=False,
    )
    res = size_gpu_capacity(gpu, wl)
    assert res.feasible is False
    assert any("exceeds usable per-GPU VRAM" in r for r in res.infeasibility_reasons)


def test_tensor_parallel_multi_gpu_vram_allocation() -> None:
    gpu = _sample_gpu_48g()  # usable = 43.2 GB at 10% headroom
    wl = WorkloadRequirement(
        workload_id="WL-02",
        workload_name="70B LLM TP",
        required_precision=PrecisionFormat.FP8,
        peak_concurrent_streams=10,
        streams_per_gpu_at_sla=Decimal("20"),
        model_vram_footprint_gb=Decimal("70"),
        kv_cache_gb_per_stream=Decimal("1.0"),  # total = 80 GB -> 80/43.2 = 1.85185 -> ceil = 2 GPUs
        vram_safety_headroom_fraction=Decimal("0.10"),
        target_utilization_cap=Decimal("1.0"),
        gpus_per_server=4,
        allow_tensor_parallel=True,
    )
    res = size_gpu_capacity(gpu, wl)
    assert res.feasible is True
    assert res.allocated_active_gpus == 2


def test_precision_infeasibility_and_ranking() -> None:
    wl = WorkloadRequirement(
        workload_id="WL-07",
        workload_name="FP64 HPC",
        required_precision=PrecisionFormat.FP64,
        peak_concurrent_streams=4,
        streams_per_gpu_at_sla=Decimal("2"),
        model_vram_footprint_gb=Decimal("20"),
        target_utilization_cap=Decimal("1.0"),
    )
    ranked = rank_candidate_gpus([_sample_gpu_48g(), _sample_gpu_141g_mig()], wl)
    assert ranked[0].sku_name == "Synthetic-141G-MIG"
    assert ranked[0].feasible is True
    assert ranked[1].sku_name == "Synthetic-48G-NoMIG"
    assert ranked[1].feasible is False


def test_demand_to_peak_concurrency_exact_and_zero_boundary() -> None:
    avg0, peak0 = demand_to_peak_concurrency(
        monthly_audio_minutes=0,
        operating_hours_per_month=730,
        peak_to_average_ratio=Decimal("3.0"),
    )
    assert avg0 == Decimal("0")
    assert peak0 == 0

    # 438,000 min / (730 * 60 = 43,800 min) = 10 avg streams; peak factor 3.2 -> 32 peak streams
    avg, peak = demand_to_peak_concurrency(
        monthly_audio_minutes=438_000,
        operating_hours_per_month=730,
        peak_to_average_ratio=Decimal("3.2"),
    )
    assert avg == Decimal("10.000000")
    assert peak == 32

    with pytest.raises(ValueError):
        demand_to_peak_concurrency(
            monthly_audio_minutes=-1,
            operating_hours_per_month=730,
            peak_to_average_ratio=Decimal("2.0"),
        )
