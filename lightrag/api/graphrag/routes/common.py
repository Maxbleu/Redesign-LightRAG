"""Comprobaciones y consultas que comparten varias rutas."""

from __future__ import annotations

import os
import time
from typing import Any

from fastapi import HTTPException

from ..core import GraphRAG
from ..registry import CURRENT_KEY
from ..store import GLOBAL, WS_RE, shown_dsn


def need_db(gr: GraphRAG) -> None:
    """Corta la petición con un 503 si Postgres no responde."""
    if not gr.store.ready:
        raise HTTPException(503, "Postgres no está disponible: revisa DATABASE_URL.")


def allowed_workspace(ws: str | None) -> str | None:
    """Workspace que puede ver la petición.

    Una clave ligada a uno no ve los demás, tampoco pidiéndolos en la ruta o en un parámetro.
    """
    key = CURRENT_KEY.get()
    own = key.get("workspace") if key else None
    if own and ws and ws != own:
        raise HTTPException(403, f"La clave solo da acceso al workspace «{own}».")
    return own or ws


def check_workspace(ws: str, allow_global: bool = False) -> str:
    """Valida el nombre que llega en la ruta y que la clave de la petición pueda verlo."""
    if allow_global and ws == GLOBAL:
        return ws
    if not WS_RE.match(ws or ""):
        raise HTTPException(
            400, "Nombre de workspace no válido: usa letras, números y _ (máx. 64)."
        )
    return allowed_workspace(ws)


async def table_exists(pool, name: str) -> bool:
    """LightRAG crea sus tablas al abrir el primer workspace: antes de eso no están."""
    return bool(await pool.fetchval("SELECT to_regclass($1) IS NOT NULL", name))


def storage_workspace(storage: Any, fallback: str) -> str:
    """Workspace con el que un almacén de LightRAG guarda de verdad sus filas."""
    return getattr(storage, "workspace", None) or fallback


async def database_info(gr: GraphRAG) -> dict:
    """Si Postgres responde, qué versión es y si tiene la extensión vector."""
    if not gr.store.ready:
        return {"connected": False, "url": shown_dsn(), "error": gr.store.error}
    pool = gr.store.pool
    t0 = time.perf_counter()
    version = await pool.fetchval("SHOW server_version")
    ms = round((time.perf_counter() - t0) * 1000)
    avail = await pool.fetchval(
        "SELECT default_version FROM pg_available_extensions WHERE name='vector'"
    )
    installed = await pool.fetchval(
        "SELECT extversion FROM pg_extension WHERE extname='vector'"
    )
    can_create = await pool.fetchval(
        "SELECT has_schema_privilege(current_schema(), 'CREATE')"
    )
    host = os.getenv("POSTGRES_HOST", "")
    # «16.16 (Ubuntu 16.16-0ubuntu0.24.04.1)»: lo que sigue al número es del empaquetado
    return {
        "connected": True,
        "url": shown_dsn(),
        "server_version": version.split()[0],
        "latency_ms": ms,
        "host": host,
        "can_create": bool(can_create),
        "pgvector_available": avail is not None,
        "pgvector_version": installed or avail,
    }
