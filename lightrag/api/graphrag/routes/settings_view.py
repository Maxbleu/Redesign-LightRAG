"""Valor efectivo de cada ajuste y resumen de cada conexión, tal como los enseña la interfaz."""

from __future__ import annotations

import os

from .. import schema
from ..core import GraphRAG
from ..schema import KEYLESS, PROVIDERS, ROLE_PREFIX
from ..store import GLOBAL

# Variables de las que cada proveedor toma la clave cuando no se le da ninguna
_OWN_KEYS = {
    "openai": ("OPENAI_API_KEY",),
    "openai_responses": ("OPENAI_API_KEY",),
    "azure_openai": ("AZURE_OPENAI_API_KEY",),
    "gemini": ("GEMINI_API_KEY",),
    "jina": ("JINA_API_KEY",),
    "voyageai": ("VOYAGE_API_KEY", "VOYAGEAI_API_KEY"),
    "cohere": ("COHERE_API_KEY",),
    "aliyun": ("DASHSCOPE_API_KEY",),
}


def _mask(value: str | None) -> dict:
    if not value:
        return {"set": False}
    return {"set": True, "hint": ("••••" + value[-4:]) if len(value) >= 8 else "••••"}


async def _layers(gr: GraphRAG, ws: str) -> tuple[dict, dict]:
    glob = await gr.store.get_settings(GLOBAL) if gr.store.ready else {}
    own = (
        {}
        if ws == GLOBAL
        else (await gr.store.get_settings(ws) if gr.store.ready else {})
    )
    return glob, own


async def settings_view(
    gr: GraphRAG, ws: str, pending: dict[str, str | None] | None = None
) -> dict:
    """Valor efectivo de cada ajuste. Con `pending`, como quedarían al guardarlo."""
    glob, own = await _layers(gr, ws)
    draft = {k: {"value": v, "updated_at": None} for k, v in (pending or {}).items()}
    if ws == GLOBAL:
        glob = {**glob, **draft}
    else:
        own = {**own, **draft}
    items = {}
    for s in schema.SETTINGS:
        layer = own.get(s.key) if ws != GLOBAL else None
        g = glob.get(s.key)
        env_val = os.environ.get(s.key) or (
            os.environ.get(s.legacy) if s.legacy else None
        )
        if layer and layer["value"] is not None:
            source, value, updated = "workspace", layer["value"], layer["updated_at"]
        elif g and g["value"] is not None:
            source, value, updated = "global", g["value"], g["updated_at"]
        elif env_val not in (None, ""):
            source, value, updated = "env", schema.shown_value(s, env_val), None
        else:
            source, value, updated = "default", None, None
        item = {"source": source, "updated_at": updated}
        if s.secret:
            item.update(_mask(value))
        else:
            item["value"] = value
        items[s.key] = item
    return {"workspace": ws, "values": items, "app_secret": gr.store.box.available}


def effective_value(view: dict, key: str) -> str | None:
    item = view["values"].get(key) or {}
    return item.get("value")


def connection_summary(view: dict, cid: str) -> dict:
    v = lambda k: effective_value(view, k)  # noqa: E731
    has = lambda k: bool((view["values"].get(k) or {}).get("set"))  # noqa: E731

    def described(binding: str, *rest: str | None, key: bool) -> dict:
        key = (
            key
            or binding in KEYLESS
            or any(os.getenv(k) for k in _OWN_KEYS.get(binding, ()))
        )
        shown = [PROVIDERS.get(binding, binding), *rest]
        if not key:
            shown = [*shown[:2], "falta la clave de API"]
        return {
            "state": "configured" if key else "none",
            "summary": " · ".join(x for x in shown if x),
        }

    if cid == "llm" or cid in ROLE_PREFIX:
        p = "" if cid == "llm" else ROLE_PREFIX[cid] + "_"
        binding, model = v(f"{p}LLM_BINDING"), v(f"{p}LLM_MODEL")
        if cid == "vlm" and (v("VLM_PROCESS_ENABLE") or "").lower() not in (
            "true",
            "1",
            "yes",
        ):
            return {
                "state": "none",
                "summary": "Para las imágenes de Word y Markdown. Opcional.",
            }
        if cid != "llm" and not binding and not model:
            return {"state": "inherit", "summary": "Hereda del LLM principal"}
        main = v("LLM_BINDING") or "ollama"
        binding = binding or main
        same = binding == main  # con otro proveedor no se hereda nada
        model = model or (v("LLM_MODEL") if same else None)
        if not model:
            return {"state": "none", "summary": "Falta el modelo"}
        conc = v(f"{p}MAX_ASYNC_LLM")
        return described(
            binding,
            model,
            f"concurrencia {conc}" if conc else None,
            key=has(f"{p}LLM_BINDING_API_KEY") or (same and has("LLM_BINDING_API_KEY")),
        )
    if cid == "embedding":
        model, dim = v("EMBEDDING_MODEL"), v("EMBEDDING_DIM")
        if not model:
            return {"state": "none", "summary": "Falta el modelo de embeddings"}
        return described(
            v("EMBEDDING_BINDING") or "ollama",
            model,
            f"{dim} dimensiones" if dim else None,
            key=has("EMBEDDING_BINDING_API_KEY"),
        )
    if cid == "rerank":
        binding = v("RERANK_BINDING") or "null"
        if binding == "null":
            return {"state": "none", "summary": "Sin reordenación"}
        return described(binding, v("RERANK_MODEL"), key=has("RERANK_BINDING_API_KEY"))
    return {"state": "none", "summary": ""}
