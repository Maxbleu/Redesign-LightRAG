# Arquitectura

```mermaid
flowchart LR
    subgraph clientes[Clientes]
        UI[Interfaz web]
        N8N[n8n y otros programas]
        CLI[Cliente de terminal]
    end
    subgraph app[Una imagen Docker]
        MW[Clave de API y workspace]
        RUTAS[Rutas propias]
        LR[Rutas de LightRAG]
        REG[Una instancia del motor<br>por workspace]
    end
    PG[(Postgres y pgvector)]
    LLM[Modelos de lenguaje,<br>embeddings y reranker]
    UI --> MW
    N8N --> MW
    CLI --> MW
    MW --> RUTAS
    MW --> LR
    RUTAS --> REG
    LR --> REG
    REG --> PG
    REG --> LLM
```

Un solo proceso de Python (FastAPI) sirve la API y la interfaz ya compilada. No hay más estado que el de Postgres: la app se puede borrar y volver a crear sin perder nada.

## Dónde está cada cosa

| Carpeta                  | Qué es                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `lightrag/`              | El motor, LightRAG 1.5.9                                                                          |
| `lightrag/api/graphrag/` | El servidor de este proyecto                                                                      |
| `lightrag_webui/`        | La interfaz. Tiene su propia [nota](../lightrag_webui/README.md)                                  |
| `lightrag-cli/`          | Cliente de terminal de LightRAG                                                                   |
| `examples/f1/`           | Grafo y documentos de ejemplo                                                                     |
| `tests/`                 | Pruebas del servidor. Las de este proyecto están en `tests/api/graphrag/`; el resto son del motor     |

### El servidor propio

| Archivo             | Qué hace                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------ |
| `registry.py`       | Una instancia del motor por workspace y el paso previo que mira la clave y el workspace de cada petición |
| `core.py`           | Une las piezas y lleva los trabajos en segundo plano                                                   |
| `store.py`          | Las tablas propias: workspaces, ajustes cifrados, claves de API y trabajos                             |
| `schema.py`         | Lista de ajustes que se pueden cambiar desde la interfaz, con su tipo y sus límites                    |
| `analysis.py`       | Comunidades y número de relaciones de cada entidad                                                     |
| `search.py`         | Búsqueda exacta, por significado e híbrida                                                             |
| `graph_import.py`   | Revisar y escribir un grafo ya hecho                                                                   |
| `documents.py`      | Lista de documentos, con filtros y contadores                                                          |
| `ingest.py`         | Cómo se lee cada documento según los ajustes de su workspace                                           |
| `reembed.py`        | Volver a calcular los vectores de un workspace                                                         |
| `errors.py`         | Los errores de los proveedores, en una frase que se entienda                                           |
| `routes/`           | Las rutas, una por tema. `models.py` tiene lo que recibe cada una                                      |

### Cómo se atiende una petición

1. El *middleware* de `registry.py` comprueba la clave de API, si la hay, y elige el workspace.
2. Si es la primera vez que se usa ese workspace, crea su instancia del motor con sus ajustes.
3. Las rutas, sean propias o de LightRAG, reciben un intermediario que apunta a la instancia de ese workspace. Por eso las rutas originales funcionan sin tocarlas.
4. Al guardar un ajuste se crea una instancia nueva y la anterior se cierra cuando termina lo que tenía a medias.

### La base de datos

| Tablas                    | Qué guardan                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `lightrag_graph_*`        | Entidades y relaciones, en tablas normales. No hace falta la extensión AGE              |
| `lightrag_vdb_*`          | Vectores de entidades, relaciones y fragmentos, una tabla por modelo y dimensión        |
| `lightrag_doc_*`          | Documentos, su texto, sus fragmentos y su estado                                        |
| `lightrag_llm_cache`      | Respuestas del modelo ya pagadas, para no repetirlas                                    |
| `graphrag_*`              | Workspaces, ajustes, claves de API y trabajos                                           |

Todas llevan una columna con el workspace.

## Qué cambia respecto a LightRAG

El motor está casi intacto. Estos son los únicos archivos suyos con cambios:

| Archivo                                  | Cambio                                                                                   |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `lightrag/api/__init__.py`               | Prepara las variables antes de arrancar: `DATABASE_URL`, el almacenamiento y las rutas abiertas |
| `lightrag/api/lightrag_server.py`        | Conecta el servidor propio y crea el motor de cada workspace con sus ajustes              |
| `lightrag/api/routers/query_routes.py`   | Usa los valores de consulta del workspace                                                |
| `lightrag/api/routers/document_routes.py`| Lee cada documento según los ajustes del workspace                                       |
| `lightrag/operate.py`                    | Admite el tipo de entidad `constructor`, que se descartaba                               |

Se ha quitado lo que esta aplicación no usa: la interfaz original, las traducciones, los archivos de Kubernetes, el asistente de terminal, los ejemplos de la biblioteca y las automatizaciones de sus autores.

### Actualizar el motor

1. Descarga la versión nueva de [LightRAG](https://github.com/HKUDS/LightRAG) y sustituye `lightrag/`, `lightrag-cli/`, `tests/` y `docs/lightrag/`, conservando `lightrag/api/graphrag/` y `tests/api/graphrag/`.
2. Repite los cambios de la tabla de arriba. En el código están marcados con «GraphRAG», salvo el de `operate.py`, que es una palabra menos en `_RESERVED_ENTITY_TYPES`.
3. Compara `pyproject.toml` y ejecuta `uv lock`.
4. Pasa las pruebas: `uv run pytest tests`.

## Límites conocidos

- Un solo proceso por base de datos: los workspaces abiertos viven en su memoria.
- Los vectores necesitan pgvector.
- Cambiar la fragmentación o los tipos de entidad no reprocesa los documentos que ya están.
- LightRAG vuelve a intentar todos los documentos fallidos a la vez, no uno solo.
