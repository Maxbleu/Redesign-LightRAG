"""Guardar ajustes sustituye la instancia del workspace sin cortar lo que tenía empezado."""

import asyncio

import pytest

from lightrag.api.graphrag.registry import Entry, Registry

pytestmark = pytest.mark.offline


class _Rag:
    def __init__(self):
        self.closed = 0

    async def finalize_storages(self):
        self.closed += 1


def _registry(*names):
    registry = Registry(None, None, None, "f1db")
    for name in names:
        registry.entries[name] = Entry(name, _Rag(), None, None)
    return registry


async def test_an_idle_instance_is_closed_at_once():
    registry = _registry("f1db", "pruebas")
    entry = registry.entries["f1db"]
    await registry.reload("f1db")
    assert entry.rag.closed == 1
    assert list(registry.entries) == ["pruebas"]
    assert not registry.retiring


async def test_an_instance_in_use_finishes_first():
    registry = _registry("f1db")
    entry = registry.entries["f1db"]
    with entry.held():
        await registry.reload("f1db")
        await asyncio.sleep(0)
        # la petición sigue con la suya, y la siguiente abrirá una nueva
        assert entry.rag.closed == 0
        assert "f1db" not in registry.entries
    registry.retiring.pop(entry).cancel()
    await registry._retire(entry, every=0)
    assert entry.rag.closed == 1


async def test_global_settings_replace_every_instance():
    registry = _registry("f1db", "pruebas")
    rags = [e.rag for e in registry.entries.values()]
    with registry.entries["f1db"].held():
        await registry.reload(None)
        assert [r.closed for r in rags] == [0, 1]
        assert not registry.entries
        await registry.shutdown()
    assert [r.closed for r in rags] == [1, 1]
    assert not registry.retiring


async def test_shutdown_closes_what_is_open():
    registry = _registry("f1db", "pruebas")
    rags = [e.rag for e in registry.entries.values()]
    await registry.shutdown()
    assert [r.closed for r in rags] == [1, 1]
