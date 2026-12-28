"""Estado de la configuración inicial y de Postgres."""

from __future__ import annotations

import os

from fastapi import APIRouter, Query

from ..core import GraphRAG
from ..registry import sanitize_ws
from ..store import GLOBAL
from .common import allowed_workspace, database_info, need_db
from .settings_view import connection_summary, settings_view


def _service_info() -> dict:
    """Ajustes del proceso que no se cambian desde la interfaz (variables del servicio)."""
    from lightrag.api import __api_version__

    def env_int(key: str, default: int | None) -> int | None:
        raw = (os.getenv(key) or "").strip()
        if raw.lower() in ("none", "0"):
            return None
        try:
            return int(raw) if raw else default
        except ValueError:
            return default

    return {
        "version": __api_version__,
        "max_upload_size": env_int("MAX_UPLOAD_SIZE", 104857600),
        "vector_index_type": os.getenv("POSTGRES_VECTOR_INDEX_TYPE") or "HNSW",
        "hnsw_m": env_int("POSTGRES_HNSW_M", 16),
        "hnsw_ef": env_int("POSTGRES_HNSW_EF", 64),
        "max_extract_input_tokens": env_int("MAX_EXTRACT_INPUT_TOKENS", 20480),
    }


def status_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store, registry = gr.store, gr.registry

    @router.get(
        "/setup/status",
        summary="Estado de la configuración inicial",
        description="Dice si Postgres responde, qué falta por configurar y qué límites tiene el servicio. Es lo que lee la interfaz al arrancar.",
    )
    async def setup_status():
        from lightrag.api import utils_api

        db = await database_info(gr)
        view = await settings_view(gr, GLOBAL)
        conns = {
            cid: connection_summary(view, cid) for cid in ("llm", "embedding", "rerank")
        }
        default_ok = gr.default_workspace in registry.entries
        return {
            "database": db,
            "app_secret": store.box.available,
            "auth": {
                "accounts": bool(utils_api.auth_configured),
                "api_key": bool(gr.master_api_key),
            },
            "default_workspace": gr.default_workspace,
            "ready_workspaces": sorted(registry.entries),
            "errors": registry.errors,
            "connections": conns,
            "needs_setup": not default_ok
            or conns["llm"]["state"] == "none"
            or conns["embedding"]["state"] == "none",
            "workspace_count": len(await gr.all_workspace_ids()),
            "service": _service_info(),
        }

    @router.get(
        "/storage/status",
        summary="Postgres, extensiones y tablas",
        description="Estado de la base de datos, versión de la extensión vector y filas que tiene el workspace en cada tabla.",
    )
    async def storage_status(
        workspace: str | None = Query(
            None, description="Sin él, el workspace por defecto."
        ),
    ):
        need_db(gr)
        ws = allowed_workspace(sanitize_ws(workspace)) or gr.default_workspace
        pool = store.pool
        tables = await pool.fetch(
            "SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND (tablename LIKE 'lightrag_%' OR tablename LIKE 'graphrag_%') ORDER BY tablename"
        )
        out = []
        for r in tables:
            name = r["tablename"]
            has_ws = await pool.fetchval(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema = current_schema() AND table_name=$1 AND column_name='workspace'",
                name,
            )
            if name == "lightrag_config":
                # sus filas llevan el workspace en el id («<ws>/…»), no en la columna
                n = await pool.fetchval(
                    f"SELECT count(*) FROM {name} WHERE left(id, $2) = $1",
                    ws + "/",
                    len(ws) + 1,
                )
            else:
                n = (
                    await pool.fetchval(
                        f"SELECT count(*) FROM {name} WHERE workspace=$1", ws
                    )
                    if has_ws
                    else await pool.fetchval(f"SELECT count(*) FROM {name}")
                )
            out.append({"table": name, "rows": n, "per_workspace": bool(has_ws)})
        entry = registry.entries.get(ws)
        return {
            "database": await database_info(gr),
            "workspace": ws,
            "tables": out,
            "storages": {
                k: getattr(entry.args, k, None)
                for k in (
                    "kv_storage",
                    "vector_storage",
                    "graph_storage",
                    "doc_status_storage",
                )
            }
            if entry
            else None,
        }

    return router
