"""Claves de API para n8n y otros clientes."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path

from ..core import GraphRAG
from ..registry import sanitize_ws
from .common import need_db
from .models import ApiKeyIn


def api_key_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store = gr.store

    @router.get(
        "/api-keys",
        summary="Claves de API (sin el secreto)",
        description="Nombre, prefijo, alcance y último uso de cada clave. El secreto no se puede recuperar.",
    )
    async def list_keys():
        need_db(gr)
        return {"keys": await store.list_keys()}

    @router.post(
        "/api-keys",
        summary="Crear una clave de API (el secreto se muestra una sola vez)",
        description="Crea una clave para un workspace o para todos, con lectura y escritura o solo lectura. En Postgres solo se guarda su hash.",
    )
    async def create_key(body: ApiKeyIn):
        need_db(gr)
        ws = sanitize_ws(body.workspace)
        row, plain = await store.create_key(body.name.strip(), ws, body.scope)
        return {"key": row, "secret": plain}

    @router.delete(
        "/api-keys/{kid}",
        summary="Revocar una clave de API",
        description="La clave deja de funcionar al momento; como mucho, 30 segundos después.",
    )
    async def delete_key(kid: Annotated[str, Path(description="ID de la clave.")]):
        need_db(gr)
        if not await store.delete_key(kid):
            raise HTTPException(404, "No existe esa clave.")
        return {"id": kid, "revoked": True}

    return router
