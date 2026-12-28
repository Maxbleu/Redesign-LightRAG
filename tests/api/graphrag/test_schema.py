"""Lo que se escribe en Ajustes llega a LightRAG tal como se quería decir."""

import pytest

from lightrag.api.graphrag import schema

pytestmark = pytest.mark.offline

PREFIX = schema.BY_KEY["EMBEDDING_DOCUMENT_PREFIX"]
SEPARATOR = schema.BY_KEY["CHUNK_F_SPLIT_BY_CHARACTER"]


def test_a_prefix_keeps_its_last_space():
    # «search_document: » sin el espacio es otro prefijo para el modelo
    assert schema.coerce(PREFIX, "search_document: ") == "search_document: "


def test_other_texts_lose_the_spaces_around_them():
    assert schema.coerce(schema.BY_KEY["LLM_MODEL"], " gpt-5 ") == "gpt-5"


@pytest.mark.parametrize("empty", ["", "   ", None])
def test_an_empty_prefix_is_not_saved(empty):
    assert schema.coerce(PREFIX, empty) is None


def test_a_separator_can_be_a_single_space():
    assert schema.coerce(SEPARATOR, " ") == " "
    assert schema.coerce(SEPARATOR, "") is None


@pytest.mark.parametrize(
    ("written", "real"),
    [
        (r"\n\n", "\n\n"),
        ("---", "---"),
        (r"\t|", "\t|"),
        (r"C:\\nuevo", r"C:\nuevo"),
        (r"\d", r"\d"),
    ],
)
def test_a_blank_line_is_written_with_escapes(written, real):
    key = SEPARATOR.key
    environment = schema.as_environment({key: schema.coerce(SEPARATOR, written)})
    assert environment[key] == real


def test_a_separator_from_the_service_is_shown_as_it_would_be_written():
    shown = schema.shown_value(SEPARATOR, "\n\nC:\\nuevo")
    assert shown == r"\n\nC:\\nuevo"
    environment = schema.as_environment({SEPARATOR.key: shown})
    assert environment[SEPARATOR.key] == "\n\nC:\\nuevo"


def test_escapes_are_only_read_in_the_separator():
    assert schema.as_environment({PREFIX.key: r"a\nb"})[PREFIX.key] == r"a\nb"


def test_only_lightrag_settings_reach_the_environment(monkeypatch):
    monkeypatch.setenv("LLM_BINDING", "openai")
    monkeypatch.setenv("EMBEDDING_BINDING", "openai")
    assert schema.as_environment({"UI_QUERY_DEFAULTS": "{}", "OTRA": "1"}) == {}


@pytest.mark.parametrize(
    ("key", "written", "saved"),
    [
        ("TOP_K", " 40 ", "40"),
        ("MAX_GLEANING", "0", "0"),
        ("OLLAMA_LLM_NUM_PREDICT", "-1", "-1"),
        ("COSINE_THRESHOLD", "0,2", "0.2"),
        ("MIN_RERANK_SCORE", "-3.5", "-3.5"),
    ],
)
def test_numbers_are_saved_as_lightrag_reads_them(key, written, saved):
    assert schema.coerce(schema.BY_KEY[key], written) == saved


@pytest.mark.parametrize(
    ("key", "written", "why"),
    [
        ("TOP_K", "abc", "tiene que ser un número entero"),
        ("TOP_K", "1.5", "tiene que ser un número entero"),
        ("TOP_K", "9" * 400, "tiene que ser un número entero"),
        ("TOP_K", "0", "no puede ser menor que 1"),
        ("CHUNK_SIZE", "10", "no puede ser menor que 64"),
        ("COSINE_THRESHOLD", "nan", "tiene que ser un número"),
        ("COSINE_THRESHOLD", "2", "no puede ser mayor que 1"),
        ("EMBEDDING_SEND_DIM", "quizá", "tiene que ser true o false"),
        ("RERANK_BINDING", "otro", "solo admite: null, cohere, jina, aliyun"),
        ("GRAPHRAG_ENTITY_TYPES", "[", "no es un JSON válido"),
        (
            "GEMINI_LLM_THINKING_CONFIG",
            '{"thinking_budget": "mil"}',
            "tiene que ser un número entero",
        ),
        ("GEMINI_LLM_THINKING_CONFIG", "[]", "tiene que ser un objeto JSON"),
    ],
)
def test_a_refused_value_says_why_in_words(key, written, why):
    with pytest.raises(ValueError) as failure:
        schema.coerce(schema.BY_KEY[key], written)
    assert str(failure.value) == why


@pytest.mark.parametrize(
    ("values", "refused"),
    [
        ({}, False),
        ({"CHUNK_SIZE": "200", "CHUNK_OVERLAP_SIZE": "199"}, False),
        ({"CHUNK_SIZE": "200", "CHUNK_OVERLAP_SIZE": "200"}, True),
        ({"CHUNK_SIZE": "80"}, True),
        ({"CHUNK_OVERLAP_SIZE": "1200"}, True),
        ({"CHUNK_SIZE": "80", "CHUNK_OVERLAP_SIZE": "0"}, False),
        ({"CHUNK_SIZE": "mil"}, False),
    ],
)
def test_an_overlap_as_long_as_the_fragment_is_refused(values, refused):
    found = schema.conflicts(values, values)
    assert list(found) == (["CHUNK_OVERLAP_SIZE"] if refused else [])


OPENAI = {"LLM_BINDING": "openai", "LLM_BINDING_API_KEY": "•"}


@pytest.mark.parametrize(
    ("values", "refused"),
    [
        (OPENAI, []),
        # con el mismo proveedor hereda la clave
        (OPENAI | {"QUERY_LLM_BINDING": "openai"}, []),
        (
            OPENAI | {"QUERY_LLM_BINDING": "gemini", "QUERY_LLM_MODEL": "g"},
            ["QUERY_LLM_BINDING_API_KEY"],
        ),
        (
            OPENAI | {"QUERY_LLM_BINDING": "gemini"},
            ["QUERY_LLM_MODEL", "QUERY_LLM_BINDING_API_KEY"],
        ),
        (OPENAI | {"QUERY_LLM_BINDING": "ollama", "QUERY_LLM_MODEL": "q"}, []),
        (OPENAI | {"QUERY_LLM_BINDING": "bedrock", "QUERY_LLM_MODEL": "b"}, []),
        # LightRAG supone Ollama cuando nadie dice el principal
        ({"KEYWORD_LLM_BINDING": "ollama"}, []),
        ({"LLM_BINDING": "lollms", "VLM_PROCESS_ENABLE": "true"}, ["VLM_LLM_BINDING"]),
        ({"LLM_BINDING": "lollms", "VLM_PROCESS_ENABLE": "false"}, []),
    ],
)
def test_a_task_with_another_provider_needs_its_own_model_and_key(values, refused):
    assert list(schema.conflicts(values, values)) == refused


def test_only_what_changes_is_checked():
    values = OPENAI | {"QUERY_LLM_BINDING": "gemini", "QUERY_LLM_MODEL": "g"}
    assert schema.conflicts(values, {"TOP_K"}) == {}
    assert list(schema.conflicts(values, {"LLM_BINDING"})) == [
        "QUERY_LLM_BINDING_API_KEY"
    ]


@pytest.mark.parametrize(
    ("values", "key"),
    [
        ({"QUERY_LLM_BINDING": "openai"}, None),
        ({"QUERY_LLM_BINDING": "gemini"}, None),
        ({"QUERY_LLM_BINDING": "ollama"}, "sin-clave"),
        ({"QUERY_LLM_BINDING": "ollama", "QUERY_LLM_BINDING_API_KEY": "x"}, "x"),
        ({"QUERY_LLM_BINDING": "bedrock", "QUERY_LLM_BINDING_API_KEY": "x"}, ""),
        ({"QUERY_LLM_BINDING": "ollama", "LLM_BINDING": "ollama"}, None),
    ],
)
def test_a_task_gets_the_key_lightrag_asks_for(monkeypatch, values, key):
    monkeypatch.setenv("LLM_BINDING", "openai")
    assert schema.as_environment(values).get("QUERY_LLM_BINDING_API_KEY") == key


@pytest.mark.parametrize(
    ("values", "host"),
    [
        ({"EMBEDDING_BINDING": "ollama"}, "http://localhost:11434"),
        ({"EMBEDDING_BINDING": "aws_bedrock"}, "DEFAULT_BEDROCK_ENDPOINT"),
        ({"EMBEDDING_BINDING": "openai"}, None),
        (
            {"EMBEDDING_BINDING": "ollama", "EMBEDDING_BINDING_HOST": "http://o:1"},
            "http://o:1",
        ),
    ],
)
def test_embeddings_do_not_take_the_address_of_another_provider(
    monkeypatch, values, host
):
    monkeypatch.setenv("LLM_BINDING", "openai")
    monkeypatch.setenv("LLM_BINDING_HOST", "https://api.openai.com/v1")
    monkeypatch.delenv("EMBEDDING_BINDING_HOST", raising=False)
    # un nombre antiguo solo puede venir de una variable del servicio
    if values["EMBEDDING_BINDING"] not in schema.EMBEDDING_BINDINGS:
        monkeypatch.setenv("EMBEDDING_BINDING", values["EMBEDDING_BINDING"])
        values = {}
    assert schema.as_environment(values).get("EMBEDDING_BINDING_HOST") == host


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ({}, {}),
        ({"LLM_BINDING": "ollama"}, {"OLLAMA_LLM_NUM_CTX": "32768"}),
        (
            {"LLM_BINDING": "ollama", "MAX_TOTAL_TOKENS": "60000"},
            {"OLLAMA_LLM_NUM_CTX": "62000"},
        ),
        ({"LLM_BINDING": "ollama", "OLLAMA_LLM_NUM_CTX": "8000"}, {}),
        (
            {"LLM_BINDING": "ollama", "QUERY_LLM_BINDING": "ollama"},
            {"OLLAMA_LLM_NUM_CTX": "32768"},
        ),
        ({"QUERY_LLM_BINDING": "ollama"}, {"QUERY_OLLAMA_LLM_NUM_CTX": "32768"}),
    ],
)
def test_ollama_is_asked_for_enough_context(monkeypatch, values, expected):
    monkeypatch.setenv("LLM_BINDING", "openai")
    monkeypatch.setenv("EMBEDDING_BINDING", values.get("LLM_BINDING", "openai"))
    added = {k: v for k, v in schema.as_environment(values).items() if k not in values}
    added.pop("QUERY_LLM_BINDING_API_KEY", None)
    assert added == expected


def test_the_reasoning_budget_reaches_gemini(monkeypatch):
    from lightrag.api.config import parse_args
    from lightrag.llm.binding_options import GeminiLLMOptions

    key = "GEMINI_LLM_THINKING_CONFIG"
    monkeypatch.setenv("LLM_BINDING", "gemini")
    monkeypatch.setenv(key, schema.coerce(schema.BY_KEY[key], '{"thinking_budget": 0}'))
    monkeypatch.setenv(f"QUERY_{key}", '{"thinking_budget": 512}')
    args = parse_args([])
    assert GeminiLLMOptions.options_dict(args)["thinking_config"] == {
        "thinking_budget": 0
    }
    assert GeminiLLMOptions.options_dict_for_role(args, "query")["thinking_config"] == {
        "thinking_budget": 512
    }


def test_every_setting_of_a_provider_exists_for_each_task():
    options = ["OPENAI_LLM_REASONING_EFFORT", "OLLAMA_LLM_NUM_CTX", "OLLAMA_LLM_THINK"]
    for prefix in schema.ROLE_PREFIX.values():
        assert all(f"{prefix}_{key}" in schema.BY_KEY for key in options)
