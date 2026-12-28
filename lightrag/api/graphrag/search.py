"""Búsqueda global de un workspace: por palabras, por significado o las dos a la vez.

Exacta: todas las palabras aparecen en el texto, sin distinguir mayúsculas ni acentos.
Semántica: los vectores que LightRAG ya guarda, comparados con el de la búsqueda.
Híbrida: primero las coincidencias exactas y, detrás, las parecidas que no estaban ya.

Las parecidas no tienen un total natural (todo se parece algo a todo), así que cada consulta
añade como mucho ``NEAR`` por tipo de resultado: el contador no cambia al pedir más filas.
"""

from __future__ import annotations

import asyncio
from typing import Any

NEAR = 12
MAX_WORDS = 12

#: «Driver» y « driver» son el mismo tipo de entidad (alias ``n`` = lightrag_graph_nodes).
TYPE_SQL = "coalesce(nullif(lower(btrim(n.properties->>'entity_type')), ''), 'unknown')"

_ACCENTED = "áàäâãåéèëêíìïîóòöôõúùüûñç"
_PLAIN = "aaaaaaeeeeiiiiooooouuuunc"
_FROM, _TO = _ACCENTED + _ACCENTED.upper(), _PLAIN + _PLAIN
_TABLE = str.maketrans(_FROM, _TO)


def fold(text: str) -> str:
    """Minúsculas y sin acentos: «Mónaco» se encuentra escribiendo «monaco»."""
    return text.lower().translate(_TABLE)


def fold_sql(expr: str) -> str:
    return f"translate(lower({expr}), '{_FROM}', '{_TO}')"


def patterns(q: str) -> list[str]:
    """Un patrón LIKE por palabra, con los comodines de la persona escritos tal cual."""
    words = list(dict.fromkeys(fold(q).split()))[:MAX_WORDS]
    return [
        "%" + w.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
        for w in words
    ]


async def similar(rag: Any, q: str, want: list[str], top: int) -> dict[str, list]:
    """Lo más parecido por significado, en orden. Una sola llamada al modelo de embeddings."""
    from lightrag.constants import DEFAULT_QUERY_PRIORITY

    stores = {}
    if "entities" in want:
        stores["entities"] = rag.entities_vdb
    if "relations" in want:
        stores["relations"] = rag.relationships_vdb
    if "chunks" in want or "documents" in want:
        stores["chunks"] = rag.chunks_vdb
    if not stores:
        return {}
    vector = (
        await rag.embedding_func([q], context="query", _priority=DEFAULT_QUERY_PRIORITY)
    )[0]
    found = await asyncio.gather(
        *(s.query(q, top_k=top, query_embedding=vector) for s in stores.values())
    )
    rows = dict(zip(stores, found))
    return {
        "entities": [r["entity_name"] for r in rows.get("entities", [])],
        "relations": [
            tuple(sorted((r["src_id"], r["tgt_id"]))) for r in rows.get("relations", [])
        ],
        "chunks": [r["id"] for r in rows.get("chunks", [])],
    }


class Finder:
    """Una consulta por tipo de resultado: exactas primero, parecidas después, y el total de las dos."""

    def __init__(self, pool: Any, q: str, limit: int, exact: bool = True):
        self.pool, self.limit = pool, limit
        self.plain = fold(q.strip())
        self.words = patterns(q)
        self.exact = exact and bool(self.words)

    async def _rows(self, sql: str, *args: Any) -> tuple[list[dict], int]:
        rows = [dict(r) for r in await self.pool.fetch(sql, *args)]
        total = rows[0]["total"] if rows else 0
        for r in rows:
            r["match"] = "exact" if r.pop("hit") else "similar"
            del r["total"]
        return rows, total

    async def entities(
        self, ws: str, near: list[str], kind: str | None, members: list[str] | None
    ):
        name, text = (
            fold_sql("n.id"),
            fold_sql("concat_ws(' ', n.id, n.properties->>'description')"),
        )
        keep = f"n.workspace=$1 AND ($5::text IS NULL OR {TYPE_SQL}=$5) AND ($6::text[] IS NULL OR n.id=ANY($6))"
        return await self._rows(
            f"""
            WITH near AS (
                SELECT n.id, t.rank FROM unnest($4::text[]) WITH ORDINALITY AS t(id, rank)
                JOIN lightrag_graph_nodes n ON n.id=t.id WHERE {keep} ORDER BY t.rank LIMIT {NEAR}
            ), found AS (
                SELECT n.*, near.rank, $3::bool AND {text} LIKE ALL($2::text[]) AS hit,
                       CASE WHEN {name}=$7 THEN 0 WHEN starts_with({name}, $7) THEN 1 WHEN {name} LIKE ALL($2) THEN 2 ELSE 3 END AS place
                FROM lightrag_graph_nodes n LEFT JOIN near ON near.id=n.id
                WHERE {keep} AND (near.rank IS NOT NULL OR ($3 AND {text} LIKE ALL($2)))
            ), ranked AS (
                SELECT n.id, {TYPE_SQL} AS type, left(n.properties->>'description', 220) AS description, n.hit, n.place, n.rank,
                       (SELECT count(*) FROM lightrag_graph_edges e WHERE e.workspace=n.workspace AND e.namespace=n.namespace AND e.src_id=n.id AND e.tgt_id<>n.id)
                     + (SELECT count(*) FROM lightrag_graph_edges e WHERE e.workspace=n.workspace AND e.namespace=n.namespace AND e.tgt_id=n.id AND e.src_id<>n.id) AS degree
                FROM found n
            )
            SELECT id, type, description, degree, hit, count(*) OVER () AS total FROM ranked
            ORDER BY hit DESC, CASE WHEN hit THEN place END, CASE WHEN hit THEN -degree END, CASE WHEN hit THEN 0 ELSE rank END, id LIMIT $8""",
            ws,
            self.words,
            self.exact,
            near,
            (kind or "").strip().lower() or None,
            members,
            self.plain,
            self.limit,
        )

    async def relations(
        self,
        ws: str,
        near: list[tuple[str, str]],
        kind: str | None,
        members: list[str] | None,
    ):
        ends = fold_sql("concat_ws(' ', e.src_id, e.tgt_id)")
        text = fold_sql(
            "concat_ws(' ', e.src_id, e.tgt_id, e.properties->>'keywords', e.properties->>'description')"
        )
        keep = f"""e.workspace=$1 AND ($6::text[] IS NULL OR e.src_id=ANY($6) OR e.tgt_id=ANY($6))
                   AND ($5::text IS NULL OR EXISTS (SELECT 1 FROM lightrag_graph_nodes n WHERE n.workspace=e.workspace AND n.namespace=e.namespace
                                                    AND n.id IN (e.src_id, e.tgt_id) AND {TYPE_SQL}=$5))"""
        return await self._rows(
            f"""
            WITH near AS (
                SELECT e.src_id, e.tgt_id, t.rank FROM unnest($4::text[], $7::text[]) WITH ORDINALITY AS t(a, b, rank)
                JOIN lightrag_graph_edges e ON (e.src_id=t.a AND e.tgt_id=t.b) OR (e.src_id=t.b AND e.tgt_id=t.a) WHERE {keep} ORDER BY t.rank LIMIT {NEAR}
            )
            SELECT e.src_id, e.tgt_id, e.properties->>'keywords' AS keywords, left(e.properties->>'description', 220) AS description,
                   $3::bool AND {text} LIKE ALL($2::text[]) AS hit, count(*) OVER () AS total
            FROM lightrag_graph_edges e LEFT JOIN near ON near.src_id=e.src_id AND near.tgt_id=e.tgt_id
            WHERE {keep} AND (near.rank IS NOT NULL OR ($3 AND {text} LIKE ALL($2)))
            ORDER BY hit DESC, CASE WHEN $3 AND {text} LIKE ALL($2) THEN ({ends} LIKE ALL($2))::int * -1 ELSE near.rank END, e.src_id, e.tgt_id LIMIT $8""",
            ws,
            self.words,
            self.exact,
            [a for a, _ in near],
            (kind or "").strip().lower() or None,
            members,
            [b for _, b in near],
            self.limit,
        )

    async def chunks(self, ws: str, near: list[str]):
        text = fold_sql("c.content")
        first = self.words[0][1:-1].replace("\\", "") if self.words else ""
        return await self._rows(
            f"""
            SELECT c.id, c.full_doc_id, c.chunk_order_index, c.file_path,
                   substr(c.content, greatest(1, strpos({text}, $5) - 60), 220) AS snippet,
                   $3::bool AND {text} LIKE ALL($2::text[]) AS hit, count(*) OVER () AS total
            FROM lightrag_doc_chunks c LEFT JOIN (SELECT * FROM unnest($4::text[]) WITH ORDINALITY AS t(id, rank) LIMIT {NEAR}) near ON near.id=c.id
            WHERE c.workspace=$1 AND (near.rank IS NOT NULL OR ($3 AND {text} LIKE ALL($2)))
            ORDER BY hit DESC, CASE WHEN $3 AND {text} LIKE ALL($2) THEN 0 ELSE near.rank END, c.file_path, c.chunk_order_index LIMIT $6""",
            ws,
            self.words,
            self.exact,
            near,
            first,
            self.limit,
        )

    async def documents(self, ws: str, chunks_ws: str, near: list[str]):
        """Un documento no tiene vector propio: se encuentra por su nombre, su resumen o sus fragmentos."""
        text, chunk = (
            fold_sql("concat_ws(' ', d.file_path, d.id, d.content_summary)"),
            fold_sql("c.content"),
        )
        return await self._rows(
            f"""
            WITH near AS (
                SELECT c.full_doc_id AS id, min(t.rank) AS rank FROM unnest($4::text[]) WITH ORDINALITY AS t(id, rank)
                JOIN lightrag_doc_chunks c ON c.id=t.id AND c.workspace=$5 GROUP BY 1 ORDER BY 2 LIMIT {NEAR}
            ), inside AS (
                SELECT DISTINCT c.full_doc_id AS id FROM lightrag_doc_chunks c WHERE $3::bool AND c.workspace=$5 AND {chunk} LIKE ALL($2::text[])
            ), found AS (
                SELECT d.id, d.file_path, d.status, d.chunks_count, d.updated_at, near.rank, $3 AND {text} LIKE ALL($2) AS named,
                       $3 AND ({text} LIKE ALL($2) OR inside.id IS NOT NULL) AS hit
                FROM lightrag_doc_status d LEFT JOIN near ON near.id=d.id LEFT JOIN inside ON inside.id=d.id WHERE d.workspace=$1
            )
            SELECT id, file_path, status, chunks_count, hit, count(*) OVER () AS total FROM found WHERE hit OR rank IS NOT NULL
            ORDER BY hit DESC, named DESC, CASE WHEN hit THEN 0 ELSE rank END, updated_at DESC NULLS LAST, id LIMIT $6""",
            ws,
            self.words,
            self.exact,
            near,
            chunks_ws,
            self.limit,
        )
