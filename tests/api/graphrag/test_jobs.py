"""Los trabajos en segundo plano cuentan por qué han fallado."""

import asyncio
from types import SimpleNamespace

import pytest

from lightrag.api.graphrag.core import GraphRAG

pytestmark = pytest.mark.offline


class _Store:
    def __init__(self):
        self.job = {}

    async def update_job(self, jid, **values):
        self.job.update(values)


async def _run(body):
    gr = SimpleNamespace(cancel_flags={}, store=_Store())
    await GraphRAG.run_job(gr, {"id": "j1"}, body)
    return gr


async def test_finished_job():
    async def body(job, cancel):
        return None

    gr = await _run(body)
    assert gr.store.job["status"] == "done"
    assert gr.cancel_flags == {}


async def test_cancelled_job():
    async def body(job, cancel):
        cancel.set()

    assert (await _run(body)).store.job["status"] == "cancelled"


async def test_failed_job_says_why():
    async def body(job, cancel):
        raise RuntimeError("Connection error.")

    job = (await _run(body)).store.job
    assert job["status"] == "failed"
    assert job["message"].startswith("No se pudo conectar con el proveedor.")


async def test_interrupted_job():
    async def body(job, cancel):
        raise asyncio.CancelledError

    with pytest.raises(asyncio.CancelledError):
        await _run(body)
