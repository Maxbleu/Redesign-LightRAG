"""Re-embeber: el avance cuenta textos vectorizados y una cancelación no se presenta como terminada."""

import asyncio
from types import SimpleNamespace

import pytest

from lightrag.api.graphrag import reembed as module
from lightrag.api.graphrag.core import GraphRAG
from lightrag.api.graphrag.reembed import CANCELLING, HALFWAY, TOO_LATE, Progress

pytestmark = pytest.mark.offline


def test_progress_counts_embedded_texts():
    progress = Progress(total=3)

    async def provider(texts, context="document"):
        return [[0.0]] * len(texts)

    embed = progress.counting(provider)
    asyncio.run(embed(["a", "b"], context="document"))
    assert progress.fields(False)["done"] == 2
    asyncio.run(embed(["b", "c"]))  # un reintento no pasa del total
    assert progress.fields(False)["done"] == 3
    assert progress.fields(False)["message"] == "Abriendo los almacenes del workspace"
    progress.stage = "relationships"
    assert progress.fields(False)["message"] == "Vectorizando relaciones"
    assert progress.fields(True)["message"] == CANCELLING
    progress.stage = "chunks"
    assert progress.fields(True)["message"] == TOO_LATE


class _Store:
    pool = None

    def __init__(self):
        self.job = {}

    async def effective_overlay(self, ws):
        return {}

    async def update_job(self, jid, **values):
        self.job.update(values)


class _Registry:
    def __init__(self, opens=True):
        self.build_lock = asyncio.Lock()
        self.opens = opens
        self.opened = 0

    async def reload(self, ws):
        pass

    async def ensure(self, ws):
        if not self.opens:
            raise RuntimeError("Los vectores son de otro modelo")
        self.opened += 1


def _stats(label, errors=()):
    return {"label": label, "rebuilt": 2, "errors": list(errors)}


async def _run(monkeypatch, *, opens=True, cancel_during=None, errors=(), fragments=2):
    flag = {}

    def tool(ws, overlay, progress):
        async def entities_relations():
            progress.embedded += 4
            if cancel_during == "relations":
                flag["cancel"].set()
            return [_stats("entities"), _stats("relationships")]

        async def chunks():
            progress.embedded += fragments
            if cancel_during == "chunks":
                flag["cancel"].set()
            return [_stats("chunks", errors)]

        async def ready():
            return True

        async def nothing():
            pass

        return SimpleNamespace(
            setup_storages=ready,
            run_rebuild_entities_relations=entities_relations,
            run_rebuild_chunks=chunks,
            move_corpus_version=nothing,
            all_storages=lambda: [None],
            release_anchor_lock=lambda: None,
        )

    async def records(pool, ws):
        return {"entities": 2, "relationships": 2, "chunks": fragments}

    monkeypatch.setattr(module, "_tool", tool)
    monkeypatch.setattr(module, "_records", records)
    gr = SimpleNamespace(
        store=_Store(), registry=_Registry(opens), rebuilding=set(), cancel_flags={}
    )

    async def body(job, cancel):
        flag["cancel"] = cancel
        await module.reembed(gr, "f1db", job, cancel)

    await GraphRAG.run_job(gr, {"id": "j1"}, body)
    assert gr.rebuilding == set()
    return gr


async def test_finished(monkeypatch):
    gr = await _run(monkeypatch)
    job = gr.store.job
    assert (job["status"], job["done"], job["total"]) == ("done", 6, 6)
    assert job["message"] == "Vectores reconstruidos"
    assert gr.registry.opened == 1


@pytest.mark.parametrize("opens", [True, False])
async def test_cancelled_says_what_is_missing(monkeypatch, opens):
    # con otro modelo el workspace sigue sin abrirse, y no por eso ha fallado el trabajo
    job = (await _run(monkeypatch, opens=opens, cancel_during="relations")).store.job
    assert (job["status"], job["done"]) == ("cancelled", 4)
    assert job["message"] == HALFWAY


@pytest.mark.parametrize("when, fragments", [("chunks", 2), ("relations", 0)])
async def test_cancelled_with_nothing_left_is_finished(monkeypatch, when, fragments):
    gr = await _run(monkeypatch, cancel_during=when, fragments=fragments)
    job = gr.store.job
    assert (job["status"], job["message"]) == ("done", "Vectores reconstruidos")


async def test_lost_vectors_are_a_failure(monkeypatch):
    lost = [{"error_msg": "Connection error."}]
    job = (await _run(monkeypatch, errors=lost)).store.job
    assert job["status"] == "failed"
    assert job["message"].startswith(
        "No se han guardado todos los vectores: No se pudo"
    )
