"""Una clave ligada a un workspace no ve ni toca los demás, los pida como los pida."""

from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from lightrag.api.graphrag.registry import GraphRAGMiddleware
from lightrag.api.graphrag.routes import create_graphrag_routes

pytestmark = pytest.mark.offline

KEYS = {
    "grk_live_uno": {"id": "1", "name": "uno", "workspace": "uno", "scope": "rw"},
    "grk_live_lee": {"id": "2", "name": "lee", "workspace": "uno", "scope": "r"},
    "grk_live_todo": {"id": "3", "name": "todo", "workspace": None, "scope": "rw"},
}
JOBS = [{"id": "a", "workspace": "uno"}, {"id": "b", "workspace": "dos"}]


class FakePool:
    async def fetch(self, *_args):
        return []

    async def fetchval(self, query, *_args):
        return "16.4" if query.startswith("SHOW") else None


class FakeStore:
    ready = True
    pool = FakePool()

    async def lookup_key(self, plain):
        return KEYS.get(plain)

    async def list_workspaces(self):
        return [{"id": "uno"}, {"id": "dos"}]

    async def get_settings(self, _ws):
        return {}

    async def list_jobs(self, workspace=None, _limit=50):
        return [j for j in JOBS if workspace in (None, j["workspace"])]

    async def get_job(self, jid):
        return next((j for j in JOBS if j["id"] == jid), None)


@pytest.fixture
def client():
    async def ensure(_ws):
        return None

    async def all_workspace_ids():
        return ["uno", "dos"]

    store = FakeStore()
    store.box = SimpleNamespace(available=True)
    registry = SimpleNamespace(
        default_workspace="uno", ensure=ensure, entries={}, errors={}, mismatch=set()
    )
    gr = SimpleNamespace(
        store=store,
        registry=registry,
        default_workspace="uno",
        rebuilding=set(),
        cancel_flags={},
        tests={},
        all_workspace_ids=all_workspace_ids,
        auth_headers_for_key=lambda headers, _key: headers,
    )
    app = FastAPI()
    app.include_router(create_graphrag_routes(gr, lambda: None))
    app.add_middleware(GraphRAGMiddleware, graphrag=gr)
    return TestClient(app)


def call(client, key, method, path, **more):
    return client.request(method, path, headers={"X-API-Key": key, **more})


@pytest.mark.parametrize(
    "path",
    [
        "/workspaces/dos",
        "/workspaces/dos/export",
        "/storage/status?workspace=dos",
        "/jobs?workspace=dos",
    ],
)
def test_another_workspace_is_refused_in_the_path_and_in_the_query(client, path):
    answer = call(client, "grk_live_uno", "GET", path)
    assert answer.status_code == 403
    assert answer.json()["detail"] == "La clave solo da acceso al workspace «uno»."
    assert call(client, "grk_live_todo", "GET", path).status_code == 200


def test_another_workspace_is_refused_in_the_header(client):
    assert (
        call(
            client, "grk_live_uno", "GET", "/jobs", **{"LIGHTRAG-WORKSPACE": "dos"}
        ).status_code
        == 403
    )


def test_lists_only_show_its_own_workspace(client):
    listed = call(client, "grk_live_uno", "GET", "/workspaces").json()["workspaces"]
    assert [w["id"] for w in listed] == ["uno"]
    assert [
        j["id"] for j in call(client, "grk_live_uno", "GET", "/jobs").json()["jobs"]
    ] == ["a"]
    assert len(call(client, "grk_live_todo", "GET", "/jobs").json()["jobs"]) == 2


def test_jobs_of_other_workspaces_do_not_exist_for_it(client):
    assert call(client, "grk_live_uno", "GET", "/jobs/a").status_code == 200
    for method, path in (
        ("GET", "/jobs/b"),
        ("GET", "/graph/import/b"),
        ("POST", "/jobs/b/cancel"),
    ):
        assert call(client, "grk_live_uno", method, path).status_code == 404


@pytest.mark.parametrize(
    "path",
    [
        "/api-keys",
        "/connections",
        "/settings/schema",
        "/setup/status",
        "/workspaces/uno/settings",
        "/workspaces/_global/settings",
    ],
)
def test_no_key_reads_keys_connections_or_settings(client, path):
    assert call(client, "grk_live_todo", "GET", path).status_code == 403


def test_a_read_only_key_cannot_write(client):
    assert (
        call(client, "grk_live_lee", "POST", "/graph/import").json()["detail"]
        == "La clave es de solo lectura."
    )
    assert call(client, "grk_live_mala", "GET", "/jobs").status_code == 401
