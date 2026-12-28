"""Cómo se lee cada documento según los ajustes de su workspace.

LightRAG decide por archivo el lector, la estrategia de fragmentación y si se
analizan las imágenes, con pistas en el nombre o con LIGHTRAG_PARSER. Aquí esos
tres valores salen de los ajustes del workspace en curso:

* La estrategia P y el análisis de imágenes necesitan un lector que conserve
  títulos, tablas y dibujos. El estándar solo saca texto, así que Word, Markdown
  y TextPack pasan al lector con estructura de LightRAG, que no usa servicios externos.
* Donde no hay estructura que leer, P se cambia por R, que es lo que LightRAG
  haría sin dejar constancia.
* Con el análisis de imágenes apagado se quita la opción «i»: dejarla haría
  fallar los documentos con imágenes.

Lo escrito en el nombre del archivo manda siempre."""

from __future__ import annotations

import os
from dataclasses import replace

from lightrag.constants import (
    PARSER_ENGINE_LEGACY,
    PARSER_ENGINE_NATIVE,
    PROCESS_OPTION_CHUNK_CHARS,
    PROCESS_OPTION_CHUNK_PARAGRAH as PARAGRAPH,
    PROCESS_OPTION_CHUNK_RECURSIVE as RECURSIVE,
    PROCESS_OPTION_IMAGES as IMAGES,
)
from lightrag.parser.registry import suffix_capabilities
from lightrag.parser.routing import (
    ParserDirectives,
    filename_parser_directives,
    parse_process_options,
    parser_rules_from_env,
    parser_suffix,
    seed_smart_heading_param,
)

from . import schema
from .registry import Entry, current_entry


def _strategy(entry: Entry) -> str:
    value = (
        entry.overlay.get("GRAPHRAG_CHUNK_STRATEGY")
        or os.environ.get("GRAPHRAG_CHUNK_STRATEGY")
        or ""
    )
    return value.strip() if value.strip() in schema.CHUNK_STRATEGIES else ""


def _with_strategy(options: str, strategy: str) -> str:
    return "".join(c for c in options if c not in PROCESS_OPTION_CHUNK_CHARS) + strategy


def text_options(options: str) -> str:
    """Opciones de proceso de un texto insertado, que nunca trae estructura."""
    entry = current_entry()
    strategy = _strategy(entry) if entry else ""
    return (
        _with_strategy(options, RECURSIVE if strategy == PARAGRAPH else strategy)
        if strategy
        else options
    )


def file_directives(directives: ParserDirectives, name: str) -> ParserDirectives:
    """Directivas de LightRAG para un archivo, con los ajustes del workspace en curso aplicados."""
    entry = current_entry()
    if entry is None:
        return directives
    hinted_engine, hint = filename_parser_directives(name)
    hinted = parse_process_options(hint)
    strategy = "" if hinted.chunking_explicit else _strategy(entry)
    images = bool(getattr(entry.args, "vlm_process_enable", False))

    engine, engine_params = directives.engine, directives.engine_params
    wants_structure = (
        images or hinted.images or (strategy or hinted.chunking) == PARAGRAPH
    )
    # quien define LIGHTRAG_PARSER ya ha elegido el lector de cada formato
    free = (
        engine == PARSER_ENGINE_LEGACY
        and not hinted_engine
        and not parser_rules_from_env()
    )
    if (
        wants_structure
        and free
        and parser_suffix(name) in suffix_capabilities(PARSER_ENGINE_NATIVE)
    ):
        engine, engine_params = PARSER_ENGINE_NATIVE, {}
        seed_smart_heading_param(engine, engine_params, name)
    structured = engine != PARSER_ENGINE_LEGACY

    options = directives.process_options
    if strategy:
        options = _with_strategy(
            options, RECURSIVE if strategy == PARAGRAPH and not structured else strategy
        )
    if images and structured and IMAGES not in options:
        options = IMAGES + options
    elif not images and not hinted.images:
        options = options.replace(IMAGES, "")
    return replace(
        directives, engine=engine, engine_params=engine_params, process_options=options
    )
