"""Estado y prueba de las conexiones: Postgres, modelos y reranker."""

from __future__ import annotations

import asyncio
import os
import time
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Query

from lightrag.api.config import parse_args

from .. import schema
from ..core import GraphRAG
from ..errors import explain, explain_start, status_of
from ..registry import env_overlay, sanitize_ws
from ..schema import PROVIDERS, ROLE_PREFIX
from .common import database_info
from .models import ConnectionTestIn
from .settings_view import connection_summary, settings_view


async def measure_embedding(embed: Any, declared: int) -> dict:
    """Dimensiones que da el modelo. Si el proveedor deja elegirlas se le piden las del ajuste;
    si no, se mira lo que devuelve, para poder decir las dos cifras cuando no coinciden."""
    call = embed if declared and embed.send_dimensions else embed.func
    dim = len((await call(["Lewis Hamilton ganó en Silverstone"]))[0])
    if declared and dim != declared:
        return {
            "ok": False,
            "dim": dim,
            "error": f"El modelo devuelve {dim} dimensiones y el ajuste dice {declared}.",
        }
    return {
        "dim": dim,
        "detail": f"{dim} dimensiones"
        + (", las mismas que dice el ajuste" if declared else ""),
    }


def _only(cid: str, overlay: dict[str, str]) -> dict[str, str | None]:
    """Los ajustes de una prueba: un fallo en el LLM de otra tarea no tiene que estropearla."""
    others = tuple(
        f"{p}_" for p in ("EXTRACT", *ROLE_PREFIX.values()) if p != ROLE_PREFIX.get(cid)
    )
    return {
        **overlay,
        **{k: None for k in {**os.environ, **overlay} if k.startswith(others)},
    }


async def _probe(gr: GraphRAG, ws: str, cid: str, values: dict) -> dict:
    """Una llamada mínima al proveedor, con los ajustes guardados y encima los que se envían."""
    if cid == "postgres":
        if not await gr.connect():
            raise RuntimeError(gr.store.error)
        info = await database_info(gr)
        return {
            "detail": f"PostgreSQL {info['server_version']} · {info['latency_ms']} ms",
            **info,
        }
    overlay = await gr.store.effective_overlay(ws) if gr.store.ready else {}
    for k, v in values.items():
        s = schema.BY_KEY.get(k)
        if s is None:
            continue
        try:
            val = schema.coerce(s, v)
        except ValueError as exc:
            raise ValueError(f"{k} {exc}.") from None
        if val is None:
            overlay.pop(k, None)
        else:
            overlay[k] = val
    overlay = _only(cid, schema.as_environment(overlay))
    async with gr.registry.build_lock:
        with env_overlay(overlay):
            has = {
                k: bool((os.getenv(k) or "").strip())
                for k in ("LLM_MODEL", "EMBEDDING_MODEL")
            }
            if (
                cid != "rerank"
                and not has["EMBEDDING_MODEL" if cid == "embedding" else "LLM_MODEL"]
            ):
                raise RuntimeError("Falta el modelo.")
            declared = int(os.getenv("EMBEDDING_DIM") or 0)
            # LightRAG solo se construye con todo puesto. En el primer arranque falta algo: se
            # rellena para poder probar cada modelo por separado, y la prueba no llama al relleno.
            filler: dict[str, str] = {} if declared else {"EMBEDDING_DIM": "1024"}
            if not has["LLM_MODEL"]:
                filler |= {"LLM_BINDING": "openai", "LLM_MODEL": "gpt-4o-mini"}
            if not has["EMBEDDING_MODEL"]:
                filler |= {
                    "EMBEDDING_BINDING": "openai",
                    "EMBEDDING_MODEL": "text-embedding-3-small",
                }
            with env_overlay(filler):
                try:
                    args = parse_args([])
                    rag = gr.build_rag(args, "__probe__")
                except (SystemExit, ValueError) as exc:
                    raise RuntimeError(explain_start(exc)) from None
    if cid == "llm" or cid in ROLE_PREFIX:
        # La función de la tarea lleva su proveedor, su clave y sus opciones. Las del LLM
        # principal son las de cualquier tarea sin ajustes propios.
        role = cid if cid in ROLE_PREFIX else "query"
        ask = rag._role_llm_states[role].raw_func
        text = str(await ask("Responde únicamente con la palabra: ok") or "").strip()
        binding = getattr(args, f"{role}_llm_binding") or args.llm_binding
        model = getattr(args, f"{role}_llm_model") or args.llm_model
        return {
            "detail": f"{PROVIDERS.get(binding, binding)} · {model} respondió",
            "sample": text[:120],
        }
    if cid == "embedding":
        return await measure_embedding(rag.embedding_func, declared)
    if cid == "rerank":
        if rag.rerank_model_func is None:
            raise RuntimeError("El reranker está desactivado (RERANK_BINDING=null)")
        res = await rag.rerank_model_func(
            query="¿Quién ganó en Silverstone?",
            documents=["Hamilton ganó en Silverstone", "Monza es rápida"],
            top_n=1,
        )
        if not res:
            raise RuntimeError("El reranker respondió sin resultados")
        return {"detail": "Reordena los resultados de prueba"}
    raise RuntimeError("Conexión desconocida")


def connection_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()

    @router.get(
        "/connections",
        summary="Estado de las conexiones del workspace",
        description="Postgres, los modelos y el reranker: si están configurados, si heredan de otro y el resultado de la última prueba.",
    )
    async def list_connections(
        workspace: str | None = Query(
            None, description="Sin él, el workspace por defecto."
        ),
    ):
        ws = sanitize_ws(workspace) or gr.default_workspace
        view = await settings_view(gr, ws)
        out = []
        for cid, meta in schema.CONNECTIONS.items():
            info = connection_summary(view, cid)
            test = gr.tests.get((ws, cid))
            state = info["state"]
            if state == "configured":
                state = (
                    "error"
                    if (test and not test["ok"])
                    else ("ok" if test else "configured")
                )
            out.append(
                {
                    "id": cid,
                    "title": meta["title"],
                    "state": state,
                    "summary": info["summary"],
                    "last_test": test,
                }
            )
        db = await database_info(gr)
        out.insert(
            0,
            {
                "id": "postgres",
                "title": "PostgreSQL",
                "state": "ok" if db.get("connected") else "error",
                "summary": " · ".join(
                    x
                    for x in (
                        db.get("host"),
                        f"PostgreSQL {db.get('server_version')}"
                        if db.get("server_version")
                        else None,
                        f"extensión vector {db.get('pgvector_version')}"
                        if db.get("pgvector_version")
                        else "sin pgvector",
                    )
                    if x
                ),
                "last_test": gr.tests.get((ws, "postgres")),
            },
        )
        return {"workspace": ws, "connections": out}

    @router.post(
        "/connections/test",
        summary="Probar una conexión sin guardarla",
        description="Hace una llamada mínima al proveedor con los ajustes guardados y, encima, los valores que se envíen. No guarda nada.",
    )
    async def test_connection(body: ConnectionTestIn):
        ws = sanitize_ws(body.workspace) or gr.default_workspace
        t0 = time.perf_counter()
        result: dict[str, Any]
        try:
            result = {
                "ok": True,
                **await asyncio.wait_for(
                    _probe(gr, ws, body.id, body.values), timeout=90
                ),
            }
        except asyncio.TimeoutError:
            result = {"ok": False, "error": "Sin respuesta en 90 s"}
        except Exception as exc:
            result = {"ok": False, "error": explain(exc), "status": status_of(exc)}
        result["ms"] = round((time.perf_counter() - t0) * 1000)
        result["at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        if not body.values:
            gr.tests[(ws, body.id)] = result
        return result

    return router
