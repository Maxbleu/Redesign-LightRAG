"""Re-embeber un workspace: la herramienta de LightRAG con los ajustes del workspace y el avance a la vista."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from dataclasses import replace
from functools import wraps
from typing import Any

from lightrag.tools import rebuild_vdb as rb

from . import schema
from .errors import explain_text
from .registry import env_overlay

# Lo que se vectoriza y de qué tabla sale cada cuenta
STAGES = {
    "entities": ("Vectorizando entidades", "lightrag_graph_nodes"),
    "relationships": ("Vectorizando relaciones", "lightrag_graph_edges"),
    "chunks": ("Vectorizando fragmentos", "lightrag_doc_chunks"),
}
CANCELLING = "Cancelando: antes termina las entidades y las relaciones"
TOO_LATE = "Vectorizando fragmentos: la última etapa no se puede dejar a medias"
HALFWAY = "Faltan los fragmentos: vuelve a re-embeber para terminar"


class Progress:
    """Textos ya vectorizados. Los lotes de la herramienta no sirven: los prepara todos y vectoriza al final."""

    def __init__(self, total: int = 0):
        self.total = total
        self.embedded = 0
        self.stage = ""

    @property
    def done(self) -> int:
        # un reintento vuelve a contar los mismos textos
        return min(self.embedded, self.total)

    def counting(self, func):
        @wraps(func)
        async def embed(texts, *args, **kwargs):
            vectors = await func(texts, *args, **kwargs)
            self.embedded += len(texts)
            return vectors

        return embed

    def fields(self, cancelling: bool) -> dict[str, Any]:
        if cancelling:
            message = TOO_LATE if self.stage == "chunks" else CANCELLING
        elif self.stage:
            message = STAGES[self.stage][0]
        else:
            message = "Abriendo los almacenes del workspace"
        return {"done": self.done, "total": self.total, "message": message}


async def _records(pool, ws: str) -> dict[str, int]:
    found = {}
    for label, (_, table) in STAGES.items():
        exists = await pool.fetchval("SELECT to_regclass($1) IS NOT NULL", table)
        found[label] = (
            await pool.fetchval(
                f"SELECT count(*) FROM {table} WHERE workspace = $1", ws
            )
            if exists
            else 0
        )
    return found


def _tool(ws: str, overlay: dict, progress: Progress) -> rb.RebuildTool:
    from lightrag.api.config import parse_args
    from lightrag.api.lightrag_server import create_embedding_function_from_args

    with env_overlay(overlay):
        args = parse_args([])

    class WorkspaceRebuildTool(rb.RebuildTool):
        def build_embedding_func(self):
            func = create_embedding_function_from_args(args)
            return replace(
                func,
                func=progress.counting(func.func),
                tokenizer=func.resolve_tokenizer(),
            )

        def print_rebuild_section(self, label: str) -> None:
            progress.stage = label

        def make_progress_printer(self, label: str):
            return None

    return WorkspaceRebuildTool(workspace=ws)


async def _close(tool: rb.RebuildTool) -> None:
    with suppress(Exception):
        await tool.move_corpus_version()
    for storage in tool.all_storages():
        if storage is not None:
            with suppress(Exception):
                await storage.finalize()
    if getattr(tool, "_holds_working_dir", False):
        tool._holds_working_dir = False
        with suppress(Exception):
            rb.release_working_dir_lock(tool.config_dir)
    with suppress(Exception):
        tool.release_anchor_lock()


async def reembed(gr, ws: str, job: dict, cancel: asyncio.Event) -> None:
    """Recalcula los vectores del workspace, que mientras tanto no responde consultas.

    Cada almacén se vacía y se rellena de una vez, así que solo se puede parar entre
    las relaciones y los fragmentos: lo que falta conserva sus vectores de antes."""
    store, registry = gr.store, gr.registry
    overlay = schema.as_environment(await store.effective_overlay(ws))
    records = await _records(store.pool, ws)
    progress = Progress(sum(records.values()))
    await store.update_job(job["id"], **progress.fields(False))

    async def report():
        shown = progress.fields(False)
        while True:
            await asyncio.sleep(1)
            now = progress.fields(cancel.is_set())
            if now != shown:
                await store.update_job(job["id"], **now)
                shown = now

    gr.rebuilding.add(ws)
    reporter = asyncio.create_task(report())
    halfway = False
    try:
        tool = _tool(ws, overlay, progress)
        try:
            await registry.reload(ws)
            async with registry.build_lock:
                with env_overlay(overlay):
                    ok = await tool.setup_storages()
            if not ok:
                raise RuntimeError(
                    "No se pudieron abrir los almacenes del workspace (ver registro del servicio)"
                )
            tool._corpus_version_due = True
            stats = await tool.run_rebuild_entities_relations()
            halfway = cancel.is_set() and records["chunks"] > 0
            if not halfway:
                stats += await tool.run_rebuild_chunks()
        finally:
            await _close(tool)
        errors = [e for st in stats for e in st.get("errors") or []]
        if errors:
            reason = explain_text(errors[0]["error_msg"]).rstrip(".")
            raise RuntimeError(
                f"No se han guardado todos los vectores: {reason}. Corrígelo y vuelve a re-embeber."
            )
    finally:
        reporter.cancel()
        with suppress(asyncio.CancelledError):
            await reporter
        gr.rebuilding.discard(ws)
    detail = {
        st["label"]: {k: v for k, v in st.items() if isinstance(v, (int, float))}
        for st in stats
    }
    if halfway:
        await store.update_job(
            job["id"], done=progress.done, detail=detail, message=HALFWAY
        )
        with suppress(Exception):  # con otro modelo, sigue sin poder abrirse
            await registry.ensure(ws)
        return
    cancel.clear()  # pedido demasiado tarde: ya está todo hecho
    await store.update_job(
        job["id"], done=progress.total, detail=detail, message="Vectores reconstruidos"
    )
    await registry.ensure(ws)
