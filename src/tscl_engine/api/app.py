"""Workstream C: Versioned FastAPI v1 REST interface for TharScale tscl_engine.

Enforces Pydantic v2 contracts, structured error handling, and strict L2 vs L4 disclosure
separation so internal delivery costs and margins never leak to customer-facing routes.
"""

from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import Field

from tscl_engine import __engine_name__, __platform__, __version__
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
    VoiceAIPilotInput,
    VoiceAIPilotResult,
    run_voice_ai_pilot_workflow,
)


class HealthResponse(StrictModel):
    status: str
    platform: str
    engine: str
    engine_version: str
    api_version: str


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


def create_app() -> FastAPI:
    """Create and configure the versioned TharScale FastAPI application."""
    app = FastAPI(
        title="TharScale Calculation Engine API (tscl_engine)",
        description=(
            "Variable-driven, independently testable engineering and commercial calculation API "
            "for Thar Sovereign Compute Labs Pvt. Ltd. (TSCL). Enforces E0-E5 evidence tracking, "
            "4-gate governance statuses, and strict L2 vs L4 disclosure separation."
        ),
        version=__version__,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(ValueError)
    async def _value_error_handler(_request: Request, exc: ValueError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={"error_type": "DomainValidationError", "detail": str(exc)},
        )

    @app.get("/health", response_model=HealthResponse, tags=["System"])
    def health() -> HealthResponse:
        return HealthResponse(
            status="ok",
            platform=__platform__,
            engine=__engine_name__,
            engine_version=__version__,
            api_version="v1",
        )

    v1 = APIRouter(prefix="/api/v1")

    @v1.post("/compute/size", response_model=ComputeSizingResult, tags=["Compute"])
    def api_compute_size(req: ComputeSizeRequest) -> ComputeSizingResult:
        return size_gpu_capacity(req.gpu, req.workload)

    @v1.post("/compute/rank", response_model=list[ComputeSizingResult], tags=["Compute"])
    def api_compute_rank(req: ComputeRankRequest) -> list[ComputeSizingResult]:
        return rank_candidate_gpus(req.candidates, req.workload)

    @v1.post("/power/calculate", response_model=PowerCalculationResult, tags=["Power"])
    def api_power_calculate(req: PowerCalculationInput) -> PowerCalculationResult:
        return calculate_power_and_electricity(req)

    @v1.post("/commercial/rental", response_model=ComputeRentalResult, tags=["Commercial (L4)"])
    def api_commercial_rental(req: ComputeRentalInput) -> ComputeRentalResult:
        return calculate_compute_rental(req)

    @v1.post("/commercial/price", response_model=PricingResult, tags=["Commercial (L4)"])
    def api_commercial_price(req: PricingInput) -> PricingResult:
        return calculate_unit_economics_and_pricing(req)

    @v1.post("/commercial/offer-l2", response_model=CustomerOfferProjection, tags=["Customer Offer (L2)"])
    def api_commercial_offer_l2(req: PricingInput) -> CustomerOfferProjection:
        return project_l2_customer_offer(calculate_unit_economics_and_pricing(req))

    @v1.post("/commercial/financials", response_model=FinancialFeasibilityResult, tags=["Commercial (L4)"])
    def api_commercial_financials(req: FinancialFeasibilityInput) -> FinancialFeasibilityResult:
        return calculate_financial_feasibility(req)

    @v1.post("/commercial/scenarios/compare", response_model=ScenarioComparisonResult, tags=["Scenarios (L4)"])
    def api_scenarios_compare(req: list[PricingInput]) -> ScenarioComparisonResult:
        return compare_scenarios(req)

    @v1.post("/commercial/scenarios/sensitivity", response_model=SensitivityMatrixResult, tags=["Scenarios (L4)"])
    def api_scenarios_sensitivity(req: SensitivityRequest) -> SensitivityMatrixResult:
        return run_cost_margin_sensitivity(
            req.base_input,
            cost_multipliers=req.cost_multipliers,
            margin_targets=req.margin_targets,
        )

    @v1.post("/workflows/voice-ai-pilot", response_model=VoiceAIPilotResult, tags=["Voice AI Pilot (L4)"])
    def api_voice_ai_pilot_l4(req: VoiceAIPilotInput) -> VoiceAIPilotResult:
        return run_voice_ai_pilot_workflow(req)

    @v1.post(
        "/workflows/voice-ai-pilot/offer-l2",
        response_model=VoiceAICustomerOfferResponse,
        tags=["Customer Offer (L2)"],
    )
    def api_voice_ai_pilot_l2(req: VoiceAIPilotInput) -> VoiceAICustomerOfferResponse:
        res = run_voice_ai_pilot_workflow(req)
        l2_audit = res.audit.model_copy(update={"disclosure_tier": DisclosureTier.L2_CUSTOMER_AUTHORIZED})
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

    app.include_router(v1)
    return app


app = create_app()
