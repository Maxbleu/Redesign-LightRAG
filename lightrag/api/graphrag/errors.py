"""Errores de LightRAG y de los proveedores contados en una frase: qué ha pasado y qué revisar."""

from __future__ import annotations

import re

from .schema import PROVIDERS, ROLE_NAMES

_BY_STATUS = {
    400: "el proveedor no acepta la petición",
    401: "clave no válida",
    403: "la clave no tiene permiso para usar este modelo",
    404: "el proveedor no encuentra el modelo o la dirección",
    429: "demasiadas llamadas o sin saldo en el proveedor",
}
_STATUS = re.compile(r"(?:error code|status(?: code)?)[ :=]*([45]\d\d)\b", re.I)
_CODE = re.compile(r"^error code: \d+ - ", re.I)
_SAID = re.compile(r"""['"]message['"]: (['"])(.+?)\1[,}]""")
_DIMENSION = re.compile(r"expected dimension (\d+) but got (\d+)")
_NO_CONNECTION = re.compile(
    r"connection error|cannot connect|connect call failed|connection refused|name or service not known|"
    r"all connection attempts failed|nodename nor servname|getaddrinfo",
    re.I,
)
_TIMEOUT = re.compile(r"timed out|timeout", re.I)
# Documentos que LightRAG no puede trocear
_OVERLAP = re.compile(
    r"chunk_overlap_token_size \((\d+)\) must be < chunk_token_size \((\d+)\)"
)
_LONG_SEGMENT = re.compile(r"Chunk token length (\d+) exceeds chunk_token_size (\d+)")
_LONG_DOCUMENT = re.compile(
    r"Document text is (\d+) bytes .*max_document_text_bytes limit of (\d+)"
)
# Ajustes de embeddings que LightRAG no acepta
_SETTINGS = (
    (
        "requires both EMBEDDING_QUERY_PREFIX and EMBEDDING_DOCUMENT_PREFIX",
        "Faltan prefijos: este proveedor necesita el de documento y el de consulta. Escribe NO_PREFIX en el lado que no lleve ninguno.",
    ),
    (
        "At least one of EMBEDDING_QUERY_PREFIX or EMBEDDING_DOCUMENT_PREFIX",
        "Al menos uno de los dos prefijos tiene que llevar texto: NO_PREFIX vale para un solo lado.",
    ),
    (
        "EMBEDDING_ASYMMETRIC=true is not supported",
        "Este proveedor no admite embeddings asimétricos: desactívalos.",
    ),
    (
        "EMBEDDING_ASYMMETRIC=true is supported on Bedrock for Cohere",
        "En Bedrock, solo los modelos Cohere Embed admiten embeddings asimétricos: desactívalos o cambia de modelo.",
    ),
    (
        "AWS_SECRET_ACCESS_KEY when either explicit credential is set",
        "Las credenciales de AWS van juntas: escribe el Access key ID y el Secret access key, o ninguno para usar las del entorno.",
    ),
)


# Un LLM con otro proveedor que el principal, sin lo que LightRAG le exige
_ROLE_GAP = re.compile(
    r"Cross-provider error for role '(\w+)': binding=(\w+) differs .*missing: (.+)$"
)
_NO_IMAGES = re.compile(r"effective VLM binding '(\w+)' does not support image inputs")
_NO_DIMENSION = re.compile(r"EMBEDDING_DIM must be set when .*?\('([^']+)'\)")


def _setting(text: str) -> str | None:
    if found := _ROLE_GAP.search(text):
        name = ROLE_NAMES.get(found[1], "LLM de extracción")
        lacks = [
            what
            for key, what in (
                ("LLM_MODEL", "el modelo"),
                ("API_KEY", "la clave de API"),
            )
            if key in found[3]
        ]
        return (
            f"Falta {' y '.join(lacks)} en el {name}: usa {PROVIDERS.get(found[2], found[2])}, que no es el "
            "proveedor del LLM principal. Complétalo en Ajustes › Conexiones."
        )
    if found := _NO_IMAGES.search(text):
        return f"{PROVIDERS.get(found[1], found[1])} no admite imágenes: elige otro proveedor para el LLM de visión (VLM) o desactívalo."
    if found := _NO_DIMENSION.search(text):
        return f"Faltan las dimensiones: escribe las que devuelve «{found[1]}»."
    return next((said for part, said in _SETTINGS if part in text), None)


def _chunking(text: str) -> str | None:
    if found := _OVERLAP.search(text):
        return f"El solapamiento ({found[1]}) tiene que ser menor que el tamaño de fragmento ({found[2]}): cámbialo en Ajustes, en «Fragmentación y extracción»."
    if found := _LONG_SEGMENT.search(text):
        return f"Un segmento tiene {found[1]} tokens y el tamaño de fragmento es {found[2]}. Sube el tamaño o desactiva «Error si un segmento supera el tamaño»."
    if found := _LONG_DOCUMENT.search(text):
        size, limit = (f"{int(n) / 1e6:.1f}".replace(".", ",") for n in found.groups())
        return f"El texto ocupa {size} MB y el máximo es {limit} MB. Divide el documento o sube MAX_DOCUMENT_TEXT_BYTES en el servicio."
    return None


def _known(text: str, status: int | None = None, host: str | None = None) -> str | None:
    refused = _setting(text) or _chunking(text)
    if refused:
        return refused
    size = _DIMENSION.search(text)
    if size:
        return f"El modelo devuelve {size[2]} dimensiones y el ajuste dice {size[1]}."
    if re.fullmatch(
        r"'\w+_API_KEY'", text
    ):  # la variable que el proveedor no encuentra
        return "Falta la clave de API."
    if "You must specify a region" in text:
        return "Falta la región de AWS: escríbela en las credenciales de AWS."
    if "Unable to locate credentials" in text:
        return "Faltan las credenciales de AWS: escríbelas aquí o ponlas en las variables del servicio."
    if "Identical content already exists" in text:
        return "Tiene el mismo contenido que otro documento ya subido."
    if status is None:
        found = _STATUS.search(text)
        status = int(found[1]) if found else None
    if status:
        reason = _BY_STATUS.get(status) or (
            "el proveedor falla en este momento"
            if status >= 500
            else "el proveedor rechaza la llamada"
        )
        said = _SAID.search(text)
        answer = said[2] if said else _CODE.sub("", text)
        answer = f" Respuesta: {answer[:240]}" if answer else ""
        return f"Error {status}: {reason}.{answer}"
    if _NO_CONNECTION.search(text):
        found = re.search(r"to host ([\w.-]+)", text)
        return f"No se pudo conectar con {host or (found[1] if found else 'el proveedor')}. Revisa la URL base y que el servicio esté en marcha."
    if _TIMEOUT.search(text):
        return "El proveedor no respondió a tiempo."
    return None


def explain_text(text: str | None) -> str | None:
    """Mensaje de error ya guardado como texto. El que no se reconoce se devuelve igual."""
    return (_known(" ".join(text.split())) or text) if text else text


def _cause(exc: BaseException) -> BaseException:
    attempt = getattr(exc, "last_attempt", None)  # tenacity envuelve el error de verdad
    return exc if attempt is None else attempt.exception() or exc


def status_of(exc: BaseException) -> int | None:
    """Código HTTP con el que contestó el proveedor, si contestó."""
    exc = _cause(exc)
    for name in ("status_code", "status"):
        value = getattr(exc, name, None)
        if isinstance(value, int) and 400 <= value < 600:
            return value
    found = _STATUS.search(str(exc))
    return int(found[1]) if found else None


def explain(exc: BaseException) -> str:
    exc = _cause(exc)
    text = " ".join(str(exc).split())
    try:
        host = exc.request.url.host or None  # openai y httpx
    except Exception:  # sin petición, o un error que no es de red
        host = None
    return (
        _known(text or type(exc).__name__, status_of(exc), host)
        or text[:500]
        or type(exc).__name__
    )


def explain_postgres(exc: BaseException) -> str:
    """Por qué no se puede usar la base de datos."""
    text = " ".join(str(exc).split())
    if (
        isinstance(exc, (OSError, TimeoutError))
        or _NO_CONNECTION.search(text)
        or _TIMEOUT.search(text)
    ):
        return "La base de datos no responde. Comprueba que el servicio de Postgres está en marcha y que la dirección es la suya."
    if "password authentication failed" in text or "no password supplied" in text:
        return "Usuario o contraseña incorrectos."
    if re.search(r'database "[^"]*" does not exist', text):
        return "Esa base de datos no existe en el servidor."
    if "permission denied" in text:
        return "El usuario no tiene permiso para crear tablas."
    return text[:300] or type(exc).__name__


def explain_start(exc: BaseException) -> str:
    """Por qué no se abre un workspace."""
    from lightrag.config_anchor import IDENTITY_UUID_MISMATCH, IDENTITY_UUID_MISSING
    from lightrag.exceptions import ConfigurationIdentityError

    if isinstance(exc, ConfigurationIdentityError) and exc.cause in (
        IDENTITY_UUID_MISSING,
        IDENTITY_UUID_MISMATCH,
    ):
        return (
            "Este servidor se configuró con otra base de datos, o alguien ha vaciado esta. Si no es a propósito, revisa DATABASE_URL. "
            f"Si lo es, borra {exc.anchor_path} y reinicia; en Railway, sin un volumen, basta con volver a desplegar."
        )
    text = " ".join(str(exc).split())
    return _setting(text) or text or type(exc).__name__
