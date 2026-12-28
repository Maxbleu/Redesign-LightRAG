"""Lista de documentos, texto leído de cada uno y prueba de la extracción."""

from __future__ import annotations

import asyncio
import time
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query

from ..core import GraphRAG
from ..documents import Sort, Status, list_documents, summarize
from ..errors import explain
from .common import need_db, storage_workspace, table_exists
from .models import ExtractionTestIn


def document_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store, registry = gr.store, gr.registry

    @router.get(
        "/documents/list",
        summary="Documentos del workspace, con búsqueda, filtros y contadores",
        description="Página de documentos y contadores por estado y por tipo de archivo. La búsqueda mira el nombre, el ID y el texto de todos los documentos.",
    )
    async def documents_list(
        q: str = Query(
            "", max_length=400, description="Nombre, ID o texto del documento."
        ),
        status: Status = Query("all", description="Solo los documentos en ese estado."),
        type: str | None = Query(
            None,
            max_length=12,
            description="Extensión sin punto. «texto» para lo insertado a mano.",
        ),
        sort: Sort = Query(
            "updated_at",
            description="Orden: fechas y tamaños de mayor a menor, nombre e ID de la A a la Z.",
        ),
        page: int = Query(1, ge=1, le=100_000, description="Página, empezando por 1."),
        page_size: int = Query(20, ge=1, le=200, description="Documentos por página."),
    ):
        from lightrag.api.routers.document_routes import normalize_file_path

        need_db(gr)
        rag, ws = gr.current_rag(), registry.workspace()
        kind = (type or "").strip().lower() or None
        if not (
            await table_exists(store.pool, "lightrag_doc_status")
            and await table_exists(store.pool, "lightrag_doc_chunks")
        ):
            return {
                "documents": [],
                "workspace": {"documents": 0, "chunks": 0},
                **summarize([], status, kind, page, page_size),
            }
        found = await list_documents(
            store.pool,
            storage_workspace(rag.doc_status, ws),
            storage_workspace(rag.text_chunks, ws),
            q=q,
            status=status,
            kind=kind,
            sort=sort,
            page=page,
            page_size=page_size,
        )
        for d in found["documents"]:
            d["file_path"] = normalize_file_path(d["file_path"])
        return found

    @router.get(
        "/documents/{doc_id}/text",
        summary="Texto que LightRAG ha leído de un documento",
        description="El texto completo que se partió en fragmentos, sin el formato del archivo original.",
    )
    async def document_text(
        doc_id: Annotated[str, Path(description="ID del documento.")],
    ):
        from lightrag.api.routers.document_routes import normalize_file_path
        from lightrag.utils_pipeline import strip_lightrag_doc_prefix

        doc = await gr.current_rag().full_docs.get_by_id(doc_id)
        if not doc:
            raise HTTPException(
                404, "El documento no existe en este workspace o aún no se ha leído."
            )
        return {
            "id": doc_id,
            "file_path": normalize_file_path(doc.get("file_path")),
            "content": strip_lightrag_doc_prefix(
                doc.get("content"), doc.get("parse_format")
            ),
        }

    @router.post(
        "/extraction/test",
        summary="Probar la extracción de entidades con un texto (no guarda nada)",
        description="Ejecuta la extracción con los ajustes guardados y devuelve las entidades y relaciones encontradas. No guarda nada en el grafo.",
    )
    async def extraction_test(body: ExtractionTestIn):
        from lightrag.operate import extract_entities

        rag = gr.current_rag()
        try:
            tokens = len(rag.tokenizer.encode(body.text))
        except Exception:
            tokens = len(body.text) // 4
        chunks = {
            "chunk-prueba-extraccion": {
                "tokens": tokens,
                "content": body.text,
                "full_doc_id": "doc-prueba-extraccion",
                "chunk_order_index": 0,
                "file_path": "prueba-de-extraccion",
            }
        }
        t0 = time.perf_counter()
        try:
            results = await asyncio.wait_for(
                extract_entities(chunks, global_config=rag._build_global_config()),
                timeout=180,
            )
        except asyncio.TimeoutError:
            raise HTTPException(504, "El LLM no respondió en 180 s.")
        except Exception as exc:
            raise HTTPException(502, explain(exc))
        entities: dict[str, dict] = {}
        relations: dict[tuple, dict] = {}
        for nodes, edges in results or []:
            for name, items in (nodes or {}).items():
                first = items[0] if items else {}
                entities.setdefault(
                    name,
                    {
                        "entity_name": name,
                        "entity_type": first.get("entity_type", ""),
                        "description": first.get("description", ""),
                    },
                )
            for pair, items in (edges or {}).items():
                first = items[0] if items else {}
                src, tgt = (
                    (first.get("src_id"), first.get("tgt_id"))
                    if first
                    else (None, None)
                )
                if not src or not tgt:
                    src, tgt = (list(pair) + [None, None])[:2]
                relations.setdefault(
                    (src, tgt),
                    {
                        "src_id": src,
                        "tgt_id": tgt,
                        "keywords": first.get("keywords", ""),
                        "description": first.get("description", ""),
                        "weight": first.get("weight"),
                    },
                )
        return {
            "entities": list(entities.values()),
            "relationships": list(relations.values()),
            "ms": round((time.perf_counter() - t0) * 1000),
        }

    return router
