# Configuración

Hay dos sitios, y cada cosa va en uno solo:

- **Variables del servicio**: lo que hace falta para arrancar y para decidir quién entra. Van en `.env` o en el panel del proveedor.
- **Ajustes de la interfaz**: todo lo demás. Modelos, claves, embeddings, fragmentación y consulta se cambian en **Ajustes**, se guardan en Postgres y se aplican sin reiniciar.

Contenido:

- [Variables del servicio](#variables-del-servicio)
- [Cuentas y acceso](#cuentas-y-acceso)
- [Cómo se aplican los ajustes](#cómo-se-aplican-los-ajustes)
- [Modelos de lenguaje](#modelos-de-lenguaje)
- [Embeddings](#embeddings)
- [Reranker](#reranker)
- [Fragmentación y extracción](#fragmentación-y-extracción)
- [Consulta](#consulta)
- [Workspaces](#workspaces)

## Variables del servicio

| Variable        | Para qué                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`  | Dirección de Postgres. En su lugar valen `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD` y `POSTGRES_DATABASE`, que es lo que usa `docker-compose.yml` |
| `APP_SECRET`    | Cifra las claves de los proveedores que se guardan en Postgres. **No la cambies**: habría que volver a escribirlas |
| `AUTH_ACCOUNTS` | Cuentas que entran en la interfaz. Ver [Cuentas y acceso](#cuentas-y-acceso)                                       |
| `TOKEN_SECRET`  | Firma las sesiones. Obligatoria si hay cuentas                                                                    |
| `WORKSPACE`     | Workspace por defecto. Si no se indica, `default`                                                                 |

Estas otras son opcionales. No están en la interfaz porque afectan a todo el proceso:

| Variable                                | Para qué                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                                  | Puerto en el que escucha (9621)                                                                                           |
| `LIGHTRAG_API_KEY`                      | Clave maestra de la API, además de las que se crean en la interfaz                                                        |
| `LIGHTRAG_API_PREFIX`                   | Ruta bajo la que se sirve la app detrás de un proxy, por ejemplo `/rag`                                                   |
| `WHITELIST_PATHS`                       | Rutas que no piden acceso. Con cuentas, solo `/health`                                                                    |
| `CORS_ORIGINS`                          | Webs que pueden llamar a la API desde el navegador                                                                        |
| `TOKEN_EXPIRE_HOURS`                    | Duración de una sesión (48)                                                                                               |
| `MAX_UPLOAD_SIZE`                       | Tamaño máximo de un archivo, en bytes (100 MB)                                                                            |
| `POSTGRES_VECTOR_INDEX_TYPE`            | `HNSW`, por defecto, hasta 2000 dimensiones. `HNSW_HALFVEC`, hasta 4000                                                   |
| `POSTGRES_HNSW_M`, `POSTGRES_HNSW_EF`   | Parámetros del índice HNSW (16 y 64). Solo cuentan al crear las tablas                                                    |
| `MAX_EXTRACT_INPUT_TOKENS`              | Tokens que caben como máximo en una llamada de extracción (20480)                                                         |
| `GRAPHRAG_POOL_SIZE`                    | Conexiones de Postgres para los ajustes (5)                                                                               |

Las variables de LightRAG (`LLM_BINDING`, `EMBEDDING_MODEL`, `CHUNK_SIZE`…) también valen, como punto de partida: en cuanto se guarda un ajuste en la interfaz, manda el de la interfaz. No uses `WORKERS`: el servidor tiene que ser un solo proceso.

## Cuentas y acceso

Sin `AUTH_ACCOUNTS`, la interfaz y la API están abiertas. Es cómodo en tu máquina y **no vale para internet**.

```bash
AUTH_ACCOUNTS=admin:una-contraseña-larga,ana:otra-contraseña
TOKEN_SECRET=una-cadena-aleatoria-larga
```

La contraseña puede ir cifrada con bcrypt en vez de a la vista. Esta orden la pide y da el valor ya preparado:

```bash
docker compose run --rm --no-deps app lightrag-hash-password --username admin
```

En `.env`, escríbelo entre comillas simples: lleva signos `$` y sin ellas Docker Compose lo corta.

```bash
AUTH_ACCOUNTS='admin:{bcrypt}$2b$12$…'
```

Todas las cuentas tienen los mismos permisos. Para dar un acceso limitado a otro programa, crea una [clave de API](api.md#claves) de solo lectura o atada a un workspace.

## Cómo se aplican los ajustes

Cada valor sale del primer sitio donde esté, por este orden: el workspace, los ajustes para todos, la variable del servicio y el valor por defecto. Al lado de cada campo se ve de dónde viene el suyo.

- Se aplican al guardar. Lo que ya está en marcha, sea una ingesta o una respuesta, termina con los de antes.
- Si un valor no vale, no se guarda ninguno, y cada campo dice qué le pasa.
- Las claves no se vuelven a enseñar: se guardan cifradas y solo se pueden sustituir.

## Modelos de lenguaje

**Ajustes › Conexiones.** Proveedores: OpenAI y cualquiera compatible con su API, OpenAI Responses, Azure OpenAI, Gemini, AWS Bedrock, Ollama y LoLLMs. Cada conexión se puede probar antes de guardarla.

Hay un modelo principal y tres tareas que pueden tener el suyo:

| Tarea                       | Qué hace                                                  | Qué modelo le va bien                                               |
| --------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| Principal                   | Saca entidades y relaciones de cada fragmento             | Rápido y barato, sin razonamiento: se llama una vez por fragmento   |
| Palabras clave              | Decide qué buscar en cada pregunta                        | Rápido y sin razonamiento, para que la pregunta no espere           |
| Consulta                    | Escribe la respuesta a partir de lo recuperado            | El mejor que te puedas permitir                                     |
| Visión                      | Describe las imágenes de Word y Markdown. Opcional        | Uno que admita imágenes                                             |

Una tarea sin modelo propio usa el principal. Si usa el mismo proveedor, hereda además su dirección, su clave y sus opciones; con otro proveedor no hereda nada.

La extracción es lo más exigente: LightRAG recomienda, como mínimo, un modelo del tamaño de Qwen3-30B-A3B si es local. Con uno más pequeño funciona, pero se le escapan relaciones o las inventa.

## Embeddings

**Ajustes › Embeddings.** Proveedores: OpenAI y compatibles, Azure OpenAI, Gemini, Ollama, Jina, VoyageAI, AWS Bedrock y LoLLMs. No hace falta uno grande; importa que entienda tu idioma. Funcionan bien `text-embedding-3-small` y, en local, `bge-m3`.

**Elígelo antes de cargar datos.** Cambiar el modelo o la dimensión obliga a volver a calcular todos los vectores. La interfaz lo avisa antes de guardar y lo hace en segundo plano, con avance y botón para cancelar. Mientras dura, ese workspace responde `503`.

Con más de 2000 dimensiones, como `text-embedding-3-large`, pon `POSTGRES_VECTOR_INDEX_TYPE=HNSW_HALFVEC` en las variables del servicio antes de crear las tablas.

## Reranker

Reordena lo recuperado antes de escribir la respuesta. Es opcional y mejora bastante las respuestas a cambio de uno o dos segundos. Proveedores: Cohere, Jina, Aliyun y cualquiera compatible con ellos. Se puede cambiar cuando se quiera.

## Fragmentación y extracción

**Ajustes › Fragmentación y extracción.** Cómo se parte cada documento y qué busca el modelo en él.

| Estrategia                    | Cuándo                                                                                              |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| **F** · ventana de tokens fija | Por defecto. Vale para casi todo                                                                    |
| **R** · recursiva             | Textos con apartados claros: corta por títulos, párrafos y frases                                   |
| **V** · semántica             | Textos largos sin estructura: corta donde cambia el tema. Gasta embeddings                          |
| **P** · párrafos y tablas     | Word y Markdown con títulos y tablas. Tiene su propio tamaño, mayor, para no separar lo relacionado |

Un archivo puede llevar la suya en el nombre: `informe.[-R].pdf` usa R aunque el workspace use otra.

**Tipos de entidad.** Es el ajuste que más cambia el resultado. Con la lista vacía, LightRAG usa los suyos (persona, organización, lugar…). Si tu tema tiene los suyos, escríbelos: en el [ejemplo de F1](../examples/f1/README.md) son `driver`, `constructor` y `circuit`. **Prueba de extracción** enseña qué saldría de un texto sin guardar nada.

> [!IMPORTANT]
> Estos ajustes solo afectan a los documentos nuevos. Para aplicarlos a los que ya están, bórralos y vuelve a subirlos.

## Consulta

En la pantalla **Consulta** se eligen el modo y cuánto se recupera. Los valores se pueden guardar como los de ese workspace.

| Modo       | Qué recupera                                                              |
| ---------- | ------------------------------------------------------------------------- |
| **mix**    | Grafo y fragmentos de texto a la vez. Es el recomendado                   |
| **hybrid** | Solo el grafo, por entidades y por relaciones                             |
| **local**  | Parte de las entidades que se parecen a la pregunta. Para datos concretos |
| **global** | Parte de las relaciones. Para temas amplios                               |
| **naive**  | Solo fragmentos de texto, sin grafo: un RAG normal                        |
| **bypass** | Nada: la pregunta va directa al modelo                                    |

`top_k` es el número de entidades o relaciones que se buscan, y `chunk_top_k`, el de fragmentos. En un grafo pequeño conviene bajarlos: con los valores por defecto (40 y 20) se recupera casi todo.

## Workspaces

Un workspace es un espacio aislado, con su grafo, sus documentos y, si se quiere, sus propios ajustes. Todos comparten el mismo Postgres.

- Se elige en la cabecera de la interfaz, sin reiniciar nada.
- En la API se elige con la cabecera `LIGHTRAG-WORKSPACE`.
- En **Ajustes › Workspaces y almacenamiento** se crean, se describen, se exportan, se vacían y se eliminan. Vaciar y eliminar piden escribir el nombre.
- Los nombres llevan letras, números y `_`, hasta 64 caracteres.
