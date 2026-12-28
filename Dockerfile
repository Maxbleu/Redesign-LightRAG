# syntax=docker/dockerfile:1
#
# Una sola imagen con la interfaz y el servidor. La construyen docker-compose.yml y Railway.
#
# No usa montajes de caché de BuildKit: Railway solo los admite con el id de cada servicio
# escrito a mano, y así se construye igual en cualquier sitio.

# ---------- La interfaz, compilada a archivos estáticos ----------
FROM oven/bun:1.4.5-slim AS webui

WORKDIR /app/lightrag_webui
COPY lightrag_webui/package.json lightrag_webui/bun.lock ./
RUN bun install --frozen-lockfile
COPY lightrag_webui/ ./
RUN bun run build

# ---------- El servidor con sus dependencias ----------
FROM python:3.12-slim-bookworm AS server

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_NO_CACHE=1 \
    UV_PYTHON_DOWNLOADS=never

RUN pip install --no-cache-dir --root-user-action=ignore uv==0.13.7

WORKDIR /app

# Primero solo las dependencias: esta capa se reutiliza mientras no cambie uv.lock.
COPY pyproject.toml uv.lock ./
COPY lightrag-cli/pyproject.toml ./lightrag-cli/
RUN uv sync --frozen --no-dev --extra app --no-install-workspace

COPY lightrag/ ./lightrag/
COPY lightrag-cli/ ./lightrag-cli/
COPY --from=webui /app/lightrag/api/webui ./lightrag/api/webui
RUN uv sync --frozen --no-dev --extra app --no-editable

ENV PATH=/app/.venv/bin:$PATH

# Archivos que el motor descargaría al arrancar: los tokenizadores y los modelos de spaCy.
# El código 2 avisa de que falta alguno; lo que falte se descarga cuando se use.
RUN lightrag-download-cache --cache-dir /opt/lightrag/tiktoken --tokenizer-dir /opt/lightrag/tokenizers \
    || [ $? -eq 2 ]
RUN python -m ensurepip --upgrade && lightrag-download-cache --spacy-install

# ---------- La imagen final ----------
FROM python:3.12-slim-bookworm

# gosu deja los permisos de root después de preparar las carpetas; libcairo2 convierte los SVG
# de los documentos en imágenes.
RUN apt-get update \
    && apt-get install -y --no-install-recommends gosu libcairo2 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 1000 lightrag \
    && useradd --uid 1000 --gid lightrag --create-home --shell /usr/sbin/nologin lightrag \
    && install --directory --owner lightrag --group lightrag /app /app/data

WORKDIR /app
COPY --from=server --chown=lightrag:lightrag /app/.venv /app/.venv
COPY --from=server --chown=lightrag:lightrag /opt/lightrag /opt/lightrag
COPY docker-entrypoint.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

# /app/data es lo único que conviene conservar en un volumen. Los archivos descargados van
# fuera para que el volumen no los tape.
ENV PATH=/app/.venv/bin:$PATH \
    HOME=/home/lightrag \
    PYTHONUNBUFFERED=1 \
    WORKING_DIR=/app/data/rag_storage \
    INPUT_DIR=/app/data/inputs \
    PROMPT_DIR=/app/data/prompts \
    LOG_DIR=/app/data/logs \
    TIKTOKEN_CACHE_DIR=/opt/lightrag/tiktoken \
    TOKENIZER_DIR=/opt/lightrag/tokenizers

EXPOSE 9621
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["python", "-m", "lightrag.api.lightrag_server"]
