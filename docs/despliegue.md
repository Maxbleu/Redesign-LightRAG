# Despliegue

Todo cabe en dos piezas: **una imagen Docker**, que lleva el servidor y la interfaz, y **un Postgres con la extensión pgvector**, donde se guarda todo lo demás.

- [Docker Compose](#docker-compose)
- [Railway](#railway)
- [Otro servidor o proveedor](#otro-servidor-o-proveedor)
- [Sin Docker](#sin-docker)
- [Primer uso](#primer-uso)
- [Actualizar](#actualizar)
- [Copias de seguridad](#copias-de-seguridad)
- [Si algo falla](#si-algo-falla)

## Docker Compose

Hace falta Docker con Compose v2 y unos 3 GB de disco.

```bash
git clone https://github.com/Maxbleu/Redesign-LightRAG.git
cd Redesign-LightRAG
cp .env.example .env
```

Rellena en `.env` las dos variables obligatorias, `POSTGRES_PASSWORD` y `APP_SECRET`. Para crear valores seguros:

```bash
openssl rand -hex 32
```

Y arranca:

```bash
docker compose up -d --build
```

La primera vez tarda unos minutos, porque construye la imagen. Después, la interfaz está en <http://localhost:9621/webui/>.

| Para                                      | Orden                                                  |
| ----------------------------------------- | ------------------------------------------------------ |
| Ver qué hace                              | `docker compose logs -f app`                           |
| Pararla sin perder nada                   | `docker compose down`                                  |
| Usar otro puerto                          | `PORT=8080` en `.env` y `docker compose up -d`         |
| Borrarla **con todos los datos**          | `docker compose down --volumes`                        |

**Modelos en tu propia máquina.** Desde el contenedor, `localhost` es el contenedor. Si usas Ollama u otro servidor local, escribe en la interfaz `http://host.docker.internal:11434` en vez de `http://localhost:11434`, y haz que escuche en todas las direcciones (en Ollama, `OLLAMA_HOST=0.0.0.0`).

## Railway

Son dos servicios en el mismo proyecto: Postgres y la app.

1. **Postgres con pgvector.** Crea la base de datos con la [plantilla de pgvector](https://railway.com/deploy/3jJFCA). El Postgres normal de Railway [no trae esa extensión](https://railway.com/guides/rag-pipeline-pgvector).
2. **La app.** En el mismo proyecto, *New › GitHub Repo* y elige tu copia de este repositorio. Railway encuentra el `Dockerfile` de la raíz y construye con él.
3. **Variables de la app.** En la pestaña *Variables*:

   | Variable        | Valor                                                                                                          |
   | --------------- | -------------------------------------------------------------------------------------------------------------- |
   | `DATABASE_URL`  | `${{pgvector.DATABASE_URL}}`, una referencia al otro servicio. Cambia `pgvector` si el tuyo se llama de otra forma |
   | `APP_SECRET`    | Cadena aleatoria larga. Cifra las claves guardadas: **no la cambies** después                                  |
   | `AUTH_ACCOUNTS` | `admin:contraseña`. Varias cuentas, separadas por comas. Sin ella entra cualquiera que tenga la dirección       |
   | `TOKEN_SECRET`  | Otra cadena aleatoria larga. Firma las sesiones                                                                |
   | `WORKSPACE`     | Opcional: el workspace con el que se abre la interfaz                                                          |

4. **Comprobación de salud.** En *Settings › Deploy*, pon `/health` en *Healthcheck Path* y 300 segundos de espera. Así Railway no cambia a la versión nueva hasta que responde.
5. **Dominio.** *Settings › Networking › Generate Domain*. La interfaz queda en `https://<tu-dominio>/webui/`.

Un volumen en `/app/data` conserva los archivos originales entre despliegues. Es opcional: el texto de cada documento ya está en Postgres.

> [!NOTE]
> El repositorio no lleva `railway.json`: Railway [ha retirado ese formato](https://docs.railway.com/config-as-code), que los servicios nuevos ya no leen.

## Otro servidor o proveedor

Vale cualquiera que ejecute un contenedor y tenga un Postgres con pgvector (Fly.io, Render, un VPS, Kubernetes…):

```bash
docker build -t redesign-lightrag .
docker run -d -p 9621:9621 \
  -e DATABASE_URL="postgresql://usuario:contraseña@servidor:5432/graphrag" \
  -e APP_SECRET="cadena-aleatoria-larga" \
  -e AUTH_ACCOUNTS="admin:contraseña" \
  -e TOKEN_SECRET="otra-cadena-aleatoria-larga" \
  -v graphrag_data:/app/data \
  redesign-lightrag
```

- La app escucha en el puerto de la variable `PORT` (9621 si no se indica).
- Usa **un solo contenedor** por base de datos: el estado de los workspaces abiertos vive en la memoria del proceso.
- La conexión no va cifrada: pon delante un proxy con HTTPS si se ve desde internet. Si sirve la app bajo una ruta, por ejemplo `/rag`, indícala en `LIGHTRAG_API_PREFIX`.
- El usuario de la base de datos tiene que poder crear tablas y la extensión `vector`. Si no puede, créala antes con `CREATE EXTENSION vector`.

## Sin Docker

Hace falta Python 3.11 o posterior, [uv](https://docs.astral.sh/uv/), [Bun](https://bun.sh) y un Postgres con pgvector.

```bash
uv sync --extra app                                          # dependencias del servidor
(cd lightrag_webui && bun install --frozen-lockfile && bun run build)   # interfaz
cp .env.example .env                                         # rellena DATABASE_URL y APP_SECRET
uv run lightrag-server
```

Si no tienes un Postgres a mano, este sirve para probar:

```bash
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=local -e POSTGRES_DB=graphrag pgvector/pgvector:pg17
# DATABASE_URL=postgresql://postgres:local@localhost:5432/graphrag
```

## Primer uso

Al abrir la interfaz por primera vez aparece un asistente de cinco pasos:

1. **Base de datos.** Comprueba que Postgres responde y que tiene pgvector.
2. **Modelos de lenguaje.** Proveedor, modelo y clave. Se puede probar antes de guardar.
3. **Embeddings.** Modelo y dimensión.
4. **Workspace.** Nombre y descripción del primero.
5. **Primer documento.** Opcional.

Si ya tenías un `.env` de LightRAG, el asistente lo importa. Todo se puede cambiar después en **Ajustes**; está explicado en [Configuración](configuracion.md).

Para ver la interfaz con datos sin gastar en un LLM, carga el [grafo de ejemplo](../examples/f1/README.md).

## Actualizar

```bash
git pull
docker compose up -d --build
```

Los datos se quedan en los volúmenes. Las tablas nuevas, si las hay, se crean al arrancar. En Railway, cada cambio en la rama se despliega solo.

## Copias de seguridad

Con guardar la base de datos se guarda todo: grafo, vectores, documentos, ajustes y claves.

```bash
# Guardar
docker compose exec -T db pg_dump -U graphrag graphrag | gzip > copia.sql.gz

# Recuperar en una instalación recién creada, con la app parada
docker compose up -d db
gunzip -c copia.sql.gz | docker compose exec -T db psql -U graphrag graphrag
docker compose up -d
```

Guarda también `APP_SECRET`: sin ella no se pueden leer las claves de los proveedores que hay en la copia.

Para llevarte solo el grafo de un workspace, usa **Ajustes › Workspaces y almacenamiento › Exportar**.

## Si algo falla

| Qué ves                                                       | Qué hacer                                                                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `Escribe POSTGRES_PASSWORD en el archivo .env`                | Falta el archivo `.env` o esa variable. Cópialo de `.env.example`                                                          |
| La interfaz dice que no hay conexión con Postgres             | Revisa `DATABASE_URL`. La app sigue en pie y se conecta sola en cuanto responde                                            |
| «Falta la extensión vector»                                   | Ese Postgres no tiene pgvector. Usa la imagen `pgvector/pgvector` o la plantilla de pgvector de Railway                     |
| Error de contraseña después de cambiar `POSTGRES_PASSWORD`    | Postgres solo la lee al crear la base de datos. Cámbiala también dentro con `ALTER USER graphrag PASSWORD '…'`             |
| Un proveedor responde «clave no válida» tras cambiar de `APP_SECRET` | Las claves guardadas se cifraron con la anterior. Recupérala o vuelve a escribirlas en **Ajustes › Conexiones**      |
| La interfaz no pide usuario                                   | Sin `AUTH_ACCOUNTS` no hay cuentas. No la dejes así si se ve desde internet                                                |
