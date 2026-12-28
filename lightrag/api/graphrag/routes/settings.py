"""Ajustes comunes y de cada workspace."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from .. import schema
from ..core import GraphRAG
from ..store import GLOBAL
from .common import check_workspace, need_db
from .models import SettingsIn, WsOrGlobal
from .settings_view import effective_value, settings_view


def settings_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store, registry = gr.store, gr.registry

    @router.get(
        "/settings/schema",
        summary="Claves que se pueden configurar desde la interfaz",
        description="Lista de ajustes admitidos: clave, grupo, tipo de valor, opciones y si cambiarla obliga a re-embeber.",
    )
    async def settings_schema():
        return {"settings": schema.schema_payload(), "connections": schema.CONNECTIONS}

    @router.get(
        "/workspaces/{ws}/settings",
        summary="Ajustes efectivos de un workspace ('_global' = todos)",
        description="Valor efectivo de cada ajuste y de dónde sale: del workspace, de los ajustes comunes, de una variable del servicio o del valor por defecto. Las claves secretas nunca se devuelven.",
    )
    async def get_settings(ws: WsOrGlobal):
        ws = check_workspace(ws, allow_global=True)
        return await settings_view(gr, ws)

    @router.put(
        "/workspaces/{ws}/settings",
        summary="Guardar ajustes (se aplican al momento)",
        description="Guarda solo las claves que se envían. Los ajustes de _global valen para todos los workspaces que no tengan el suyo. Las claves secretas se cifran con APP_SECRET.",
    )
    async def put_settings(ws: WsOrGlobal, body: SettingsIn):
        need_db(gr)
        ws = check_workspace(ws, allow_global=True)
        clean: dict[str, str | None] = {}
        errors = {}
        for key, raw in body.values.items():
            s = schema.BY_KEY.get(key)
            if s is None:
                errors[key] = "no es un ajuste de esta aplicación"
                continue
            try:
                clean[key] = schema.coerce(s, raw)
            except (ValueError, TypeError) as exc:
                errors[key] = str(exc)
        if not errors:
            later = (await settings_view(gr, ws, clean))["values"]
            errors = schema.conflicts(
                {k: "•" if v.get("set") else v.get("value") for k, v in later.items()},
                clean,
            )
        if errors:
            raise HTTPException(
                422, {"message": "Hay valores no válidos", "errors": errors}
            )
        secrets_ = {k for k in clean if schema.BY_KEY[k].secret}
        if any(clean[k] for k in secrets_) and not store.box.available:
            raise HTTPException(
                400,
                "Falta APP_SECRET en el servicio: sin ella no se guardan claves cifradas.",
            )
        rebuilding = gr.rebuilding if ws == GLOBAL else gr.rebuilding & {ws}
        if rebuilding and any(k.startswith("EMBEDDING_") for k in clean):
            raise HTTPException(
                409,
                f"Se está re-embebiendo «{next(iter(rebuilding))}»: cambia los embeddings cuando termine.",
            )
        before = await settings_view(gr, ws)
        await store.put_settings(ws, clean, secrets_)
        after = await settings_view(gr, ws)
        changed_space = [
            k
            for k in clean
            if schema.BY_KEY[k].vector_space
            and effective_value(before, k) != effective_value(after, k)
        ]
        if ws != GLOBAL:
            await store.ensure_workspace(ws)
        await registry.reload(ws)
        target = gr.default_workspace if ws == GLOBAL else ws
        if target not in gr.rebuilding:  # al terminar se abre con lo guardado
            try:
                await registry.ensure(target)
            except Exception as exc:
                after["error"] = str(exc)
        after["reembed_required"] = bool(changed_space)
        return after

    return router
