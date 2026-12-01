"""Comprehensive tests for Voice AI, Enterprise LLM Inference, and RAG workload calculators.

Verifies:
- Exact Decimal workload physics (zero float() calls)
- End-to-end connection to compute sizing, rental, power, commercial pricing, and L2 projection
- Edge cases (zero demand, infeasible VRAM, SLA breaches, duplicate power, validation errors)
- FastAPI v1 L3/L2/L4 routes, Founder RBAC (401/403/200), no-store headers, and L2 redaction
"""

from __future__ import annotations

import ast
import json
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from tscl_engine.api.app import create_app
from tscl_engine.core import (
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DisclosureTier,
    EvidenceGrade,
    GPUSpec,
    PowerCalculationInput,
    PrecisionFormat,
    RedundancyMode,
    TariffComponent,
)
from tscl_engine.workflows import VoiceAIPilotInput, run_voice_ai_pilot_workflow
from tscl_engine.workloads import (
    LLMInferenceSizingInput,
    LLMInferenceWorkloadInput,
    RAGSizingInput,
    RAGWorkloadInput,
    VoiceAIWorkloadInput,
    VoiceAIWorkloadSizingInput,
    project_llm_inference_l2,
    project_rag_workload_l2,
    project_voice_ai_workload_l2,
    run_llm_inference_workload,
    run_rag_workload,
    run_voice_ai_workload,
    size_llm_inference_workload,
    size_rag_workload,
    size_voice_ai_workload,
)

FOUNDER_TOKEN = "tscl-founder-workloads-test-token-999"
ENGINEER_TOKEN = "tscl-engineer-workloads-test-token-111"


def _gpu_48gb() -> GPUSpec:
    return GPUSpec(
        sku_name="Synthetic-48GB-Inference-E0",
        architecture="Ada-Synthetic",
        vram_gb=Decimal("48"),
        memory_bandwidth_gbps=Decimal("864"),
        tdp_watts=Decimal("350"),
        supported_precisions=[
            PrecisionFormat.FP16,
            PrecisionFormat.BF16,
            PrecisionFormat.FP8,
            PrecisionFormat.INT8,
            PrecisionFormat.INT4,
        ],
        supports_mig=False,
        evidence_grade=EvidenceGrade.E0,
    )


def _gpu_80gb() -> GPUSpec:
    return GPUSpec(
        sku_name="Synthetic-80GB-Compute-E0",
        architecture="Hopper-Synthetic",
        vram_gb=Decimal("80"),
        memory_bandwidth_gbps=Decimal("3350"),
        tdp_watts=Decimal("700"),
        supported_precisions=[
            PrecisionFormat.FP64,
            PrecisionFormat.FP32,
            PrecisionFormat.TF32,
            PrecisionFormat.FP16,
            PrecisionFormat.BF16,
            PrecisionFormat.FP8,
            PrecisionFormat.INT8,
        ],
        supports_mig=True,
        mig_profiles={"1g.10gb": Decimal("10"), "3g.40gb": Decimal("40")},
        evidence_grade=EvidenceGrade.E0,
    )


def _baseline(amount: str = "1500000") -> CustomerBaseline:
    return CustomerBaseline(
        currency=Currency.INR,
        projected_equivalent_monthly=Decimal(amount),
        baseline_is_confirmed_invoice=False,
        evidence_grade=EvidenceGrade.E0,
    )


def _voice_ai_input(**overrides: object) -> VoiceAIWorkloadInput:
    base: dict[str, object] = {
        "scenario_name": "Voice AI Contact Center E0",
        "monthly_audio_minutes": Decimal("600000"),
        "operating_hours_per_month": Decimal("500"),
        "peak_to_average_ratio": Decimal("2.5"),
        "average_call_duration_minutes": Decimal("4.0"),
        "stt_vram_gb": Decimal("3.5"),
        "llm_vram_gb": Decimal("12.0"),
        "tts_vram_gb": Decimal("2.5"),
        "kv_cache_gb_per_stream": Decimal("0.35"),
        "stt_latency_ms": Decimal("150"),
        "llm_ttft_ms": Decimal("210"),
        "tts_ttfb_ms": Decimal("160"),
        "network_overhead_ms": Decimal("80"),
        "max_turn_latency_sla_ms": Decimal("800"),
        "duplex_audio_kbps_per_stream": Decimal("64"),
        "candidate_gpu": _gpu_48gb(),
        "required_precision": PrecisionFormat.FP8,
        "streams_per_gpu_at_sla": Decimal("24"),
        "gpus_per_server": 4,
        "redundancy_mode": RedundancyMode.GPU_N_PLUS_K,
        "redundancy_extra_gpus": 1,
        "currency": Currency.INR,
        "provider_label": "Synthetic-Rental-Provider-Secret",
        "gpu_hourly_rate": Decimal("1.80"),
        "rate_currency": Currency.USD,
        "fx_rate_to_target": Decimal("85"),
        "billed_hours_per_month": Decimal("730"),
        "committed_discount_fraction": Decimal("0.10"),
        "egress_and_storage_monthly": Decimal("15000"),
        "platform_fee_monthly": Decimal("10000"),
        "rental_includes_power": True,
        "additional_cost_items": [
            CostLineItem(
                cost_id="voice_sip_telecom",
                category=CostCategory.BANDWIDTH_TELECOM,
                description="SIP trunking & telephony",
                monthly_amount=Decimal("45000"),
                evidence_grade=EvidenceGrade.E0,
            )
        ],
        "target_margin_fraction": Decimal("0.25"),
        "customer_baseline": _baseline("1200000"),
    }
    base.update(overrides)
    return VoiceAIWorkloadInput(**base)  # type: ignore[arg-type]


def _llm_input(**overrides: object) -> LLMInferenceWorkloadInput:
    base: dict[str, object] = {
        "scenario_name": "Enterprise LLM 8B E0",
        "model_name": "Llama-3-8B-Instruct-Synthetic",
        "monthly_requests": Decimal("1800000"),
        "avg_input_tokens_per_request": Decimal("1500"),
        "avg_output_tokens_per_request": Decimal("500"),
        "max_context_length_tokens": 8192,
        "operating_hours_per_month": Decimal("500"),
        "peak_to_average_ratio": Decimal("3.0"),
        "model_parameters_billions": Decimal("8"),
        "runtime_overhead_vram_gb": Decimal("2.0"),
        "num_hidden_layers": 32,
        "num_kv_heads": 8,
        "head_dim": 128,
        "kv_cache_bytes_per_element": Decimal("2"),
        "per_gpu_decode_tokens_per_sec_at_sla": Decimal("600"),
        "per_request_min_decode_tokens_per_sec": Decimal("25"),
        "estimated_ttft_ms": Decimal("300"),
        "target_ttft_ms": Decimal("1000"),
        "candidate_gpu": _gpu_48gb(),
        "required_precision": PrecisionFormat.BF16,
        "gpus_per_server": 4,
        "redundancy_mode": RedundancyMode.GPU_N_PLUS_K,
        "redundancy_extra_gpus": 1,
        "currency": Currency.INR,
        "provider_label": "Synthetic-LLM-Cloud-Secret",
        "gpu_hourly_rate": Decimal("2.10"),
        "rate_currency": Currency.USD,
        "fx_rate_to_target": Decimal("85"),
        "billed_hours_per_month": Decimal("730"),
        "committed_discount_fraction": Decimal("0.10"),
        "egress_and_storage_monthly": Decimal("20000"),
        "platform_fee_monthly": Decimal("15000"),
        "rental_includes_power": True,
        "target_margin_fraction": Decimal("0.25"),
        "customer_baseline": _baseline("2400000"),
    }
    base.update(overrides)
    return LLMInferenceWorkloadInput(**base)  # type: ignore[arg-type]


def _rag_input(**overrides: object) -> RAGWorkloadInput:
    base: dict[str, object] = {
        "scenario_name": "Enterprise RAG Knowledge Base E0",
        "corpus_documents": Decimal("250000"),
        "avg_chunks_per_document": Decimal("16"),
        "monthly_new_or_updated_documents": Decimal("15000"),
        "embedding_dimensions": 1024,
        "vector_bytes_per_dimension": Decimal("4"),
        "vector_index_overhead_multiplier": Decimal("1.5"),
        "embedding_chunks_per_sec_per_gpu": Decimal("200"),
        "embedding_model_vram_gb": Decimal("2.5"),
        "monthly_rag_queries": Decimal("900000"),
        "operating_hours_per_month": Decimal("500"),
        "peak_to_average_ratio": Decimal("2.5"),
        "top_k_retrieved_chunks": 20,
        "reranked_context_chunks": 5,
        "avg_tokens_per_chunk": Decimal("400"),
        "avg_user_prompt_tokens": Decimal("200"),
        "avg_output_tokens_per_query": Decimal("350"),
        "reranker_model_vram_gb": Decimal("1.5"),
        "generator_model_vram_gb": Decimal("16.0"),
        "kv_cache_gb_per_concurrent_query": Decimal("0.40"),
        "generator_decode_tokens_per_sec_per_gpu": Decimal("500"),
        "min_decode_tokens_per_sec_per_query": Decimal("25"),
        "retrieval_and_rerank_latency_ms": Decimal("180"),
        "generator_ttft_ms": Decimal("320"),
        "target_end_to_end_latency_ms": Decimal("16000"),
        "candidate_gpu": _gpu_48gb(),
        "required_precision": PrecisionFormat.BF16,
        "gpus_per_server": 4,
        "redundancy_mode": RedundancyMode.GPU_N_PLUS_K,
        "redundancy_extra_gpus": 1,
        "currency": Currency.INR,
        "provider_label": "Synthetic-RAG-Provider-Secret",
        "gpu_hourly_rate": Decimal("1.90"),
        "rate_currency": Currency.USD,
        "fx_rate_to_target": Decimal("85"),
        "billed_hours_per_month": Decimal("730"),
        "committed_discount_fraction": Decimal("0.05"),
        "egress_and_storage_monthly": Decimal("12000"),
        "platform_fee_monthly": Decimal("8000"),
        "vector_db_monthly_cost": Decimal("65000"),
        "rental_includes_power": True,
        "target_margin_fraction": Decimal("0.25"),
        "customer_baseline": _baseline("1800000"),
    }
    base.update(overrides)
    return RAGWorkloadInput(**base)  # type: ignore[arg-type]


# =====================================================================
# 1. Voice AI Workload Physics & Reconciliation
# =====================================================================


def test_voice_ai_workload_math_and_pilot_reconciliation() -> None:
    inp = _voice_ai_input()
    res = run_voice_ai_workload(inp)

    # avg_streams = 600000 / (500 * 60) = 20.0; peak = ceil(20 * 2.5) = 50
    assert res.sizing.average_concurrent_streams == Decimal("20.000000")
    assert res.sizing.peak_concurrent_streams == 50
    assert res.sizing.estimated_monthly_calls == Decimal("150000.000000")
    assert res.sizing.total_pipeline_vram_gb == Decimal("18.000000")
    # 150 + 210 + 160 + 80 = 600 ms <= 800 ms
    assert res.sizing.end_to_end_turn_latency_ms == Decimal("600.000000")
    assert res.sizing.latency_sla_met is True
    assert res.sizing.latency_headroom_ms == Decimal("200.000000")
    # 50 * 64 / 1000 = 3.2 Mbps; 600000 * 60 * 64000 / 8 / 1e9 = 288 GB
    assert res.sizing.peak_audio_bandwidth_mbps == Decimal("3.200000")
    assert res.sizing.monthly_audio_egress_gb == Decimal("288.000000")
    assert res.sizing.compute_sizing.feasible is True

    # Must reconcile 100% identically with legacy run_voice_ai_pilot_workflow on compute & pricing!
    pilot = run_voice_ai_pilot_workflow(
        VoiceAIPilotInput(
            scenario_name=inp.scenario_name,
            currency=inp.currency,
            monthly_audio_minutes=inp.monthly_audio_minutes,
            operating_hours_per_month=inp.operating_hours_per_month,
            peak_to_average_ratio=inp.peak_to_average_ratio,
            candidate_gpu=inp.candidate_gpu,
            required_precision=inp.required_precision,
            streams_per_gpu_at_sla=inp.streams_per_gpu_at_sla,
            model_vram_footprint_gb=res.sizing.total_pipeline_vram_gb,
            kv_cache_gb_per_stream=inp.kv_cache_gb_per_stream,
            gpus_per_server=inp.gpus_per_server,
            redundancy_mode=inp.redundancy_mode,
            redundancy_extra_gpus=inp.redundancy_extra_gpus,
            provider_label=inp.provider_label,
            gpu_hourly_rate=inp.gpu_hourly_rate,
            rate_currency=inp.rate_currency,
            fx_rate_to_target=inp.fx_rate_to_target,
            billed_hours_per_month=inp.billed_hours_per_month,
            committed_discount_fraction=inp.committed_discount_fraction,
            egress_and_storage_monthly=inp.egress_and_storage_monthly,
            platform_fee_monthly=inp.platform_fee_monthly,
            rental_includes_power=inp.rental_includes_power,
            additional_cost_items=inp.additional_cost_items,
            target_margin_fraction=inp.target_margin_fraction,
            customer_baseline=inp.customer_baseline,
        )
    )
    assert res.sizing.compute_sizing.total_allocated_gpus == pilot.compute_sizing.total_allocated_gpus
    assert res.pricing_l4 is not None and pilot.pricing_l4 is not None
    assert res.pricing_l4.full_delivery_cost_monthly == pilot.pricing_l4.full_delivery_cost_monthly
    assert res.pricing_l4.selling_price_monthly == pilot.pricing_l4.selling_price_monthly


def test_voice_ai_turn_latency_sla_breach_and_zero_demand() -> None:
    breach = size_voice_ai_workload(
        VoiceAIWorkloadSizingInput(
            scenario_name="Voice SLA Breach",
            monthly_audio_minutes=Decimal("0"),
            operating_hours_per_month=Decimal("500"),
            peak_to_average_ratio=Decimal("2.0"),
            stt_vram_gb=Decimal("3"),
            llm_vram_gb=Decimal("10"),
            tts_vram_gb=Decimal("2"),
            kv_cache_gb_per_stream=Decimal("0.3"),
            stt_latency_ms=Decimal("350"),
            llm_ttft_ms=Decimal("400"),
            tts_ttfb_ms=Decimal("250"),
            network_overhead_ms=Decimal("100"),
            max_turn_latency_sla_ms=Decimal("800"),
            candidate_gpu=_gpu_48gb(),
            required_precision=PrecisionFormat.FP8,
            streams_per_gpu_at_sla=Decimal("20"),
        )
    )
    assert breach.peak_concurrent_streams == 0
    assert breach.compute_sizing.total_allocated_gpus == 0
    assert breach.end_to_end_turn_latency_ms == Decimal("1100.000000")
    assert breach.latency_sla_met is False
    assert breach.latency_headroom_ms == Decimal("-300.000000")
    assert any("turn latency" in b.lower() for b in breach.governance.blocking_reasons)


def test_voice_ai_duplicate_power_guard() -> None:
    power_inp = PowerCalculationInput(
        site_label="Synthetic-Site-E0",
        currency=Currency.INR,
        allocated_gpus=1,
        gpu_tdp_watts=Decimal("350"),
        gpu_load_factor=Decimal("0.8"),
        host_overhead_watts_per_server=Decimal("500"),
        allocated_servers=1,
        base_pue=Decimal("1.35"),
        ambient_temp_c=Decimal("35"),
        reference_temp_c=Decimal("35"),
        wue_liters_per_kwh=Decimal("0"),
        operating_hours_per_month=Decimal("730"),
        tariff_components=[
            TariffComponent(component_id="base", label="Base", rate_per_kwh=Decimal("8.0"))
        ],
    )
    with pytest.raises(ValueError, match="Duplicate power cost prevented"):
        run_voice_ai_workload(_voice_ai_input(rental_includes_power=True, separate_power_input=power_inp))


# =====================================================================
# 2. Enterprise LLM Inference Physics & Economics
# =====================================================================


def test_llm_inference_exact_kv_cache_littles_law_and_pricing() -> None:
    inp = _llm_input()
    res = run_llm_inference_workload(inp)
    s = res.sizing

    # Tokens: 1.8M reqs * (1500 in + 500 out) = 3,600M total tokens = 3600 1M_tokens
    assert s.monthly_input_tokens == Decimal("2700000000.000000")
    assert s.monthly_output_tokens == Decimal("900000000.000000")
    assert s.monthly_total_tokens == Decimal("3600000000.000000")
    assert s.monthly_million_tokens == Decimal("3600.000000")

    # avg_rps = 1_800_000 / (500 * 3600) = 1.0 req/s; peak_rps = 3.0 req/s
    assert s.average_requests_per_sec == Decimal("1.000000")
    assert s.peak_requests_per_sec == Decimal("3.000000")

    # duration = 0.3s + 500 / 25 = 20.3s -> avg_conc = 20.3; peak_conc = ceil(3 * 20.3) = 61
    assert s.average_request_duration_sec == Decimal("20.300000")
    assert s.average_concurrent_requests == Decimal("20.300000")
    assert s.peak_concurrent_requests == 61
    assert s.estimated_itl_ms == Decimal("40.000000")
    assert s.ttft_sla_met is True

    # Weights VRAM: 8e9 * 2 / 1073741824 = 14.901161 GiB + 2.0 overhead = 16.901161 GiB
    assert s.model_weights_vram_gb == Decimal("14.901161")
    assert s.total_model_vram_footprint_gb == Decimal("16.901161")

    # KV cache: 2 * 32 * 8 * 128 * 2 * 2000 / 1073741824 = 0.244141 GiB/req
    assert s.kv_cache_gb_per_request == Decimal("0.244141")
    assert s.max_context_kv_cache_gb_per_request == Decimal("1.000000")

    # derived_streams_per_gpu = 600 / 25 = 24; cap 0.85 -> 20.4; active = ceil(61 / 20.4) = 3; +1 red = 4
    assert s.derived_streams_per_gpu_at_sla == Decimal("24.000000")
    assert s.compute_sizing.feasible is True
    assert s.compute_sizing.allocated_active_gpus == 3
    assert s.compute_sizing.total_allocated_gpus == 4
    assert s.compute_sizing.allocated_servers == 1

    # Commercial unit metrics populated & L2 cleanly stripped
    assert res.pricing_l4 is not None
    assert res.pricing_l4.billing_unit_label == "1M_tokens"
    assert res.proposed_price_per_1m_output_tokens is not None
    assert res.proposed_price_per_1k_requests is not None
    l2 = project_llm_inference_l2(res)
    l2_dump = json.dumps(l2.model_dump(mode="json")).lower()
    assert "synthetic-llm-cloud-secret" not in l2_dump
    assert "full_delivery_cost" not in l2_dump
    assert "gross_margin" not in l2_dump


def test_llm_70b_infeasible_on_48gb_without_tp_and_feasible_with_tp() -> None:
    infeasible = run_llm_inference_workload(
        _llm_input(
            model_name="Llama-70B-BF16-NoTP",
            model_parameters_billions=Decimal("70"),
            required_precision=PrecisionFormat.BF16,
            allow_tensor_parallel=False,
        )
    )
    assert infeasible.sizing.compute_sizing.feasible is False
    assert infeasible.sizing.compute_sizing.total_allocated_gpus == 0
    assert infeasible.pricing_l4 is None
    assert any("exceeds usable per-gpu vram" in r.lower() for r in infeasible.sizing.compute_sizing.infeasibility_reasons)

    feasible_tp = run_llm_inference_workload(
        _llm_input(
            model_name="Llama-70B-BF16-TP",
            model_parameters_billions=Decimal("70"),
            required_precision=PrecisionFormat.BF16,
            allow_tensor_parallel=True,
            candidate_gpu=_gpu_80gb(),
        )
    )
    assert feasible_tp.sizing.compute_sizing.feasible is True
    assert feasible_tp.sizing.compute_sizing.total_allocated_gpus >= 3


def test_llm_validation_errors_and_zero_requests() -> None:
    with pytest.raises(ValidationError, match="max_context_length_tokens"):
        _llm_input(
            avg_input_tokens_per_request=Decimal("5000"),
            avg_output_tokens_per_request=Decimal("4000"),
            max_context_length_tokens=8192,
        )

    with pytest.raises(ValidationError, match="Partial transformer KV-cache dimensions"):
        _llm_input(num_hidden_layers=32, num_kv_heads=None, head_dim=128)

    zero_res = size_llm_inference_workload(
        LLMInferenceSizingInput(
            scenario_name="Zero LLM Demand",
            model_name="Test-8B",
            monthly_requests=Decimal("0"),
            avg_input_tokens_per_request=Decimal("1000"),
            avg_output_tokens_per_request=Decimal("200"),
            max_context_length_tokens=4096,
            operating_hours_per_month=Decimal("500"),
            peak_to_average_ratio=Decimal("2.0"),
            model_parameters_billions=Decimal("8"),
            kv_cache_gb_per_request_override=Decimal("0.2"),
            per_gpu_decode_tokens_per_sec_at_sla=Decimal("500"),
            per_request_min_decode_tokens_per_sec=Decimal("25"),
            estimated_ttft_ms=Decimal("1500"),
            target_ttft_ms=Decimal("1000"),
            candidate_gpu=_gpu_48gb(),
            required_precision=PrecisionFormat.FP8,
        )
    )
    assert zero_res.peak_concurrent_requests == 0
    assert zero_res.compute_sizing.total_allocated_gpus == 0
    assert zero_res.ttft_sla_met is False


# =====================================================================
# 3. RAG & Document Intelligence Physics & Economics
# =====================================================================


def test_rag_pipeline_vector_ram_augmented_tokens_and_cost_inclusion() -> None:
    inp = _rag_input()
    res = run_rag_workload(inp)
    s = res.sizing

    # Corpus: 250k docs * 16 chunks = 4,000,000 chunks
    assert s.total_corpus_chunks == Decimal("4000000.000000")
    assert s.monthly_embedded_chunks == Decimal("240000.000000")
    # Raw vector bytes = 4,000,000 * 1024 * 4 = 16,384,000,000 bytes / 1073741824 = 15.258789 GiB
    assert s.vector_index_raw_gb == Decimal("15.258789")
    # With 1.5x HNSW overhead = 22.888184 GiB
    assert s.vector_index_ram_gb == Decimal("22.888184")
    # Ingestion GPU hrs = 240,000 / (200 * 3600) = 0.333333 hrs
    assert s.monthly_ingestion_gpu_hours == Decimal("0.333333")

    # Augmented tokens: 5 * 400 = 2000 context + 200 prompt = 2200 input + 350 out = 2550 tokens/query
    assert s.retrieved_context_tokens_per_query == Decimal("2000.000000")
    assert s.total_input_tokens_per_query == Decimal("2200.000000")
    assert s.total_tokens_per_query == Decimal("2550.000000")
    assert s.monthly_k_queries == Decimal("900.000000")

    # Gen duration = 0.32 + 350/25 = 14.32s; e2e = 180 + 14320 = 14500 ms <= 16000 ms
    assert s.generation_duration_sec == Decimal("14.320000")
    assert s.end_to_end_query_latency_ms == Decimal("14500.000000")
    assert s.latency_sla_met is True

    # avg_qps = 900,000 / (500*3600) = 0.5; peak_qps = 1.25; peak_conc = ceil(1.25 * 14.32) = 18
    assert s.average_queries_per_sec == Decimal("0.500000")
    assert s.peak_queries_per_sec == Decimal("1.250000")
    assert s.peak_concurrent_queries == 18

    # Combined VRAM = 2.5 + 1.5 + 16.0 = 20.0 GiB; queries/GPU = 500/25 = 20; cap 0.85 -> 17
    # active = ceil(18 / 17) = 2; +1 red = 3
    assert s.combined_pipeline_vram_gb == Decimal("20.000000")
    assert s.compute_sizing.feasible is True
    assert s.compute_sizing.allocated_active_gpus == 2
    assert s.compute_sizing.total_allocated_gpus == 3

    # Vector DB cost MUST appear explicitly in L4 cost breakdown
    assert res.pricing_l4 is not None
    cost_ids = {c.cost_id for c in res.pricing_l4.cost_breakdown}
    assert "rag_vector_db_infrastructure" in cost_ids
    assert "rag_pipeline_compute_rental" in cost_ids
    assert res.proposed_price_per_query is not None

    # L2 projection must strip internal cost & vector DB line item details
    l2 = project_rag_workload_l2(res)
    l2_dump = json.dumps(l2.model_dump(mode="json")).lower()
    assert "synthetic-rag-provider-secret" not in l2_dump
    assert "rag_vector_db_infrastructure" not in l2_dump
    assert "full_delivery_cost" not in l2_dump


def test_rag_invalid_rerank_gt_topk_and_zero_queries() -> None:
    with pytest.raises(ValidationError, match="reranked_context_chunks"):
        _rag_input(top_k_retrieved_chunks=5, reranked_context_chunks=8)

    zero_rag = size_rag_workload(
        RAGSizingInput(
            scenario_name="Zero RAG Queries",
            corpus_documents=Decimal("1000"),
            avg_chunks_per_document=Decimal("10"),
            monthly_new_or_updated_documents=Decimal("0"),
            embedding_chunks_per_sec_per_gpu=Decimal("100"),
            embedding_model_vram_gb=Decimal("2.0"),
            monthly_rag_queries=Decimal("0"),
            operating_hours_per_month=Decimal("500"),
            peak_to_average_ratio=Decimal("2.0"),
            generator_model_vram_gb=Decimal("14.0"),
            kv_cache_gb_per_concurrent_query=Decimal("0.3"),
            generator_decode_tokens_per_sec_per_gpu=Decimal("400"),
            candidate_gpu=_gpu_48gb(),
            required_precision=PrecisionFormat.BF16,
        )
    )
    assert zero_rag.peak_concurrent_queries == 0
    assert zero_rag.compute_sizing.total_allocated_gpus == 0


# =====================================================================
# 4. FastAPI v1 RBAC, Disclosure Headers & L2 Redaction (All 9 Routes)
# =====================================================================


@pytest.mark.parametrize(
    ("slug", "payload_fn"),
    [
        ("voice-ai", lambda: _voice_ai_input().model_dump(mode="json")),
        ("llm-inference", lambda: _llm_input().model_dump(mode="json")),
        ("rag", lambda: _rag_input().model_dump(mode="json")),
    ],
)
def test_workload_api_rbac_and_disclosure_isolation(slug: str, payload_fn: object) -> None:
    app = create_app(founder_token=FOUNDER_TOKEN, engineer_token=ENGINEER_TOKEN)
    client = TestClient(app)
    payload = payload_fn()  # type: ignore[operator]

    # 1. L4 Founder route: 401 anon, 401 invalid, 403 engineer, 200 founder + no-store
    l4_path = f"/api/v1/workloads/{slug}"
    assert client.post(l4_path, json=payload).status_code == 401
    assert (
        client.post(l4_path, json=payload, headers={"Authorization": "Bearer wrong-token"}).status_code
        == 401
    )
    assert (
        client.post(
            l4_path, json=payload, headers={"Authorization": f"Bearer {ENGINEER_TOKEN}"}
        ).status_code
        == 403
    )
    r_l4 = client.post(
        l4_path, json=payload, headers={"Authorization": f"Bearer {FOUNDER_TOKEN}"}
    )
    assert r_l4.status_code == 200
    assert r_l4.headers["X-Disclosure-Tier"] == DisclosureTier.L4_CONFIDENTIAL_FOUNDER.value
    assert r_l4.headers["Cache-Control"] == "no-store"

    # 2. L2 Customer offer route: 200 without founder token, strict L2 tier, zero secret leakage
    l2_path = f"/api/v1/workloads/{slug}/offer-l2"
    r_l2 = client.post(l2_path, json=payload)
    assert r_l2.status_code == 200
    assert r_l2.headers["X-Disclosure-Tier"] == DisclosureTier.L2_CUSTOMER_AUTHORIZED.value
    l2_text = r_l2.text.lower()
    assert "secret" not in l2_text
    assert "full_delivery_cost_monthly" not in l2_text
    assert "gross_margin_monthly" not in l2_text

    # 3. L2 422 validation error redaction on confidential commercial parameters
    bad_payload = dict(payload)
    bad_payload["gpu_hourly_rate"] = -5
    r_422 = client.post(l2_path, json=bad_payload)
    assert r_422.status_code == 422
    assert "gpu_hourly_rate" not in r_422.text
    assert "redacted_parameter" in r_422.text


def test_workload_l3_sizing_routes() -> None:
    app = create_app(founder_token=FOUNDER_TOKEN, engineer_token=ENGINEER_TOKEN)
    client = TestClient(app)

    voice_sizing = VoiceAIWorkloadSizingInput(
        **{k: getattr(_voice_ai_input(), k) for k in VoiceAIWorkloadSizingInput.model_fields}
    ).model_dump(mode="json")
    llm_sizing = LLMInferenceSizingInput(
        **{k: getattr(_llm_input(), k) for k in LLMInferenceSizingInput.model_fields}
    ).model_dump(mode="json")
    rag_sizing = RAGSizingInput(
        **{k: getattr(_rag_input(), k) for k in RAGSizingInput.model_fields}
    ).model_dump(mode="json")

    for path, body in [
        ("/api/v1/workloads/voice-ai/size", voice_sizing),
        ("/api/v1/workloads/llm-inference/size", llm_sizing),
        ("/api/v1/workloads/rag/size", rag_sizing),
    ]:
        resp = client.post(path, json=body)
        assert resp.status_code == 200, f"{path} failed: {resp.text}"
        assert resp.headers["X-Disclosure-Tier"] == DisclosureTier.L3_INTERNAL_ENGINEERING.value
        assert resp.json()["compute_sizing"]["feasible"] is True


# =====================================================================
# 5. Zero-float() Static AST Guard across src/tscl_engine/workloads/
# =====================================================================


def test_workloads_package_has_zero_float_calls() -> None:
    workloads_dir = Path(__file__).resolve().parent.parent / "src" / "tscl_engine" / "workloads"
    py_files = sorted(workloads_dir.glob("*.py"))
    assert len(py_files) >= 4
    for py_file in py_files:
        tree = ast.parse(py_file.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                assert node.func.id != "float", f"Prohibited float() call in {py_file.name}"


# =====================================================================
# 6. PR #24 Integration Readiness: Deep RBAC, Currency/FX/Power, & E0 Gates
# =====================================================================


@pytest.mark.parametrize("slug", ["voice-ai", "llm-inference", "rag"])
def test_workload_l4_malformed_json_and_spoofed_headers_fail_closed(slug: str) -> None:
    customer_token = "tscl-customer-workloads-test-token-222"
    app = create_app(
        founder_token=FOUNDER_TOKEN,
        engineer_token=ENGINEER_TOKEN,
        customer_token=customer_token,
    )
    client = TestClient(app)
    l4_path = f"/api/v1/workloads/{slug}"

    # Malformed payload must STILL fail closed with 401/403 (never 422) for unauthorized callers
    assert client.post(l4_path, json={"invalid": "payload"}).status_code == 401
    assert (
        client.post(
            l4_path,
            json={"invalid": "payload"},
            headers={"Authorization": f"Bearer {ENGINEER_TOKEN}"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            l4_path,
            json={"invalid": "payload"},
            headers={"Authorization": f"Bearer {customer_token}"},
        ).status_code
        == 403
    )
    # Spoofed role/disclosure headers without valid token must be rejected with 401
    assert (
        client.post(
            l4_path,
            json={"invalid": "payload"},
            headers={
                "X-Role": "FOUNDER_L4",
                "X-Disclosure-Tier": "L4_CONFIDENTIAL_FOUNDER",
            },
        ).status_code
        == 401
    )


def test_rag_l2_422_redacts_vector_db_cost() -> None:
    app = create_app(founder_token=FOUNDER_TOKEN, engineer_token=ENGINEER_TOKEN)
    client = TestClient(app)
    payload = _rag_input().model_dump(mode="json")
    payload["vector_db_monthly_cost"] = -100
    resp = client.post("/api/v1/workloads/rag/offer-l2", json=payload)
    assert resp.status_code == 422
    assert "vector_db_monthly_cost" not in resp.text
    assert "redacted_parameter" in resp.text


@pytest.mark.parametrize(
    ("factory",),
    [(_voice_ai_input,), (_llm_input,), (_rag_input,)],
)
def test_workloads_reject_currency_mismatch_and_missing_fx(factory: object) -> None:
    # 1. Baseline currency mismatch rejected immediately
    usd_baseline = CustomerBaseline(
        currency=Currency.USD,
        projected_equivalent_monthly=Decimal("50000"),
        baseline_is_confirmed_invoice=False,
        evidence_grade=EvidenceGrade.E0,
    )
    with pytest.raises(ValidationError, match="Currency mismatch"):
        factory(customer_baseline=usd_baseline)  # type: ignore[operator]

    # 2. Missing FX when rate_currency (USD) != currency (INR) rejected immediately
    with pytest.raises(ValidationError, match="fx_rate_to_target"):
        factory(rate_currency=Currency.USD, fx_rate_to_target=None)  # type: ignore[operator]


def test_workloads_separate_metered_power_and_e0_governance_restrictions() -> None:
    power_inp = PowerCalculationInput(
        site_label="Synthetic-Colo-E0",
        currency=Currency.INR,
        allocated_gpus=1,
        gpu_tdp_watts=Decimal("350"),
        gpu_load_factor=Decimal("0.80"),
        host_overhead_watts_per_server=Decimal("500"),
        allocated_servers=1,
        base_pue=Decimal("1.35"),
        ambient_temp_c=Decimal("40"),
        reference_temp_c=Decimal("35"),
        pue_temp_slope_per_c=Decimal("0.01"),
        wue_liters_per_kwh=Decimal("0.5"),
        operating_hours_per_month=Decimal("730"),
        tariff_components=[
            TariffComponent(component_id="base_energy", label="Base Energy", rate_per_kwh=Decimal("8.5"))
        ],
    )

    results = [
        run_voice_ai_workload(_voice_ai_input(rental_includes_power=False, separate_power_input=power_inp)),
        run_llm_inference_workload(_llm_input(rental_includes_power=False, separate_power_input=power_inp)),
        run_rag_workload(_rag_input(rental_includes_power=False, separate_power_input=power_inp)),
    ]

    for res in results:
        # Separate metered power must flow into L4 economics & cost breakdown
        assert res.power_economics is not None
        assert res.power_economics.monthly_electricity_cost > 0
        assert res.pricing_l4 is not None
        assert any(
            item.category == CostCategory.ELECTRICITY_DIRECT for item in res.pricing_l4.cost_breakdown
        )

        # Strict E0 evidence & governance restrictions must remain enforced
        assert res.audit.lowest_evidence_grade == EvidenceGrade.E0
        assert res.governance.mathematical_validation == "PASSED"
        assert res.governance.engineering_validation == "UNVERIFIED"
        assert res.governance.commercial_validation == "UNVERIFIED"
        assert res.governance.founder_approval == "PENDING"
        assert res.governance.release_blocked is True
        assert res.production_commitment_authorized is False
        assert res.capex_commitment_authorized is False

