"""Búsqueda global: palabras sin acentos, comodines escritos tal cual y una sola llamada a embeddings."""

import pytest

from lightrag.api.graphrag.search import NEAR, Finder, fold, patterns, similar

pytestmark = pytest.mark.offline


def test_accents_and_case_do_not_matter():
    assert fold("MÓNACO Räikkönen Español") == "monaco raikkonen espanol"
    assert patterns("Gran  Bretaña gran") == ["%gran%", "%bretana%"]


def test_like_wildcards_are_literal():
    assert patterns(r"50%_a\b") == [r"%50\%\_a\\b%"]


class Store:
    def __init__(self, rows):
        self.rows, self.calls = rows, []

    async def query(self, _q, top_k, query_embedding=None):
        self.calls.append((top_k, query_embedding))
        return self.rows


class Rag:
    def __init__(self):
        self.embedded = []
        self.entities_vdb = Store([{"entity_name": "Mónaco"}])
        self.relationships_vdb = Store([{"src_id": "Senna", "tgt_id": "Mónaco"}])
        self.chunks_vdb = Store([{"id": "chunk-1"}])

    async def embedding_func(self, texts, **kwargs):
        self.embedded.append((texts, kwargs.get("context")))
        return [[0.1, 0.2]]


async def test_one_embedding_call_for_every_kind_of_result():
    rag = Rag()
    near = await similar(
        rag, "montecarlo", ["entities", "relations", "documents"], NEAR
    )
    assert rag.embedded == [(["montecarlo"], "query")]
    assert near == {
        "entities": ["Mónaco"],
        "relations": [("Mónaco", "Senna")],
        "chunks": ["chunk-1"],
    }
    assert rag.entities_vdb.calls == [(NEAR, [0.1, 0.2])]


async def test_nothing_to_look_for_needs_no_embedding():
    rag = Rag()
    assert await similar(rag, "x", [], NEAR) == {}
    assert rag.embedded == []


class Pool:
    def __init__(self, rows):
        self.rows, self.args = rows, None

    async def fetch(self, _sql, *args):
        self.args = args
        return self.rows


async def test_rows_say_why_they_are_there():
    pool = Pool(
        [
            {"id": "Mónaco", "hit": True, "total": 5},
            {"id": "Monza", "hit": False, "total": 5},
        ]
    )
    rows, total = await Finder(pool, "Mónaco", 2).entities(
        "f1db", ["Monza"], " Circuit ", None
    )
    assert total == 5
    assert [r["match"] for r in rows] == ["exact", "similar"]
    assert "circuit" in pool.args  # el tipo se compara sin mayúsculas ni espacios


async def test_a_blank_search_matches_nothing_by_words():
    pool = Pool([])
    assert await Finder(pool, "   ", 8).chunks("f1db", []) == ([], 0)
    assert pool.args[2] is False
