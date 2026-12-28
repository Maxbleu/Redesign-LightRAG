"""Postgres puede arrancar más tarde que el servicio, y la interfaz enseña su dirección sin la contraseña."""

import asyncio
from types import SimpleNamespace

import pytest

from lightrag.api.graphrag import store as store_module
from lightrag.api.graphrag.core import GraphRAG
from lightrag.api.graphrag.routes.connections import measure_embedding

pytestmark = pytest.mark.offline


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    for name in ("DATABASE_URL", "POSTGRES_HOST", "POSTGRES_WORKSPACE", "APP_SECRET"):
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize(
    ("url", "shown"),
    [
        (
            "postgresql://postgres:s3cr3ta@postgres.railway.internal:5432/railway?sslmode=require",
            "postgresql://postgres:••••••••@postgres.railway.internal:5432/railway",
        ),
        (
            "postgresql://postgres:a@b@host:5432/db",
            "postgresql://postgres:••••••••@host:5432/db",
        ),
        ("postgresql://solo@host/db", "postgresql://solo@host/db"),
    ],
)
def test_the_shown_address_never_carries_the_password(monkeypatch, url, shown):
    monkeypatch.setenv("DATABASE_URL", url)
    assert store_module.shown_dsn() == shown


def test_without_an_address_it_says_which_variable_is_missing():
    store = store_module.Store()
    assert asyncio.run(store.start()) is False
    assert store.error == "Falta la variable DATABASE_URL."
    assert store_module.shown_dsn() is None


class FakeConnection:
    async def __aenter__(self):
        return self

    async def __aexit__(self, *_exc):
        return False

    async def execute(self, *_args):
        return "OK"


class FakePool:
    """Lo justo de asyncpg para arrancar: ninguna tabla de LightRAG todavía."""

    def __init__(self, tables=None):
        self.tables = tables or {}
        self.created = []

    def acquire(self):
        return FakeConnection()

    async def execute(self, query, *args):
        if "INSERT INTO graphrag_workspaces" in query:
            self.created.append(args[0])
        return "OK"

    async def fetchval(self, _query, table):
        return table if table in self.tables else None

    async def fetch(self, query):
        if "graphrag_workspaces" in query:
            return [{"id": ws} for ws in self.created]
        return [
            {"workspace": ws} for ws in self.tables[query.split("FROM ")[1].split()[0]]
        ]


def service(monkeypatch, *answers):
    """El servicio con Postgres respondiendo, por orden, lo que se le pasa."""
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@host/db")
    pending = list(answers)

    async def create_pool(*_args, **_options):
        answer = pending.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(store_module.asyncpg, "create_pool", create_pool)
    return GraphRAG(lambda *_: None, lambda *_: None, "f1db", None)


def test_the_connection_can_be_retried_without_restarting(monkeypatch):
    pool = FakePool()
    gr = service(monkeypatch, ConnectionRefusedError(111, "Connect call failed"), pool)

    async def run():
        first = await gr.connect()
        error = gr.store.error
        return first, error, await gr.connect(), await gr.connect()

    first, error, second, third = asyncio.run(run())
    assert (first, second, third) == (False, True, True)
    assert error.startswith("La base de datos no responde.")
    assert gr.store.error is None
    assert pool.created == ["f1db"]


def test_the_list_has_created_workspaces_and_those_with_data(monkeypatch):
    pool = FakePool(
        {"lightrag_graph_nodes": ["f1db", "motogp"], "lightrag_doc_status": ["notas"]}
    )
    gr = service(monkeypatch, pool)
    gr.registry.entries["leido_por_error"] = SimpleNamespace()

    async def run():
        await gr.connect()
        return await gr.all_workspace_ids()

    assert asyncio.run(run()) == ["f1db", "motogp", "notas"]


@pytest.mark.parametrize(
    ("declared", "adjustable", "expected"),
    [
        (0, False, {"dim": 256, "detail": "256 dimensiones"}),
        (
            256,
            False,
            {"dim": 256, "detail": "256 dimensiones, las mismas que dice el ajuste"},
        ),
        (
            512,
            False,
            {
                "ok": False,
                "dim": 256,
                "error": "El modelo devuelve 256 dimensiones y el ajuste dice 512.",
            },
        ),
        (
            512,
            True,
            {"dim": 512, "detail": "512 dimensiones, las mismas que dice el ajuste"},
        ),
    ],
)
def test_the_embedding_test_measures_what_the_model_returns(
    declared, adjustable, expected
):
    async def model(texts):
        return [[0.0] * 256 for _ in texts]

    class Embed:
        func = staticmethod(model)
        send_dimensions = adjustable

        async def __call__(self, texts):
            return [[0.0] * declared for _ in texts]

    assert asyncio.run(measure_embedding(Embed(), declared)) == expected
