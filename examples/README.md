# Ejemplos

| Carpeta                | Qué es                                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| [`f1/`](f1/README.md)  | Un grafo de Fórmula 1 y tres documentos, para probar la aplicación. Son los datos de las fotos del README                     |
| [`prompts/`](prompts/) | Plantillas de LightRAG para cambiar el texto que se manda al modelo al extraer entidades y al responder                     |

Lo normal es no necesitar las plantillas: los tipos de entidad y las instrucciones de cada consulta se cambian desde la interfaz. Si aun así quieres reescribir el texto entero, la [documentación de LightRAG](../docs/lightrag/LightRAG-API-Server.md) explica dónde va cada una (`ENTITY_TYPE_PROMPT_FILE` y `PROMPT_DIR`).
