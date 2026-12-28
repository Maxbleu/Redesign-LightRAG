"""Trabajos en segundo plano: importaciones y re-embebidos."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..core import GraphRAG
from ..registry import sanitize_ws
from .common import allowed_workspace
from .models import JobId


async def find_job(gr: GraphRAG, jid: str) -> dict:
    """El trabajo pedido, si existe y la clave de la petición puede verlo."""
    job = await gr.store.get_job(jid)
    if not job or allowed_workspace(None) not in (None, job["workspace"]):
        raise HTTPException(404, "No existe ese trabajo.")
    return job


def job_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store = gr.store

    @router.get(
        "/jobs",
        summary="Trabajos en segundo plano",
        description="Importaciones y re-embebidos, del más reciente al más antiguo.",
    )
    async def list_jobs(
        workspace: str | None = Query(None, description="Solo los de este workspace."),
        limit: int = Query(
            50,
            ge=1,
            le=200,
            description="Cuántos se devuelven, empezando por el último.",
        ),
    ):
        return {
            "jobs": await store.list_jobs(
                allowed_workspace(sanitize_ws(workspace)), limit
            )
        }

    @router.get(
        "/jobs/{jid}",
        summary="Estado de un trabajo",
        description="Progreso y resultado de un trabajo.",
    )
    async def get_job(jid: JobId):
        return await find_job(gr, jid)

    @router.post(
        "/jobs/{jid}/cancel",
        summary="Cancelar un trabajo",
        description="Pide que el trabajo pare al acabar el lote en curso. Lo ya escrito se queda.",
    )
    async def cancel_job(jid: JobId):
        await find_job(gr, jid)
        flag = gr.cancel_flags.get(jid)
        if flag is None:
            raise HTTPException(409, "El trabajo no está en marcha en este proceso.")
        flag.set()
        await store.update_job(jid, status="cancelling", message="Cancelando…")
        return {"id": jid, "status": "cancelling"}

    return router
