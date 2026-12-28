"""Importar un grafo: qué se rechaza antes de escribir y qué se cuenta al escribirlo."""

import pytest

from lightrag.api.graphrag.graph_import import prepare, summary, write_graph

pytestmark = pytest.mark.offline


def _entity(name, **more):
    return {"entity_name": name, "entity_type": "driver", "description": "", **more}


def _relation(src, tgt, **more):
    return {"src_id": src, "tgt_id": tgt, "description": "", "weight": 1.0, **more}


def test_names_as_lightrag_writes_them():
    entities, relations, problems = prepare(
        [_entity("  Lewis Hamilton ")],
        [
            {
                "source_entity": " Lewis Hamilton",
                "target_entity": "Mercedes ",
                "weight": 2.0,
            }
        ],
    )
    assert problems == []
    assert entities[0]["entity_name"] == "Lewis Hamilton"
    assert relations == [
        {"src_id": "Lewis Hamilton", "tgt_id": "Mercedes", "weight": 2.0}
    ]


@pytest.mark.parametrize(
    "entities, relations, said",
    [
        ([_entity("Senna"), _entity(" ")], [], "Entidad 2: falta entity_name"),
        ([_entity("44")], [], "Entidad 1: «44» no vale como nombre"),
        ([], [_relation("Senna", "")], "Relación 1: falta tgt_id"),
        ([], [_relation("Senna", " Senna ")], "Relación 1: une «Senna» consigo misma"),
        ([], [_relation("Senna", "Lotus", weight=-1.0)], "Relación 1: el peso"),
        ([], [_relation("Senna", "Lotus", weight=float("nan"))], "Relación 1: el peso"),
        ([_entity("Senna", file_path="a\x00b")], [], "Entidad 1: file_path"),
    ],
)
def test_what_would_fail_halfway_is_refused_before_writing(entities, relations, said):
    problems = prepare(entities, relations)[2]
    assert len(problems) == 1
    assert problems[0].startswith(said)


class _Graph:
    def __init__(self, nodes=(), edges=()):
        self.nodes = set(nodes)
        self.edges = {tuple(sorted(e)) for e in edges}

    async def has_nodes_batch(self, ids):
        return {i for i in ids if i in self.nodes}

    async def get_edges_batch(self, pairs):
        return {
            (p["src"], p["tgt"]): {}
            for p in pairs
            if tuple(sorted((p["src"], p["tgt"]))) in self.edges
        }


class _Rag:
    def __init__(self, graph):
        self.chunk_entity_relation_graph = graph
        self.written = []

    async def ainsert_custom_kg(self, kg):
        graph = self.chunk_entity_relation_graph
        self.written += kg["entities"] + kg["relationships"]
        graph.nodes |= {e["entity_name"] for e in kg["entities"]}
        graph.edges |= {
            tuple(sorted((r["src_id"], r["tgt_id"]))) for r in kg["relationships"]
        }


async def _write(rag, entities, relations, skip=False, stop_after=None):
    seen = []

    async def report(done, counts):
        seen.append((done, counts))

    whole = await write_graph(
        rag,
        entities,
        relations,
        skip=skip,
        batch_size=2,
        stopped=lambda: stop_after is not None and len(seen) >= stop_after,
        report=report,
    )
    return whole, seen


E3 = [_entity("Senna"), _entity("Prost"), _entity("Lotus")]
R2 = [_relation("Lotus", "Senna"), _relation("Prost", "Senna")]


async def test_new_and_updated_are_counted_apart():
    rag = _Rag(_Graph(["Senna"], [("Senna", "Lotus")]))
    whole, seen = await _write(rag, E3, R2)
    assert whole
    assert seen[-1] == (5, {"created": 3, "updated": 2, "skipped": 0})
    assert len(rag.written) == 5
    assert summary(seen[-1][1]) == "3 creadas · 2 actualizadas"
    assert summary({"created": 1, "updated": 0, "skipped": 0}) == "1 creada"


async def test_skipping_leaves_what_exists_alone():
    rag = _Rag(_Graph(["Senna"], [("Senna", "Lotus")]))
    _, seen = await _write(rag, E3, R2, skip=True)
    assert seen[-1] == (5, {"created": 3, "updated": 0, "skipped": 2})
    assert "Senna" not in [e.get("entity_name") for e in rag.written]


async def test_repeated_in_the_same_file():
    rag = _Rag(_Graph())
    _, seen = await _write(rag, [E3[0], E3[0]], [R2[0], _relation("Senna", "Lotus")])
    assert seen[-1][1] == {"created": 2, "updated": 2, "skipped": 0}
    rag = _Rag(_Graph())
    _, seen = await _write(rag, [E3[0], E3[0]], [], skip=True)
    assert seen[-1][1] == {"created": 1, "updated": 0, "skipped": 1}


async def test_stopping_keeps_what_is_written():
    rag = _Rag(_Graph())
    whole, seen = await _write(rag, E3, R2, stop_after=1)
    assert not whole
    assert seen == [(2, {"created": 2, "updated": 0, "skipped": 0})]
    assert len(rag.written) == 2
