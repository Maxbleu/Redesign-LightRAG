"""Importar un grafo ya hecho: se revisa entero antes de escribir y se escribe por lotes."""

from __future__ import annotations

import math
from collections.abc import Awaitable, Callable
from typing import Any

from lightrag.utils import graph_attribute_value_rejection, normalize_entity_name
from lightrag.utils_pipeline import normalize_document_file_path

Counts = dict[str, int]


def _name(value: str | None, field: str) -> tuple[str, str | None]:
    """El nombre como lo escribe LightRAG, o por qué no sirve."""
    if not (value or "").strip():
        return "", f"falta {field}"
    name = normalize_entity_name(value)
    if name:
        return name, None
    return (
        "",
        f"«{value}» no vale como nombre: LightRAG descarta los números sueltos y los signos",
    )


def _path(item: dict) -> str | None:
    path = normalize_document_file_path(item.get("file_path", "custom_kg"))
    if graph_attribute_value_rejection(path) is None:
        return None
    return "file_path lleva caracteres que no se pueden guardar"


def prepare(
    entities: list[dict], relationships: list[dict]
) -> tuple[list[dict], list[dict], list[str]]:
    """Entidades y relaciones listas para escribir, y lo que haría fallar la carga a medias."""
    ready, joined, problems = [], [], []
    for i, item in enumerate(entities, start=1):
        name, wrong = _name(item.get("entity_name"), "entity_name")
        wrong = wrong or _path(item)
        if wrong:
            problems.append(f"Entidad {i}: {wrong}")
        ready.append({**item, "entity_name": name})
    for i, item in enumerate(relationships, start=1):
        item = dict(item)
        ends = [
            item.pop(field, None) or item.pop(legacy, None)
            for field, legacy in (
                ("src_id", "source_entity"),
                ("tgt_id", "target_entity"),
            )
        ]
        item.pop("source_entity", None), item.pop("target_entity", None)
        (src, bad_src), (tgt, bad_tgt) = (
            _name(ends[0], "src_id"),
            _name(ends[1], "tgt_id"),
        )
        weight = item.get("weight", 1.0)
        wrong = bad_src or bad_tgt or _path(item)
        if not wrong and src == tgt:
            wrong = f"une «{src}» consigo misma"
        if not wrong and not (math.isfinite(weight) and weight >= 0):
            wrong = "el peso tiene que ser un número, y no puede ser negativo"
        if wrong:
            problems.append(f"Relación {i}: {wrong}")
        joined.append({**item, "src_id": src, "tgt_id": tgt})
    return ready, joined, problems


def _entity(item: dict) -> str:
    return item["entity_name"]


def _relation(item: dict) -> tuple[str, str]:
    # las relaciones no tienen dirección: A-B y B-A son la misma
    return tuple(sorted((item["src_id"], item["tgt_id"])))


async def _present(graph: Any, entities: list[dict], relations: list[dict]) -> set:
    """Lo que ya está en el grafo, con una sola consulta por lote."""
    if entities:
        return set(await graph.has_nodes_batch([_entity(e) for e in entities]))
    pairs = [{"src": a, "tgt": b} for a, b in map(_relation, relations)]
    return {tuple(sorted(pair)) for pair in await graph.get_edges_batch(pairs)}


async def write_graph(
    rag: Any,
    entities: list[dict],
    relations: list[dict],
    *,
    skip: bool,
    batch_size: int,
    stopped: Callable[[], bool],
    report: Callable[[int, Counts], Awaitable[None]],
) -> bool:
    """Devuelve si ha llegado al final. Al parar, lo ya escrito se queda."""
    graph = rag.chunk_entity_relation_graph
    counts = {"created": 0, "updated": 0, "skipped": 0}
    done = 0
    for key, items in ((_entity, entities), (_relation, relations)):
        for start in range(0, len(items), batch_size):
            if stopped():
                return False
            batch = items[start : start + batch_size]
            are_entities = key is _entity
            known = await _present(
                graph, batch if are_entities else [], [] if are_entities else batch
            )
            keep = []
            for item in batch:
                old = key(item) in known
                known.add(key(item))  # repetido dentro del mismo lote
                if old and skip:
                    counts["skipped"] += 1
                    continue
                counts["updated" if old else "created"] += 1
                keep.append(item)
            if keep:
                await rag.ainsert_custom_kg(
                    {
                        "chunks": [],
                        "entities": keep if are_entities else [],
                        "relationships": [] if are_entities else keep,
                    }
                )
            done += len(batch)
            await report(done, dict(counts))
    return True


def summary(counts: Counts) -> str:
    said = (("created", "creada"), ("updated", "actualizada"), ("skipped", "omitida"))
    return " · ".join(
        f"{counts[k]} {name}{'' if counts[k] == 1 else 's'}"
        for k, name in said
        if counts[k]
    )
