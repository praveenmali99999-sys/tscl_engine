"""Workstream C & WS-04: Hardened versioned FastAPI v1 REST interface for TharScale tscl_engine.

Enforces:
- Pydantic v2 strict contracts and sanitized error handling (zero confidential echo on L2).
- Server-side fail-closed authentication and least-privilege RBAC for all L4 Founder endpoints.
- Defense-in-depth middleware: security response headers, request body size limits,
  per-client sliding-window rate limiting, tightened local-only CORS, and safe 500 handling.
"""

from __future__ import annotations

import math
import threading
import time
from collections import deque
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import Field
from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from tscl_engine import __engine_name__, __platform__, __version__
from tscl_engine.api.auth import (
    API_KEY_HEADER_NAME,
    AuthConfig,
    AuthPrincipal,
    AuthSessionResponse,
    Role,
    log_security_audit,
    require_founder_l4,
    resolve_principal,
)
from tscl_engine.commercial import (
    ComputeRentalInput,
    ComputeRentalResult,
    CustomerOfferProjection,
    FinancialFeasibilityInput,
    FinancialFeasibilityResult,
    PricingInput,
    PricingResult,
    ScenarioComparisonResult,
    SensitivityMatrixResult,
    calculate_compute_rental,
    calculate_financial_feasibility,
    calculate_unit_economics_and_pricing,
    compare_scenarios,
    project_l2_customer_offer,
    run_cost_margin_sensitivity,
)
from tscl_engine.compute import rank_candidate_gpus, size_gpu_capacity
from tscl_engine.core import (
    AuditRecord,
    ComputeSizingResult,
    DisclosureTier,
    GPUSpec,
    PowerCalculationInput,
    PowerCalculationResult,
    StrictModel,
    ValidationGateStatus,
    WorkloadRequirement,
)
from tscl_engine.power import calculate_power_and_electricity
from tscl_engine.workflows import (
    ComputeEconomicsAuditClientReportL2,
    ComputeEconomicsAuditInput,
    ComputeEconomicsAuditResultL4,
    VoiceAIPilotInput,
    VoiceAIPilotResult,
    project_compute_audit_l2_report,
    run_compute_economics_audit,
    run_voice_ai_pilot_workflow,
)
from tscl_engine.workloads import (
    LLMInferenceOfferL2,
    LLMInferenceSizingInput,
    LLMInferenceSizingResult,
    LLMInferenceWorkloadInput,
    LLMInferenceWorkloadResultL4,
    RAGSizingInput,
    RAGSizingResult,
    RAGWorkloadInput,
    RAGWorkloadOfferL2,
    RAGWorkloadResultL4,
    VoiceAIWorkloadInput,
    VoiceAIWorkloadOfferL2,
    VoiceAIWorkloadResultL4,
    VoiceAIWorkloadSizingInput,
    VoiceAIWorkloadSizingResult,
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

DEFAULT_MAX_REQUEST_BODY_BYTES = 512 * 1024  # 512 KB
DEFAULT_RATE_LIMIT_PER_MINUTE = 120
DEFAULT_CORS_ORIGINS: tuple[str, ...] = (
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)

L2_OFFER_ROUTES: frozenset[str] = frozenset(
    {
        "/api/v1/commercial/offer-l2",
        "/api/v1/workflows/voice-ai-pilot/offer-l2",
        "/api/v1/workflows/compute-economics-audit/client-report-l2",
        "/api/v1/workloads/voice-ai/offer-l2",
        "/api/v1/workloads/llm-inference/offer-l2",
        "/api/v1/workloads/rag/offer-l2",
    }
)

ROUTE_DISCLOSURE_TIERS: dict[str, DisclosureTier] = {
    "/health": DisclosureTier.L1_PUBLIC,
    "/api/v1/auth/session": DisclosureTier.L1_PUBLIC,
    "/api/v1/commercial/offer-l2": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    "/api/v1/workflows/voice-ai-pilot/offer-l2": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    "/api/v1/workflows/compute-economics-audit/client-report-l2": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    "/api/v1/workloads/voice-ai/offer-l2": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    "/api/v1/workloads/llm-inference/offer-l2": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    "/api/v1/workloads/rag/offer-l2": DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    "/api/v1/compute/size": DisclosureTier.L3_INTERNAL_ENGINEERING,
    "/api/v1/compute/rank": DisclosureTier.L3_INTERNAL_ENGINEERING,
    "/api/v1/power/calculate": DisclosureTier.L3_INTERNAL_ENGINEERING,
    "/api/v1/workloads/voice-ai/size": DisclosureTier.L3_INTERNAL_ENGINEERING,
    "/api/v1/workloads/llm-inference/size": DisclosureTier.L3_INTERNAL_ENGINEERING,
    "/api/v1/workloads/rag/size": DisclosureTier.L3_INTERNAL_ENGINEERING,
    "/api/v1/commercial/rental": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/commercial/price": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/commercial/financials": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/commercial/scenarios/compare": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/commercial/scenarios/sensitivity": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/workflows/voice-ai-pilot": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/workflows/compute-economics-audit": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/workloads/voice-ai": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/workloads/llm-inference": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
    "/api/v1/workloads/rag": DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
}

NO_STORE_ROUTES: frozenset[str] = frozenset(
    {
        "/api/v1/auth/session",
        "/api/v1/commercial/rental",
        "/api/v1/commercial/price",
        "/api/v1/commercial/financials",
        "/api/v1/commercial/scenarios/compare",
        "/api/v1/commercial/scenarios/sensitivity",
        "/api/v1/workflows/voice-ai-pilot",
        "/api/v1/workflows/compute-economics-audit",
        "/api/v1/workloads/voice-ai",
        "/api/v1/workloads/llm-inference",
        "/api/v1/workloads/rag",
    }
)

CONFIDENTIAL_L2_ERROR_TOKENS: tuple[str, ...] = (
    "cost",
    "margin",
    "rental",
    "hourly_rate",
    "fx_rate",
    "rate_currency",
    "discount",
    "egress",
    "platform_fee",
    "provider",
    "power_input",
    "includes_power",
    "monthly_amount",
    "billed_hours",
    "capex",
    "opex",
    "debt",
    "equity",
    "tariff",
    "pricing",
    "delivery",
    "vendor",
    "vector_db",
)


def _normalize_path(path: str) -> str:
    if path != "/" and path.endswith("/"):
        return path.rstrip("/")
    return path


def _route_disclosure_tier(path: str) -> DisclosureTier:
    return ROUTE_DISCLOSURE_TIERS.get(_normalize_path(path), DisclosureTier.L1_PUBLIC)


def _requires_no_store(path: str) -> bool:
    normalized = _normalize_path(path)
    return (
        normalized in NO_STORE_ROUTES
        or _route_disclosure_tier(normalized) == DisclosureTier.L4_CONFIDENTIAL_FOUNDER
    )


def _is_confidential_l2_validation_error(loc: list[Any], msg: str, err_type: str) -> bool:
    """Return True if a validation error could reveal confidential commercial fields/values."""
    if len(loc) <= 1 or err_type == "value_error":
        return True
    loc_text = " ".join(str(part).lower() for part in loc)
    msg_text = msg.lower()
    return any(
        token in loc_text or token in msg_text for token in CONFIDENTIAL_L2_ERROR_TOKENS
    )


class SecurityHeadersMiddleware:
    """Outermost ASGI middleware enforcing security headers and safe generic 500 fallback."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "/")
        method = scope.get("method", "UNKNOWN")
        tier = _route_disclosure_tier(path)
        no_store = _requires_no_store(path)
        response_started = False

        async def send_with_headers(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
                headers = MutableHeaders(scope=message)
                headers["X-Content-Type-Options"] = "nosniff"
                headers["X-Frame-Options"] = "DENY"
                headers["Referrer-Policy"] = "no-referrer"
                headers["X-Disclosure-Tier"] = tier.value
                if no_store:
                    headers["Cache-Control"] = "no-store"
            await send(message)

        try:
            await self.app(scope, receive, send_with_headers)
        except Exception:
            log_security_audit(
                method=method,
                route=_normalize_path(path),
                role=Role.ANONYMOUS,
                decision="DENY",
                status_code=500,
                reason="unhandled_internal_error",
            )
            if response_started:
                return
            response = JSONResponse(
                status_code=500,
                content={
                    "error_type": "InternalServerError",
                    "detail": "An unexpected internal error occurred.",
                },
            )
            await response(scope, receive, send_with_headers)


class RequestSizeLimitMiddleware:
    """Pure ASGI middleware enforcing a strict request body byte limit (HTTP 413)."""

    def __init__(self, app: ASGIApp, max_body_bytes: int = DEFAULT_MAX_REQUEST_BODY_BYTES) -> None:
        if max_body_bytes <= 0:
            raise ValueError("max_body_bytes must be a positive integer.")
        self.app = app
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        path = _normalize_path(scope.get("path", "/"))

        # Inspect Content-Length header first for immediate rejection.
        for key, value in scope.get("headers", []):
            if key.lower() == b"content-length":
                try:
                    declared_length = int(value.decode("ascii").strip())
                except (UnicodeDecodeError, ValueError):
                    response = JSONResponse(
                        status_code=400,
                        content={
                            "error_type": "BadRequest",
                            "detail": "Invalid Content-Length header.",
                        },
                    )
                    await response(scope, receive, send)
                    return
                if declared_length < 0:
                    response = JSONResponse(
                        status_code=400,
                        content={
                            "error_type": "BadRequest",
                            "detail": "Invalid Content-Length header.",
                        },
                    )
                    await response(scope, receive, send)
                    return
                if declared_length > self.max_body_bytes:
                    log_security_audit(
                        method=method,
                        route=path,
                        role=Role.ANONYMOUS,
                        decision="DENY",
                        status_code=413,
                        reason="request_body_too_large",
                    )
                    response = JSONResponse(
                        status_code=413,
                        content={
                            "error_type": "PayloadTooLarge",
                            "detail": "Request payload exceeds the maximum allowed size.",
                        },
                    )
                    await response(scope, receive, send)
                    return

        if method in ("GET", "HEAD", "OPTIONS"):
            await self.app(scope, receive, send)
            return

        # Stream-verify actual body bytes to prevent chunked/forged Content-Length bypass.
        chunks: list[bytes] = []
        total_bytes = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            if message["type"] != "http.request":
                continue
            chunk = message.get("body", b"")
            total_bytes += len(chunk)
            if total_bytes > self.max_body_bytes:
                log_security_audit(
                    method=method,
                    route=path,
                    role=Role.ANONYMOUS,
                    decision="DENY",
                    status_code=413,
                    reason="request_body_too_large",
                )
                response = JSONResponse(
                    status_code=413,
                    content={
                        "error_type": "PayloadTooLarge",
                        "detail": "Request payload exceeds the maximum allowed size.",
                    },
                )
                await response(scope, receive, send)
                return
            if chunk:
                chunks.append(chunk)
            if not message.get("more_body", False):
                break

        full_body = b"".join(chunks)
        body_sent = False

        async def replay_receive() -> Message:
            nonlocal body_sent
            if not body_sent:
                body_sent = True
                return {"type": "http.request", "body": full_body, "more_body": False}
            return {"type": "http.request", "body": b"", "more_body": False}

        await self.app(scope, replay_receive, send)


class RateLimitMiddleware:
    """In-memory per-client-IP sliding-window rate limiter (HTTP 429)."""

    def __init__(
        self,
        app: ASGIApp,
        rate_limit_per_minute: int = DEFAULT_RATE_LIMIT_PER_MINUTE,
        window_seconds: float = 60.0,
    ) -> None:
        if rate_limit_per_minute <= 0:
            raise ValueError("rate_limit_per_minute must be a positive integer.")
        self.app = app
        self.rate_limit_per_minute = rate_limit_per_minute
        self.window_seconds = window_seconds
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def _client_key(self, scope: Scope) -> str:
        client = scope.get("client")
        if client and len(client) >= 1 and client[0]:
            return str(client[0])
        return "unknown"

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        if method == "OPTIONS":
            await self.app(scope, receive, send)
            return

        client_key = self._client_key(scope)
        now = time.monotonic()
        cutoff = now - self.window_seconds

        retry_after: int | None = None
        with self._lock:
            bucket = self._buckets.get(client_key)
            if bucket is None:
                bucket = deque()
                self._buckets[client_key] = bucket

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.rate_limit_per_minute:
                retry_after = max(1, math.ceil(self.window_seconds - (now - bucket[0])))
            else:
                bucket.append(now)

        if retry_after is not None:
            log_security_audit(
                method=method,
                route=_normalize_path(scope.get("path", "/")),
                role=Role.ANONYMOUS,
                decision="DENY",
                status_code=429,
                reason="rate_limit_exceeded",
            )
            response = JSONResponse(
                status_code=429,
                content={
                    "error_type": "RateLimitExceeded",
                    "detail": "Rate limit exceeded. Please retry later.",
                },
                headers={"Retry-After": str(retry_after)},
            )
            await response(scope, receive, send)
            return

        await self.app(scope, receive, send)


class HealthResponse(StrictModel):
    status: str
    platform: str
    engine: str
    engine_version: str
    api_version: str
    l4_auth_enforced: bool = True


class ComputeSizeRequest(StrictModel):
    gpu: GPUSpec
    workload: WorkloadRequirement


class ComputeRankRequest(StrictModel):
    candidates: list[GPUSpec] = Field(min_length=1)
    workload: WorkloadRequirement


class SensitivityRequest(StrictModel):
    base_input: PricingInput
    cost_multipliers: list[Decimal] = Field(min_length=1)
    margin_targets: list[Decimal] = Field(min_length=1)


class VoiceAICustomerOfferResponse(StrictModel):
    """Strict L2 customer-facing Voice AI response with zero internal cost/margin fields."""

    scenario_name: str
    disclosure_tier: DisclosureTier = DisclosureTier.L2_CUSTOMER_AUTHORIZED
    feasible: bool
    infeasibility_reasons: list[str]
    average_concurrent_streams: Decimal
    peak_concurrent_streams: int
    recommended_gpu_sku: str
    total_allocated_gpus: int
    allocated_servers: int
    customer_offer_l2: CustomerOfferProjection | None
    governance: ValidationGateStatus
    audit: AuditRecord


def create_app(
    *,
    auth_config: AuthConfig | None = None,
    founder_token: str | None = None,
    engineer_token: str | None = None,
    customer_token: str | None = None,
    max_request_body_bytes: int = DEFAULT_MAX_REQUEST_BODY_BYTES,
    rate_limit_per_minute: int = DEFAULT_RATE_LIMIT_PER_MINUTE,
    cors_allowed_origins: list[str] | None = None,
) -> FastAPI:
    """Create and configure the security-hardened versioned TharScale FastAPI application."""
    resolved_auth_config = (
        auth_config
        if auth_config is not None
        else AuthConfig.from_env(
            founder_token=founder_token,
            engineer_token=engineer_token,
            customer_token=customer_token,
        )
    )

    allowed_origins = list(
        cors_allowed_origins if cors_allowed_origins is not None else DEFAULT_CORS_ORIGINS
    )
    if "*" in allowed_origins:
        raise ValueError("Wildcard CORS origins ('*') are prohibited for TSCL API deployments.")

    app = FastAPI(
        title="TharScale Calculation Engine API (tscl_engine)",
        description=(
            "Variable-driven, independently testable engineering and commercial calculation API "
            "for Thar Sovereign Compute Labs Pvt. Ltd. (TSCL). Enforces E0-E5 evidence tracking, "
            "4-gate governance statuses, server-side fail-closed L4 RBAC, and strict L2 vs L4 "
            "disclosure separation."
        ),
        version=__version__,
    )
    app.state.auth_config = resolved_auth_config

    # Middleware stack (added inner -> outer; last added executes first).
    app.add_middleware(
        RequestSizeLimitMiddleware,
        max_body_bytes=max_request_body_bytes,
    )
    app.add_middleware(
        RateLimitMiddleware,
        rate_limit_per_minute=rate_limit_per_minute,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "Authorization", API_KEY_HEADER_NAME],
    )
    app.add_middleware(SecurityHeadersMiddleware)

    @app.exception_handler(RequestValidationError)
    async def _validation_error_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        path = _normalize_path(request.url.path)
        if _route_disclosure_tier(path) == DisclosureTier.L4_CONFIDENTIAL_FOUNDER:
            # FastAPI parses raw JSON before running route dependencies; enforce L4 RBAC
            # here so malformed JSON from unauthorized callers still returns 401/403.
            try:
                require_founder_l4(request, resolve_principal(request))
            except HTTPException as auth_exc:
                return JSONResponse(
                    status_code=auth_exc.status_code,
                    content={"detail": auth_exc.detail},
                    headers=dict(auth_exc.headers or {}),
                )

        is_l2 = path in L2_OFFER_ROUTES
        sanitized_errors: list[dict[str, object]] = []
        for err in exc.errors():
            raw_loc = list(err.get("loc", []))
            raw_msg = str(err.get("msg", "Invalid input."))
            err_type = str(err.get("type", "value_error"))
            if is_l2 and _is_confidential_l2_validation_error(raw_loc, raw_msg, err_type):
                sanitized_errors.append(
                    {
                        "type": "validation_error",
                        "loc": ["body", "redacted_parameter"],
                        "msg": "Invalid request parameter.",
                    }
                )
            else:
                sanitized_errors.append(
                    {
                        "type": err_type,
                        "loc": [str(part) for part in raw_loc],
                        "msg": raw_msg,
                    }
                )
        return JSONResponse(
            status_code=422,
            content={"error_type": "ValidationError", "detail": sanitized_errors},
        )

    @app.exception_handler(ValueError)
    async def _value_error_handler(request: Request, exc: ValueError) -> JSONResponse:
        path = _normalize_path(request.url.path)
        if path in L2_OFFER_ROUTES:
            return JSONResponse(
                status_code=422,
                content={
                    "error_type": "ValidationError",
                    "detail": "Invalid request parameters for L2 customer offer.",
                },
            )
        return JSONResponse(
            status_code=422,
            content={"error_type": "DomainValidationError", "detail": str(exc)},
        )

    @app.exception_handler(Exception)
    async def _generic_exception_handler(request: Request, _exc: Exception) -> JSONResponse:
        log_security_audit(
            method=request.method,
            route=_normalize_path(request.url.path),
            role=Role.ANONYMOUS,
            decision="DENY",
            status_code=500,
            reason="unhandled_internal_error",
        )
        return JSONResponse(
            status_code=500,
            content={
                "error_type": "InternalServerError",
                "detail": "An unexpected internal error occurred.",
            },
        )

    @app.get("/health", response_model=HealthResponse, tags=["System (L1)"])
    def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            platform=__platform__,
            engine=__engine_name__,
            engine_version=__version__,
            api_version="v1",
            l4_auth_enforced=True,
        )

    v1 = APIRouter(prefix="/api/v1")

    @v1.get("/auth/session", response_model=AuthSessionResponse, tags=["Auth (L1)"])
    def api_auth_session(
        principal: AuthPrincipal = Depends(resolve_principal),
    ) -> AuthSessionResponse:
        return AuthSessionResponse(
            role=principal.role,
            max_disclosure_tier=principal.max_disclosure_tier,
            authenticated=principal.authenticated,
            actor_id=principal.actor_id,
            l4_access_granted=(
                principal.authenticated and principal.role == Role.FOUNDER_L4
            ),
        )

    # ------------------------------------------------------------------
    # L3 Engineering routes (non-confidential sizing & thermal physics)
    # ------------------------------------------------------------------

    @v1.post("/compute/size", response_model=ComputeSizingResult, tags=["Compute (L3)"])
    def api_compute_size(req: ComputeSizeRequest) -> ComputeSizingResult:
        return size_gpu_capacity(req.gpu, req.workload)

    @v1.post("/compute/rank", response_model=list[ComputeSizingResult], tags=["Compute (L3)"])
    def api_compute_rank(req: ComputeRankRequest) -> list[ComputeSizingResult]:
        return rank_candidate_gpus(req.candidates, req.workload)

    @v1.post("/power/calculate", response_model=PowerCalculationResult, tags=["Power (L3)"])
    def api_power_calculate(req: PowerCalculationInput) -> PowerCalculationResult:
        return calculate_power_and_electricity(req)

    @v1.post(
        "/workloads/voice-ai/size",
        response_model=VoiceAIWorkloadSizingResult,
        tags=["Workloads (L3)"],
    )
    def api_workload_voice_ai_size(req: VoiceAIWorkloadSizingInput) -> VoiceAIWorkloadSizingResult:
        return size_voice_ai_workload(req)

    @v1.post(
        "/workloads/llm-inference/size",
        response_model=LLMInferenceSizingResult,
        tags=["Workloads (L3)"],
    )
    def api_workload_llm_inference_size(req: LLMInferenceSizingInput) -> LLMInferenceSizingResult:
        return size_llm_inference_workload(req)

    @v1.post(
        "/workloads/rag/size",
        response_model=RAGSizingResult,
        tags=["Workloads (L3)"],
    )
    def api_workload_rag_size(req: RAGSizingInput) -> RAGSizingResult:
        return size_rag_workload(req)

    # ------------------------------------------------------------------
    # L2 Customer Offer routes (strictly stripped of internal cost/margin)
    # ------------------------------------------------------------------

    @v1.post(
        "/commercial/offer-l2",
        response_model=CustomerOfferProjection,
        tags=["Customer Offer (L2)"],
    )
    def api_commercial_offer_l2(req: PricingInput) -> CustomerOfferProjection:
        return project_l2_customer_offer(calculate_unit_economics_and_pricing(req))

    @v1.post(
        "/workflows/voice-ai-pilot/offer-l2",
        response_model=VoiceAICustomerOfferResponse,
        tags=["Customer Offer (L2)"],
    )
    def api_voice_ai_pilot_l2(req: VoiceAIPilotInput) -> VoiceAICustomerOfferResponse:
        res = run_voice_ai_pilot_workflow(req)
        l2_audit = res.audit.model_copy(
            update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED}
        )
        return VoiceAICustomerOfferResponse(
            scenario_name=res.scenario_name,
            feasible=res.compute_sizing.feasible,
            infeasibility_reasons=res.compute_sizing.infeasibility_reasons,
            average_concurrent_streams=res.average_concurrent_streams,
            peak_concurrent_streams=res.peak_concurrent_streams,
            recommended_gpu_sku=res.compute_sizing.sku_name,
            total_allocated_gpus=res.compute_sizing.total_allocated_gpus,
            allocated_servers=res.compute_sizing.allocated_servers,
            customer_offer_l2=res.customer_offer_l2,
            governance=res.governance,
            audit=l2_audit,
        )

    @v1.post(
        "/workflows/compute-economics-audit/client-report-l2",
        response_model=ComputeEconomicsAuditClientReportL2,
        tags=["Customer Offer (L2)"],
    )
    def api_compute_economics_audit_l2(
        req: ComputeEconomicsAuditInput,
    ) -> ComputeEconomicsAuditClientReportL2:
        return project_compute_audit_l2_report(run_compute_economics_audit(req))

    @v1.post(
        "/workloads/voice-ai/offer-l2",
        response_model=VoiceAIWorkloadOfferL2,
        tags=["Customer Offer (L2)"],
    )
    def api_workload_voice_ai_l2(req: VoiceAIWorkloadInput) -> VoiceAIWorkloadOfferL2:
        return project_voice_ai_workload_l2(run_voice_ai_workload(req))

    @v1.post(
        "/workloads/llm-inference/offer-l2",
        response_model=LLMInferenceOfferL2,
        tags=["Customer Offer (L2)"],
    )
    def api_workload_llm_inference_l2(req: LLMInferenceWorkloadInput) -> LLMInferenceOfferL2:
        return project_llm_inference_l2(run_llm_inference_workload(req))

    @v1.post(
        "/workloads/rag/offer-l2",
        response_model=RAGWorkloadOfferL2,
        tags=["Customer Offer (L2)"],
    )
    def api_workload_rag_l2(req: RAGWorkloadInput) -> RAGWorkloadOfferL2:
        return project_rag_workload_l2(run_rag_workload(req))

    # ------------------------------------------------------------------
    # L4 Confidential Founder routes (strictly protected by Founder RBAC)
    # ------------------------------------------------------------------

    l4_deps = [Depends(require_founder_l4)]

    @v1.post(
        "/commercial/rental",
        response_model=ComputeRentalResult,
        tags=["Commercial (L4)"],
        dependencies=l4_deps,
    )
    def api_commercial_rental(req: ComputeRentalInput) -> ComputeRentalResult:
        return calculate_compute_rental(req)

    @v1.post(
        "/commercial/price",
        response_model=PricingResult,
        tags=["Commercial (L4)"],
        dependencies=l4_deps,
    )
    def api_commercial_price(req: PricingInput) -> PricingResult:
        return calculate_unit_economics_and_pricing(req)

    @v1.post(
        "/commercial/financials",
        response_model=FinancialFeasibilityResult,
        tags=["Commercial (L4)"],
        dependencies=l4_deps,
    )
    def api_commercial_financials(req: FinancialFeasibilityInput) -> FinancialFeasibilityResult:
        return calculate_financial_feasibility(req)

    @v1.post(
        "/commercial/scenarios/compare",
        response_model=ScenarioComparisonResult,
        tags=["Scenarios (L4)"],
        dependencies=l4_deps,
    )
    def api_scenarios_compare(req: list[PricingInput]) -> ScenarioComparisonResult:
        return compare_scenarios(req)

    @v1.post(
        "/commercial/scenarios/sensitivity",
        response_model=SensitivityMatrixResult,
        tags=["Scenarios (L4)"],
        dependencies=l4_deps,
    )
    def api_scenarios_sensitivity(req: SensitivityRequest) -> SensitivityMatrixResult:
        return run_cost_margin_sensitivity(
            req.base_input,
            cost_multipliers=req.cost_multipliers,
            margin_targets=req.margin_targets,
        )

    @v1.post(
        "/workflows/voice-ai-pilot",
        response_model=VoiceAIPilotResult,
        tags=["Voice AI Pilot (L4)"],
        dependencies=l4_deps,
    )
    def api_voice_ai_pilot_l4(req: VoiceAIPilotInput) -> VoiceAIPilotResult:
        return run_voice_ai_pilot_workflow(req)

    @v1.post(
        "/workflows/compute-economics-audit",
        response_model=ComputeEconomicsAuditResultL4,
        tags=["Compute Economics Audit (L4)"],
        dependencies=l4_deps,
    )
    def api_compute_economics_audit_l4(
        req: ComputeEconomicsAuditInput,
    ) -> ComputeEconomicsAuditResultL4:
        return run_compute_economics_audit(req)

    @v1.post(
        "/workloads/voice-ai",
        response_model=VoiceAIWorkloadResultL4,
        tags=["Workloads (L4)"],
        dependencies=l4_deps,
    )
    def api_workload_voice_ai_l4(req: VoiceAIWorkloadInput) -> VoiceAIWorkloadResultL4:
        return run_voice_ai_workload(req)

    @v1.post(
        "/workloads/llm-inference",
        response_model=LLMInferenceWorkloadResultL4,
        tags=["Workloads (L4)"],
        dependencies=l4_deps,
    )
    def api_workload_llm_inference_l4(
        req: LLMInferenceWorkloadInput,
    ) -> LLMInferenceWorkloadResultL4:
        return run_llm_inference_workload(req)

    @v1.post(
        "/workloads/rag",
        response_model=RAGWorkloadResultL4,
        tags=["Workloads (L4)"],
        dependencies=l4_deps,
    )
    def api_workload_rag_l4(req: RAGWorkloadInput) -> RAGWorkloadResultL4:
        return run_rag_workload(req)

    app.include_router(v1)
    return app


app = create_app()
