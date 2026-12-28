"""Análisis del grafo completo de un workspace: comunidades, grados y entidades sueltas.

Una comunidad es una propiedad del grafo, no del trozo que se ve en el lienzo. Por eso se
calcula con todas las relaciones del workspace y se guarda en memoria hasta que el grafo
cambia: el número, el nombre y los miembros de cada comunidad son los mismos en el lienzo,
en la búsqueda y en la consulta, y no dependen de la profundidad ni del máximo de nodos.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any, Iterable

SEED = 42
#: Una relación con peso 0 sigue siendo una relación: une, pero muy poco.
MIN_WEIGHT = 0.01
#: Resoluciones que se recuerdan a la vez (de todos los workspaces).
MAX_RESULTS = 24

Edge = tuple[str, str, float]


@dataclass
class Analysis:
    communities: list[dict] = field(default_factory=list)
    #: entidad -> número de su comunidad
    member: dict[str, int] = field(default_factory=dict)
    #: entidad -> número total de relaciones en el workspace
    degree: dict[str, int] = field(default_factory=dict)
    #: entidad -> relaciones con otras de su misma comunidad
    inside: dict[str, int] = field(default_factory=dict)
    #: entidades sin ninguna relación
    isolated: int = 0
    #: entidades con relaciones que no llegan a formar grupo con nadie
    ungrouped: int = 0
    modularity: float = 0.0


def edge_weight(value: Any) -> float:
    """Peso de una relación: las veces que aparece en las fuentes, o la importancia dada a mano."""
    try:
        w = 1.0 if value in (None, "") else float(value)
    except (TypeError, ValueError):
        return 1.0
    return w if w == w and w >= 0 else 1.0


def detect(
    nodes: Iterable[str], edges: Iterable[Edge], resolution: float = 1.0
) -> Analysis:
    """Comunidades de Louvain con pesos, sin dirección. El mismo grafo da siempre el mismo resultado.

    El nombre de una comunidad es su entidad central: la que se relaciona con más miembros del
    grupo. A igualdad, la que suma más peso con ellos, la que tiene más relaciones en total y,
    por último, el orden alfabético.
    """
    import networkx as nx

    pairs = sorted((a, b, w) if a <= b else (b, a, w) for a, b, w in edges if a != b)
    names = sorted({n for a, b, _ in pairs for n in (a, b)})
    index = {n: i for i, n in enumerate(names)}
    # Louvain trabaja con enteros: el orden de recorrido no depende del hash de los textos.
    g = nx.Graph()
    g.add_nodes_from(range(len(names)))
    for a, b, w in pairs:
        g.add_edge(index[a], index[b], weight=max(edge_weight(w), MIN_WEIGHT))
    everyone = set(nodes) | set(names)
    out = Analysis(degree={n: 0 for n in everyone}, isolated=len(everyone) - len(names))
    out.degree.update({names[i]: d for i, d in g.degree()})
    if not names:
        return out

    parts = nx.community.louvain_communities(
        g, weight="weight", resolution=resolution, seed=SEED
    )
    out.modularity = round(float(nx.community.modularity(g, parts, weight="weight")), 3)
    groups = []
    for part in parts:
        if len(part) < 2:
            out.ungrouped += len(part)
            continue
        pull = {i: 0.0 for i in part}
        inner = {i: 0 for i in part}
        for i in part:
            for j, data in g.adj[i].items():
                if j in part:
                    pull[i] += data["weight"]
                    inner[i] += 1
        order = sorted(
            part, key=lambda i: (-inner[i], -pull[i], -g.degree(i), names[i])
        )
        inside = sum(inner.values()) // 2
        out.inside.update({names[i]: n for i, n in inner.items()})
        groups.append(
            {
                "name": names[order[0]],
                "size": len(part),
                "relations": inside,
                "external": sum(g.degree(i) for i in part) - 2 * inside,
                "nodes": [names[i] for i in order],
            }
        )
    groups.sort(key=lambda c: (-c["size"], -c["relations"], c["name"]))
    for n, c in enumerate(groups, start=1):
        out.communities.append({"id": n, **c})
        out.member.update(dict.fromkeys(c["nodes"], n))
    return out


class Analyzer:
    """Calcula y recuerda el análisis de cada workspace mientras su grafo no cambie."""

    def __init__(self) -> None:
        self._results: OrderedDict[tuple, tuple[Any, Analysis]] = OrderedDict()
        self._locks: dict[tuple, asyncio.Lock] = {}

    async def get(
        self, storage: Any, resolution: float = 1.0, pool: Any = None
    ) -> Analysis:
        scope = (getattr(storage, "workspace", ""), getattr(storage, "namespace", ""))
        key = (*scope, round(float(resolution), 2))
        # Dos peticiones iguales a la vez hacen el cálculo una sola vez.
        async with self._locks.setdefault(scope, asyncio.Lock()):
            stamp = await self.stamp(storage, pool)
            saved = self._results.get(key)
            if saved and stamp is not None and saved[0] == stamp:
                self._results.move_to_end(key)
                return saved[1]
            nodes, edges = await self._load(storage, pool)
            # networkx es Python puro: en un hilo aparte el servidor sigue atendiendo peticiones.
            result = await asyncio.to_thread(detect, nodes, edges, key[2])
            if stamp is not None:
                self._results[key] = (stamp, result)
                while len(self._results) > MAX_RESULTS:
                    self._results.popitem(last=False)
            return result

    @staticmethod
    def _in_tables(storage: Any, pool: Any) -> bool:
        return pool is not None and type(storage).__name__ == "PGTableGraphStorage"

    async def stamp(self, storage: Any, pool: Any) -> tuple | None:
        """Huella barata del grafo: entidades, su último cambio, relaciones y su último cambio.
        Si no varía, las comunidades tampoco. None = no se puede saber."""
        if not self._in_tables(storage, pool):
            return None
        row = await pool.fetchrow(
            """SELECT (SELECT count(*) FROM lightrag_graph_nodes WHERE workspace=$1 AND namespace=$2) AS nodes,
                      (SELECT max(updated_at) FROM lightrag_graph_nodes WHERE workspace=$1 AND namespace=$2) AS nodes_at,
                      (SELECT count(*) FROM lightrag_graph_edges WHERE workspace=$1 AND namespace=$2) AS edges,
                      (SELECT max(updated_at) FROM lightrag_graph_edges WHERE workspace=$1 AND namespace=$2) AS edges_at""",
            storage.workspace,
            storage.namespace,
        )
        return tuple(row)

    async def _load(self, storage: Any, pool: Any) -> tuple[list[str], list[Edge]]:
        if self._in_tables(storage, pool):
            args = (storage.workspace, storage.namespace)
            nodes = await pool.fetch(
                "SELECT id FROM lightrag_graph_nodes WHERE workspace=$1 AND namespace=$2",
                *args,
            )
            edges = await pool.fetch(
                "SELECT src_id, tgt_id, properties->>'weight' AS weight FROM lightrag_graph_edges "
                "WHERE workspace=$1 AND namespace=$2",
                *args,
            )
            return [r["id"] for r in nodes], [
                (r["src_id"], r["tgt_id"], edge_weight(r["weight"])) for r in edges
            ]
        labels = await storage.get_all_labels()
        edges = await storage.get_all_edges()
        return list(labels), [
            (e["source"], e["target"], edge_weight(e.get("weight"))) for e in edges
        ]
