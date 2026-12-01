"""Workload-specific RAG & Document Intelligence sizing and end-to-end commercial calculator.

Models the full Retrieval-Augmented Generation pipeline with exact Decimal arithmetic (zero float()):
    Document corpus & ingestion -> Chunks, embedding GPU-hours, and Vector DB RAM (with index overhead)
    -> Query volume, top-k retrieval & reranked context expansion -> Augmented LLM tokens
    -> End-to-end query latency budget & Little's Law peak concurrency
    -> Combined pipeline VRAM (embedding + reranker + generator) -> GPU sizing (size_gpu_capacity)
    -> Rental + explicit Vector DB infrastructure + Power + Pricing / L2 Customer Offer

All parameters are caller-supplied variables with E0-E5 evidence tracking.
"""

from __future__ import annotations

from decimal import Decimal, ROUND_CEILING

from pydantic import Field, field_validator, model_validator

from tscl_engine.commercial import (
    ComputeRentalInput,
    ComputeRentalResult,
    CustomerOfferProjection,
    PricingInput,
    PricingResult,
    calculate_compute_rental,
    calculate_unit_economics_and_pricing,
    project_l2_customer_offer,
)
from tscl_engine.compute import size_gpu_capacity
from tscl_engine.core import (
    AuditRecord,
    ComputeSizingResult,
    CostCategory,
    CostLineItem,
    Currency,
    CustomerBaseline,
    DeploymentModel,
    DisclosureTier,
    EvidenceGrade,
    GPUSpec,
    PowerCalculationInput,
    PowerCalculationResult,
    PrecisionFormat,
    RedundancyMode,
    StrictModel,
    ValidationGateStatus,
    WorkloadRequirement,
    build_audit_record,
    evaluate_governance_gates,
    quantize_rate,
    quantize_ratio,
    to_decimal,
)
from tscl_engine.power import calculate_power_and_electricity

SECONDS_PER_HOUR = Decimal("3600")
MS_PER_SECOND = Decimal("1000")
ONE_THOUSAND = Decimal("1000")
ONE_MILLION = Decimal("1000000")
BYTES_PER_GIB = Decimal("1073741824")  # 1024^3 binary GiB


class RAGSizingInput(StrictModel):
    """Variable-driven L3 engineering input for RAG & Document Intelligence."""

    scenario_name: str = Field(min_length=1)

    # 1. Corpus, chunking, embeddings & vector index sizing
    corpus_documents: Decimal = Field(ge=0, description="Total indexed corpus document count (>= 0).")
    avg_chunks_per_document: Decimal = Field(gt=0, description="Average text/table chunks per document.")
    monthly_new_or_updated_documents: Decimal = Field(
        ge=0, description="Documents ingested or re-embedded per month (>= 0)."
    )
    embedding_dimensions: int = Field(ge=1, default=1024)
    vector_bytes_per_dimension: Decimal = Field(
        gt=0,
        default=Decimal("4"),
        description="Bytes per vector element (4 for FP32, 2 for FP16, 1 for INT8).",
    )
    vector_index_overhead_multiplier: Decimal = Field(
        ge=Decimal("1.0"),
        default=Decimal("1.5"),
        description="Index graph & metadata RAM multiplier (e.g. 1.5x for HNSW).",
    )
    embedding_chunks_per_sec_per_gpu: Decimal = Field(
        gt=0,
        description="Caller-supplied embedding throughput in chunks/sec per GPU.",
    )
    embedding_model_vram_gb: Decimal = Field(gt=0, description="Static embedding model VRAM footprint in GiB.")

    # 2. Query traffic, retrieval, reranking & generator LLM
    monthly_rag_queries: Decimal = Field(ge=0, description="Modelled monthly RAG queries (>= 0).")
    operating_hours_per_month: Decimal = Field(gt=0, le=Decimal("744"))
    peak_to_average_ratio: Decimal = Field(ge=Decimal("1.0"))
    top_k_retrieved_chunks: int = Field(ge=1, default=20)
    reranked_context_chunks: int = Field(ge=1, default=5)
    avg_tokens_per_chunk: Decimal = Field(gt=0, default=Decimal("400"))
    avg_user_prompt_tokens: Decimal = Field(gt=0, default=Decimal("200"))
    avg_output_tokens_per_query: Decimal = Field(gt=0, default=Decimal("350"))
    reranker_model_vram_gb: Decimal = Field(
        ge=0,
        default=Decimal("1.5"),
        description="Static neural reranker VRAM footprint in GiB (0 if disabled).",
    )
    generator_model_vram_gb: Decimal = Field(gt=0, description="Static generator LLM VRAM footprint in GiB.")
    kv_cache_gb_per_concurrent_query: Decimal = Field(
        ge=0,
        description="Incremental KV-cache VRAM per concurrent RAG query in GiB.",
    )
    generator_decode_tokens_per_sec_per_gpu: Decimal = Field(
        gt=0,
        description="Caller-supplied aggregate generator decode tokens/sec per GPU at SLA.",
    )
    min_decode_tokens_per_sec_per_query: Decimal = Field(
        gt=0,
        default=Decimal("25"),
        description="Minimum per-query decode speed SLA in tokens/sec.",
    )
    retrieval_and_rerank_latency_ms: Decimal = Field(ge=0, default=Decimal("180"))
    generator_ttft_ms: Decimal = Field(gt=0, default=Decimal("350"))
    target_end_to_end_latency_ms: Decimal = Field(
        gt=0,
        default=Decimal("16000"),
        description="Target maximum total RAG query completion latency in ms.",
    )

    # 3. Candidate GPU & redundancy
    candidate_gpu: GPUSpec
    required_precision: PrecisionFormat
    vram_safety_headroom_fraction: Decimal = Field(ge=0, lt=Decimal("0.9"), default=Decimal("0.10"))
    target_utilization_cap: Decimal = Field(gt=0, le=Decimal("1"), default=Decimal("0.85"))
    gpus_per_server: int = Field(ge=1, le=16, default=4)
    redundancy_mode: RedundancyMode = Field(default=RedundancyMode.GPU_N_PLUS_K)
    redundancy_extra_gpus: int = Field(ge=0, default=0)
    require_mig_profile: str | None = Field(default=None)
    allow_tensor_parallel: bool = Field(default=False)
    demand_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    workload_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    @field_validator(
        "corpus_documents",
        "avg_chunks_per_document",
        "monthly_new_or_updated_documents",
        "vector_bytes_per_dimension",
        "vector_index_overhead_multiplier",
        "embedding_chunks_per_sec_per_gpu",
        "embedding_model_vram_gb",
        "monthly_rag_queries",
        "operating_hours_per_month",
        "peak_to_average_ratio",
        "avg_tokens_per_chunk",
        "avg_user_prompt_tokens",
        "avg_output_tokens_per_query",
        "reranker_model_vram_gb",
        "generator_model_vram_gb",
        "kv_cache_gb_per_concurrent_query",
        "generator_decode_tokens_per_sec_per_gpu",
        "min_decode_tokens_per_sec_per_query",
        "retrieval_and_rerank_latency_ms",
        "generator_ttft_ms",
        "target_end_to_end_latency_ms",
        "vram_safety_headroom_fraction",
        "target_utilization_cap",
        mode="before",
    )
    @classmethod
    def _coerce_dec(cls, v: object) -> Decimal:
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_rag_constraints(self) -> RAGSizingInput:
        if self.reranked_context_chunks > self.top_k_retrieved_chunks:
            raise ValueError(
                f"reranked_context_chunks ({self.reranked_context_chunks}) cannot exceed "
                f"top_k_retrieved_chunks ({self.top_k_retrieved_chunks})."
            )
        return self


class RAGSizingResult(StrictModel):
    """Deterministic L3 engineering sizing output for RAG & Document Intelligence."""

    scenario_name: str
    workload_domain: str = "RAG_DOCUMENT_INTELLIGENCE"
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING
    total_corpus_chunks: Decimal
    monthly_embedded_chunks: Decimal
    vector_index_raw_gb: Decimal
    vector_index_ram_gb: Decimal
    monthly_ingestion_gpu_hours: Decimal
    monthly_rag_queries: Decimal
    monthly_k_queries: Decimal
    retrieved_context_tokens_per_query: Decimal
    total_input_tokens_per_query: Decimal
    total_tokens_per_query: Decimal
    monthly_total_rag_tokens: Decimal
    average_queries_per_sec: Decimal
    peak_queries_per_sec: Decimal
    generation_duration_sec: Decimal
    end_to_end_query_latency_ms: Decimal
    target_end_to_end_latency_ms: Decimal
    latency_sla_met: bool
    average_concurrent_queries: Decimal
    peak_concurrent_queries: int
    combined_pipeline_vram_gb: Decimal
    derived_queries_per_gpu_at_sla: Decimal
    compute_sizing: ComputeSizingResult
    governance: ValidationGateStatus
    audit: AuditRecord


class RAGWorkloadInput(RAGSizingInput):
    """Variable-driven end-to-end RAG workload input (engineering + commercial)."""

    currency: Currency
    deployment_model: DeploymentModel = Field(default=DeploymentModel.THIRD_PARTY_RENTAL)

    provider_label: str = Field(min_length=1)
    gpu_hourly_rate: Decimal = Field(ge=0)
    rate_currency: Currency
    fx_rate_to_target: Decimal | None = Field(default=None, gt=0)
    billed_hours_per_month: Decimal = Field(gt=0, le=Decimal("744"))
    committed_discount_fraction: Decimal = Field(ge=0, lt=Decimal("1"), default=Decimal("0"))
    egress_and_storage_monthly: Decimal = Field(ge=0, default=Decimal("0"))
    platform_fee_monthly: Decimal = Field(ge=0, default=Decimal("0"))
    vector_db_monthly_cost: Decimal = Field(
        ge=0,
        default=Decimal("0"),
        description="Dedicated Vector DB / CPU retrieval cluster monthly cost in target currency.",
    )
    vector_db_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)
    rental_includes_power: bool = Field(default=True)
    rental_evidence_grade: EvidenceGrade = Field(default=EvidenceGrade.E0)

    separate_power_input: PowerCalculationInput | None = Field(default=None)
    additional_cost_items: list[CostLineItem] = Field(default_factory=list)

    target_margin_fraction: Decimal = Field(ge=0, lt=Decimal("1"))
    customer_baseline: CustomerBaseline

    @field_validator(
        "gpu_hourly_rate",
        "fx_rate_to_target",
        "billed_hours_per_month",
        "committed_discount_fraction",
        "egress_and_storage_monthly",
        "platform_fee_monthly",
        "vector_db_monthly_cost",
        "target_margin_fraction",
        mode="before",
    )
    @classmethod
    def _coerce_commercial_dec(cls, v: object) -> Decimal | None:
        if v is None:
            return None
        return to_decimal(v)  # type: ignore[arg-type]

    @model_validator(mode="after")
    def _validate_commercial_consistency(self) -> RAGWorkloadInput:
        if self.customer_baseline.currency != self.currency:
            raise ValueError(
                f"Currency mismatch: workload currency {self.currency.value} != "
                f"customer_baseline currency {self.customer_baseline.currency.value}."
            )
        if self.rate_currency != self.currency and self.fx_rate_to_target is None:
            raise ValueError(
                f"fx_rate_to_target is required when rate_currency ({self.rate_currency.value}) "
                f"!= target currency ({self.currency.value})."
            )
        if self.separate_power_input is not None:
            if self.rental_includes_power:
                raise ValueError(
                    "Duplicate power cost prevented: separate_power_input cannot be supplied when rental_includes_power=True."
                )
            if self.separate_power_input.currency != self.currency:
                raise ValueError(
                    f"Currency mismatch: separate_power_input currency {self.separate_power_input.currency.value} "
                    f"!= workload currency {self.currency.value}."
                )
        return self


class RAGWorkloadResultL4(StrictModel):
    """Full L4 Confidential Founder end-to-end RAG workload result."""

    scenario_name: str
    workload_domain: str = "RAG_DOCUMENT_INTELLIGENCE"
    disclosure_tier: DisclosureTier = DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    sizing: RAGSizingResult
    rental_economics: ComputeRentalResult | None
    power_economics: PowerCalculationResult | None
    pricing_l4: PricingResult | None
    customer_offer_l2: CustomerOfferProjection | None
    internal_cost_per_query: Decimal | None
    internal_cost_per_1m_rag_tokens: Decimal | None
    proposed_price_per_query: Decimal | None
    proposed_price_per_1m_rag_tokens: Decimal | None
    production_commitment_authorized: bool = False
    capex_commitment_authorized: bool = False
    governance: ValidationGateStatus
    audit: AuditRecord


class RAGWorkloadOfferL2(StrictModel):
    """Strictly sanitized L2 Customer-Authorized RAG workload offer."""

    scenario_name: str
    workload_domain: str = "RAG_DOCUMENT_INTELLIGENCE"
    disclosure_tier: DisclosureTier = DisclosureTier.L2_CUSTOMER_AUTHORIZED
    feasible: bool
    infeasibility_reasons: list[str]
    total_corpus_chunks: Decimal
    vector_index_ram_gb: Decimal
    monthly_ingestion_gpu_hours: Decimal
    monthly_rag_queries: Decimal
    monthly_k_queries: Decimal
    total_tokens_per_query: Decimal
    end_to_end_query_latency_ms: Decimal
    target_end_to_end_latency_ms: Decimal
    latency_sla_met: bool
    average_concurrent_queries: Decimal
    peak_concurrent_queries: int
    combined_pipeline_vram_gb: Decimal
    recommended_gpu_sku: str
    total_allocated_gpus: int
    allocated_servers: int
    proposed_price_per_query: Decimal | None
    proposed_price_per_1m_rag_tokens: Decimal | None
    customer_offer_l2: CustomerOfferProjection | None
    governance: ValidationGateStatus
    audit: AuditRecord


def size_rag_workload(
    inp: RAGSizingInput,
    *,
    disclosure_tier: DisclosureTier = DisclosureTier.L3_INTERNAL_ENGINEERING,
) -> RAGSizingResult:
    """Compute RAG corpus indexing, Vector DB RAM, augmented tokens, latency, and GPU sizing."""
    total_corpus_chunks = quantize_ratio(inp.corpus_documents * inp.avg_chunks_per_document)
    monthly_embedded_chunks = quantize_ratio(
        inp.monthly_new_or_updated_documents * inp.avg_chunks_per_document
    )

    vector_raw_bytes = (
        (inp.corpus_documents * inp.avg_chunks_per_document)
        * Decimal(inp.embedding_dimensions)
        * inp.vector_bytes_per_dimension
    )
    vector_index_raw_gb = quantize_ratio(vector_raw_bytes / BYTES_PER_GIB)
    vector_index_ram_gb = quantize_ratio(
        (vector_raw_bytes * inp.vector_index_overhead_multiplier) / BYTES_PER_GIB
    )

    monthly_ingestion_gpu_hours = quantize_ratio(
        (inp.monthly_new_or_updated_documents * inp.avg_chunks_per_document)
        / (inp.embedding_chunks_per_sec_per_gpu * SECONDS_PER_HOUR)
    )

    retrieved_ctx_tokens = quantize_ratio(
        Decimal(inp.reranked_context_chunks) * inp.avg_tokens_per_chunk
    )
    total_input_tokens = quantize_ratio(inp.avg_user_prompt_tokens + retrieved_ctx_tokens)
    total_tokens_per_query = quantize_ratio(total_input_tokens + inp.avg_output_tokens_per_query)
    monthly_total_rag_tokens = quantize_ratio(inp.monthly_rag_queries * total_tokens_per_query)
    monthly_k_queries = quantize_ratio(inp.monthly_rag_queries / ONE_THOUSAND)

    raw_gen_duration = (inp.generator_ttft_ms / MS_PER_SECOND) + (
        inp.avg_output_tokens_per_query / inp.min_decode_tokens_per_sec_per_query
    )
    generation_duration_sec = quantize_ratio(raw_gen_duration)
    end_to_end_latency_ms = quantize_ratio(
        inp.retrieval_and_rerank_latency_ms + raw_gen_duration * MS_PER_SECOND
    )
    latency_sla_met = end_to_end_latency_ms <= inp.target_end_to_end_latency_ms

    operating_seconds = inp.operating_hours_per_month * SECONDS_PER_HOUR
    avg_qps = quantize_ratio(inp.monthly_rag_queries / operating_seconds)
    peak_qps = quantize_ratio(avg_qps * inp.peak_to_average_ratio)

    if inp.monthly_rag_queries == 0:
        avg_concurrent = Decimal("0.000000")
        peak_concurrent = 0
    else:
        raw_avg_qps = inp.monthly_rag_queries / operating_seconds
        raw_peak_qps = raw_avg_qps * inp.peak_to_average_ratio
        avg_concurrent = quantize_ratio(raw_avg_qps * raw_gen_duration)
        peak_concurrent = int((raw_peak_qps * raw_gen_duration).to_integral_value(rounding=ROUND_CEILING))

    combined_vram_gb = quantize_ratio(
        inp.embedding_model_vram_gb + inp.reranker_model_vram_gb + inp.generator_model_vram_gb
    )
    derived_queries_per_gpu = quantize_ratio(
        inp.generator_decode_tokens_per_sec_per_gpu / inp.min_decode_tokens_per_sec_per_query
    )

    wl = WorkloadRequirement(
        workload_id="WL-RAG-PIPELINE",
        workload_name=f"RAG Pipeline — {inp.scenario_name}",
        required_precision=inp.required_precision,
        peak_concurrent_streams=peak_concurrent,
        streams_per_gpu_at_sla=derived_queries_per_gpu,
        model_vram_footprint_gb=combined_vram_gb,
        kv_cache_gb_per_stream=inp.kv_cache_gb_per_concurrent_query,
        vram_safety_headroom_fraction=inp.vram_safety_headroom_fraction,
        target_utilization_cap=inp.target_utilization_cap,
        gpus_per_server=inp.gpus_per_server,
        redundancy_mode=inp.redundancy_mode,
        redundancy_extra_gpus=inp.redundancy_extra_gpus,
        require_mig_profile=inp.require_mig_profile,
        allow_tensor_parallel=inp.allow_tensor_parallel,
        evidence_grade=inp.workload_evidence_grade,
    )
    compute_sizing = size_gpu_capacity(inp.candidate_gpu, wl, disclosure_tier=disclosure_tier)

    warnings = list(compute_sizing.audit.warnings)
    extra_blockers = list(compute_sizing.infeasibility_reasons)
    if not latency_sla_met:
        msg = (
            f"RAG end-to-end query latency ({end_to_end_latency_ms} ms) exceeds "
            f"target SLA ({inp.target_end_to_end_latency_ms} ms)."
        )
        warnings.append(msg)
        extra_blockers.append(msg)
    if monthly_ingestion_gpu_hours > inp.operating_hours_per_month and compute_sizing.total_allocated_gpus <= 1:
        warnings.append(
            f"Monthly embedding ingestion ({monthly_ingestion_gpu_hours} GPU-hrs) exceeds "
            f"single-GPU operating hours ({inp.operating_hours_per_month} hrs); plan dedicated ingestion capacity."
        )

    eng_grades = [inp.candidate_gpu.evidence_grade, inp.workload_evidence_grade, inp.demand_evidence_grade]
    governance = evaluate_governance_gates(
        math_ok=compute_sizing.feasible,
        engineering_evidence_grades=eng_grades,
        commercial_evidence_grades=[],
        extra_blockers=extra_blockers or None,
    )
    audit = build_audit_record(
        module="workloads.rag_pipeline.size_rag_workload",
        input_payload=inp,
        evidence_grades=eng_grades,
        disclosure_tier=disclosure_tier,
        source_ids=[s for s in [inp.candidate_gpu.source_id] if s],
        warnings=warnings,
    )

    return RAGSizingResult(
        scenario_name=inp.scenario_name,
        disclosure_tier=disclosure_tier,
        total_corpus_chunks=total_corpus_chunks,
        monthly_embedded_chunks=monthly_embedded_chunks,
        vector_index_raw_gb=vector_index_raw_gb,
        vector_index_ram_gb=vector_index_ram_gb,
        monthly_ingestion_gpu_hours=monthly_ingestion_gpu_hours,
        monthly_rag_queries=quantize_ratio(inp.monthly_rag_queries),
        monthly_k_queries=monthly_k_queries,
        retrieved_context_tokens_per_query=retrieved_ctx_tokens,
        total_input_tokens_per_query=total_input_tokens,
        total_tokens_per_query=total_tokens_per_query,
        monthly_total_rag_tokens=monthly_total_rag_tokens,
        average_queries_per_sec=avg_qps,
        peak_queries_per_sec=peak_qps,
        generation_duration_sec=generation_duration_sec,
        end_to_end_query_latency_ms=end_to_end_latency_ms,
        target_end_to_end_latency_ms=quantize_ratio(inp.target_end_to_end_latency_ms),
        latency_sla_met=latency_sla_met,
        average_concurrent_queries=avg_concurrent,
        peak_concurrent_queries=peak_concurrent,
        combined_pipeline_vram_gb=combined_vram_gb,
        derived_queries_per_gpu_at_sla=derived_queries_per_gpu,
        compute_sizing=compute_sizing,
        governance=governance,
        audit=audit,
    )


def run_rag_workload(inp: RAGWorkloadInput) -> RAGWorkloadResultL4:
    """Execute end-to-end RAG pipeline sizing and commercial unit economics."""
    sizing_inp = RAGSizingInput(**{k: getattr(inp, k) for k in RAGSizingInput.model_fields})
    sizing = size_rag_workload(sizing_inp, disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER)

    eng_grades = [inp.candidate_gpu.evidence_grade, inp.workload_evidence_grade, inp.demand_evidence_grade]
    com_grades = [
        inp.rental_evidence_grade,
        inp.customer_baseline.evidence_grade,
        *[item.evidence_grade for item in inp.additional_cost_items],
    ]
    if inp.vector_db_monthly_cost > 0:
        com_grades.append(inp.vector_db_evidence_grade)

    if not sizing.compute_sizing.feasible:
        extra_blockers = list(sizing.compute_sizing.infeasibility_reasons)
        if not sizing.latency_sla_met:
            extra_blockers.append(
                f"RAG end-to-end latency ({sizing.end_to_end_query_latency_ms} ms) exceeds target SLA ({sizing.target_end_to_end_latency_ms} ms)."
            )
        governance = evaluate_governance_gates(
            math_ok=False,
            engineering_evidence_grades=eng_grades,
            commercial_evidence_grades=com_grades,
            extra_blockers=extra_blockers,
        )
        audit = build_audit_record(
            module="workloads.rag_pipeline.run_rag_workload",
            input_payload=inp,
            evidence_grades=eng_grades + com_grades,
            disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
            warnings=sizing.audit.warnings,
        )
        return RAGWorkloadResultL4(
            scenario_name=inp.scenario_name,
            sizing=sizing,
            rental_economics=None,
            power_economics=None,
            pricing_l4=None,
            customer_offer_l2=None,
            internal_cost_per_query=None,
            internal_cost_per_1m_rag_tokens=None,
            proposed_price_per_query=None,
            proposed_price_per_1m_rag_tokens=None,
            governance=governance,
            audit=audit,
        )

    rental_res = calculate_compute_rental(
        ComputeRentalInput(
            provider_label=inp.provider_label,
            deployment_model=inp.deployment_model,
            allocated_gpus=sizing.compute_sizing.total_allocated_gpus,
            hourly_rate_per_gpu=inp.gpu_hourly_rate,
            source_currency=inp.rate_currency,
            target_currency=inp.currency,
            fx_rate_to_target=inp.fx_rate_to_target,
            billed_hours_per_month=inp.billed_hours_per_month,
            committed_discount_fraction=inp.committed_discount_fraction,
            egress_and_storage_monthly=inp.egress_and_storage_monthly,
            platform_fee_monthly=inp.platform_fee_monthly,
            includes_power=inp.rental_includes_power,
            evidence_grade=inp.rental_evidence_grade,
        ),
        cost_id="rag_pipeline_compute_rental",
    )

    cost_items: list[CostLineItem] = [rental_res.cost_line_item]
    power_res: PowerCalculationResult | None = None

    if inp.separate_power_input is not None:
        if inp.rental_includes_power:
            raise ValueError(
                "Duplicate power cost prevented: separate_power_input cannot be supplied when rental_includes_power=True."
            )
        synced_power = inp.separate_power_input.model_copy(
            update={
                "allocated_gpus": sizing.compute_sizing.total_allocated_gpus,
                "allocated_servers": sizing.compute_sizing.allocated_servers,
                "gpu_tdp_watts": inp.candidate_gpu.tdp_watts,
            }
        )
        power_res = calculate_power_and_electricity(synced_power)
        eng_grades.append(synced_power.evidence_grade)
        com_grades.extend(c.evidence_grade for c in synced_power.tariff_components)
        cost_items.append(
            CostLineItem(
                cost_id="rag_pipeline_direct_electricity",
                category=CostCategory.ELECTRICITY_DIRECT,
                description=f"Metered electricity ({synced_power.site_label})",
                monthly_amount=power_res.monthly_electricity_cost,
                includes_power=False,
                evidence_grade=power_res.audit.lowest_evidence_grade,
            )
        )

    if inp.vector_db_monthly_cost > 0:
        cost_items.append(
            CostLineItem(
                cost_id="rag_vector_db_infrastructure",
                category=CostCategory.SOFTWARE_LICENSING,
                description=f"Vector DB & retrieval cluster ({sizing.vector_index_ram_gb} GiB RAM index)",
                monthly_amount=inp.vector_db_monthly_cost,
                includes_power=False,
                evidence_grade=inp.vector_db_evidence_grade,
            )
        )

    cost_items.extend(inp.additional_cost_items)

    pricing_res = calculate_unit_economics_and_pricing(
        PricingInput(
            scenario_name=inp.scenario_name,
            currency=inp.currency,
            billing_unit_label="1k_rag_queries",
            billable_units_monthly=sizing.monthly_k_queries,
            cost_items=cost_items,
            target_margin_fraction=inp.target_margin_fraction,
            customer_baseline=inp.customer_baseline,
        )
    )
    l2_offer = project_l2_customer_offer(pricing_res)

    rag_million_tokens = sizing.monthly_total_rag_tokens / ONE_MILLION
    int_per_query = (
        quantize_rate(pricing_res.full_delivery_cost_monthly / sizing.monthly_rag_queries)
        if sizing.monthly_rag_queries > 0
        else quantize_rate(Decimal("0"))
    )
    int_per_1m_tokens = (
        quantize_rate(pricing_res.full_delivery_cost_monthly / rag_million_tokens)
        if rag_million_tokens > 0
        else quantize_rate(Decimal("0"))
    )
    price_per_query = (
        quantize_rate(pricing_res.selling_price_monthly / sizing.monthly_rag_queries)
        if sizing.monthly_rag_queries > 0
        else quantize_rate(Decimal("0"))
    )
    price_per_1m_tokens = (
        quantize_rate(pricing_res.selling_price_monthly / rag_million_tokens)
        if rag_million_tokens > 0
        else quantize_rate(Decimal("0"))
    )

    extra_blockers: list[str] = []
    if not sizing.latency_sla_met:
        extra_blockers.append(
            f"RAG end-to-end latency ({sizing.end_to_end_query_latency_ms} ms) exceeds target SLA ({sizing.target_end_to_end_latency_ms} ms)."
        )
    if not inp.customer_baseline.baseline_is_confirmed_invoice:
        extra_blockers.append("Customer baseline is unconfirmed (requires verified customer invoice).")
    if not pricing_res.is_customer_savings_positive:
        extra_blockers.append("Indicative selling price yields non-positive customer savings.")

    governance = evaluate_governance_gates(
        math_ok=True,
        engineering_evidence_grades=eng_grades,
        commercial_evidence_grades=com_grades,
        extra_blockers=extra_blockers or None,
    )
    audit = build_audit_record(
        module="workloads.rag_pipeline.run_rag_workload",
        input_payload=inp,
        evidence_grades=eng_grades + com_grades,
        disclosure_tier=DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
        warnings=sizing.audit.warnings + pricing_res.audit.warnings,
    )

    return RAGWorkloadResultL4(
        scenario_name=inp.scenario_name,
        sizing=sizing,
        rental_economics=rental_res,
        power_economics=power_res,
        pricing_l4=pricing_res,
        customer_offer_l2=l2_offer,
        internal_cost_per_query=int_per_query,
        internal_cost_per_1m_rag_tokens=int_per_1m_tokens,
        proposed_price_per_query=price_per_query,
        proposed_price_per_1m_rag_tokens=price_per_1m_tokens,
        production_commitment_authorized=False,
        capex_commitment_authorized=False,
        governance=governance,
        audit=audit,
    )


def project_rag_workload_l2(res: RAGWorkloadResultL4) -> RAGWorkloadOfferL2:
    """Strictly project a RAG workload result to L2 Customer-Authorized disclosure."""
    l2_audit = res.audit.model_copy(
        update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED}
    )
    return RAGWorkloadOfferL2(
        scenario_name=res.scenario_name,
        feasible=res.sizing.compute_sizing.feasible,
        infeasibility_reasons=list(res.sizing.compute_sizing.infeasibility_reasons),
        total_corpus_chunks=res.sizing.total_corpus_chunks,
        vector_index_ram_gb=res.sizing.vector_index_ram_gb,
        monthly_ingestion_gpu_hours=res.sizing.monthly_ingestion_gpu_hours,
        monthly_rag_queries=res.sizing.monthly_rag_queries,
        monthly_k_queries=res.sizing.monthly_k_queries,
        total_tokens_per_query=res.sizing.total_tokens_per_query,
        end_to_end_query_latency_ms=res.sizing.end_to_end_query_latency_ms,
        target_end_to_end_latency_ms=res.sizing.target_end_to_end_latency_ms,
        latency_sla_met=res.sizing.latency_sla_met,
        average_concurrent_queries=res.sizing.average_concurrent_queries,
        peak_concurrent_queries=res.sizing.peak_concurrent_queries,
        combined_pipeline_vram_gb=res.sizing.combined_pipeline_vram_gb,
        recommended_gpu_sku=res.sizing.compute_sizing.sku_name,
        total_allocated_gpus=res.sizing.compute_sizing.total_allocated_gpus,
        allocated_servers=res.sizing.compute_sizing.allocated_servers,
        proposed_price_per_query=res.proposed_price_per_query,
        proposed_price_per_1m_rag_tokens=res.proposed_price_per_1m_rag_tokens,
        customer_offer_l2=res.customer_offer_l2,
        governance=res.governance,
        audit=l2_audit,
    )
