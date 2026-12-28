import os as _os

from .._version import __api_version__ as __api_version__


def _graphrag_env_defaults() -> None:
    """GraphRAG: con DATABASE_URL (Railway) o POSTGRES_HOST, todo se guarda en Postgres."""
    from .graphrag.store import apply_database_url_env

    apply_database_url_env()
    if _os.getenv("POSTGRES_HOST"):
        _os.environ.setdefault("LIGHTRAG_KV_STORAGE", "PGKVStorage")
        _os.environ.setdefault("LIGHTRAG_DOC_STATUS_STORAGE", "PGDocStatusStorage")
        _os.environ.setdefault("LIGHTRAG_GRAPH_STORAGE", "PGTableGraphStorage")
        _os.environ.setdefault("LIGHTRAG_VECTOR_STORAGE", "PGVectorStorage")
    # Con cuentas configuradas, las rutas /api/* (emulación de Ollama) también piden
    # credencial; ahí sirve una clave grk_live_ como Bearer. LightRAG las deja abiertas
    # mientras no haya LIGHTRAG_API_KEY. Un WHITELIST_PATHS explícito siempre manda.
    if _os.getenv("AUTH_ACCOUNTS") and not _os.getenv("WHITELIST_PATHS"):
        _os.environ["WHITELIST_PATHS"] = "/health"


_graphrag_env_defaults()
