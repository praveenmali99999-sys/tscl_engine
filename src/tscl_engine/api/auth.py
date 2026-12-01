"""Server-enforced authentication, least-privilege RBAC, and security audit logging.

Implements fail-closed authentication and role-based access control for TharScale
FastAPI v1 endpoints per TSCL-DPR-20261127 and Issue #12 (WS-04).

Security invariants:
- Fail-closed defaults: unset or blank tokens never match any request.
- Constant-time token verification using ``hmac.compare_digest``.
- Zero trust in client-supplied role or disclosure-tier headers.
- Structured security audit logging that never records raw tokens or request bodies.
"""

from __future__ import annotations

import hmac
import json
import logging
import os
from datetime import datetime, timezone
from enum import StrEnum

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer

from tscl_engine.core import DisclosureTier, StrictModel

SECURITY_AUDIT_LOGGER_NAME = "tscl_engine.api.security_audit"
security_audit_logger = logging.getLogger(SECURITY_AUDIT_LOGGER_NAME)

ENV_FOUNDER_TOKEN = "TSCL_FOUNDER_API_TOKEN"
ENV_ENGINEER_TOKEN = "TSCL_ENGINEER_API_TOKEN"
ENV_CUSTOMER_TOKEN = "TSCL_CUSTOMER_API_TOKEN"

API_KEY_HEADER_NAME = "X-TSCL-API-Key"

_bearer_scheme = HTTPBearer(
    scheme_name="BearerAuth",
    description="Bearer API token issued for an authorized TSCL role.",
    auto_error=False,
)
_api_key_scheme = APIKeyHeader(
    name=API_KEY_HEADER_NAME,
    scheme_name="ApiKeyAuth",
    description="API key header carrying an authorized TSCL role token.",
    auto_error=False,
)


class Role(StrEnum):
    """Least-privilege RBAC roles aligned with TSCL disclosure tiers."""

    ANONYMOUS = "ANONYMOUS"
    CUSTOMER_L2 = "CUSTOMER_L2"
    ENGINEER_L3 = "ENGINEER_L3"
    FOUNDER_L4 = "FOUNDER_L4"


ROLE_MAX_DISCLOSURE_TIER: dict[Role, DisclosureTier] = {
    Role.ANONYMOUS: DisclosureTier.L1_PUBLIC,
    Role.CUSTOMER_L2: DisclosureTier.L2_CUSTOMER_AUTHORIZED,
    Role.ENGINEER_L3: DisclosureTier.L3_INTERNAL_ENGINEERING,
    Role.FOUNDER_L4: DisclosureTier.L4_CONFIDENTIAL_FOUNDER,
}

ROLE_ACTOR_ID: dict[Role, str] = {
    Role.ANONYMOUS: "anonymous",
    Role.CUSTOMER_L2: "customer_l2",
    Role.ENGINEER_L3: "engineer_l3",
    Role.FOUNDER_L4: "founder_l4",
}


class AuthPrincipal(StrictModel):
    """Server-verified caller identity and disclosure ceiling."""

    role: Role
    max_disclosure_tier: DisclosureTier
    authenticated: bool
    actor_id: str


class AuthSessionResponse(StrictModel):
    """Publicly inspectable server-verified session posture (zero secrets)."""

    role: Role
    max_disclosure_tier: DisclosureTier
    authenticated: bool
    actor_id: str
    l4_access_granted: bool


def _normalize_token(raw: str | None) -> str | None:
    """Normalize configured token strings; blank/whitespace values fail closed (None)."""
    if raw is None:
        return None
    stripped = raw.strip()
    return stripped if stripped else None


class AuthConfig:
    """Fail-closed token registry for server-side role verification.

    If tokens are unset or blank, authentication ALWAYS fails closed and no
    anonymous or unknown caller can ever satisfy a protected role requirement.
    """

    def __init__(
        self,
        *,
        founder_token: str | None = None,
        engineer_token: str | None = None,
        customer_token: str | None = None,
    ) -> None:
        self._role_tokens: dict[Role, str | None] = {
            Role.FOUNDER_L4: _normalize_token(founder_token),
            Role.ENGINEER_L3: _normalize_token(engineer_token),
            Role.CUSTOMER_L2: _normalize_token(customer_token),
        }
        configured = [tok for tok in self._role_tokens.values() if tok is not None]
        if len(configured) != len(set(configured)):
            raise ValueError(
                "Distinct non-empty tokens must be configured per role to prevent privilege ambiguity."
            )

    @classmethod
    def from_env(
        cls,
        *,
        founder_token: str | None = None,
        engineer_token: str | None = None,
        customer_token: str | None = None,
    ) -> AuthConfig:
        """Create AuthConfig from explicit values or TSCL_* environment variables.

        When any explicit token argument is provided, only explicit arguments are used
        to avoid accidental inheritance of unrelated process environment variables.
        """
        explicit_mode = any(
            tok is not None for tok in (founder_token, engineer_token, customer_token)
        )
        if explicit_mode:
            return cls(
                founder_token=founder_token,
                engineer_token=engineer_token,
                customer_token=customer_token,
            )
        return cls(
            founder_token=os.getenv(ENV_FOUNDER_TOKEN),
            engineer_token=os.getenv(ENV_ENGINEER_TOKEN),
            customer_token=os.getenv(ENV_CUSTOMER_TOKEN),
        )

    def authenticate_token(self, candidate_token: str | None) -> AuthPrincipal:
        """Verify candidate token in constant time and return server-verified principal."""
        normalized_candidate = _normalize_token(candidate_token)
        if normalized_candidate is None:
            return anonymous_principal()

        candidate_bytes = normalized_candidate.encode("utf-8")
        matched_role: Role | None = None

        # Evaluate every role slot in constant time without short-circuiting.
        for role in (Role.FOUNDER_L4, Role.ENGINEER_L3, Role.CUSTOMER_L2):
            expected = self._role_tokens[role]
            if expected is None:
                # Constant-time dummy comparison against empty bytes to avoid early exit bias.
                hmac.compare_digest(candidate_bytes, b"")
                continue
            if hmac.compare_digest(candidate_bytes, expected.encode("utf-8")):
                matched_role = role

        if matched_role is None:
            return anonymous_principal()

        return AuthPrincipal(
            role=matched_role,
            max_disclosure_tier=ROLE_MAX_DISCLOSURE_TIER[matched_role],
            authenticated=True,
            actor_id=ROLE_ACTOR_ID[matched_role],
        )


def anonymous_principal() -> AuthPrincipal:
    """Return the fail-closed unauthenticated L1 anonymous principal."""
    return AuthPrincipal(
        role=Role.ANONYMOUS,
        max_disclosure_tier=DisclosureTier.L1_PUBLIC,
        authenticated=False,
        actor_id=ROLE_ACTOR_ID[Role.ANONYMOUS],
    )


def _extract_request_token(request: Request) -> str | None:
    """Extract a token strictly from ``Authorization: Bearer <token>`` or ``X-TSCL-API-Key``.

    Malformed Authorization headers or conflicting dual headers fail closed (return None).
    Client-supplied role headers (e.g., ``X-Role``, ``X-Disclosure-Tier``) are ignored.
    """
    auth_header = request.headers.get("authorization")
    api_key_header = request.headers.get(API_KEY_HEADER_NAME)

    bearer_token: str | None = None
    if auth_header is not None:
        parts = auth_header.strip().split()
        if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1]:
            return None
        bearer_token = parts[1]

    api_key_token: str | None = None
    if api_key_header is not None:
        stripped = api_key_header.strip()
        if not stripped or any(ch.isspace() for ch in stripped):
            return None
        api_key_token = stripped

    if bearer_token is not None and api_key_token is not None:
        if not hmac.compare_digest(
            bearer_token.encode("utf-8"), api_key_token.encode("utf-8")
        ):
            return None
        return bearer_token

    return bearer_token if bearer_token is not None else api_key_token


def log_security_audit(
    *,
    method: str,
    route: str,
    role: Role,
    decision: str,
    status_code: int,
    reason: str,
) -> None:
    """Emit a structured JSON security audit log record.

    NEVER logs raw tokens, credential headers, or request payloads.
    """
    record = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "method": method,
        "route": route,
        "role": role.value,
        "decision": decision,
        "status_code": status_code,
        "reason": reason,
    }
    level = logging.INFO if decision == "ALLOW" else logging.WARNING
    security_audit_logger.log(level, json.dumps(record, sort_keys=True))


def resolve_principal(
    request: Request,
    _bearer: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    _api_key: str | None = Depends(_api_key_scheme),
) -> AuthPrincipal:
    """Resolve the server-verified caller principal for the current request.

    Always fails closed to ``Role.ANONYMOUS`` when credentials are absent, malformed,
    unconfigured, or invalid.
    """
    auth_config: AuthConfig | None = getattr(request.app.state, "auth_config", None)
    if auth_config is None:
        return anonymous_principal()

    token = _extract_request_token(request)
    return auth_config.authenticate_token(token)


def require_engineer_or_founder(
    request: Request,
    principal: AuthPrincipal = Depends(resolve_principal),
) -> AuthPrincipal:
    """Require authenticated ``ENGINEER_L3`` or ``FOUNDER_L4`` role."""
    if not principal.authenticated:
        log_security_audit(
            method=request.method,
            route=request.url.path,
            role=principal.role,
            decision="DENY",
            status_code=status.HTTP_401_UNAUTHORIZED,
            reason="authentication_required",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required: valid Engineer L3 or Founder L4 credentials must be provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if principal.role not in (Role.ENGINEER_L3, Role.FOUNDER_L4):
        log_security_audit(
            method=request.method,
            route=request.url.path,
            role=principal.role,
            decision="DENY",
            status_code=status.HTTP_403_FORBIDDEN,
            reason="insufficient_role_for_l3",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Engineer L3 or Founder L4 authorization is required.",
        )

    log_security_audit(
        method=request.method,
        route=request.url.path,
        role=principal.role,
        decision="ALLOW",
        status_code=status.HTTP_200_OK,
        reason="l3_or_l4_authorized",
    )
    return principal


def require_founder_l4(
    request: Request,
    principal: AuthPrincipal = Depends(resolve_principal),
) -> AuthPrincipal:
    """Require authenticated ``FOUNDER_L4`` role for all confidential L4 endpoints."""
    if not principal.authenticated:
        log_security_audit(
            method=request.method,
            route=request.url.path,
            role=principal.role,
            decision="DENY",
            status_code=status.HTTP_401_UNAUTHORIZED,
            reason="founder_l4_authentication_required",
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required: valid Founder L4 credentials must be provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if principal.role != Role.FOUNDER_L4:
        log_security_audit(
            method=request.method,
            route=request.url.path,
            role=principal.role,
            decision="DENY",
            status_code=status.HTTP_403_FORBIDDEN,
            reason="insufficient_role_for_l4",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Founder L4 authorization is required for this confidential endpoint.",
        )

    log_security_audit(
        method=request.method,
        route=request.url.path,
        role=principal.role,
        decision="ALLOW",
        status_code=status.HTTP_200_OK,
        reason="founder_l4_authorized",
    )
    return principal
