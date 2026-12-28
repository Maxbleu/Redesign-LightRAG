# Cómo contribuir

Gracias por echar una mano. Un arreglo pequeño puede ir directo como propuesta (*pull request*). Si es algo grande, abre antes una *issue* para acordar la idea.

## Preparar el entorno

Hace falta Python 3.11 o posterior, [uv](https://docs.astral.sh/uv/), [Bun](https://bun.sh) 1.3 o posterior y Docker, para Postgres.

```bash
git clone https://github.com/Maxbleu/Redesign-LightRAG.git
cd Redesign-LightRAG

# Postgres con pgvector
docker run -d --name graphrag-dev -p 5432:5432 \
  -e POSTGRES_PASSWORD=local -e POSTGRES_DB=graphrag pgvector/pgvector:pg17

# Servidor, en http://localhost:9621
uv sync --extra app --extra offline-storage --extra offline-llm --extra pytest
export DATABASE_URL=postgresql://postgres:local@localhost:5432/graphrag APP_SECRET=desarrollo
uv run lightrag-server

# Interfaz, en otra terminal, en http://localhost:5173
cd lightrag_webui
bun install
bun run dev
```

La interfaz de desarrollo se recarga sola al guardar y manda sus peticiones al servidor del puerto 9621. Para tener datos con los que trabajar, carga el [ejemplo de F1](examples/f1/README.md).

Si usas `pre-commit`, `uvx pre-commit install` repasa el formato en cada *commit*.

## Antes de enviar un cambio

```bash
uv run pytest tests -n auto       # servidor
uvx ruff check && uvx ruff format # errores comunes y formato de Python

cd lightrag_webui && bun run check   # tipos, ESLint, formato y pruebas de la interfaz
```

GitHub repite estas comprobaciones en cada propuesta y, además, construye la imagen de Docker y la arranca.

## Convenciones

**Idioma.** Los nombres del código van en inglés. Los comentarios, los textos de la pantalla, los mensajes de error y la documentación, en español. El motor de LightRAG se queda como viene, en inglés.

**Formato.** Lo pone la herramienta, no la persona: Ruff en Python y Prettier en la interfaz.

**Código.**

- Un archivo por tema y una función por cosa. Si un archivo ya no cabe en la cabeza, se parte.
- El comentario explica el porqué. El qué lo tiene que decir el código.
- Los errores que ve la persona dicen qué ha pasado y qué puede hacer.
- Lo que se calcula sin pantalla ni base de datos va aparte, con su prueba.

**Dónde va cada cosa.**

- Lo nuevo del servidor va en `lightrag/api/graphrag/`. El resto de `lightrag/` es el motor: se toca lo mínimo, para poder actualizarlo. Está explicado en [Arquitectura](docs/arquitectura.md).
- Lo nuevo de la interfaz va en `lightrag_webui/src/`. Cómo está repartida se cuenta en [su nota](lightrag_webui/README.md).

**Interfaz.** Los colores salen siempre de `styles/tokens.css`. Todo tiene que verse bien en oscuro y en claro, y también en el teléfono.

**Commits.** Una frase corta que diga qué cambia, en español y en presente: «Añade el filtro por comunidad a la búsqueda».
