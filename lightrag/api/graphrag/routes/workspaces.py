"""Workspaces: crear, listar, vaciar, eliminar, exportar y re-embeber."""

from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from ..core import GraphRAG
from ..reembed import reembed as rebuild
from ..registry import pipeline_working
from .common import allowed_workspace, check_workspace, need_db, table_exists
from .models import Confirm, WorkspaceIn, WorkspacePatch, Ws
from .settings_view import effective_value, settings_view


async def _count_by_ws(pool, table: str) -> dict[str, int]:
    if not await table_exists(pool, table):
        return {}
    rows = await pool.fetch(
        f"SELECT workspace, count(*) AS n FROM {table} GROUP BY workspace"
    )
    return {r["workspace"]: r["n"] for r in rows}


async def _need_idle(gr: GraphRAG, ws: str) -> None:
    """Lo que vacía o reescribe un workspace entero no puede coincidir con otro trabajo suyo."""
    if ws in gr.rebuilding or await gr.store.has_live_job(ws):
        raise HTTPException(
            409,
            f"Hay un trabajo en marcha en «{ws}»: espera a que termine o cancélalo en Estado.",
        )
    if await pipeline_working(ws):
        raise HTTPException(
            409,
            f"«{ws}» está procesando documentos: espera a que termine o cancela el pipeline.",
        )


async def _drop_data(gr: GraphRAG, ws: str) -> dict:
    """Borra todas las filas del workspace en las tablas de LightRAG (también si la instancia no arranca)."""
    need_db(gr)
    await _need_idle(gr, ws)
    await gr.registry.reload(ws)
    pool = gr.store.pool
    tables = await pool.fetch(
        """SELECT c.table_name FROM information_schema.columns c
           JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
           WHERE c.table_schema = current_schema() AND c.column_name = 'workspace' AND t.table_type = 'BASE TABLE'
             AND lower(c.table_name) LIKE 'lightrag\\_%'"""
    )
    dropped = {}
    async with pool.acquire() as con, con.transaction():
        for r in tables:
            res = await con.execute(
                f'DELETE FROM "{r["table_name"]}" WHERE workspace = $1', ws
            )
            n = int(res.split()[-1]) if res.split()[-1].isdigit() else 0
            if n:
                dropped[r["table_name"]] = n
            if r["table_name"].lower() == "lightrag_config":
                # La tabla de configuración guarda por workspace (ids «<ws>/…») la línea base
                # de embeddings: sin borrarla, un workspace vaciado o recreado con otro
                # modelo se negaría a arrancar.
                res = await con.execute(
                    f'DELETE FROM "{r["table_name"]}" WHERE left(id, $2) = $1',
                    ws + "/",
                    len(ws) + 1,
                )
                n = int(res.split()[-1]) if res.split()[-1].isdigit() else 0
                if n:
                    dropped[r["table_name"]] = dropped.get(r["table_name"], 0) + n
    # sin datos ya no hay vectores a medias
    await gr.store.forget_jobs(ws, "reembed")
    return {"workspace": ws, "deleted_rows": dropped}


def workspace_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store, registry = gr.store, gr.registry

    @router.get(
        "/workspaces",
        summary="Lista de workspaces con contadores",
        description="Todos los workspaces con sus entidades, relaciones, documentos y modelo de embeddings, y si alguno no arranca o hay que re-embeberlo.",
    )
    async def list_workspaces():
        own = allowed_workspace(None)
        ids = [w for w in await gr.all_workspace_ids() if own in (None, w)]
        meta = {w["id"]: w for w in await store.list_workspaces()}
        counts = {"entities": {}, "relations": {}, "documents": {}}
        if store.ready:
            counts["entities"] = await _count_by_ws(store.pool, "lightrag_graph_nodes")
            counts["relations"] = await _count_by_ws(store.pool, "lightrag_graph_edges")
            counts["documents"] = await _count_by_ws(store.pool, "lightrag_doc_status")
        items = []
        for ws in ids:
            own = await store.get_settings(ws) if store.ready else {}
            view = await settings_view(gr, ws)
            items.append(
                {
                    "id": ws,
                    "description": (meta.get(ws) or {}).get("description", ""),
                    "created_at": (meta.get(ws) or {}).get("created_at"),
                    "default": ws == gr.default_workspace,
                    "ready": ws in registry.entries,
                    "error": registry.errors.get(ws),
                    "rebuilding": ws in gr.rebuilding,
                    "needs_reembed": ws in registry.mismatch,
                    "entities": counts["entities"].get(ws, 0),
                    "relations": counts["relations"].get(ws, 0),
                    "documents": counts["documents"].get(ws, 0),
                    "embedding": {
                        "model": effective_value(view, "EMBEDDING_MODEL"),
                        "dim": effective_value(view, "EMBEDDING_DIM"),
                    },
                    "inherits": not any(v["value"] is not None for v in own.values()),
                }
            )
        return {"workspaces": items, "default": gr.default_workspace}

    @router.post(
        "/workspaces",
        summary="Crear un workspace",
        description="Crea un workspace vacío que hereda los ajustes comunes. Su nombre es el valor de la cabecera LIGHTRAG-WORKSPACE.",
    )
    async def create_workspace(body: WorkspaceIn):
        need_db(gr)
        ws = check_workspace(body.id)
        if await store.get_workspace(ws):
            raise HTTPException(409, f"El workspace «{ws}» ya existe.")
        await store.ensure_workspace(ws, body.description)
        try:
            await registry.ensure(ws)
        except Exception as exc:
            return {"id": ws, "ready": False, "error": str(exc)}
        return {"id": ws, "ready": True}

    @router.get(
        "/workspaces/{ws}",
        summary="Detalle de un workspace",
        description="Un workspace con sus contadores y su estado.",
    )
    async def get_workspace(ws: Ws):
        ws = check_workspace(ws)
        data = await list_workspaces()
        for item in data["workspaces"]:
            if item["id"] == ws:
                return item
        raise HTTPException(404, f"No existe el workspace «{ws}».")

    @router.put(
        "/workspaces/{ws}",
        summary="Cambiar la descripción de un workspace",
        description="Cambia solo la descripción. El nombre no se puede cambiar porque identifica los datos en Postgres.",
    )
    async def patch_workspace(ws: Ws, body: WorkspacePatch):
        need_db(gr)
        ws = check_workspace(ws)
        await store.ensure_workspace(ws)
        await store.update_workspace(ws, body.description)
        return {"id": ws, "description": body.description}

    @router.post(
        "/workspaces/{ws}/clear",
        summary="Vaciar los datos de un workspace (conserva los ajustes)",
        description="Borra el grafo, los vectores, los documentos y la caché. Los ajustes y las claves se conservan. No se puede deshacer.",
    )
    async def clear_workspace(ws: Ws, confirm: Confirm):
        ws = check_workspace(ws)
        if confirm != ws:
            raise HTTPException(
                400, "La confirmación no coincide con el nombre del workspace."
            )
        # vacío sigue en la lista, aunque lo estrenara un flujo
        await store.ensure_workspace(ws)
        return await _drop_data(gr, ws)

    @router.delete(
        "/workspaces/{ws}",
        summary="Eliminar un workspace con sus datos y ajustes",
        description="Borra los datos, los ajustes y las claves de API ligadas al workspace. El workspace por defecto no se puede eliminar.",
    )
    async def delete_workspace(ws: Ws, confirm: Confirm):
        need_db(gr)
        ws = check_workspace(ws)
        if ws == gr.default_workspace:
            raise HTTPException(
                400, "El workspace por defecto no se puede eliminar; puedes vaciarlo."
            )
        if confirm != ws:
            raise HTTPException(
                400, "La confirmación no coincide con el nombre del workspace."
            )
        result = await _drop_data(gr, ws)
        await store.delete_workspace(ws)
        return result

    @router.get(
        "/workspaces/{ws}/export",
        summary="Exportar el grafo en el formato de /graph/import",
        description="Entidades y relaciones en el mismo formato que admite POST /graph/import, para copiarlas a otro workspace o guardarlas.",
    )
    async def export_workspace(ws: Ws):
        need_db(gr)
        ws = check_workspace(ws)
        pool = store.pool
        entities, relations = [], []
        if await table_exists(pool, "lightrag_graph_nodes"):
            for r in await pool.fetch(
                "SELECT id, properties FROM lightrag_graph_nodes WHERE workspace=$1 ORDER BY id",
                ws,
            ):
                p = (
                    json.loads(r["properties"])
                    if isinstance(r["properties"], str)
                    else (r["properties"] or {})
                )
                entities.append(
                    {
                        "entity_name": r["id"],
                        "entity_type": p.get("entity_type", "UNKNOWN"),
                        "description": p.get("description", ""),
                        "file_path": p.get("file_path"),
                    }
                )
            for r in await pool.fetch(
                "SELECT src_id, tgt_id, properties FROM lightrag_graph_edges WHERE workspace=$1 ORDER BY src_id, tgt_id",
                ws,
            ):
                p = (
                    json.loads(r["properties"])
                    if isinstance(r["properties"], str)
                    else (r["properties"] or {})
                )
                relations.append(
                    {
                        "src_id": r["src_id"],
                        "tgt_id": r["tgt_id"],
                        "description": p.get("description", ""),
                        "keywords": p.get("keywords", ""),
                        "weight": float(p.get("weight") or 1.0),
                        "file_path": p.get("file_path"),
                    }
                )
        payload = json.dumps(
            {"workspace": ws, "entities": entities, "relationships": relations},
            ensure_ascii=False,
        )
        return Response(
            payload,
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{ws}-grafo.json"'},
        )

    @router.post(
        "/workspaces/{ws}/reembed",
        summary="Re-embeber entidades, relaciones y fragmentos con el modelo actual",
        description="Vuelve a calcular los vectores con el modelo de los ajustes, en segundo plano. Mientras dura, el workspace no responde consultas. El progreso está en GET /jobs/{jid}.",
    )
    async def reembed(ws: Ws):
        need_db(gr)
        ws = check_workspace(ws)
        await _need_idle(gr, ws)
        job = await store.create_job(ws, "reembed", f"Re-embeber {ws}")

        async def body(job, cancel):
            await rebuild(gr, ws, job, cancel)

        gr.spawn(gr.run_job(job, body))
        return job

    return router
