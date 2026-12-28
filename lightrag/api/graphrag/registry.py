"""Una instancia de LightRAG por workspace.

Las rutas de LightRAG reciben un proxy en lugar de la instancia: cada acceso
(``rag.aquery``, ``rag.doc_status``...) se resuelve contra la instancia del
workspace de la petición en curso, que fija el middleware a partir de la
cabecera ``LIGHTRAG-WORKSPACE`` o de la clave de API. Así las rutas originales
siguen intactas.
"""

from __future__ import annotations

import asyncio
import contextvars
import json
import os
import re
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass, field
from typing import Any, Callable

from lightrag.utils import logger

from . import schema
from .errors import explain_start
from .store import GLOBAL, Store

CURRENT_WS: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "graphrag_workspace", default=None
)
CURRENT_KEY: contextvars.ContextVar[dict | None] = contextvars.ContextVar(
    "graphrag_api_key", default=None
)

_SANITIZE = re.compile(r"[^a-zA-Z0-9_]")


def sanitize_ws(value: str | None) -> str | None:
    value = (value or "").strip()
    if not value:
        return None
    return _SANITIZE.sub("_", value)[:64]


class SetupRequired(RuntimeError):
    """Falta configuración mínima para construir la instancia (p. ej. el modelo de embeddings)."""


@contextmanager
def env_overlay(values: dict[str, str | None]):
    """Superpone variables de entorno mientras se construye una instancia. None la quita."""
    saved: dict[str, str | None] = {}
    try:
        for k, v in values.items():
            saved[k] = os.environ.get(k)
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
        yield
    finally:
        for k, old in saved.items():
            if old is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = old


async def pipeline_working(ws: str) -> bool:
    """Si el workspace está leyendo, borrando o buscando documentos."""
    from lightrag.kg.shared_storage import get_namespace_data

    try:
        status = await get_namespace_data("pipeline_status", workspace=ws)
    except Exception:  # aún no se ha abierto nunca
        return False
    return any(status.get(k) for k in ("busy", "scanning", "pending_enqueues"))


@dataclass(eq=False)
class Entry:
    workspace: str
    rag: Any
    doc_manager: Any
    args: Any
    overlay: dict[str, str] = field(default_factory=dict)
    # peticiones y trabajos que la están usando; una respuesta en streaming, hasta que acaba
    uses: int = 0

    @contextmanager
    def held(self):
        self.uses += 1
        try:
            yield self
        finally:
            self.uses -= 1

    async def working(self) -> bool:
        return self.uses > 0 or await pipeline_working(self.workspace)

    async def close(self) -> None:
        try:
            await self.rag.finalize_storages()
        except Exception as exc:
            logger.warning(f"GraphRAG: al cerrar '{self.workspace}': {exc}")


class Registry:
    def __init__(
        self,
        store: Store,
        build_rag: Callable[[Any, str], Any],
        doc_manager_factory: Callable[[Any, str], Any],
        default_workspace: str,
    ):
        self.store = store
        self.build_rag = build_rag
        self.doc_manager_factory = doc_manager_factory
        self.default_workspace = default_workspace
        self.entries: dict[str, Entry] = {}
        self.errors: dict[str, str] = {}
        # workspaces cuyos vectores son de otro modelo de embeddings (hay que re-embeber)
        self.mismatch: set[str] = set()
        # instancias precargadas cuyos almacenes se abren en el arranque
        self.pending_init: set[str] = set()
        # instancias sustituidas que terminan lo que tenían empezado
        self.retiring: dict[Entry, asyncio.Task] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self.build_lock = asyncio.Lock()
        global _ACTIVE
        _ACTIVE = self

    # ---------------------------------------------------------------- resolución
    def workspace(self) -> str:
        return CURRENT_WS.get() or self.default_workspace

    def current_entry(self) -> Entry:
        ws = self.workspace()
        entry = self.entries.get(ws)
        if entry is None:
            raise SetupRequired(
                self.errors.get(ws) or f"El workspace «{ws}» no está listo."
            )
        return entry

    def any_entry(self) -> Entry | None:
        return (
            self.entries.get(self.workspace())
            or self.entries.get(self.default_workspace)
            or next(iter(self.entries.values()), None)
        )

    # ---------------------------------------------------------------- construcción
    def preload(self, ws: str, rag: Any, doc_manager: Any, args: Any) -> None:
        """Instancia creada fuera del registro (modo sin Postgres, como LightRAG original).

        Se usa tal cual desde ya; ``initialize_pending`` abre sus almacenes en el arranque."""
        self.entries[ws] = Entry(ws, rag, doc_manager, args, {})
        self.pending_init.add(ws)

    async def initialize_pending(self) -> None:
        for ws in list(self.pending_init):
            entry = self.entries.get(ws)
            self.pending_init.discard(ws)
            if entry is None:
                continue
            await entry.rag.initialize_storages()
            await entry.rag.check_and_migrate_data()

    async def ensure(self, ws: str) -> Entry:
        entry = self.entries.get(ws)
        if entry is not None:
            return entry
        lock = self._locks.setdefault(ws, asyncio.Lock())
        async with lock:
            entry = self.entries.get(ws)
            if entry is not None:
                return entry
            try:
                entry = await self._build(ws)
            except SetupRequired as exc:
                self.errors[ws] = str(exc)
                raise
            except SystemExit as exc:  # así avisa LightRAG de algunos ajustes
                self.errors[ws] = explain_start(exc)
                raise RuntimeError(self.errors[ws]) from None
            except Exception as exc:  # se informa en /setup/status y en la respuesta
                from lightrag.exceptions import VectorSpaceMismatchError

                if isinstance(exc, VectorSpaceMismatchError):
                    self.mismatch.add(ws)
                    self.errors[ws] = (
                        f"Los vectores de «{ws}» son de otro modelo de embeddings: re-embébelo en "
                        f"Ajustes › Embeddings o en Workspaces. Detalle: {exc}"
                    )
                    raise RuntimeError(self.errors[ws]) from exc
                self.errors[ws] = explain_start(exc)
                raise RuntimeError(self.errors[ws]) from exc
            self.errors.pop(ws, None)
            self.mismatch.discard(ws)
            self.entries[ws] = entry
            return entry

    async def _build(self, ws: str) -> Entry:
        from lightrag.api.config import parse_args

        overlay = schema.as_environment(
            await self.store.effective_overlay(ws) if self.store.ready else {}
        )
        async with self.build_lock:
            with env_overlay(overlay):
                if not (os.getenv("EMBEDDING_MODEL") or "").strip():
                    raise SetupRequired(
                        "Falta el modelo de embeddings: configúralo en Ajustes › Embeddings."
                    )
                args = parse_args([])
                rag = self.build_rag(args, ws)
                try:
                    await rag.initialize_storages()
                    await rag.check_and_migrate_data()
                except BaseException:
                    try:
                        await rag.finalize_storages()
                    except Exception as exc:  # el error original es el que importa
                        logger.warning(
                            f"GraphRAG: al cerrar '{ws}' tras un fallo: {exc}"
                        )
                    raise
            doc_manager = self.doc_manager_factory(args, ws)
        logger.info(
            f"GraphRAG: workspace '{ws}' listo ({args.llm_binding}/{args.llm_model}, {args.embedding_model})"
        )
        return Entry(ws, rag, doc_manager, args, overlay)

    async def reload(self, ws: str | None = None) -> None:
        """Descarta instancias para que se reconstruyan con los ajustes nuevos.

        La que está leyendo documentos o respondiendo termina antes con los suyos:
        cerrarla haría fallar los documentos a medias. Lo que empieza después usa la nueva."""
        targets = list(self.entries) if ws in (None, GLOBAL) else [ws]
        for name in targets:
            entry = self.entries.pop(name, None)
            self.errors.pop(name, None)
            self.mismatch.discard(name)
            if entry is None:
                continue
            if await entry.working():
                self.retiring[entry] = asyncio.create_task(self._retire(entry))
            else:
                await entry.close()

    async def _retire(self, entry: Entry, every: float = 1) -> None:
        while await entry.working():
            await asyncio.sleep(every)
        await entry.close()
        self.retiring.pop(entry, None)

    async def shutdown(self) -> None:
        for entry, task in list(self.retiring.items()):
            task.cancel()
            await entry.close()
        self.retiring.clear()
        for name in list(self.entries):
            await self.entries.pop(name).close()


_ACTIVE: "Registry | None" = None


def current_entry() -> "Entry | None":
    """Instancia del workspace de la petición en curso, si ya está construida."""
    return _ACTIVE.entries.get(_ACTIVE.workspace()) if _ACTIVE else None


def query_defaults() -> dict[str, Any]:
    """Valores por defecto de QueryParam para el workspace de la petición en curso.

    QueryParam toma sus valores por defecto del entorno al importarse; aquí se
    sustituyen por los ajustes del workspace (TOP_K, CHUNK_TOP_K, tokens y
    RERANK_BY_DEFAULT) cuando la petición no los trae."""
    entry = current_entry()
    if entry is None:
        return {}
    out: dict[str, Any] = {}
    for name in (
        "top_k",
        "chunk_top_k",
        "max_entity_tokens",
        "max_relation_tokens",
        "max_total_tokens",
    ):
        value = getattr(entry.args, name, None)
        if value is not None:
            out[name] = value
    rerank = entry.overlay.get("RERANK_BY_DEFAULT") or os.environ.get(
        "RERANK_BY_DEFAULT"
    )
    if rerank:
        out["enable_rerank"] = rerank.strip().lower() in ("true", "1", "yes")
    return out


class InstanceProxy:
    """Delegado de atributos hacia la instancia del workspace en curso."""

    def __init__(self, registry: Registry, attr: str):
        object.__setattr__(self, "_registry", registry)
        object.__setattr__(self, "_attr", attr)
        # atributos iguales en todos los workspaces que se leen al crear las rutas
        object.__setattr__(self, "_static", {})

    def _target(self):
        return getattr(self._registry.current_entry(), self._attr)

    def __getattr__(self, name):
        static = object.__getattribute__(self, "_static")
        if name in static:
            return static[name]
        return getattr(self._target(), name)

    def __setattr__(self, name, value):
        setattr(self._target(), name, value)

    def __repr__(self):
        return f"<InstanceProxy {self._attr} workspace={self._registry.workspace()}>"


# ------------------------------------------------------------------------ middleware
NO_INSTANCE_PREFIXES = (
    "/webui",
    "/docs",
    "/redoc",
    "/openapi.json",
    "/static",
    "/login",
    "/auth-status",
    "/auth/verify",
    "/favicon",
    "/ui/",
    "/setup",
    "/settings",
    "/api-keys",
    "/storage",
    "/connections",
    "/workspaces",
    "/jobs",
)
READ_POST_PATHS = (
    "/query",
    "/query/stream",
    "/query/data",
    "/documents/paginated",
    "/api/chat",
    "/api/generate",
    "/search",
    "/graph/subgraph",
)
ADMIN_PREFIXES = ("/api-keys", "/connections", "/settings", "/setup")


def _json(status: int, body: dict):
    payload = json.dumps(body, ensure_ascii=False).encode()

    async def respond(send):
        await send(
            {
                "type": "http.response.start",
                "status": status,
                "headers": [
                    (b"content-type", b"application/json; charset=utf-8"),
                    (b"content-length", str(len(payload)).encode()),
                ],
            }
        )
        await send({"type": "http.response.body", "body": payload})

    return respond


class GraphRAGMiddleware:
    """Fija el workspace de cada petición y acepta las claves de API guardadas."""

    def __init__(self, app, graphrag):
        self.app = app
        self.gr = graphrag
        self.prefix = (os.getenv("LIGHTRAG_API_PREFIX") or "").rstrip("/")

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        if self.prefix and path.startswith(self.prefix):
            path = path[len(self.prefix) :] or "/"
        headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in scope.get("headers", [])
        }
        method = scope.get("method", "GET").upper()

        # 1) clave de API propia (grk_...)
        plain = headers.get("x-api-key", "").strip()
        auth = headers.get("authorization", "")
        if not plain and auth.lower().startswith("bearer grk_"):
            plain = auth[7:].strip()
        key = None
        if plain.startswith("grk_"):
            key = await self.gr.store.lookup_key(plain)
            if key is None:
                return await _json(401, {"detail": "Clave de API no válida."})(send)
            if any(path.startswith(p) for p in ADMIN_PREFIXES) or (
                path.startswith("/workspaces")
                and (method != "GET" or path.rstrip("/").endswith("/settings"))
            ):
                return await _json(
                    403,
                    {
                        "detail": "Esta operación necesita una sesión de la interfaz, no una clave de API."
                    },
                )(send)
            if (
                key["scope"] == "r"
                and method not in ("GET", "HEAD", "OPTIONS")
                and path not in READ_POST_PATHS
            ):
                return await _json(403, {"detail": "La clave es de solo lectura."})(
                    send
                )
            scope = dict(scope)
            scope["headers"] = self.gr.auth_headers_for_key(
                scope.get("headers", []), key
            )

        # 2) workspace de la petición
        ws = sanitize_ws(headers.get("lightrag-workspace"))
        if key and key.get("workspace"):
            if ws and ws != key["workspace"]:
                return await _json(
                    403,
                    {
                        "detail": f"La clave solo da acceso al workspace «{key['workspace']}»."
                    },
                )(send)
            ws = key["workspace"]
        ws = ws or self.gr.registry.default_workspace

        if ws in self.gr.rebuilding and not any(
            path.startswith(p) for p in NO_INSTANCE_PREFIXES
        ):
            return await _json(
                503,
                {
                    "detail": f"El workspace «{ws}» se está re-embebiendo; vuelve a estar disponible al terminar.",
                    "rebuilding": True,
                    "workspace": ws,
                },
            )(send)
        tok_ws = CURRENT_WS.set(ws)
        tok_key = CURRENT_KEY.set(key)
        try:
            if (
                method != "OPTIONS"
                and not any(path.startswith(p) for p in NO_INSTANCE_PREFIXES)
                and path != "/"
            ):
                try:
                    await self.gr.registry.ensure(ws)
                except Exception as exc:
                    if path == "/health":
                        return await _json(
                            200,
                            {
                                "status": "setup_required",
                                "workspace": ws,
                                "detail": str(exc),
                            },
                        )(send)
                    return await _json(
                        503,
                        {
                            "detail": str(exc),
                            "setup_required": isinstance(exc, SetupRequired),
                            "workspace": ws,
                            "needs_reembed": ws in self.gr.registry.mismatch,
                        },
                    )(send)
            entry = self.gr.registry.entries.get(ws)
            with entry.held() if entry else nullcontext():
                await self.app(scope, receive, send)
        finally:
            CURRENT_KEY.reset(tok_key)
            CURRENT_WS.reset(tok_ws)
