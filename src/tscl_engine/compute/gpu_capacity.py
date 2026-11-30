"""GPU feasibility screening, integer GPU/server allocation, and demand-to-concurrency sizing."""

from __future__ import annotations

from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR

from tscl_engine.core import (
    ComputeSizingResult,
    DisclosureTier,
    GPUSpec,
    MINUTES_PER_HOUR,
    RedundancyMode,
    WATTS_PER_KW,
    WorkloadRequirement,
    build_audit_record,
    evaluate_governance_gates,
    quantize_ratio,
    to_decimal,
)


def _ceil_div(numerator: int, denominator: int) -> int:
    """Exact integer ceiling division without binary float conversion."""
    if numerator <= 0:
        return 0
    return (numerator + denominator - 1) // denominator


def demand_to_peak_concurrency(
    *,
    monthly_audio_minutes: Decimal | int | str,
    operating_hours_per_month: Decimal | int | str,
    peak_to_average_ratio: Decimal | int | str,
) -> tuple[Decimal, int]:
    """Convert monthly audio minute demand to average and integer peak concurrent streams.

    Formula:
        average_concurrent_streams = monthly_audio_minutes / (operating_hours_per_month * 60)
        peak_concurrent_streams    = ceil(average_concurrent_streams * peak_to_average_ratio)
    """
    minutes = to_decimal(monthly_audio_minutes)
    hours = to_decimal(operating_hours_per_month)
    peak_factor = to_decimal(peak_to_average_ratio)

    if minutes < 0:
        raise ValueError("monthly_audio_minutes must be >= 0.")
    if hours <= 0 or hours > Decimal("744"):
        raise ValueError("operating_hours_per_month must be in (0, 744].")
    if peak_factor < Decimal("1"):
        raise ValueError("peak_to_average_ratio must be >= 1.0.")

    if minutes == 0:
        return Decimal("0"), 0

    avg_streams = minutes / (hours * MINUTES_PER_HOUR)
    peak_streams_raw = avg_streams * peak_factor
    peak_streams_int = int(peak_streams_raw.to_integral_value(rounding=ROUND_CEILING))
    return quantize_ratio(avg_streams), peak_streams_int


def size_gpu_capacity(
    gpu: GPUSpec,
    workload: WorkloadRequirement,
    *,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> ComputeSizingResult:
    """Evaluate workload feasibility on a candidate GPU and compute integer GPU/server counts.

    Enforces:
    1. Precision support check.
    2. Hardware MIG validation (rejects MIG profiles on non-MIG GPUs).
    3. VRAM capacity screening (static weights + per-stream KV cache + safety headroom).
    4. Exact integer ceiling allocation for physical GPUs, server chassis, and failure-domain redundancy.
    """
    infeasibility_reasons: list[str] = []
    warnings: list[str] = []

    # 1. Precision feasibility
    if workload.required_precision not in gpu.supported_precisions:
        infeasibility_reasons.append(
            f"GPU {gpu.sku_name!r} does not support required precision {workload.required_precision.value}."
        )

    # 2. MIG feasibility
    effective_vram_gb = gpu.vram_gb
    if workload.require_mig_profile is not None:
        if not gpu.supports_mig:
            infeasibility_reasons.append(
                f"GPU {gpu.sku_name!r} does not support MIG (requested profile: {workload.require_mig_profile!r})."
            )
        elif workload.require_mig_profile not in gpu.mig_profiles:
            infeasibility_reasons.append(
                f"GPU {gpu.sku_name!r} does not support MIG profile {workload.require_mig_profile!r}."
            )
        else:
            effective_vram_gb = gpu.mig_profiles[workload.require_mig_profile]

    usable_vram_per_gpu = effective_vram_gb * (Decimal("1") - workload.vram_safety_headroom_fraction)

    # 3. VRAM feasibility
    if not workload.allow_tensor_parallel:
        if workload.model_vram_footprint_gb > usable_vram_per_gpu:
            infeasibility_reasons.append(
                f"Model static VRAM ({workload.model_vram_footprint_gb} GB) exceeds usable per-GPU VRAM "
                f"({usable_vram_per_gpu} GB) and allow_tensor_parallel=False."
            )
        elif (
            workload.peak_concurrent_streams > 0
            and (workload.model_vram_footprint_gb + workload.kv_cache_gb_per_stream) > usable_vram_per_gpu
        ):
            infeasibility_reasons.append(
                f"Model VRAM + 1 stream KV cache ({workload.model_vram_footprint_gb + workload.kv_cache_gb_per_stream} GB) "
                f"exceeds usable per-GPU VRAM ({usable_vram_per_gpu} GB)."
            )

    feasible = len(infeasibility_reasons) == 0

    # 4. Capacity sizing
    effective_streams_by_sla = workload.streams_per_gpu_at_sla * workload.target_utilization_cap
    effective_streams_per_gpu = effective_streams_by_sla

    if feasible and not workload.allow_tensor_parallel and workload.kv_cache_gb_per_stream > 0:
        vram_for_streams = usable_vram_per_gpu - workload.model_vram_footprint_gb
        max_streams_by_vram = (vram_for_streams / workload.kv_cache_gb_per_stream).to_integral_value(
            rounding=ROUND_FLOOR
        )
        if max_streams_by_vram < effective_streams_per_gpu:
            effective_streams_per_gpu = max_streams_by_vram
            warnings.append(
                f"Per-GPU concurrency capped by VRAM to {max_streams_by_vram} streams "
                f"(below SLA cap {effective_streams_by_sla})."
            )

    if not feasible:
        raw_by_concurrency = Decimal("0")
        raw_by_vram = Decimal("0")
        raw_required = Decimal("0")
        allocated_active = 0
        redundancy_gpus = 0
        total_allocated = 0
        active_servers = 0
        redundancy_servers = 0
        allocated_servers = 0
        achieved_util = Decimal("0")
        total_vram_required = Decimal("0")
        total_tdp_kw = Decimal("0")
    elif workload.peak_concurrent_streams == 0:
        raw_by_concurrency = Decimal("0")
        raw_by_vram = Decimal("0")
        raw_required = Decimal("0")
        allocated_active = 0
        redundancy_gpus = 0
        total_allocated = 0
        active_servers = 0
        redundancy_servers = 0
        allocated_servers = 0
        achieved_util = Decimal("0")
        total_vram_required = Decimal("0")
        total_tdp_kw = Decimal("0")
        warnings.append(
            "Zero demand (peak_concurrent_streams=0): allocated 0 active GPUs, 0 redundancy GPUs, "
            "0 servers, and 0.000000 kW GPU TDP."
        )
    else:
        streams_dec = Decimal(workload.peak_concurrent_streams)
        if effective_streams_per_gpu <= 0:
            raise ValueError("effective_streams_per_gpu must be positive for feasible positive demand.")

        raw_by_concurrency = streams_dec / effective_streams_per_gpu

        if workload.allow_tensor_parallel:
            total_vram_required = (
                workload.model_vram_footprint_gb + streams_dec * workload.kv_cache_gb_per_stream
            )
            raw_by_vram = total_vram_required / usable_vram_per_gpu
            raw_required = max(raw_by_concurrency, raw_by_vram)
            allocated_active = int(raw_required.to_integral_value(rounding=ROUND_CEILING))
        else:
            raw_required = raw_by_concurrency
            allocated_active = int(raw_required.to_integral_value(rounding=ROUND_CEILING))
            total_vram_required = (
                Decimal(allocated_active) * workload.model_vram_footprint_gb
                + streams_dec * workload.kv_cache_gb_per_stream
            )
            raw_by_vram = total_vram_required / usable_vram_per_gpu

        active_servers = _ceil_div(allocated_active, workload.gpus_per_server)

        if workload.redundancy_mode == RedundancyMode.NONE:
            redundancy_gpus = 0
            redundancy_servers = 0
            total_allocated = allocated_active
            allocated_servers = active_servers
            if workload.redundancy_extra_gpus > 0:
                warnings.append(
                    "redundancy_mode=NONE overrides redundancy_extra_gpus; allocated 0 redundancy GPUs."
                )
        elif workload.redundancy_mode == RedundancyMode.NODE_N_PLUS_1:
            redundancy_servers = 1 if active_servers > 0 else 0
            redundancy_gpus = workload.gpus_per_server * redundancy_servers
            total_allocated = allocated_active + redundancy_gpus
            allocated_servers = active_servers + redundancy_servers
            if workload.redundancy_extra_gpus > 0:
                warnings.append(
                    "redundancy_mode=NODE_N_PLUS_1 allocates 1 full failover server "
                    "(gpus_per_server redundancy GPUs) and supersedes redundancy_extra_gpus."
                )
        else:  # RedundancyMode.GPU_N_PLUS_K
            redundancy_gpus = workload.redundancy_extra_gpus
            total_allocated = allocated_active + redundancy_gpus
            allocated_servers = _ceil_div(total_allocated, workload.gpus_per_server)
            redundancy_servers = allocated_servers - active_servers

        achieved_util = streams_dec / (Decimal(allocated_active) * workload.streams_per_gpu_at_sla)
        total_tdp_kw = (Decimal(total_allocated) * gpu.tdp_watts) / WATTS_PER_KW

    evidence_grades = [gpu.evidence_grade, workload.evidence_grade]
    source_ids = [s for s in [gpu.source_id, workload.source_id] if s]

    governance = evaluate_governance_gates(
        math_ok=feasible,
        engineering_evidence_grades=evidence_grades,
        commercial_evidence_grades=[],
        extra_blockers=infeasibility_reasons if not feasible else None,
    )
    audit = build_audit_record(
        module="compute.gpu_capacity.size_gpu_capacity",
        input_payload={"gpu": gpu.model_dump(mode="json"), "workload": workload.model_dump(mode="json")},
        evidence_grades=evidence_grades,
        disclosure_tier=disclosure_tier,
        source_ids=source_ids,
        warnings=warnings,
    )

    return ComputeSizingResult(
        sku_name=gpu.sku_name,
        workload_id=workload.workload_id,
        feasible=feasible,
        infeasibility_reasons=infeasibility_reasons,
        peak_concurrent_streams=workload.peak_concurrent_streams,
        effective_streams_per_gpu=quantize_ratio(effective_streams_per_gpu),
        usable_vram_per_gpu_gb=quantize_ratio(usable_vram_per_gpu),
        total_vram_required_gb=quantize_ratio(total_vram_required),
        raw_gpus_by_concurrency=quantize_ratio(raw_by_concurrency),
        raw_gpus_by_vram=quantize_ratio(raw_by_vram),
        raw_gpus_required=quantize_ratio(raw_required),
        redundancy_mode=workload.redundancy_mode,
        allocated_active_gpus=allocated_active,
        redundancy_gpus=redundancy_gpus,
        total_allocated_gpus=total_allocated,
        active_servers=active_servers,
        redundancy_servers=redundancy_servers,
        allocated_servers=allocated_servers,
        achieved_utilization_fraction=quantize_ratio(achieved_util),
        total_gpu_tdp_kw=quantize_ratio(total_tdp_kw),
        governance=governance,
        audit=audit,
    )


def rank_candidate_gpus(
    candidates: list[GPUSpec],
    workload: WorkloadRequirement,
) -> list[ComputeSizingResult]:
    """Screen feasibility first, then deterministically rank feasible candidates."""
    results = [size_gpu_capacity(gpu, workload) for gpu in candidates]
    return sorted(
        results,
        key=lambda r: (
            0 if r.feasible else 1,
            r.total_allocated_gpus,
            r.total_gpu_tdp_kw,
            r.sku_name,
        ),
    )
