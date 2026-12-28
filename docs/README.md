# Guía

| Documento                           | Para qué                                                                              |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| [Despliegue](despliegue.md)         | Docker Compose, Railway, instalación sin Docker, actualizar y copias de seguridad     |
| [Configuración](configuracion.md)   | Variables del servicio, modelos, embeddings, fragmentación, workspaces y cuentas      |
| [El grafo](grafo.md)                | Qué significa cada concepto, cómo se usa el lienzo y cómo se importa un grafo propio  |
| [API y n8n](api.md)                 | Claves, workspaces, ejemplos de llamada y rutas que añade este proyecto               |
| [Arquitectura](arquitectura.md)     | Cómo está hecho por dentro, qué cambia respecto a LightRAG y cómo actualizar el motor |

Para trabajar en el código, empieza por [CONTRIBUTING.md](../CONTRIBUTING.md). La interfaz tiene además su propia [nota](../lightrag_webui/README.md).

## Documentación del motor

[`lightrag/`](lightrag/) guarda la documentación original de LightRAG 1.5.9, en inglés. Explica con detalle lo que hace el motor por debajo:

- [Servidor y API de LightRAG](lightrag/LightRAG-API-Server.md)
- [Cómo se procesa cada archivo](lightrag/FileProcessingPipeline.md) y [cómo añadir un lector](lightrag/ThirdPartyParser.md)
- [Opciones de cada proveedor de modelos](lightrag/LLMProviderOptions.md) y [un modelo por tarea](lightrag/RoleSpecificLLMConfiguration.md)
- [Usarlo como biblioteca de Python](lightrag/ProgramingWithCore.md)
- [Cliente de terminal](lightrag/ClientCLI.md) y [servidor MCP](lightrag/MCPServer.md)

Ten en cuenta dos cosas al leerla:

- Describe el proyecto original. La instalación, las imágenes de Docker, el asistente de terminal y la interfaz que menciona no son los de este repositorio.
- Los comentarios del código del motor citan estos documentos como `docs/X.md`. Aquí están en `docs/lightrag/X.md`: se han dejado como vienen para que actualizar el motor sea fácil.
