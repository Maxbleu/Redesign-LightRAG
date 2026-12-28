"""Lista de documentos de un workspace: búsqueda, filtros y contadores sobre todos, no solo los de la página."""

from __future__ import annotations

import json
from typing import Any, Literal

from .errors import explain_text
from .search import fold_sql, patterns

Status = Literal["all", "processed", "processing", "pending", "failed"]
Sort = Literal[
    "updated_at", "created_at", "file_path", "content_length", "chunks_count", "id"
]

_ORDER = {
    "updated_at": "updated_at DESC NULLS LAST, id",
    "created_at": "created_at DESC NULLS LAST, id",
    "file_path": f"{fold_sql('file_path')}, id",
    "content_length": "content_length DESC NULLS LAST, id",
    "chunks_count": "chunks_count DESC NULLS LAST, id",
    "id": "id",
}
#: LightRAG apunta -1 fragmentos mientras no ha partido el documento: aquí es «todavía no se sabe».
#: Un documento sin extensión se insertó como texto.
_TYPE = (
    r"coalesce(lower(substring(d.file_path from '\.([A-Za-z0-9]{1,12})$')), 'texto')"
)
#: Todo lo que no ha terminado, no espera y no ha fallado está en marcha (analizando, extrayendo, borrando…).
_GROUP = "CASE WHEN d.status IN ('processed', 'failed', 'pending') THEN d.status ELSE 'processing' END"
_TIME = 'to_char({}, \'YYYY-MM-DD"T"HH24:MI:SS"Z"\')'


def summarize(
    facets: list[dict], status: str, kind: str | None, page: int, page_size: int
) -> dict:
    """Contadores de la lista. Cada filtro cuenta con los demás aplicados, pero no consigo mismo."""
    statuses = dict.fromkeys(("all", "processed", "processing", "pending", "failed"), 0)
    types: dict[str, int] = {}
    total = chunks = 0
    for f in facets:
        same_type = kind is None or f["type"] == kind
        same_status = status == "all" or f["status"] == status
        if same_type:
            statuses[f["status"]] += f["n"]
            statuses["all"] += f["n"]
        if same_status:
            types[f["type"]] = types.get(f["type"], 0) + f["n"]
        if same_type and same_status:
            total += f["n"]
            chunks += f["chunks"]
    return {
        "status_counts": statuses,
        "types": [
            {"type": t, "n": n}
            for t, n in sorted(types.items(), key=lambda x: (-x[1], x[0]))
        ],
        "chunks": chunks,
        "pagination": {
            "page": page,
            "page_size": page_size,
            "total_count": total,
            "total_pages": max(1, -(-total // page_size)),
        },
    }


async def list_documents(
    pool: Any,
    ws: str,
    chunks_ws: str,
    *,
    q: str = "",
    status: Status = "all",
    kind: str | None = None,
    sort: Sort = "updated_at",
    page: int = 1,
    page_size: int = 20,
) -> dict:
    """Página de documentos. `q` busca en el nombre, el ID, el resumen y el texto de los fragmentos."""
    text = fold_sql("concat_ws(' ', d.file_path, d.id, d.content_summary)")
    row = await pool.fetchrow(
        f"""
        WITH found AS MATERIALIZED (
            SELECT d.id, d.file_path, d.status, {_GROUP} AS grp, {_TYPE} AS type, d.content_summary, d.content_length, nullif(d.chunks_count, -1) AS chunks_count,
                   d.track_id, d.error_msg, d.created_at, d.updated_at, d.metadata->>'chunk_method' AS chunk_method, d.metadata->>'chunk_opts' AS chunk_opts
            FROM lightrag_doc_status d
            WHERE d.workspace=$1 AND (cardinality($2::text[])=0 OR {text} LIKE ALL($2) OR EXISTS (
                SELECT 1 FROM lightrag_doc_chunks c WHERE c.workspace=$3 AND c.full_doc_id=d.id AND {fold_sql("c.content")} LIKE ALL($2)))
        )
        SELECT (SELECT json_agg(f) FROM (SELECT grp AS status, type, count(*) AS n, coalesce(sum(chunks_count), 0) AS chunks FROM found GROUP BY 1, 2) f) AS facets,
               (SELECT json_agg(p) FROM (
                    SELECT id, file_path, status, type, content_summary, content_length, chunks_count, track_id, error_msg, chunk_method, chunk_opts,
                           {_TIME.format("created_at")} AS created_at, {_TIME.format("updated_at")} AS updated_at
                    FROM found WHERE ($4::text IS NULL OR type=$4) AND ($5='all' OR grp=$5) ORDER BY {_ORDER[sort]} LIMIT $6 OFFSET $7) p) AS page,
               (SELECT count(*) FROM lightrag_doc_status WHERE workspace=$1) AS documents,
               (SELECT coalesce(sum(greatest(chunks_count, 0)), 0) FROM lightrag_doc_status WHERE workspace=$1) AS chunks""",
        ws,
        patterns(q),
        chunks_ws,
        kind,
        status,
        page_size,
        (page - 1) * page_size,
    )
    documents = [
        {**d, "error_msg": explain_text(d["error_msg"])}
        for d in json.loads(row["page"] or "[]")
    ]
    return {
        "documents": documents,
        "workspace": {"documents": row["documents"], "chunks": row["chunks"]},
        **summarize(json.loads(row["facets"] or "[]"), status, kind, page, page_size),
    }
