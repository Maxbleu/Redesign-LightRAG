"""Comunidades del grafo completo: nombres, orden, entidades sueltas y memoria."""

import random
from datetime import datetime, timedelta, timezone

import pytest

from lightrag.api.graphrag.analysis import Analyzer, detect, edge_weight
from lightrag.api.graphrag.routes.graph import graph_version

pytestmark = pytest.mark.offline


def clique(names, weight=1.0):
    return [(a, b, weight) for i, a in enumerate(names) for b in names[i + 1 :]]


TEAM_A = ["Mercedes", "Hamilton", "Rosberg", "Russell"]
TEAM_B = ["Ferrari", "Leclerc", "Sainz"]


def two_teams():
    edges = clique(TEAM_A) + clique(TEAM_B)
    # el equipo es el miembro que más une dentro de su grupo
    edges = [(a, b, 3.0 if a in ("Mercedes", "Ferrari") else w) for a, b, w in edges]
    return edges + [("Hamilton", "Ferrari", 1.0)]


def test_communities_are_named_after_their_central_entity():
    out = detect(TEAM_A + TEAM_B, two_teams())
    assert [(c["id"], c["name"], c["size"]) for c in out.communities] == [
        (1, "Mercedes", 4),
        (2, "Ferrari", 3),
    ]
    assert out.communities[0]["nodes"][0] == "Mercedes"
    assert out.communities[0]["relations"] == 6
    assert [c["external"] for c in out.communities] == [1, 1]
    assert out.member["Leclerc"] == 2
    assert out.degree["Ferrari"] == 3
    assert out.modularity > 0.3


def test_the_central_entity_is_the_one_with_most_relations_inside():
    # Senna pesa más, pero McLaren se relaciona con más miembros: es quien sostiene el grupo
    edges = [("McLaren", n, 1.0) for n in ("Senna", "Norris", "Piastri", "Häkkinen")]
    edges += [("Senna", "Mónaco", 9.0), ("Mónaco", "McLaren", 1.0)]
    out = detect([], edges, resolution=0.2)
    assert [c["name"] for c in out.communities] == ["McLaren"]
    assert out.communities[0]["nodes"][:3] == ["McLaren", "Mónaco", "Senna"]
    assert (out.inside["McLaren"], out.inside["Senna"]) == (5, 2)


def test_same_graph_gives_the_same_communities_in_any_order():
    edges = two_teams()
    expected = detect(TEAM_A + TEAM_B, edges)
    rng = random.Random(7)
    for _ in range(5):
        shuffled = [(b, a, w) if rng.random() < 0.5 else (a, b, w) for a, b, w in edges]
        rng.shuffle(shuffled)
        nodes = TEAM_A + TEAM_B
        rng.shuffle(nodes)
        assert detect(nodes, shuffled) == expected


def test_entities_without_relations_are_not_communities():
    out = detect(TEAM_B + ["Imola", "Zandvoort"], clique(TEAM_B))
    assert [c["name"] for c in out.communities] == ["Ferrari"]
    assert out.isolated == 2
    assert "Imola" not in out.member
    assert out.degree["Imola"] == 0


def test_every_community_holds_relations_between_its_members():
    rng = random.Random(3)
    names = [f"n{i}" for i in range(60)]
    edges = {tuple(sorted(rng.sample(names, 2))) for _ in range(110)}
    out = detect(names, [(a, b, 1.0) for a, b in edges], resolution=2.0)
    assert all(c["relations"] >= 1 and c["size"] >= 2 for c in out.communities)
    placed = sum(c["size"] for c in out.communities)
    assert placed + out.isolated + out.ungrouped == len(names)


def test_higher_resolution_gives_more_communities():
    ring = [clique([f"{k}{i}" for i in range(4)]) for k in "abcdefgh"]
    edges = [e for part in ring for e in part]
    edges += [(f"{a}0", f"{b}1", 1.0) for a, b in zip("abcdefgh", "bcdefgha")]
    low = detect([], edges, resolution=0.1)
    high = detect([], edges, resolution=2.0)
    assert len(low.communities) < len(high.communities)


def test_empty_graph_and_self_loops():
    assert detect([], []).communities == []
    alone = detect(["Monza"], [("Monza", "Monza", 4.0)])
    assert alone.communities == []
    assert (alone.isolated, alone.modularity) == (1, 0.0)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, 1.0),
        ("", 1.0),
        ("2.5", 2.5),
        (0, 0.0),
        ("muchas", 1.0),
        (-3, 1.0),
        (float("nan"), 1.0),
    ],
)
def test_edge_weight(raw, expected):
    assert edge_weight(raw) == expected


class PGTableGraphStorage:
    """El nombre de la clase es lo que decide leer las tablas directamente."""

    workspace = "f1db"
    namespace = "chunk_entity_relation"


class FakePool:
    def __init__(self):
        self.stamp = (7, "t0", 10, "t0")
        self.loads = 0

    async def fetchrow(self, _sql, *_args):
        return self.stamp

    async def fetch(self, sql, *_args):
        if "lightrag_graph_nodes" in sql:
            self.loads += 1
            return [{"id": n} for n in TEAM_A + TEAM_B]
        return [{"src_id": a, "tgt_id": b, "weight": str(w)} for a, b, w in two_teams()]


async def test_result_is_remembered_until_the_graph_changes():
    analyzer, pool, storage = Analyzer(), FakePool(), PGTableGraphStorage()
    first = await analyzer.get(storage, 1.0, pool)
    assert await analyzer.get(storage, 1.0, pool) is first
    assert pool.loads == 1
    await analyzer.get(storage, 1.5, pool)
    assert pool.loads == 2
    pool.stamp = (8, "t1", 11, "t1")
    assert await analyzer.get(storage, 1.0, pool) is not first
    assert pool.loads == 3


async def test_other_graph_storages_go_through_the_common_interface():
    class Memory:
        workspace, namespace = "w", "n"

        async def get_all_labels(self):
            return TEAM_B + ["Imola"]

        async def get_all_edges(self):
            return [
                {"source": a, "target": b, "weight": w} for a, b, w in clique(TEAM_B)
            ]

    out = await Analyzer().get(Memory())
    assert [c["name"] for c in out.communities] == ["Ferrari"]
    assert out.isolated == 1


def test_version_changes_with_every_write():
    then = datetime(2026, 1, 1, tzinfo=timezone.utc)
    later = then + timedelta(microseconds=1)
    version = graph_version((3, then, 2, then))
    assert version == graph_version((3, then, 2, then))
    for stamp in ((4, then, 2, then), (3, later, 2, then), (3, then, 2, later)):
        assert graph_version(stamp) != version
    assert graph_version((0, None, 0, None)) == "0-0-0-0"
