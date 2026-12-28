"""Ajustes que la interfaz puede cambiar. Cada clave es una variable de entorno
de LightRAG: lo que se guarda en Postgres se superpone al entorno del proceso
al construir la instancia de cada workspace. Solo se aceptan estas claves."""

from __future__ import annotations

import math
import os
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field

from lightrag.constants import MIN_CHUNK_TOKEN_SIZE

LLM_BINDINGS = [
    "openai",
    "openai_responses",
    "azure_openai",
    "gemini",
    "bedrock",
    "ollama",
    "lollms",
]
EMBEDDING_BINDINGS = [
    "openai",
    "azure_openai",
    "gemini",
    "ollama",
    "jina",
    "voyageai",
    "bedrock",
    "lollms",
]
RERANK_BINDINGS = ["null", "cohere", "jina", "aliyun"]
PROVIDERS = {
    "openai": "OpenAI",
    "openai_responses": "OpenAI Responses",
    "azure_openai": "Azure OpenAI",
    "gemini": "Gemini",
    "bedrock": "AWS Bedrock",
    "ollama": "Ollama",
    "lollms": "LoLLMs",
    "jina": "Jina",
    "voyageai": "VoyageAI",
    "cohere": "Cohere",
    "aliyun": "Aliyun",
}
KEYLESS = ("ollama", "lollms", "bedrock")  # no piden clave de API
# Tareas que pueden tener su propio LLM
ROLE_PREFIX = {"keyword": "KEYWORD", "query": "QUERY", "vlm": "VLM"}
ROLE_NAMES = {
    "keyword": "LLM de palabras clave",
    "query": "LLM de consulta",
    "vlm": "LLM de visión (VLM)",
}
_ROLE_NEEDS = ("BINDING", "MODEL", "BINDING_API_KEY")
# Los valores que admite cada modelo son distintos
EFFORTS = ("", "none", "minimal", "low", "medium", "high", "xhigh", "max")
INDEX_TYPES = ["HNSW_HALFVEC", "HNSW", "IVFFLAT", "VCHORDRQ"]
CHUNK_STRATEGIES = ["F", "R", "V", "P"]


@dataclass(frozen=True)
class Setting:
    key: str
    group: str
    kind: str = "str"  # str | int | float | bool | enum | json
    secret: bool = False
    options: tuple = ()
    # Cambiarla obliga a reconstruir los vectores del workspace.
    vector_space: bool = False
    # Solo la usa la interfaz (no es una variable de LightRAG).
    ui_only: bool = False
    # Nombre antiguo que LightRAG sigue leyendo del entorno cuando falta el actual.
    legacy: str = ""
    # min y max: límites (un entero empieza en 1 si no se dice otra cosa)
    # spaces: los espacios de los lados cuentan
    # escapes: se escribe \\n para un salto de línea
    # whole: campo de un JSON que tiene que ser un número entero
    extra: dict = field(default_factory=dict)


def _llm(prefix: str, group: str) -> list[Setting]:
    p = f"{prefix}_" if prefix else ""
    # Una tarea con el proveedor del LLM principal hereda también sus opciones; con otro, solo cuentan las suyas
    return [
        Setting(f"{p}LLM_BINDING", group, "enum", options=tuple(LLM_BINDINGS)),
        Setting(f"{p}LLM_MODEL", group),
        Setting(f"{p}LLM_BINDING_HOST", group),
        Setting(f"{p}LLM_BINDING_API_KEY", group, secret=True),
        Setting(
            f"{p}MAX_ASYNC_LLM", group, "int", legacy="" if prefix else "MAX_ASYNC"
        ),
        Setting(f"{p}LLM_TIMEOUT", group, "int"),
        Setting(f"{p}OPENAI_LLM_MAX_COMPLETION_TOKENS", group, "int"),
        Setting(f"{p}OPENAI_LLM_REASONING_EFFORT", group, "enum", options=EFFORTS),
        Setting(f"{p}OPENAI_RESPONSES_LLM_MAX_OUTPUT_TOKENS", group, "int"),
        Setting(
            f"{p}OPENAI_RESPONSES_LLM_REASONING_EFFORT", group, "enum", options=EFFORTS
        ),
        Setting(f"{p}OLLAMA_LLM_NUM_CTX", group, "int"),
        # -1 y -2 son «sin límite» y «hasta llenar el contexto» en Ollama
        Setting(f"{p}OLLAMA_LLM_NUM_PREDICT", group, "int", extra={"min": -2}),
        Setting(
            f"{p}OLLAMA_LLM_THINK",
            group,
            "enum",
            options=("", "true", "false", "low", "medium", "high"),
        ),
        Setting(f"{p}GEMINI_LLM_MAX_OUTPUT_TOKENS", group, "int"),
        # {"thinking_budget": 1024}: tokens que puede gastar en razonar
        Setting(
            f"{p}GEMINI_LLM_THINKING_CONFIG",
            group,
            "json",
            extra={"whole": "thinking_budget"},
        ),
    ]


SETTINGS: list[Setting] = [
    # LLM principal (extracción y respuesta)
    *_llm("", "llm"),
    Setting("AZURE_OPENAI_API_VERSION", "llm"),
    Setting("AWS_REGION", "llm"),
    Setting("AWS_ACCESS_KEY_ID", "llm", secret=True),
    Setting("AWS_SECRET_ACCESS_KEY", "llm", secret=True),
    # LLM por rol: si no se rellenan, heredan del principal
    *_llm("KEYWORD", "keyword"),
    *_llm("QUERY", "query"),
    *_llm("VLM", "vlm"),
    Setting("VLM_PROCESS_ENABLE", "vlm", "bool"),
    # Embeddings
    Setting(
        "EMBEDDING_BINDING",
        "embedding",
        "enum",
        options=tuple(EMBEDDING_BINDINGS),
        vector_space=True,
    ),
    Setting("EMBEDDING_MODEL", "embedding", vector_space=True),
    Setting("EMBEDDING_DIM", "embedding", "int", vector_space=True),
    Setting("EMBEDDING_BINDING_HOST", "embedding"),
    Setting("EMBEDDING_BINDING_API_KEY", "embedding", secret=True),
    Setting("EMBEDDING_TOKEN_LIMIT", "embedding", "int"),
    Setting("EMBEDDING_SEND_DIM", "embedding", "bool"),
    Setting("EMBEDDING_ASYMMETRIC", "embedding", "bool"),
    Setting("EMBEDDING_DOCUMENT_PREFIX", "embedding", extra={"spaces": True}),
    Setting("EMBEDDING_QUERY_PREFIX", "embedding", extra={"spaces": True}),
    Setting("EMBEDDING_BATCH_NUM", "embedding", "int"),
    Setting("EMBEDDING_FUNC_MAX_ASYNC", "embedding", "int"),
    Setting("EMBEDDING_TIMEOUT", "embedding", "int"),
    # Reranker
    Setting("RERANK_BINDING", "rerank", "enum", options=tuple(RERANK_BINDINGS)),
    Setting("RERANK_MODEL", "rerank"),
    Setting("RERANK_BINDING_HOST", "rerank"),
    Setting("RERANK_BINDING_API_KEY", "rerank", secret=True),
    Setting("RERANK_BY_DEFAULT", "rerank", "bool"),
    Setting("MIN_RERANK_SCORE", "rerank", "float"),
    Setting("RERANK_TIMEOUT", "rerank", "int"),
    # Fragmentación
    # Estrategia de los documentos que no eligen una en el nombre del archivo
    Setting(
        "GRAPHRAG_CHUNK_STRATEGY", "chunking", "enum", options=("", *CHUNK_STRATEGIES)
    ),
    Setting("CHUNK_SIZE", "chunking", "int", extra={"min": MIN_CHUNK_TOKEN_SIZE}),
    # P (párrafos) no usa CHUNK_SIZE: tiene su propio tamaño, mayor, para no separar párrafos relacionados
    Setting("CHUNK_P_SIZE", "chunking", "int", extra={"min": MIN_CHUNK_TOKEN_SIZE}),
    Setting("CHUNK_OVERLAP_SIZE", "chunking", "int", extra={"min": 0}),
    Setting(
        "CHUNK_F_SPLIT_BY_CHARACTER",
        "chunking",
        extra={"spaces": True, "escapes": True},
    ),
    Setting("CHUNK_F_SPLIT_BY_CHARACTER_ONLY", "chunking", "bool"),
    # Extracción
    # Lista de tipos [{"name": "Piloto", "description": "…"}] → guía de tipos del prompt de extracción
    Setting("GRAPHRAG_ENTITY_TYPES", "extraction", "json"),
    Setting("ENTITY_EXTRACTION_USE_JSON", "extraction", "bool"),
    Setting("SUMMARY_LANGUAGE", "extraction"),
    Setting("MAX_GLEANING", "extraction", "int", extra={"min": 0}),
    # Fusión de descripciones
    Setting("FORCE_LLM_SUMMARY_ON_MERGE", "summary", "int"),
    Setting("SUMMARY_MAX_TOKENS", "summary", "int"),
    Setting("SUMMARY_LENGTH_RECOMMENDED", "summary", "int"),
    Setting("SUMMARY_CONTEXT_SIZE", "summary", "int"),
    # Concurrencia
    Setting("MAX_PARALLEL_INSERT", "concurrency", "int"),
    # Consulta por defecto
    Setting("TOP_K", "retrieval", "int"),
    Setting("CHUNK_TOP_K", "retrieval", "int"),
    Setting("MAX_ENTITY_TOKENS", "retrieval", "int"),
    Setting("MAX_RELATION_TOKENS", "retrieval", "int"),
    Setting("MAX_TOTAL_TOKENS", "retrieval", "int"),
    Setting("COSINE_THRESHOLD", "retrieval", "float", extra={"min": 0, "max": 1}),
    Setting("UI_QUERY_DEFAULTS", "retrieval", "json", ui_only=True),
]

BY_KEY: dict[str, Setting] = {s.key: s for s in SETTINGS}

# Grupos que la interfaz muestra como «conexiones»
CONNECTIONS = {
    "llm": {"title": "LLM principal · extracción y respuesta", "group": "llm"},
    **{
        role: {"title": name, "group": role, "inherits": "llm"}
        for role, name in ROLE_NAMES.items()
    },
    "embedding": {"title": "Embeddings", "group": "embedding"},
    "rerank": {"title": "Reranker", "group": "rerank"},
}


def _number(setting: Setting, text: str) -> str:
    whole = setting.kind == "int"
    try:
        value = int(text) if whole else float(text.replace(",", "."))
        if not math.isfinite(value):
            raise ValueError
    except (ValueError, OverflowError):
        raise ValueError(
            "tiene que ser un número entero" if whole else "tiene que ser un número"
        ) from None
    least = setting.extra.get("min", 1 if whole else None)
    most = setting.extra.get("max")
    if least is not None and value < least:
        raise ValueError(f"no puede ser menor que {least}")
    if most is not None and value > most:
        raise ValueError(f"no puede ser mayor que {most}")
    return str(value)


def coerce(setting: Setting, value) -> str | None:
    """Valida y normaliza un valor de la interfaz al texto que se guarda.
    El error dice qué falla, sin nombrar el ajuste."""
    if value is None:
        return None
    if isinstance(value, bool):
        value = "true" if value else "false"
    text = str(value)
    if not text.strip() and not (text and setting.extra.get("escapes")):
        return None
    if not setting.extra.get("spaces"):
        text = text.strip()
    if setting.kind in ("int", "float"):
        text = _number(setting, text)
    elif setting.kind == "bool":
        low = text.lower()
        if low not in ("true", "false", "1", "0", "yes", "no"):
            raise ValueError("tiene que ser true o false")
        text = "true" if low in ("true", "1", "yes") else "false"
    elif setting.kind == "enum" and setting.options and text not in setting.options:
        allowed = ", ".join(o for o in setting.options if o)
        raise ValueError(f"solo admite: {allowed}")
    elif setting.kind == "json":
        import json

        try:
            data = json.loads(text)
        except ValueError:
            raise ValueError("no es un JSON válido") from None
        whole = setting.extra.get("whole")
        if whole and not isinstance(data, dict):
            raise ValueError("tiene que ser un objeto JSON")
        if whole and type(data.get(whole, 0)) is not int:
            raise ValueError("tiene que ser un número entero")
    return text


def conflicts(values: dict[str, str | None], changed: Iterable[str]) -> dict[str, str]:
    """Ajustes que por separado valen y juntos no, con lo que hay que corregir.
    Solo se miran los que tienen que ver con lo que ha cambiado."""
    changed, out = set(changed), {}
    if changed & {"CHUNK_SIZE", "CHUNK_OVERLAP_SIZE"}:
        out |= _overlap(values)
    for prefix, name in zip(ROLE_PREFIX.values(), ROLE_NAMES.values()):
        used = {"LLM_BINDING", *(f"{prefix}_LLM_{k}" for k in _ROLE_NEEDS)}
        if changed & (used | {"VLM_PROCESS_ENABLE"}):
            out |= _role(prefix, name, values)
    return out


def _overlap(values: dict[str, str | None]) -> dict[str, str]:
    try:
        size = int(values.get("CHUNK_SIZE") or 1200)
        overlap = int(values.get("CHUNK_OVERLAP_SIZE") or 100)
    except ValueError:  # una variable del servicio mal escrita
        return {}
    if overlap >= size:
        return {
            "CHUNK_OVERLAP_SIZE": f"tiene que ser menor que el tamaño de fragmento ({size})"
        }
    return {}


def _role(prefix: str, name: str, values: dict[str, str | None]) -> dict[str, str]:
    """Un LLM con otro proveedor que el principal no hereda de él ni el modelo ni la clave.
    De la clave basta con saber si está puesta."""
    main = values.get("LLM_BINDING") or "ollama"
    binding = values.get(f"{prefix}_LLM_BINDING") or main
    out = {}
    if binding != main:
        why = f"hace falta en el {name}: {PROVIDERS.get(binding, binding)} no es el proveedor del LLM principal"
        if not values.get(f"{prefix}_LLM_MODEL"):
            out[f"{prefix}_LLM_MODEL"] = why
        if binding not in KEYLESS and not values.get(f"{prefix}_LLM_BINDING_API_KEY"):
            out[f"{prefix}_LLM_BINDING_API_KEY"] = why
    images = (values.get("VLM_PROCESS_ENABLE") or "").lower() in ("true", "1", "yes")
    if prefix == "VLM" and images and binding == "lollms":
        out["VLM_LLM_BINDING"] = "no puede ser LoLLMs: no admite imágenes"
    return out


_ESCAPES = {"\\n": "\n", "\\t": "\t", "\\r": "\r", "\\\\": "\\"}
_ESCAPED = re.compile(r"\\[ntr\\]")


def ollama_context(values: Mapping[str, str | None]) -> int:
    """Contexto que se pide a Ollama si nadie lo dice: con el suyo, mucho menor, corta sin
    avisar el texto que recibe. Tiene que caber el de una consulta."""
    try:
        return max(32768, int(values.get("MAX_TOTAL_TOKENS") or 0) + 2000)
    except ValueError:  # una variable del servicio mal escrita
        return 32768


def as_environment(values: dict[str, str]) -> dict[str, str]:
    """Los ajustes guardados, como variables de entorno de LightRAG."""
    out = {
        k: _ESCAPED.sub(lambda m: _ESCAPES[m[0]], v)
        if BY_KEY[k].extra.get("escapes")
        else v
        for k, v in values.items()
        if k in BY_KEY and not BY_KEY[k].ui_only
    }
    from lightrag.api.config import get_default_host, normalize_binding_name

    now = {**os.environ, **out}
    provider = lambda k: normalize_binding_name(now.get(k))  # noqa: E731
    main = provider("LLM_BINDING") or "ollama"
    context = {"OLLAMA_LLM_NUM_CTX": main}
    for prefix in ROLE_PREFIX.values():
        binding = provider(f"{prefix}_LLM_BINDING")
        if binding != main:  # con el del principal, hereda el suyo
            context[f"{prefix}_OLLAMA_LLM_NUM_CTX"] = binding
        key = f"{prefix}_LLM_BINDING_API_KEY"
        if binding == "bedrock":
            out[key] = ""  # con una clave de antes, LightRAG no arranca
        elif binding in KEYLESS and binding != main and not now.get(key):
            out[key] = "sin-clave"  # LightRAG la exige aunque el servidor no la mire
    for key, binding in context.items():
        if binding == "ollama" and not now.get(key):
            out[key] = str(ollama_context(now))
    embeds = provider("EMBEDDING_BINDING") or "ollama"
    if embeds != main and not now.get("EMBEDDING_BINDING_HOST"):
        # sin dirección propia, LightRAG les pone la del LLM, que es de otro proveedor
        out["EMBEDDING_BINDING_HOST"] = get_default_host(embeds, use_llm_host=False)
    return out


def shown_value(setting: Setting, text: str) -> str:
    """Una variable del servicio, como se escribiría en un campo de texto."""
    if not setting.extra.get("escapes"):
        return text
    for written, real in reversed(_ESCAPES.items()):
        text = text.replace(real, written)
    return text


def schema_payload() -> list[dict]:
    return [
        {
            "key": s.key,
            "group": s.group,
            "kind": s.kind,
            "secret": s.secret,
            "options": list(s.options),
            "vector_space": s.vector_space,
            "ui_only": s.ui_only,
        }
        for s in SETTINGS
    ]


def entity_types_guidance(raw: str | None) -> str | None:
    """Convierte GRAPHRAG_ENTITY_TYPES (JSON) en la guía de tipos del prompt de extracción.

    Acepta una lista de nombres o de objetos {"name", "description"}. Lista vacía o
    valor no válido: None (LightRAG usa su guía por defecto)."""
    import json

    if not raw:
        return None
    try:
        items = json.loads(raw)
    except (TypeError, ValueError):
        return None
    lines = []
    for it in items if isinstance(items, list) else []:
        if isinstance(it, str):
            name, desc = it.strip(), ""
        elif isinstance(it, dict):
            name, desc = (
                str(it.get("name") or "").strip(),
                str(it.get("description") or "").strip(),
            )
        else:
            continue
        if name:
            lines.append(f"- {name}: {desc}" if desc else f"- {name}")
    if not lines:
        return None
    return (
        "Classify each entity using one of the following types. If no type fits, use `Other`.\n\n"
        + "\n".join(lines)
    )
