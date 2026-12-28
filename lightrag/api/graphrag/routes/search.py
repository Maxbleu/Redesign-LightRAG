"""Búsqueda global: entidades, relaciones, documentos y fragmentos."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Query

from ..core import GraphRAG
from ..errors import explain
from ..search import NEAR, Finder, similar
from .common import need_db, storage_workspace, table_exists


def search_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store, registry = gr.store, gr.registry

    @router.get(
        "/search",
        summary="Búsqueda global: entidades, relaciones, documentos y fragmentos",
        description="Busca en todo el workspace, no solo en lo que se ve en pantalla. counts lleva el total de cada tipo; las listas, los primeros limit de cada uno. Con entity_type o community solo se buscan entidades y relaciones.",
    )
    async def search(
        q: str = Query(
            ...,
            min_length=1,
            max_length=400,
            description="Texto que se busca. Sin distinguir mayúsculas ni acentos.",
        ),
        scope: Literal["all", "entities", "relations", "documents", "chunks"] = Query(
            "all", description="Qué se busca."
        ),
        mode: Literal["exact", "semantic", "hybrid"] = Query(
            "exact",
            description="exact: todas las palabras aparecen en el texto. semantic: por significado, con los "
            "embeddings del workspace. hybrid: primero lo exacto y después lo parecido.",
        ),
        entity_type: str | None = Query(
            None, description="Solo entidades de este tipo y relaciones que las tocan."
        ),
        community: int | None = Query(
            None,
            ge=1,
            description="Solo entidades de esta comunidad y relaciones que las tocan.",
        ),
        resolution: float = Query(
            1.0,
            ge=0.1,
            le=5,
            description="Resolución con la que se numeran las comunidades.",
        ),
        limit: int = Query(8, ge=1, le=100, description="Resultados por tipo."),
    ):
        need_db(gr)
        ws = registry.workspace()
        rag = gr.current_rag()
        res: dict[str, Any] = {
            "query": q,
            "workspace": ws,
            "mode": mode,
            "counts": {},
            "entities": [],
            "relations": [],
            "documents": [],
            "chunks": [],
        }
        # Documentos y fragmentos no tienen ni tipo ni comunidad: con esos filtros quedan fuera.
        on_graph = bool(entity_type) or community is not None
        want = [
            s
            for s in ("entities", "relations", "documents", "chunks")
            if scope in ("all", s) and not (on_graph and s in ("documents", "chunks"))
        ]
        members = None
        if community is not None:
            found = await gr.analyzer.get(
                rag.chunk_entity_relation_graph, resolution, store.pool
            )
            members = next(
                (c["nodes"] for c in found.communities if c["id"] == community), []
            )
        near: dict[str, list] = {}
        if mode != "exact":
            try:
                near = await similar(rag, q, want, NEAR * (4 if on_graph else 1))
            except Exception as exc:
                res["semantic_error"] = explain(exc)
        # Sin embeddings disponibles la búsqueda sigue funcionando por palabras.
        finder = Finder(
            store.pool, q, limit, exact=mode != "semantic" or "semantic_error" in res
        )
        gws = storage_workspace(rag.chunk_entity_relation_graph, ws)
        if await table_exists(store.pool, "lightrag_graph_nodes"):
            if "entities" in want:
                res["entities"], res["counts"]["entities"] = await finder.entities(
                    gws, near.get("entities", []), entity_type, members
                )
            if "relations" in want:
                res["relations"], res["counts"]["relations"] = await finder.relations(
                    gws, near.get("relations", []), entity_type, members
                )
        if "chunks" in want and await table_exists(store.pool, "lightrag_doc_chunks"):
            res["chunks"], res["counts"]["chunks"] = await finder.chunks(
                storage_workspace(rag.text_chunks, ws), near.get("chunks", [])
            )
        if "documents" in want and await table_exists(
            store.pool, "lightrag_doc_status"
        ):
            res["documents"], res["counts"]["documents"] = await finder.documents(
                storage_workspace(rag.doc_status, ws),
                storage_workspace(rag.text_chunks, ws),
                near.get("chunks", []),
            )
        res["counts"]["all"] = sum(res["counts"].values())
        return res

    return router
