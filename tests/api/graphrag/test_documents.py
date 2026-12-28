"""Contadores de la lista de documentos: cada filtro cuenta con los demás aplicados."""

import json

import pytest

from lightrag.api.graphrag.documents import list_documents, summarize

pytestmark = pytest.mark.offline

FACETS = [
    {"status": "processed", "type": "md", "n": 7, "chunks": 90},
    {"status": "processed", "type": "pdf", "n": 3, "chunks": 60},
    {"status": "failed", "type": "pdf", "n": 1, "chunks": 0},
    {"status": "processing", "type": "csv", "n": 1, "chunks": 4},
]


def test_without_filters_everything_is_counted():
    out = summarize(FACETS, "all", None, 1, 5)
    assert out["status_counts"] == {
        "all": 12,
        "processed": 10,
        "processing": 1,
        "pending": 0,
        "failed": 1,
    }
    assert out["types"] == [
        {"type": "md", "n": 7},
        {"type": "pdf", "n": 4},
        {"type": "csv", "n": 1},
    ]
    assert out["chunks"] == 154
    assert (out["pagination"]["total_count"], out["pagination"]["total_pages"]) == (
        12,
        3,
    )


def test_each_filter_narrows_the_others_but_not_itself():
    out = summarize(FACETS, "processed", "pdf", 1, 20)
    # los estados cuentan solo los PDF; los tipos, solo los procesados
    assert out["status_counts"]["all"] == 4
    assert out["status_counts"]["failed"] == 1
    assert out["types"] == [{"type": "md", "n": 7}, {"type": "pdf", "n": 3}]
    assert out["pagination"]["total_count"] == 3
    assert out["chunks"] == 60


def test_an_empty_workspace_has_one_empty_page():
    out = summarize([], "all", None, 1, 20)
    assert out["pagination"]["total_pages"] == 1
    assert out["status_counts"]["all"] == 0


async def test_the_page_and_the_words_reach_the_query():
    class Pool:
        async def fetchrow(self, sql, *args):
            self.sql, self.args = sql, args
            return {
                "facets": json.dumps(FACETS),
                "page": None,
                "documents": 12,
                "chunks": 154,
            }

    pool = Pool()
    out = await list_documents(
        pool, "f1db", "f1db", q="Gran Bretaña", sort="file_path", page=3, page_size=10
    )
    assert pool.args[1] == ["%gran%", "%bretana%"]
    assert pool.args[-2:] == (10, 20)
    assert "ORDER BY translate(lower(file_path)" in pool.sql
    assert out["documents"] == []
    assert out["workspace"] == {"documents": 12, "chunks": 154}
