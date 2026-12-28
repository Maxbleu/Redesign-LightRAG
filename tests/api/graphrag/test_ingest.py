"""Lector, estrategia e imágenes de cada documento según los ajustes de su workspace."""

import asyncio
from types import SimpleNamespace

import pytest

from lightrag.api.graphrag import ingest, registry, schema
from lightrag.parser.routing import resolve_parser_directives

pytestmark = pytest.mark.offline


@pytest.fixture
def use(monkeypatch):
    """Activa un workspace con los ajustes que se le pasan."""
    active = SimpleNamespace(entries={}, workspace=lambda: "prueba")
    monkeypatch.setattr(registry, "_ACTIVE", active)
    for name in ("GRAPHRAG_CHUNK_STRATEGY", "LIGHTRAG_PARSER", "DOCX_SMART_HEADING"):
        monkeypatch.delenv(name, raising=False)

    def activate(strategy="", images=False):
        overlay = {"GRAPHRAG_CHUNK_STRATEGY": strategy} if strategy else {}
        args = SimpleNamespace(vlm_process_enable=images)
        active.entries["prueba"] = registry.Entry(
            "prueba", SimpleNamespace(), None, args, overlay
        )

    activate()
    return activate


def resolved(name):
    found = ingest.file_directives(resolve_parser_directives(name), name)
    return found.engine, found.process_options


def test_without_settings_files_are_read_as_lightrag_does(use):
    assert resolved("notas.md") == ("legacy", "")
    assert resolved("notas.[-V].md") == ("legacy", "V")


def test_the_workspace_strategy_is_used_unless_the_name_has_one(use):
    use("R")
    assert resolved("notas.md") == ("legacy", "R")
    assert resolved("notas.[-V].md") == ("legacy", "V")


def test_paragraphs_need_a_reader_that_keeps_the_structure(use):
    use("P")
    assert resolved("informe.docx") == ("native", "P")
    assert resolved("informe.md") == ("native", "P")
    # de un PDF solo se saca texto: P acabaría en R sin que nadie lo supiera
    assert resolved("informe.pdf") == ("legacy", "R")
    use("F")
    assert resolved("informe.[-P].docx") == ("native", "P")


def test_images_are_only_analysed_when_the_workspace_says_so(use, monkeypatch):
    use("R", images=True)
    assert resolved("informe.docx") == ("native", "iR")
    assert resolved("informe.[-F].docx") == ("native", "iF")
    assert resolved("informe.pdf") == ("legacy", "R")
    # apagado, la opción haría fallar los documentos con imágenes
    use()
    monkeypatch.setenv("LIGHTRAG_PARSER", "*:native-iteP,*:legacy-R")
    assert resolved("informe.docx") == ("native", "teP")
    assert resolved("informe.[-i].docx") == ("native", "i")


def test_the_service_rules_keep_their_reader(use, monkeypatch):
    monkeypatch.setenv("LIGHTRAG_PARSER", "*:legacy-F")
    use("P", images=True)
    assert resolved("informe.docx") == ("legacy", "R")


def test_inserted_text_has_no_structure_to_read(use):
    assert ingest.text_options("F") == "F"
    use("V")
    assert ingest.text_options("F") == "V"
    use("P")
    assert ingest.text_options("F") == "R"


def test_uploads_are_queued_with_the_workspace_settings(use, monkeypatch, tmp_path):
    monkeypatch.setattr("sys.argv", ["lightrag-server"])
    from lightrag.api.routers.document_routes import pipeline_enqueue_file

    queued = {}

    class Rag:
        addon_params: dict = {}

        async def apipeline_enqueue_documents(self, _text, **kwargs):
            queued.update(kwargs)
            return kwargs["track_id"]

        async def apipeline_enqueue_error_documents(self, files, _track_id):
            raise AssertionError(files)

    use("P", images=True)
    path = tmp_path / "notas.md"
    path.write_text("# Título\n\nUna línea", encoding="utf-8")
    ok, _track = asyncio.run(pipeline_enqueue_file(Rag(), path))
    assert ok
    assert (queued["parse_engine"], queued["process_options"]) == ("native", "iP")


def test_inserted_text_uses_the_setting_unless_the_request_chooses(use, monkeypatch):
    monkeypatch.setattr("sys.argv", ["lightrag-server"])
    from lightrag.api.routers import document_routes as routes

    rag = SimpleNamespace(addon_params={})
    assert routes._resolve_text_chunking(None, rag)[0] == "F"
    use("R")
    options, params = routes._resolve_text_chunking(None, rag)
    assert options == "R"
    assert "recursive_character" in params
    chosen = routes.TextChunkingConfig(strategy="fixed_token")
    assert routes._resolve_text_chunking(chosen, rag)[0] == "F"


def test_only_known_strategies_are_accepted():
    setting = schema.BY_KEY["GRAPHRAG_CHUNK_STRATEGY"]
    assert schema.coerce(setting, "V") == "V"
    assert schema.coerce(setting, "") is None
    with pytest.raises(ValueError):
        schema.coerce(setting, "X")


def test_a_fragment_size_lightrag_would_refuse_is_not_saved():
    for key in ("CHUNK_SIZE", "CHUNK_P_SIZE"):
        assert schema.coerce(schema.BY_KEY[key], "64") == "64"
        with pytest.raises(ValueError):
            schema.coerce(schema.BY_KEY[key], "10")
