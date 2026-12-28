"""Rutas propias de GraphRAG, una por tema. Las de LightRAG se mantienen sin cambios."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from ..core import GraphRAG
from .api_keys import api_key_routes
from .connections import connection_routes
from .documents import document_routes
from .graph import graph_routes
from .jobs import job_routes
from .search import search_routes
from .settings import settings_routes
from .status import status_routes
from .workspaces import workspace_routes


def create_graphrag_routes(gr: GraphRAG, combined_auth) -> APIRouter:
    """Todas las rutas propias, con la misma autenticación que las de LightRAG."""
    router = APIRouter(tags=["graphrag"], dependencies=[Depends(combined_auth)])
    for routes in (
        status_routes,
        workspace_routes,
        settings_routes,
        connection_routes,
        job_routes,
        graph_routes,
        api_key_routes,
        search_routes,
        document_routes,
    ):
        router.include_router(routes(gr))
    return router
