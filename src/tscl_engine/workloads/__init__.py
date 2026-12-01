"""Workload-specific calculation modules connected to tscl_engine compute, power, and commercial engines.

Covers:
- Voice AI (real-time STT + LLM + TTS pipeline)
- Enterprise LLM Inference (token volume, Little's Law concurrency, transformer KV-cache physics)
- RAG & Document Intelligence (corpus chunking, Vector DB RAM, ingestion, retrieval/rerank, generation)
"""

from tscl_engine.workloads.llm_inference import (
    LLMInferenceOfferL2,
    LLMInferenceSizingInput,
    LLMInferenceSizingResult,
    LLMInferenceWorkloadInput,
    LLMInferenceWorkloadResultL4,
    PRECISION_DEFAULT_BYTES,
    project_llm_inference_l2,
    run_llm_inference_workload,
    size_llm_inference_workload,
)
from tscl_engine.workloads.rag_pipeline import (
    RAGSizingInput,
    RAGSizingResult,
    RAGWorkloadInput,
    RAGWorkloadOfferL2,
    RAGWorkloadResultL4,
    project_rag_workload_l2,
    run_rag_workload,
    size_rag_workload,
)
from tscl_engine.workloads.voice_ai_workload import (
    VoiceAIWorkloadInput,
    VoiceAIWorkloadOfferL2,
    VoiceAIWorkloadResultL4,
    VoiceAIWorkloadSizingInput,
    VoiceAIWorkloadSizingResult,
    project_voice_ai_workload_l2,
    run_voice_ai_workload,
    size_voice_ai_workload,
)

__all__ = [
    "LLMInferenceOfferL2",
    "LLMInferenceSizingInput",
    "LLMInferenceSizingResult",
    "LLMInferenceWorkloadInput",
    "LLMInferenceWorkloadResultL4",
    "PRECISION_DEFAULT_BYTES",
    "RAGSizingInput",
    "RAGSizingResult",
    "RAGWorkloadInput",
    "RAGWorkloadOfferL2",
    "RAGWorkloadResultL4",
    "VoiceAIWorkloadInput",
    "VoiceAIWorkloadOfferL2",
    "VoiceAIWorkloadResultL4",
    "VoiceAIWorkloadSizingInput",
    "VoiceAIWorkloadSizingResult",
    "project_llm_inference_l2",
    "project_rag_workload_l2",
    "project_voice_ai_workload_l2",
    "run_llm_inference_workload",
    "run_rag_workload",
    "run_voice_ai_workload",
    "size_llm_inference_workload",
    "size_rag_workload",
    "size_voice_ai_workload",
]
