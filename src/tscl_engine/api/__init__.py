"""FastAPI v1 application package."""

from tscl_engine.api.app import app, create_app
from tscl_engine.api.auth import (
    AuthConfig,
    AuthPrincipal,
    AuthSessionResponse,
    Role,
    require_engineer_or_founder,
    require_founder_l4,
    resolve_principal,
)

__all__ = [
    "AuthConfig",
    "AuthPrincipal",
    "AuthSessionResponse",
    "Role",
    "app",
    "create_app",
    "require_engineer_or_founder",
    "require_founder_l4",
    "resolve_principal",
]
