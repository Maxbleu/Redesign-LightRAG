"""Los errores de los proveedores se cuentan en español y dicen qué revisar."""

from types import SimpleNamespace

import httpx
import openai
import pytest

from lightrag.api.graphrag.errors import (
    explain,
    explain_postgres,
    explain_start,
    explain_text,
    status_of,
)
from lightrag.chunker import chunking_by_token_size
from lightrag.config_anchor import IDENTITY_MEMBER_MISSING, IDENTITY_UUID_MISSING
from lightrag.exceptions import (
    ChunkTokenLimitExceededError,
    ConfigurationIdentityError,
    DocumentTextTooLargeError,
)

pytestmark = pytest.mark.offline

REQUEST = httpx.Request("POST", "https://api.ejemplo.com/v1/chat/completions")


def openai_error(status, message):
    body = {"error": {"message": message, "code": "x"}}
    return openai.APIStatusError(
        f"Error code: {status} - {body}",
        response=httpx.Response(status, request=REQUEST),
        body=body,
    )


def test_a_wrong_dimension_says_both_numbers():
    text = explain(
        ValueError(
            "Embedding dimension mismatch: expected dimension 512 but got 256 (shape=(1, 256))"
        )
    )
    assert text == "El modelo devuelve 256 dimensiones y el ajuste dice 512."


def test_a_refused_key_keeps_what_the_provider_said():
    text = explain(openai_error(401, "Incorrect API key provided: sk-***"))
    assert (
        text
        == "Error 401: clave no válida. Respuesta: Incorrect API key provided: sk-***"
    )


def test_the_code_of_the_provider_is_not_repeated():
    text = explain(RuntimeError("Error code: 401 - Incorrect API key provided."))
    assert text == "Error 401: clave no válida. Respuesta: Incorrect API key provided."


def retried(exc):
    wrapped = RuntimeError("RetryError[...]")
    wrapped.last_attempt = SimpleNamespace(exception=lambda: exc)
    return wrapped


def test_the_real_error_is_read_inside_a_retry():
    text = explain(retried(openai.APIConnectionError(request=REQUEST)))
    assert text.startswith("No se pudo conectar con api.ejemplo.com.")


@pytest.mark.parametrize(
    ("exc", "status"),
    [
        (openai_error(401, "no"), 401),
        (retried(openai_error(429, "no")), 429),
        (RuntimeError("Rerank API error, status code: 401"), 401),
        (TimeoutError(), None),
    ],
)
def test_the_status_of_the_provider(exc, status):
    assert status_of(exc) == status


@pytest.mark.parametrize(
    ("exc", "expected"),
    [
        (
            OSError(
                "Cannot connect to host api.cohere.com:443 ssl:default [Name or service not known]"
            ),
            "No se pudo conectar con api.cohere.com.",
        ),
        (
            openai_error(503, "overloaded"),
            "Error 503: el proveedor falla en este momento.",
        ),
        (TimeoutError(), "El proveedor no respondió a tiempo."),
        (
            ValueError(
                "EMBEDDING_ASYMMETRIC=true for openai embeddings requires both "
                "EMBEDDING_QUERY_PREFIX and EMBEDDING_DOCUMENT_PREFIX. Use NO_PREFIX for a side"
            ),
            "Faltan prefijos: este proveedor necesita el de documento y el de consulta.",
        ),
        (KeyError(), "KeyError"),
        (
            RuntimeError("El reranker respondió sin resultados"),
            "El reranker respondió sin resultados",
        ),
    ],
)
def test_other_failures(exc, expected):
    assert explain(exc).startswith(expected)


def test_stored_messages_are_explained_when_known():
    duplicate = "Identical content already exists under another filename. Original doc_id: doc-1, Status: processed"
    assert (
        explain_text(duplicate)
        == "Tiene el mismo contenido que otro documento ya subido."
    )
    assert (
        explain_text("PdfStreamError: Stream has ended unexpectedly")
        == "PdfStreamError: Stream has ended unexpectedly"
    )
    assert explain_text(None) is None


@pytest.mark.parametrize(
    ("exc", "expected"),
    [
        (
            ChunkTokenLimitExceededError(900, 200, "Texto"),
            "Un segmento tiene 900 tokens y el tamaño de fragmento es 200.",
        ),
        (
            DocumentTextTooLargeError(12_500_000, 10_000_000),
            "El texto ocupa 12,5 MB y el máximo es 10,0 MB.",
        ),
    ],
)
def test_a_document_that_cannot_be_split_says_what_to_change(exc, expected):
    assert explain_text(str(exc)).startswith(expected)


def test_an_overlap_as_long_as_the_fragment_is_explained():
    with pytest.raises(ValueError) as failure:
        chunking_by_token_size(
            object(), "texto", chunk_token_size=100, chunk_overlap_token_size=200
        )
    assert explain_text(str(failure.value)).startswith(
        "El solapamiento (200) tiene que ser menor que el tamaño de fragmento (100)"
    )


def test_another_database_says_what_to_check_and_what_to_delete():
    exc = ConfigurationIdentityError(
        "Refusing to start: ...",
        cause=IDENTITY_UUID_MISSING,
        anchor_path="/app/data/anchor.json",
    )
    text = explain_start(exc)
    assert text.startswith("Este servidor se configuró con otra base de datos")
    assert "DATABASE_URL" in text and "/app/data/anchor.json" in text


def test_other_start_failures_keep_their_text():
    other = ConfigurationIdentityError(
        "Refusing to start:  the snapshot", cause=IDENTITY_MEMBER_MISSING
    )
    assert explain_start(other) == "Refusing to start: the snapshot"
    assert explain_start(KeyError()) == "KeyError"


@pytest.mark.parametrize(
    ("exc", "expected"),
    [
        (
            ConnectionRefusedError(111, "Connect call failed ('10.0.0.1', 5432)"),
            "La base de datos no responde.",
        ),
        (TimeoutError(), "La base de datos no responde."),
        (
            RuntimeError('password authentication failed for user "postgres"'),
            "Usuario o contraseña incorrectos.",
        ),
        (
            RuntimeError('database "railway" does not exist'),
            "Esa base de datos no existe en el servidor.",
        ),
        (
            RuntimeError("permission denied for schema public"),
            "El usuario no tiene permiso para crear tablas.",
        ),
        (
            RuntimeError("sorry, too many clients already"),
            "sorry, too many clients already",
        ),
    ],
)
def test_postgres_failures(exc, expected):
    assert explain_postgres(exc).startswith(expected)


@pytest.mark.parametrize(
    ("binding", "query", "document"),
    [("openai", None, "a: "), ("openai", "", ""), ("lollms", "a: ", "b: ")],
)
def test_a_refused_embedding_setting_is_explained(binding, query, document):
    from lightrag.api.config import resolve_asymmetric_embedding_opt_in

    with pytest.raises(ValueError) as refused:
        resolve_asymmetric_embedding_opt_in(
            binding=binding,
            embedding_asymmetric=True,
            embedding_asymmetric_configured=True,
            query_prefix=query,
            document_prefix=document,
            query_prefix_configured=query is not None,
            document_prefix_configured=document is not None,
        )
    said = explain_start(refused.value)
    assert "EMBEDDING_ASYMMETRIC" not in said and said == explain(refused.value)


@pytest.mark.parametrize(
    ("settings", "expected"),
    [
        (
            {"QUERY_LLM_BINDING": "gemini", "QUERY_LLM_MODEL": "g"},
            "Falta la clave de API en el LLM de consulta: usa Gemini,",
        ),
        (
            {"KEYWORD_LLM_BINDING": "gemini"},
            "Falta el modelo y la clave de API en el LLM de palabras clave: usa Gemini,",
        ),
        (
            {
                "VLM_PROCESS_ENABLE": "true",
                "VLM_LLM_BINDING": "lollms",
                "VLM_LLM_MODEL": "l",
                "VLM_LLM_BINDING_API_KEY": "x",
            },
            "LoLLMs no admite imágenes:",
        ),
        (
            {"LLM_BINDING": "bedrock", "AWS_ACCESS_KEY_ID": "AKIA"},
            "Las credenciales de AWS van juntas:",
        ),
    ],
)
def test_settings_lightrag_does_not_start_with(monkeypatch, settings, expected):
    from lightrag.api.config import parse_args

    monkeypatch.delenv("AWS_SECRET_ACCESS_KEY", raising=False)
    monkeypatch.setenv("LLM_BINDING", "openai")
    monkeypatch.setenv("LLM_BINDING_API_KEY", "x")
    for key, value in settings.items():
        monkeypatch.setenv(key, value)
    with pytest.raises((SystemExit, ValueError)) as refused:
        parse_args([])
    assert explain_start(refused.value).startswith(expected)
