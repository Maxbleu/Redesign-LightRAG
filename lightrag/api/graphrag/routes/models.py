"""Lo que se envía a las rutas: parámetros de la dirección y cuerpos de las peticiones."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import Path, Query
from pydantic import BaseModel, Field

Ws = Annotated[str, Path(description="Nombre del workspace.")]
WsOrGlobal = Annotated[
    str,
    Path(
        description="Nombre del workspace, o _global para los ajustes comunes a todos."
    ),
]
Confirm = Annotated[str, Query(description="Repite el nombre del workspace.")]
JobId = Annotated[str, Path(description="ID del trabajo.")]


class WorkspaceIn(BaseModel):
    id: str = Field(
        ..., description="Nombre del workspace: letras, números y _ (máx. 64)."
    )
    description: str = Field(
        "", description="Texto libre que aparece en la lista de workspaces."
    )


class WorkspacePatch(BaseModel):
    description: str = Field(
        "", description="Texto libre que aparece en la lista de workspaces."
    )


class SettingsIn(BaseModel):
    values: dict[str, Any] = Field(
        default_factory=dict,
        description='{CLAVE: valor}. null o "" borra la clave en esta capa.',
    )


class ConnectionTestIn(BaseModel):
    id: Literal["llm", "keyword", "query", "vlm", "embedding", "rerank", "postgres"] = (
        Field(..., description="Conexión que se prueba.")
    )
    workspace: str | None = Field(
        None,
        description="Workspace cuyos ajustes se usan. Sin él, el workspace por defecto.",
    )
    values: dict[str, Any] = Field(
        default_factory=dict,
        description="Valores sin guardar que se prueban encima de los guardados.",
    )


class ExtractionTestIn(BaseModel):
    text: str = Field(
        ...,
        min_length=1,
        max_length=20000,
        description="Texto de ejemplo. No se guarda nada.",
    )


class ApiKeyIn(BaseModel):
    name: str = Field(
        ..., min_length=1, max_length=80, description="Para reconocerla en la lista."
    )
    workspace: str | None = Field(
        None, description="Workspace al que da acceso; null = todos."
    )
    scope: Literal["rw", "r"] = Field(
        "rw", description="rw: lectura y escritura. r: consultas, búsquedas y listados."
    )


class ImportEntity(BaseModel):
    entity_name: str | None = Field(
        None, description="Obligatorio: el nombre identifica a la entidad."
    )
    entity_type: str | None = "UNKNOWN"
    description: str | None = ""
    source_id: str | None = None
    file_path: str | None = None


class ImportRelation(BaseModel):
    src_id: str | None = Field(
        None, description="Obligatorio: nombre de una de las dos entidades."
    )
    tgt_id: str | None = Field(None, description="Obligatorio: nombre de la otra.")
    source_entity: str | None = Field(None, description="Lo mismo que src_id.")
    target_entity: str | None = Field(None, description="Lo mismo que tgt_id.")
    description: str | None = ""
    keywords: str | None = ""
    weight: float | None = 1.0
    source_id: str | None = None
    file_path: str | None = None


class ImportIn(BaseModel):
    entities: list[ImportEntity] = Field(
        default_factory=list,
        description="Cada una con entity_name, entity_type, description y, si se quiere, source_id y file_path.",
    )
    relationships: list[ImportRelation] = Field(
        default_factory=list,
        description="Cada una con src_id, tgt_id, description, keywords y weight. Las relaciones no tienen dirección: A-B y B-A son la misma.",
    )
    batch_size: int = Field(
        100,
        ge=1,
        le=2000,
        description="Entidades o relaciones que se escriben de una vez.",
    )
    on_conflict: Literal["update", "skip"] = Field(
        "update", description="Qué hacer con lo que ya existe: actualizarlo u omitirlo."
    )
    dry_run: bool = Field(False, description="Valida y cuenta sin escribir nada.")


class SubgraphIn(BaseModel):
    entities: list[str] = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="Nombres de las entidades. Se devuelven con las relaciones que hay entre ellas.",
    )
