"""Grafo: importación sin LLM, comunidades, trozos y contadores."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..core import GraphRAG
from ..graph_import import prepare, summary, write_graph
from ..search import TYPE_SQL
from .common import need_db, storage_workspace, table_exists
from .jobs import find_job
from .models import ImportIn, JobId, SubgraphIn


def graph_version(stamp: tuple) -> str:
    """La huella del grafo como texto, para que quien la recibe solo tenga que compararla."""
    return "-".join(
        str(int(v.timestamp() * 1e6) if hasattr(v, "timestamp") else v or 0)
        for v in stamp
    )


def graph_routes(gr: GraphRAG) -> APIRouter:
    router = APIRouter()
    store, registry = gr.store, gr.registry

    @router.post(
        "/graph/import",
        summary="Importar un grafo (entidades y relaciones) sin LLM",
        description="Escribe entidades y relaciones con sus vectores, por lotes y en segundo plano, sin llamar al LLM. Es idempotente: repetir la carga no duplica nada, porque cada entidad se identifica por su nombre y cada relación por su par de entidades. Con dry_run solo valida.",
    )
    async def import_graph(body: ImportIn):
        need_db(gr)
        ws = registry.workspace()
        entities, relations, problems = prepare(
            [e.model_dump(exclude_none=True) for e in body.entities],
            [r.model_dump(exclude_none=True) for r in body.relationships],
        )
        if body.dry_run:
            return {
                "valid": not problems,
                "problems": problems[:50],
                "entities": len(entities),
                "relationships": len(relations),
            }
        if problems:
            more = f" · y {len(problems) - 5} más" if len(problems) > 5 else ""
            raise HTTPException(
                422, f"No se ha escrito nada. {' · '.join(problems[:5])}{more}"
            )
        job = await store.create_job(
            ws,
            "import",
            f"Importar grafo en {ws}",
            total=len(entities) + len(relations),
            detail={"entities": len(entities), "relationships": len(relations)},
        )
        entry = registry.current_entry()

        async def run(job, cancel):
            async def report(done, counts):
                await store.update_job(
                    job["id"], done=done, message=summary(counts), detail=counts
                )

            with entry.held():
                if await write_graph(
                    entry.rag,
                    entities,
                    relations,
                    skip=body.on_conflict == "skip",
                    batch_size=body.batch_size,
                    stopped=cancel.is_set,
                    report=report,
                ):
                    cancel.clear()  # pedido demasiado tarde: ya está todo escrito

        gr.spawn(gr.run_job(job, run))
        return job

    @router.get(
        "/graph/import/{jid}",
        summary="Progreso de una importación",
        description="Lo mismo que GET /jobs/{jid}, para seguir una importación.",
    )
    async def import_status(jid: JobId):
        return await find_job(gr, jid)

    @router.get(
        "/graph/communities",
        summary="Comunidades (Louvain) de todo el grafo del workspace",
        description="Grupos de entidades más unidas entre sí que con el resto, calculados sobre el grafo completo con el peso de cada relación. Cada grupo lleva el nombre de su entidad con más relaciones dentro. Con el mismo grafo y la misma resolución el resultado no cambia.",
    )
    async def communities(
        resolution: float = Query(
            1.0,
            ge=0.1,
            le=5,
            description="Más alta: más comunidades y más pequeñas. Más baja: menos y más grandes.",
        ),
        degrees: bool = Query(
            False,
            description="Añade, por entidad, cuántas relaciones tiene en total (degrees) y dentro de su comunidad (inside).",
        ),
    ):
        rag = gr.current_rag()
        found = await gr.analyzer.get(
            rag.chunk_entity_relation_graph,
            resolution,
            store.pool if store.ready else None,
        )
        out = {
            "communities": found.communities,
            "modularity": found.modularity,
            "resolution": resolution,
            "isolated": found.isolated,
            "ungrouped": found.ungrouped,
        }
        if degrees:
            out |= {"degrees": found.degree, "inside": found.inside}
        return out

    @router.post(
        "/graph/subgraph",
        summary="Trozo del grafo formado por las entidades que se piden",
        description="Las entidades pedidas y las relaciones que hay entre ellas, con el mismo formato que GET /graphs. missing lleva las que no existen.",
    )
    async def subgraph(body: SubgraphIn):
        graph = gr.current_rag().chunk_entity_relation_graph
        names = list(dict.fromkeys(n.strip() for n in body.entities if n.strip()))
        nodes = await graph.get_nodes_batch(names)
        inside = set(nodes)
        pairs = {
            (min(a, b), max(a, b))
            for edges in (await graph.get_nodes_edges_batch(list(nodes))).values()
            for a, b in edges
            if a != b and a in inside and b in inside
        }
        ordered = sorted(pairs)
        edges = await graph.get_edges_batch([{"src": a, "tgt": b} for a, b in ordered])
        return {
            "nodes": [
                {"id": n, "labels": [n], "properties": nodes[n]}
                for n in names
                if n in nodes
            ],
            "edges": [
                {
                    "id": f"{a}-{b}",
                    "type": "DIRECTED",
                    "source": a,
                    "target": b,
                    "properties": edges[(a, b)],
                }
                for a, b in ordered
                if (a, b) in edges
            ],
            "missing": [n for n in names if n not in nodes],
            "is_truncated": False,
        }

    @router.get(
        "/graph/stats",
        summary="Contadores del grafo y tipos de entidad",
        description="Total de entidades y relaciones, cuántas entidades hay de cada tipo y cuántos nodos devuelve como máximo GET /graphs. version cambia cada vez que se escribe en el grafo: sirve para saber si hay que volver a pedirlo.",
    )
    async def graph_stats():
        need_db(gr)
        rag = gr.current_rag()
        graph = rag.chunk_entity_relation_graph
        ws = storage_workspace(graph, registry.workspace())
        pool = store.pool
        # MAX_GRAPH_NODES: LightRAG no devuelve más nodos por petición, se pida lo que se pida
        limit = int(getattr(rag, "max_graph_nodes", None) or 1000)
        ready = await table_exists(pool, "lightrag_graph_nodes")
        stamp = await gr.analyzer.stamp(graph, pool) if ready else None
        if stamp is None:
            return {
                "entities": 0,
                "relations": 0,
                "types": [],
                "max_nodes": limit,
                "version": "0",
            }
        # «Driver» y «driver» son el mismo tipo: LightRAG guarda en minúsculas lo que extrae
        types = await pool.fetch(
            f"SELECT {TYPE_SQL} AS type, count(*) AS n FROM lightrag_graph_nodes n "
            "WHERE workspace=$1 GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 200",
            ws,
        )
        entities, _, relations, _ = stamp
        return {
            "entities": entities,
            "relations": relations,
            "types": [dict(r) for r in types],
            "max_nodes": limit,
            "version": graph_version(stamp),
        }

    return router
