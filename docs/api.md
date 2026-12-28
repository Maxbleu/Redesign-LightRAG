# API y n8n

Todo lo que hace la interfaz se puede hacer por HTTP. Hay 75 llamadas: 45 son las de LightRAG, con las mismas rutas y los mismos cuerpos, y 30 las añade este proyecto.

La lista completa, con sus parámetros, un botón para probar cada una y el código ya escrito para cURL, n8n y Python, está en la propia interfaz, en **API** (el icono `</>` de la cabecera). La especificación OpenAPI está en `/openapi.json`.

- [Acceso](#acceso)
- [Preguntar](#preguntar)
- [Cargar documentos](#cargar-documentos)
- [Cargar un grafo sin LLM](#cargar-un-grafo-sin-llm)
- [n8n](#n8n)
- [Rutas propias](#rutas-propias)
- [Códigos de respuesta](#códigos-de-respuesta)

## Acceso

```bash
curl http://localhost:9621/graph/stats \
  -H "X-API-Key: grk_live_…" \
  -H "LIGHTRAG-WORKSPACE: f1"
```

### Claves

Se crean y se revocan en **API › Claves de API**. La clave se enseña una sola vez: en Postgres solo queda su huella. Va en la cabecera `X-API-Key`, o como `Authorization: Bearer <clave>`.

- **Permisos**: lectura y escritura, o solo lectura (consultas, búsquedas y listados).
- **Alcance**: todos los workspaces o uno solo. Una clave atada a un workspace no ve nada de los demás.
- Ninguna clave puede cambiar ajustes, conexiones, workspaces ni otras claves: eso pide entrar con una cuenta.

Si el servidor no tiene cuentas (`AUTH_ACCOUNTS`), la API está abierta y las claves no hacen falta.

### Workspace

La cabecera `LIGHTRAG-WORKSPACE` elige el workspace. Sin ella se usa el de la clave y, si la clave no tiene, el de por defecto. Un workspace existe cuando se crea o se escribe en él; preguntar por un nombre mal escrito no lo crea.

## Preguntar

```bash
curl http://localhost:9621/query \
  -H "Content-Type: application/json" \
  -H "X-API-Key: grk_live_…" \
  -H "LIGHTRAG-WORKSPACE: f1" \
  -d '{"query": "¿Quién ha ganado más veces en Silverstone?", "mode": "mix", "top_k": 10}'
```

| Ruta                 | Qué devuelve                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `POST /query`        | La respuesta entera, en `response`, y los documentos en los que se apoya, en `references`         |
| `POST /query/stream` | Lo mismo según se escribe: una línea JSON por trozo                                               |
| `POST /query/data`   | Solo lo recuperado, sin escribir la respuesta: entidades, relaciones, fragmentos y palabras clave |

Los modos y los límites (`top_k`, `chunk_top_k`…) están explicados en [Configuración](configuracion.md#consulta).

## Cargar documentos

```bash
# Un texto
curl http://localhost:9621/documents/text \
  -H "Content-Type: application/json" -H "X-API-Key: grk_live_…" -H "LIGHTRAG-WORKSPACE: f1" \
  -d '{"text": "Lewis Hamilton ganó en Silverstone con Mercedes.", "file_source": "notas.md"}'

# Un archivo
curl http://localhost:9621/documents/upload \
  -H "X-API-Key: grk_live_…" -H "LIGHTRAG-WORKSPACE: f1" \
  -F "file=@informe.pdf"
```

Las dos responden enseguida con un `track_id`. El documento se procesa después: `GET /documents/track_status/{track_id}` dice cómo va.

## Cargar un grafo sin LLM

`POST /graph/import` escribe entidades y relaciones ya hechas. Solo gasta embeddings. El formato está en [El grafo](grafo.md#importar-un-grafo-propio).

```bash
curl http://localhost:9621/graph/import \
  -H "Content-Type: application/json" -H "X-API-Key: grk_live_…" -H "LIGHTRAG-WORKSPACE: f1" \
  -d @examples/f1/graph.json
```

Devuelve un trabajo, que sigue en segundo plano:

```json
{ "id": "a25f36f292284039", "status": "running", "total": 106, "done": 0 }
```

`GET /graph/import/{id}` dice cómo va, hasta que `status` pasa a `done`. [`examples/f1/load.py`](../examples/f1/load.py) lo hace entero en Python, sin instalar nada.

Con `"dry_run": true` no escribe: revisa el lote y cuenta los problemas de cada fila.

```json
{
  "valid": false,
  "problems": ["Entidad 2: «44» no vale como nombre: LightRAG descarta los números sueltos y los signos"],
  "entities": 2,
  "relationships": 0
}
```

## n8n

Un nodo **HTTP Request** es suficiente:

| Campo          | Valor                                                                              |
| -------------- | ---------------------------------------------------------------------------------- |
| Method         | `POST`                                                                             |
| URL            | `https://<tu-dominio>/graph/import`                                                |
| Authentication | *Generic Credential Type › Header Auth*, con nombre `X-API-Key` y tu clave         |
| Send Headers   | `LIGHTRAG-WORKSPACE`: el nombre del workspace                                      |
| Send Body      | *JSON*, con `entities` y `relationships`                                           |

Los flujos que ya usaban LightRAG siguen valiendo sin cambios: `/graph/entity/create`, `/graph/relation/create`, `/query`, `/documents/text`… `/graph/import` hace en una sola llamada lo que antes eran cientos.

Si dos flujos escriben a la vez en el mismo workspace, el segundo recibe un `409`. Activa *Retry On Fail* en el nodo.

En la página **API** de la interfaz, el botón **n8n** de cada llamada copia un nodo ya configurado para pegarlo en el lienzo de n8n.

## Rutas propias

| Ruta                                                                | Para qué                                                                                                            |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GET /search`                                                       | Busca en entidades, relaciones, documentos y fragmentos. `mode`: `exact`, `semantic` o `hybrid`. Filtra por `scope`, `entity_type` y `community` |
| `GET /graph/communities`                                            | Comunidades del workspace. `resolution` cambia cuántas salen                                                        |
| `POST /graph/subgraph`                                              | Las entidades que se piden y las relaciones que hay entre ellas                                                     |
| `GET /graph/stats`                                                  | Contadores y tipos. `version` cambia con cada escritura: sirve para saber si hay que volver a pedir el grafo        |
| `POST /graph/import`, `GET /graph/import/{id}`                      | Cargar un grafo sin LLM y seguirlo                                                                                  |
| `GET /jobs`, `GET /jobs/{id}`, `POST /jobs/{id}/cancel`             | Trabajos en segundo plano. Al cancelar, lo que ya está escrito se queda                                             |
| `GET /documents/list`, `GET /documents/{id}/text`                   | Documentos con búsqueda y filtros, y el texto que se leyó de cada uno                                               |
| `/workspaces`, `/workspaces/{ws}`                                   | Crear, describir, vaciar, eliminar, exportar y re-embeber                                                           |
| `/workspaces/{ws}/settings`, `GET /settings/schema`                 | Ajustes de un workspace, o de todos con `_global`                                                                   |
| `GET /connections`, `POST /connections/test`                        | Estado de cada conexión y prueba sin guardar                                                                        |
| `POST /extraction/test`                                             | Probar la extracción con un texto, sin guardar nada                                                                 |
| `/api-keys`                                                         | Crear, listar y revocar claves                                                                                      |
| `GET /setup/status`, `GET /storage/status`                          | Qué falta por configurar y qué hay en Postgres                                                                      |

El motor trae también una API compatible con Ollama (`/api/chat`, `/api/tags`…), para usar el grafo desde programas como Open WebUI. Está explicada en la [documentación de LightRAG](lightrag/LightRAG-API-Server.md).

## Códigos de respuesta

| Código | Qué significa                                                                                  |
| ------ | ---------------------------------------------------------------------------------------------- |
| `401`  | Falta la clave o la sesión, o no son válidas                                                   |
| `403`  | La clave es de solo lectura, es de otro workspace o la operación pide una cuenta               |
| `409`  | Hay otro trabajo en marcha en ese workspace. Vuelve a intentarlo cuando termine                |
| `422`  | Los datos no valen. No se ha escrito nada, y el mensaje dice qué fila o qué campo corregir      |
| `503`  | El workspace no se puede usar todavía: faltan los modelos, no hay Postgres o se está re-embebiendo |
