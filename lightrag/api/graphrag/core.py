"""Objeto central de GraphRAG: almacén, registro de workspaces y utilidades
compartidas por el middleware y las rutas nuevas."""

from __future__ import annotations

import asyncio
import os
from typing import Any, Callable

from lightrag.utils import logger

from .analysis import Analyzer
from .errors import explain
from .registry import InstanceProxy, Registry, sanitize_ws
from .store import GLOBAL, Store


class GraphRAG:
    def __init__(
        self,
        build_rag: Callable[[Any, str], Any],
        doc_manager_factory: Callable[[Any, str], Any],
        default_workspace: str | None,
        master_api_key: str | None,
    ):
        self.store = Store()
        self.default_workspace = sanitize_ws(default_workspace) or "default"
        self.registry = Registry(
            self.store, build_rag, doc_manager_factory, self.default_workspace
        )
        self.rag = InstanceProxy(self.registry, "rag")
        self.doc_manager = InstanceProxy(self.registry, "doc_manager")
        self.master_api_key = master_api_key
        self.build_rag = build_rag
        # comunidades y grados de cada workspace, en memoria mientras el grafo no cambie
        self.analyzer = Analyzer()
        # trabajos en marcha en este proceso: id -> evento de cancelación
        self.cancel_flags: dict[str, asyncio.Event] = {}
        self.tasks: set[asyncio.Task] = set()
        # últimos resultados de «Probar conexión»: (workspace, id) -> dict
        self.tests: dict[tuple[str, str], dict] = {}
        # workspaces que se están re-embebiendo (no se sirven mientras tanto)
        self.rebuilding: set[str] = set()

    def current_rag(self) -> Any:
        """La instancia de LightRAG del workspace de la petición en curso."""
        return self.registry.current_entry().rag

    # ---------------------------------------------------------------- ciclo de vida
    async def startup(self) -> None:
        if os.getenv("POSTGRES_WORKSPACE"):
            logger.warning(
                "GraphRAG: POSTGRES_WORKSPACE fuerza un único workspace en todas las tablas; "
                "quítala para usar varios workspaces."
            )
        await self.connect()
        # instancia creada en create_app (sin Postgres): se abre aquí, como en LightRAG
        await self.registry.initialize_pending()
        try:
            await self.registry.ensure(self.default_workspace)
        except Exception as exc:
            logger.warning(
                f"GraphRAG: el workspace '{self.default_workspace}' aún no se puede abrir: {exc}"
            )

    async def connect(self) -> bool:
        """Abre Postgres. Railway puede arrancar antes este servicio que la base de datos,
        así que «Probar conexión» lo vuelve a intentar sin tener que desplegar de nuevo."""
        if self.store.ready:
            return True
        if not await self.store.start():
            return False
        await self.store.fail_orphan_jobs()
        await self.store.ensure_workspace(self.default_workspace)
        return True

    async def shutdown(self) -> None:
        for task in list(self.tasks):
            task.cancel()
        await self.registry.shutdown()
        await self.store.close()

    # ---------------------------------------------------------------- claves de API
    def auth_headers_for_key(self, raw_headers: list, key: dict) -> list:
        """Sustituye la clave guardada por una credencial que entiende LightRAG."""
        from lightrag.api import utils_api
        from lightrag.api.auth import auth_handler

        out = [
            (k, v)
            for k, v in raw_headers
            if k.lower() not in (b"x-api-key", b"authorization")
        ]
        if self.master_api_key:
            out.append((b"x-api-key", self.master_api_key.encode()))
        elif utils_api.auth_configured and auth_handler.accounts:
            # LightRAG solo acepta tokens de cuentas que existen en AUTH_ACCOUNTS (comprueba la
            # credencial en cada petición), así que la clave actúa con la primera cuenta; la
            # clave queda registrada en los metadatos del token. LightRAG no distingue permisos
            # entre cuentas: el alcance (solo lectura, workspace) lo aplica el middleware.
            account = next(iter(auth_handler.accounts))
            token = auth_handler.create_token(
                username=account,
                role="user",
                custom_expire_hours=1,
                metadata={"api_key_id": key["id"], "api_key_name": key["name"]},
            )
            out.append((b"authorization", f"Bearer {token}".encode()))
        return out

    # ---------------------------------------------------------------- trabajos
    def spawn(self, coro) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task

    async def run_job(
        self, job: dict, body: Callable[[dict, asyncio.Event], Any]
    ) -> None:
        jid = job["id"]
        flag = self.cancel_flags.setdefault(jid, asyncio.Event())
        try:
            await body(job, flag)
            status = "cancelled" if flag.is_set() else "done"
            await self.store.update_job(jid, status=status)
        except asyncio.CancelledError:
            await self.store.update_job(jid, status="cancelled", message="Cancelado")
            raise
        except Exception as exc:
            logger.exception(f"GraphRAG: el trabajo {jid} falló")
            await self.store.update_job(jid, status="failed", message=explain(exc))
        finally:
            self.cancel_flags.pop(jid, None)

    async def all_workspace_ids(self) -> list[str]:
        """El que se usa por defecto, los creados y los que tienen datos. Leer con un nombre
        que no existe responde vacío, como en LightRAG, pero no crea ningún workspace."""
        created = [w["id"] for w in await self.store.list_workspaces()]
        first = [] if self.default_workspace in created else [self.default_workspace]
        return list(
            dict.fromkeys([*first, *created, *await self.store.workspaces_with_data()])
        )

    @staticmethod
    def is_global(ws: str) -> bool:
        return ws == GLOBAL
