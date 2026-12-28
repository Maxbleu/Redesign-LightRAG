"""El grafo de ejemplo del repositorio: se puede importar y sale como lo cuentan el README y las fotos."""

import json
from pathlib import Path

import pytest

from lightrag.api.graphrag.analysis import detect
from lightrag.api.graphrag.graph_import import prepare

pytestmark = pytest.mark.offline

EXAMPLE = Path(__file__).parents[3] / "examples" / "f1" / "graph.json"


@pytest.fixture(scope="module")
def graph():
    data = json.loads(EXAMPLE.read_text(encoding="utf-8"))
    entities, relations, problems = prepare(data["entities"], data["relationships"])
    assert problems == []
    return entities, relations


def test_nothing_is_repeated_or_left_alone(graph):
    entities, relations = graph
    names = {e["entity_name"] for e in entities}
    pairs = {frozenset((r["src_id"], r["tgt_id"])) for r in relations}
    assert (len(entities), len(relations)) == (27, 79)
    assert (len(names), len(pairs)) == (27, 79)
    assert set().union(*pairs) == names


def test_each_community_is_a_team(graph):
    entities, relations = graph
    teams = {e["entity_name"] for e in entities if e["entity_type"] == "constructor"}
    found = detect(
        [e["entity_name"] for e in entities],
        [(r["src_id"], r["tgt_id"], r["weight"]) for r in relations],
    )
    assert {c["name"] for c in found.communities} == teams
    assert found.member["Silverstone"] == found.member["Mercedes"]
