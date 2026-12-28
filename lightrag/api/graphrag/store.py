"""Tablas propias de GraphRAG en el mismo Postgres que LightRAG.

graphrag_workspaces  workspaces registrados
graphrag_settings    ajustes por workspace ('_global' = todos); secretos cifrados
graphrag_api_keys    claves de API (solo se guarda el hash)
graphrag_jobs        trabajos en segundo plano (importación, re-embebido...)
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import secrets
import time
import uuid
from typing import Any
from urllib.parse import unquote, urlparse

import asyncpg

from lightrag.utils import logger

from .errors import explain_postgres

GLOBAL = "_global"
WS_RE = re.compile(r"^[A-Za-z0-9_]{1,64}$")

DDL = [
    """CREATE TABLE IF NOT EXISTS graphrag_workspaces (
        id TEXT PRIMARY KEY,
        description TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())""",
    """CREATE TABLE IF NOT EXISTS graphrag_settings (
        workspace TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT,
        secret BOOLEAN NOT NULL DEFAULT false,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (workspace, key))""",
    """CREATE TABLE IF NOT EXISTS graphrag_api_keys (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        prefix TEXT NOT NULL,
        hash TEXT NOT NULL UNIQUE,
        workspace TEXT,
        scope TEXT NOT NULL DEFAULT 'rw',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_used_at TIMESTAMPTZ)""",
    """CREATE TABLE IF NOT EXISTS graphrag_jobs (
        id TEXT PRIMARY KEY,
        workspace TEXT,
        kind TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'running',
        total INTEGER NOT NULL DEFAULT 0,
        done INTEGER NOT NULL DEFAULT 0,
        message TEXT NOT NULL DEFAULT '',
        detail JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())""",
    "CREATE INDEX IF NOT EXISTS graphrag_jobs_created ON graphrag_jobs (created_at DESC)",
    # MAX_ASYNC_LLM manda sobre MAX_ASYNC: guardado con el nombre antiguo no tendría efecto
    # si el servicio define la variable actual.
    """UPDATE graphrag_settings s SET key = 'MAX_ASYNC_LLM' WHERE key = 'MAX_ASYNC'
        AND NOT EXISTS (SELECT 1 FROM graphrag_settings t WHERE t.workspace = s.workspace AND t.key = 'MAX_ASYNC_LLM')""",
]


def dsn_from_env() -> str | None:
    """DATABASE_URL (Railway) o las variables POSTGRES_* de LightRAG."""
    url = os.getenv("DATABASE_URL", "").strip()
    if url:
        return url
    host = os.getenv("POSTGRES_HOST")
    if not host:
        return None
    user = os.getenv("POSTGRES_USER", "postgres")
    pwd = os.getenv("POSTGRES_PASSWORD", "")
    port = os.getenv("POSTGRES_PORT", "5432")
    db = os.getenv("POSTGRES_DATABASE", "postgres")
    from urllib.parse import quote

    auth = quote(user, safe="") + (":" + quote(pwd, safe="") if pwd else "")
    if host.startswith("/"):
        return f"postgresql://{auth}@/{db}?host={host}&port={port}"
    return f"postgresql://{auth}@{host}:{port}/{db}"


def shown_dsn() -> str | None:
    """La dirección de Postgres que se enseña en la interfaz: sin la contraseña ni los parámetros."""
    dsn = dsn_from_env()
    if not dsn:
        return None
    u = urlparse(dsn)
    host = u.netloc.rpartition("@")[2]
    user = f"{u.username}{':••••••••' if u.password else ''}@" if u.username else ""
    return f"{u.scheme}://{user}{host}{u.path}"


def apply_database_url_env() -> None:
    """Traduce DATABASE_URL a las variables POSTGRES_* que lee LightRAG."""
    url = os.getenv("DATABASE_URL", "").strip()
    if not url or os.getenv("POSTGRES_HOST"):
        return
    u = urlparse(url)
    os.environ.setdefault("POSTGRES_HOST", u.hostname or "localhost")
    os.environ.setdefault("POSTGRES_PORT", str(u.port or 5432))
    if u.username:
        os.environ.setdefault("POSTGRES_USER", unquote(u.username))
    if u.password:
        os.environ.setdefault("POSTGRES_PASSWORD", unquote(u.password))
    db = (u.path or "/").lstrip("/")
    if db:
        os.environ.setdefault("POSTGRES_DATABASE", db)
    if "sslmode=require" in (u.query or ""):
        os.environ.setdefault("POSTGRES_SSL_MODE", "require")


class SecretBox:
    """Cifrado simétrico de secretos con APP_SECRET (Fernet)."""

    def __init__(self) -> None:
        raw = os.getenv("APP_SECRET", "").strip()
        self.available = bool(raw)
        self._fernet = None
        if raw:
            from cryptography.fernet import Fernet

            key = base64.urlsafe_b64encode(hashlib.sha256(raw.encode()).digest())
            self._fernet = Fernet(key)

    def encrypt(self, text: str) -> str:
        if not self._fernet:
            raise PermissionError(
                "Falta APP_SECRET: sin ella no se pueden guardar claves cifradas."
            )
        return self._fernet.encrypt(text.encode()).decode()

    def decrypt(self, token: str) -> str | None:
        if not self._fernet:
            return None
        try:
            return self._fernet.decrypt(token.encode()).decode()
        except Exception:
            return None


def _row(r: asyncpg.Record | None) -> dict | None:
    if r is None:
        return None
    out = dict(r)
    for k, v in list(out.items()):
        if hasattr(v, "isoformat"):
            out[k] = v.isoformat()
        elif k == "detail" and isinstance(v, str):
            try:
                out[k] = json.loads(v)
            except ValueError:
                pass
    return out


class Store:
    def __init__(self) -> None:
        self.pool: asyncpg.Pool | None = None
        self.box = SecretBox()
        # por qué no hay conexión, contado en una frase
        self.error: str | None = None
        self._key_cache: dict[str, tuple[float, dict | None]] = {}

    @property
    def ready(self) -> bool:
        return self.pool is not None

    async def start(self) -> bool:
        """Conecta y crea las tablas propias. Si falla, se puede repetir."""
        dsn = dsn_from_env()
        if self.ready:
            return True
        if not dsn:
            self.error = "Falta la variable DATABASE_URL."
            return False
        pool = None
        try:
            pool = await asyncpg.create_pool(
                dsn, min_size=1, max_size=int(os.getenv("GRAPHRAG_POOL_SIZE", "5"))
            )
            async with pool.acquire() as con:
                for stmt in DDL:
                    await con.execute(stmt)
        except Exception as exc:
            if pool:
                await pool.close()
            self.error = explain_postgres(exc)
            logger.error(f"GraphRAG: no se pudo conectar a Postgres: {exc}")
            return False
        self.pool, self.error = pool, None
        return True

    async def close(self) -> None:
        if self.pool:
            await self.pool.close()
            self.pool = None

    # ------------------------------------------------------------------ workspaces
    async def list_workspaces(self) -> list[dict]:
        if not self.pool:
            return []
        rows = await self.pool.fetch(
            "SELECT id, description, created_at, updated_at FROM graphrag_workspaces ORDER BY created_at, id"
        )
        return [_row(r) for r in rows]

    async def workspaces_with_data(self) -> list[str]:
        """Los que tienen documentos o grafo, aunque nadie los haya creado desde la interfaz:
        un flujo que escribe con un nombre nuevo en la cabecera los estrena."""
        found: set[str] = set()
        for table in ("lightrag_graph_nodes", "lightrag_doc_status"):
            if self.pool and await self.pool.fetchval("SELECT to_regclass($1)", table):
                found.update(
                    r["workspace"]
                    for r in await self.pool.fetch(
                        f"SELECT DISTINCT workspace FROM {table}"
                    )
                )
        return sorted(found)

    async def get_workspace(self, ws: str) -> dict | None:
        if not self.pool:
            return None
        return _row(
            await self.pool.fetchrow(
                "SELECT id, description, created_at, updated_at FROM graphrag_workspaces WHERE id=$1",
                ws,
            )
        )

    async def ensure_workspace(self, ws: str, description: str = "") -> None:
        if not self.pool:
            return
        await self.pool.execute(
            "INSERT INTO graphrag_workspaces (id, description) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
            ws,
            description,
        )

    async def update_workspace(self, ws: str, description: str) -> None:
        await self.pool.execute(
            "UPDATE graphrag_workspaces SET description=$2, updated_at=now() WHERE id=$1",
            ws,
            description,
        )

    async def delete_workspace(self, ws: str) -> None:
        async with self.pool.acquire() as con, con.transaction():
            await con.execute("DELETE FROM graphrag_settings WHERE workspace=$1", ws)
            await con.execute("DELETE FROM graphrag_api_keys WHERE workspace=$1", ws)
            await con.execute("DELETE FROM graphrag_workspaces WHERE id=$1", ws)

    # ------------------------------------------------------------------ ajustes
    async def get_settings(self, ws: str) -> dict[str, dict]:
        """{clave: {"value": texto|None, "secret": bool, "updated_at": iso}} ya descifrado."""
        if not self.pool:
            return {}
        rows = await self.pool.fetch(
            "SELECT key, value, secret, updated_at FROM graphrag_settings WHERE workspace=$1",
            ws,
        )
        out = {}
        for r in rows:
            val = r["value"]
            if r["secret"] and val is not None:
                val = self.box.decrypt(val)
            out[r["key"]] = {
                "value": val,
                "secret": r["secret"],
                "updated_at": r["updated_at"].isoformat(),
            }
        return out

    async def put_settings(
        self, ws: str, values: dict[str, str | None], secret_keys: set[str]
    ) -> None:
        async with self.pool.acquire() as con, con.transaction():
            for key, val in values.items():
                if val is None:
                    await con.execute(
                        "DELETE FROM graphrag_settings WHERE workspace=$1 AND key=$2",
                        ws,
                        key,
                    )
                    continue
                secret = key in secret_keys
                stored = self.box.encrypt(val) if secret else val
                await con.execute(
                    """INSERT INTO graphrag_settings (workspace, key, value, secret, updated_at) VALUES ($1,$2,$3,$4,now())
                       ON CONFLICT (workspace, key) DO UPDATE SET value=EXCLUDED.value, secret=EXCLUDED.secret, updated_at=now()""",
                    ws,
                    key,
                    stored,
                    secret,
                )

    async def effective_overlay(self, ws: str) -> dict[str, str]:
        """Ajustes globales con los del workspace encima (solo valores no vacíos)."""
        merged: dict[str, str] = {}
        for layer in (GLOBAL, ws):
            if layer == GLOBAL or ws != GLOBAL:
                for k, v in (await self.get_settings(layer)).items():
                    if v["value"] is not None:
                        merged[k] = v["value"]
        return merged

    # ------------------------------------------------------------------ claves de API
    @staticmethod
    def _hash(plain: str) -> str:
        return hashlib.sha256(plain.encode()).hexdigest()

    async def create_key(
        self, name: str, workspace: str | None, scope: str
    ) -> tuple[dict, str]:
        plain = "grk_live_" + secrets.token_urlsafe(30).replace("-", "x").replace(
            "_", "y"
        )
        kid = uuid.uuid4().hex[:16]
        await self.pool.execute(
            "INSERT INTO graphrag_api_keys (id, name, prefix, hash, workspace, scope) VALUES ($1,$2,$3,$4,$5,$6)",
            kid,
            name,
            plain[:13],
            self._hash(plain),
            workspace,
            scope,
        )
        self._key_cache.clear()
        return await self.get_key(kid), plain

    async def get_key(self, kid: str) -> dict | None:
        return _row(
            await self.pool.fetchrow(
                "SELECT id, name, prefix, workspace, scope, created_at, last_used_at FROM graphrag_api_keys WHERE id=$1",
                kid,
            )
        )

    async def list_keys(self) -> list[dict]:
        if not self.pool:
            return []
        rows = await self.pool.fetch(
            "SELECT id, name, prefix, workspace, scope, created_at, last_used_at FROM graphrag_api_keys ORDER BY created_at DESC"
        )
        return [_row(r) for r in rows]

    async def delete_key(self, kid: str) -> bool:
        res = await self.pool.execute("DELETE FROM graphrag_api_keys WHERE id=$1", kid)
        self._key_cache.clear()
        return res.endswith(" 1")

    async def lookup_key(self, plain: str) -> dict | None:
        if not self.pool or not plain.startswith("grk_"):
            return None
        h = self._hash(plain)
        hit = self._key_cache.get(h)
        now = time.monotonic()
        if hit and now - hit[0] < 30:
            return hit[1]
        row = _row(
            await self.pool.fetchrow(
                "UPDATE graphrag_api_keys SET last_used_at=now() WHERE hash=$1 RETURNING id, name, workspace, scope",
                h,
            )
        )
        self._key_cache[h] = (now, row)
        return row

    # ------------------------------------------------------------------ trabajos
    async def create_job(
        self,
        workspace: str | None,
        kind: str,
        title: str,
        total: int = 0,
        detail: dict | None = None,
    ) -> dict:
        jid = uuid.uuid4().hex[:16]
        await self.pool.execute(
            "INSERT INTO graphrag_jobs (id, workspace, kind, title, total, detail) VALUES ($1,$2,$3,$4,$5,$6::jsonb)",
            jid,
            workspace,
            kind,
            title,
            total,
            json.dumps(detail or {}),
        )
        return await self.get_job(jid)

    async def update_job(self, jid: str, **fields: Any) -> None:
        if not fields:
            return
        cols, args = [], []
        for i, (k, v) in enumerate(fields.items(), start=2):
            if k == "detail":
                cols.append(f"detail = detail || ${i}::jsonb")
                args.append(json.dumps(v))
            else:
                cols.append(f"{k} = ${i}")
                args.append(v)
        await self.pool.execute(
            f"UPDATE graphrag_jobs SET {', '.join(cols)}, updated_at=now() WHERE id=$1",
            jid,
            *args,
        )

    async def get_job(self, jid: str) -> dict | None:
        return _row(
            await self.pool.fetchrow("SELECT * FROM graphrag_jobs WHERE id=$1", jid)
        )

    async def list_jobs(
        self, workspace: str | None = None, limit: int = 50
    ) -> list[dict]:
        if not self.pool:
            return []
        if workspace:
            rows = await self.pool.fetch(
                "SELECT * FROM graphrag_jobs WHERE workspace=$1 ORDER BY created_at DESC LIMIT $2",
                workspace,
                limit,
            )
        else:
            rows = await self.pool.fetch(
                "SELECT * FROM graphrag_jobs ORDER BY created_at DESC LIMIT $1", limit
            )
        return [_row(r) for r in rows]

    async def has_live_job(self, workspace: str) -> bool:
        return bool(
            await self.pool.fetchval(
                "SELECT EXISTS (SELECT 1 FROM graphrag_jobs WHERE workspace=$1 AND status IN ('running','queued','cancelling'))",
                workspace,
            )
        )

    async def forget_jobs(self, workspace: str, kind: str) -> None:
        await self.pool.execute(
            "DELETE FROM graphrag_jobs WHERE workspace=$1 AND kind=$2", workspace, kind
        )

    async def fail_orphan_jobs(self) -> None:
        """Trabajos que estaban en marcha cuando el proceso se reinició."""
        if self.pool:
            await self.pool.execute(
                "UPDATE graphrag_jobs SET status='failed', message='Interrumpido por un reinicio del servicio', updated_at=now() "
                "WHERE status IN ('running','queued','cancelling')"
            )
