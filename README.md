<div align="center">

# Redesign LightRAG

**Convierte tus documentos en un grafo que se puede ver, recorrer y preguntar.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/carrusel-dark.svg">
  <img src="docs/images/carrusel-light.svg" width="100%" alt="Seis pantallas de la aplicación que van pasando: el grafo con sus comunidades, la traza de una pregunta, una respuesta con sus fuentes, los documentos, la API y las conexiones.">
</picture>

[Empezar](#empezar) · [Cómo se usa](#cómo-se-usa) · [Railway](#desplegar-en-railway) · [Guía](docs/README.md) · [API y n8n](docs/api.md) · [Contribuir](CONTRIBUTING.md)

[![Pruebas](https://github.com/Maxbleu/Redesign-LightRAG/actions/workflows/ci.yml/badge.svg)](https://github.com/Maxbleu/Redesign-LightRAG/actions/workflows/ci.yml)

</div>

## Qué es

[LightRAG](https://github.com/HKUDS/LightRAG) lee tus documentos, saca de ellos las entidades y las relaciones que las unen, y usa ese grafo para contestar preguntas mejor que un RAG normal. Este proyecto toma su motor y le cambia todo lo que lo rodea: una interfaz nueva, hecha alrededor del grafo, y un servidor pensado para tenerlo en marcha de verdad.

- **El grafo es el centro.** Agrupa las entidades en comunidades y enseña qué parte usa cada respuesta.
- **Todo en un solo Postgres.** Grafo, vectores, documentos, ajustes y claves. Una imagen de Docker, una base de datos y nada más.
- **Se configura desde la pantalla.** Modelos, embeddings, fragmentación y consulta se cambian sin tocar archivos ni reiniciar. Las claves se guardan cifradas.
- **Varios workspaces.** Cada tema con su grafo, sus documentos y sus ajustes, sin mezclarse.
- **Tus modelos.** OpenAI y compatibles, Azure, Gemini, AWS Bedrock u Ollama. También se puede usar todo en local.
- **Hecho para conectarlo.** La API de LightRAG sigue igual, así que los flujos de n8n que ya tengas valen, y hay 30 llamadas nuevas.
- **En oscuro, en claro y en el teléfono.** Con el mismo cuidado en los tres.

## Empezar

Hace falta [Docker](https://docs.docker.com/get-docker/) y la clave de un proveedor de modelos, o [Ollama](https://ollama.com) si lo quieres todo en local.

**1. Descárgalo y prepara las variables**

```bash
git clone https://github.com/Maxbleu/Redesign-LightRAG.git
cd Redesign-LightRAG
cp .env.example .env
```

Abre `.env` y rellena las dos obligatorias:

- `POSTGRES_PASSWORD`: la contraseña de la base de datos.
- `APP_SECRET`: cifra las claves que guardes en la aplicación. No la cambies después.

`openssl rand -hex 32` crea un valor seguro para cada una. También vale cualquier texto largo al azar.

**2. Arráncalo**

```bash
docker compose up -d --build
```

La primera vez tarda unos minutos. Al terminar, abre <http://localhost:9621/webui/>.

**3. Configúralo**

Un asistente te lleva por los cinco pasos: base de datos, modelo de lenguaje, embeddings, workspace y primer documento. Cada conexión se puede probar antes de guardarla.

**4. Pruébalo con datos** (opcional)

El repositorio trae un grafo de Fórmula 1, el de las fotos. Se carga sin gastar en el modelo de lenguaje:

```bash
python3 examples/f1/load.py
```

> [!WARNING]
> Sin cuentas entra cualquiera que tenga la dirección. Antes de ponerlo en internet, define `AUTH_ACCOUNTS` y `TOKEN_SECRET` en `.env`. Está explicado en [Cuentas y acceso](docs/configuracion.md#cuentas-y-acceso).

## Cómo se usa

### Grafo

Es la pantalla principal. Cada punto es una entidad, cada línea una relación y cada halo una comunidad, que lleva el nombre de su miembro mejor relacionado. En el ejemplo, los cuatro equipos salen solos: nadie los ha agrupado.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/entidad-dark.webp">
  <img src="docs/images/entidad-light.webp" width="100%" alt="El grafo con una entidad seleccionada: sus relaciones resaltadas y, a la derecha, sus propiedades y su descripción.">
</picture>

- Pulsa una entidad para ver su descripción, sus relaciones y de dónde sale. Desde ahí se edita, se fusiona con otra o se elimina.
- Pulsa una comunidad para saber qué la une. **Resolución** cambia cuántas salen, y **Cohesión**, cuánto se juntan en el dibujo.
- <kbd>Ctrl</kbd> <kbd>K</kbd> busca en entidades, relaciones, documentos y fragmentos, por palabras o por significado.
- Se actualiza solo cuando llega algo nuevo, sin perder lo que estabas mirando.

**Pregunta y mira qué se ilumina.** La barra de abajo resalta lo que el motor recupera de verdad para contestar. Es la forma más rápida de saber si una respuesta falla por los datos o por el modelo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/traza-dark.webp">
  <img src="docs/images/traza-light.webp" width="100%" alt="La traza de una pregunta: las entidades y relaciones recuperadas, resaltadas sobre el resto del grafo.">
</picture>

[Qué significa cada concepto del grafo](docs/grafo.md)

### Documentos

Arrastra tus archivos (PDF, Word, Excel, PowerPoint, Markdown, CSV y muchos más) o pega un texto. El modelo saca las entidades y las relaciones, y las une a las que ya había. Se ve el avance, el registro y por qué falla cada documento que falle.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/documentos-dark.webp">
  <img src="docs/images/documentos-light.webp" width="100%" alt="La pantalla de documentos: zona para soltar archivos, estado de la ingesta, filtros y la lista con el detalle de uno.">
</picture>

Antes de subir muchos, dedica un minuto a los **tipos de entidad**, en **Ajustes › Fragmentación y extracción**. Es lo que más cambia el resultado: en el ejemplo son `driver`, `constructor` y `circuit`.

### Consulta

Una conversación con tus documentos. La respuesta llega según se escribe, con sus fuentes, y debajo está todo lo que se ha usado: entidades, relaciones y fragmentos. Desde ahí se salta a su traza en el grafo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/consulta-dark.webp">
  <img src="docs/images/consulta-light.webp" width="100%" alt="Una pregunta con su respuesta, las fuentes y la tabla con lo que se ha recuperado para contestarla.">
</picture>

El modo **mix**, que junta el grafo y el texto, es el que mejor funciona casi siempre. A la derecha se cambia [cuánto se recupera](docs/configuracion.md#consulta).

### API y n8n

Todo lo que hace la interfaz se puede hacer por HTTP. La página **API** tiene cada llamada explicada, con un botón para probarla y el código listo para copiar en cURL, n8n o Python. También es donde se crean las claves, que pueden ser de solo lectura o de un solo workspace.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/endpoint-dark.webp">
  <img src="docs/images/endpoint-light.webp" width="100%" alt="Una llamada de la API con sus parámetros, un formulario para probarla y el código en cURL.">
</picture>

```bash
curl http://localhost:9621/query \
  -H "Content-Type: application/json" -H "LIGHTRAG-WORKSPACE: f1" \
  -d '{"query": "¿Quién ha ganado más veces en Silverstone?", "mode": "mix"}'
```

Si ya tienes los datos ordenados, `POST /graph/import` carga entidades y relaciones por lotes, sin pasar por el modelo de lenguaje. [Guía de la API](docs/api.md)

### Ajustes

Conexiones, embeddings, fragmentación y workspaces. Se aplican al guardar, para todos los workspaces o para uno solo, y cada conexión se puede probar antes. Se puede usar un modelo barato para leer documentos y otro mejor para contestar.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/conexiones-dark.webp">
  <img src="docs/images/conexiones-light.webp" width="100%" alt="Los ajustes de conexiones: base de datos, modelos de lenguaje, embeddings y reranker, cada uno con su estado y su botón de probar.">
</picture>

[Todos los ajustes y las variables](docs/configuracion.md)

### En el teléfono

Las mismas pantallas, adaptadas. No hay nada que instalar: basta con abrir la dirección en el navegador.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/movil-dark.webp">
  <img src="docs/images/movil-light.webp" width="100%" alt="Cuatro pantallas en un teléfono: el grafo, una entidad, una respuesta y los documentos.">
</picture>

## Desplegar en Railway

1. Crea un Postgres con la [plantilla de pgvector](https://railway.com/deploy/3jJFCA). El normal de Railway no trae esa extensión.
2. En el mismo proyecto, *New › GitHub Repo* y elige tu copia de este repositorio. Railway usa el `Dockerfile`.
3. Añade estas variables a la app:

   | Variable        | Valor                                                                    |
   | --------------- | ------------------------------------------------------------------------ |
   | `DATABASE_URL`  | `${{pgvector.DATABASE_URL}}`                                             |
   | `APP_SECRET`    | Una cadena aleatoria larga. No la cambies después                        |
   | `AUTH_ACCOUNTS` | `admin:contraseña`                                                       |
   | `TOKEN_SECRET`  | Otra cadena aleatoria larga                                              |

4. *Settings › Networking › Generate Domain*. La interfaz queda en `https://<tu-dominio>/webui/`.

Los detalles, otros proveedores, la instalación sin Docker, las copias de seguridad y los problemas más comunes están en [Despliegue](docs/despliegue.md).

## La guía

| Documento                                | Para qué                                                                          |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| [Despliegue](docs/despliegue.md)         | Docker Compose, Railway, sin Docker, actualizar, copias de seguridad y problemas  |
| [Configuración](docs/configuracion.md)   | Variables, cuentas, modelos, embeddings, fragmentación y consulta                 |
| [El grafo](docs/grafo.md)                | Qué significa cada concepto y cómo se importa un grafo propio                     |
| [API y n8n](docs/api.md)                 | Claves, ejemplos y rutas nuevas                                                   |
| [Arquitectura](docs/arquitectura.md)     | Cómo está hecho y cómo actualizar el motor                                        |
| [Ejemplo de F1](examples/f1/README.md)   | Datos para probarlo                                                               |

## Cómo está organizado

```
lightrag/                motor de LightRAG 1.5.9, casi sin tocar
└── api/graphrag/        el servidor de este proyecto
lightrag_webui/          la interfaz: React 19, TypeScript y Vite
lightrag-cli/            cliente de terminal de LightRAG
examples/f1/             grafo y documentos de ejemplo
docs/                    la guía y, en docs/lightrag, la documentación del motor
tests/                   pruebas del servidor
```

Para cambiar algo, empieza por [CONTRIBUTING.md](CONTRIBUTING.md): cómo montar el entorno, qué pruebas pasar y las convenciones del código.

## Créditos y licencia

El motor es [LightRAG](https://github.com/HKUDS/LightRAG), del Data Intelligence Lab de la Universidad de Hong Kong. Si lo usas en una investigación, cita [su artículo](https://arxiv.org/abs/2410.05779). Este proyecto es independiente y no está respaldado por sus autores.

Las fotos usan el ejemplo de F1 de este repositorio, con dos modelos en local: bge-m3 para los embeddings y Qwen3-4B para la respuesta. Las entidades de los tres documentos estaban preparadas.

[Licencia MIT](LICENSE), la misma que LightRAG.
