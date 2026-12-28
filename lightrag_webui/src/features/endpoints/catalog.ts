/**
 * Lo que la especificación OpenAPI de LightRAG no trae: textos en español, valores para probar y respuestas reales.
 * Las rutas nuevas se describen en el servidor; aquí solo llevan grupo, valores de prueba y ejemplo de respuesta.
 * El orden de cada bloque es el de la página.
 */
export type Entry = {
  /** Resumen de una línea. Sin él se usa el de la especificación. */
  s?: string
  /** Qué hace, en una o dos frases. Admite **negrita**. */
  d?: string
  /** Descripción de los campos que en esta ruta significan otra cosa que en las demás. */
  f?: Record<string, string>
  /** Valores con los que se rellena la prueba. */
  t?: Record<string, string>
  /** Cuerpo con el que empieza la prueba. */
  b?: unknown
  /** Ejemplo más completo que el de la prueba. */
  x?: unknown
  /** Respuesta 200 de ejemplo. */
  ok?: unknown
  /** Cuándo responde 409 y con qué mensaje. */
  c?: [string, string]
  /** Campos del cuerpo cuando la especificación no los declara: nombre, tipo, por defecto y descripción. */
  fields?: [string, string, string, string][]
}
export type Group = { title: string; column: 0 | 1; ops: Record<string, Entry> }

const QUERY = { query: '¿Qué pilotos de Mercedes ganaron en Silverstone?', mode: 'mix' }
const FULL_QUERY = {
  ...QUERY,
  top_k: 40,
  include_references: true,
  user_prompt: 'Contesta en una frase.',
  conversation_history: [{ role: 'user', content: '¿Qué circuitos hay en el grafo?' }]
}
const HAMILTON = {
  id: 'Lewis Hamilton',
  labels: ['Lewis Hamilton'],
  properties: { entity_type: 'driver', description: 'Piloto británico de Fórmula 1.' }
}
const GRAPH = {
  nodes: [
    HAMILTON,
    { id: 'Mercedes', labels: ['Mercedes'], properties: { entity_type: 'constructor' } }
  ],
  edges: [
    {
      id: 'Lewis Hamilton-Mercedes',
      type: 'DIRECTED',
      source: 'Lewis Hamilton',
      target: 'Mercedes',
      properties: { keywords: 'pilotó para', weight: 1.0 }
    }
  ],
  is_truncated: false
}
const BUSY: [string, string] = [
  'Hay una ingesta en marcha',
  'Pipeline is busy with another operation. Wait for the running job to finish before editing the knowledge graph.'
]
const named = (name: string): [string, string] => [
  'Ya hay un documento con ese nombre',
  `Document storage already contains '${name}' (Status: processed). Delete the existing record before re-uploading.`
]
const DOC = {
  id: 'doc-38fe14a9e48a18edd666e652536934f0',
  file_path: 'circuitos_historia.md',
  status: 'processed',
  content_summary: 'Monza se inauguró en 1922…',
  content_length: 388,
  chunks_count: 1,
  track_id: 'insert_20261225_161707_1479c978',
  error_msg: null,
  created_at: '2026-12-25T16:17:07Z',
  updated_at: '2026-12-25T16:17:08Z'
}
const sent = (message: string) => ({
  status: 'success',
  message,
  track_id: 'insert_20261225_161707_1479c978'
})
const ENTITY = {
  entity_name: 'Lewis Hamilton',
  source_id: 'f1db',
  graph_data: {
    entity_id: 'Lewis Hamilton',
    entity_type: 'driver',
    description: 'Piloto británico de Fórmula 1.',
    source_id: 'f1db'
  }
}
const RELATION = {
  src_entity: 'Lewis Hamilton',
  tgt_entity: 'Mercedes',
  source_id: 'f1db',
  graph_data: {
    keywords: 'pilotó para',
    description: 'Pilotó para Mercedes.',
    weight: 1.0,
    source_id: 'f1db'
  }
}
const JOB = {
  id: 'c98bfced4c97486e',
  workspace: 'f1db',
  kind: 'import',
  title: 'Importar grafo en f1db',
  status: 'done',
  total: 98,
  done: 98,
  message: '98 creadas',
  detail: { entities: 29, relationships: 69, created: 98, updated: 0, skipped: 0 },
  created_at: '2026-12-25T16:17:08Z',
  updated_at: '2026-12-25T16:17:09Z'
}
const WORKSPACE = {
  id: 'f1db',
  description: '',
  default: true,
  ready: true,
  error: null,
  rebuilding: false,
  needs_reembed: false,
  entities: 29,
  relations: 69,
  documents: 3,
  embedding: { model: 'text-embedding-3-large', dim: '3072' },
  inherits: true
}
/** Vaciar, eliminar y re-embeber no pueden coincidir con otro trabajo del workspace. */
const WORKING: [string, string] = [
  'El workspace está trabajando',
  'Hay un trabajo en marcha en «f1db»: espera a que termine o cancélalo en Estado.'
]
const KEY = {
  id: '6480b977478d44d3',
  name: 'n8n · ingesta F1DB',
  prefix: 'grk_live_amZi',
  workspace: 'f1db',
  scope: 'rw',
  created_at: '2026-12-25T17:14:33Z',
  last_used_at: null
}
const DATABASE = {
  connected: true,
  server_version: '16.4',
  latency_ms: 2,
  host: 'postgres.railway.internal',
  pgvector_available: true,
  pgvector_version: '0.8.0'
}
const IMPORT = {
  entities: [
    {
      entity_name: 'Lewis Hamilton',
      entity_type: 'driver',
      description: 'Piloto de F1.',
      source_id: 'f1db'
    },
    {
      entity_name: 'Mercedes',
      entity_type: 'constructor',
      description: 'Equipo de F1.',
      source_id: 'f1db'
    }
  ],
  relationships: [
    {
      src_id: 'Lewis Hamilton',
      tgt_id: 'Mercedes',
      description: 'Pilotó para Mercedes.',
      keywords: 'pilotó para',
      weight: 1.0,
      source_id: 'f1db'
    }
  ]
}
const EXPORT = {
  entities: IMPORT.entities.map(({ source_id, ...e }) => ({ ...e, file_path: source_id })),
  relationships: IMPORT.relationships.map(({ source_id, ...r }) => ({ ...r, file_path: source_id }))
}

export const COMPAT: Group[] = [
  {
    title: 'Consulta',
    column: 0,
    ops: {
      'POST /query': {
        s: 'Respuesta completa',
        b: QUERY,
        x: FULL_QUERY,
        d: 'Consulta RAG completa, con la respuesta de una vez. El modo decide qué se recupera antes de generar: **mix** (recomendado) une grafo y vectores; **local** parte de entidades y **global** de relaciones; **hybrid** suma las dos; **naive** usa solo fragmentos y **bypass** va directo al LLM.',
        ok: {
          response: 'Lewis Hamilton y Nico Rosberg ganaron en Silverstone con Mercedes [1][2].',
          references: [
            { reference_id: '1', file_path: 'gran_premio_gran_bretana.md' },
            { reference_id: '2', file_path: 'circuitos_historia.md' }
          ],
          response_time: 1.84,
          llm_generated: true
        }
      },
      'POST /query/stream': {
        s: 'Respuesta en streaming',
        b: QUERY,
        x: FULL_QUERY,
        d: 'La misma consulta que POST /query, pero la respuesta llega por partes: una línea JSON por trozo (application/x-ndjson). La primera lleva las fuentes y las siguientes, texto.',
        ok: '{"references": [{"reference_id": "1", "file_path": "gran_premio_gran_bretana.md"}]}\n{"response": "Lewis Hamilton y Nico Rosberg "}\n{"response": "ganaron en Silverstone con Mercedes [1]."}'
      },
      'POST /query/data': {
        s: 'Solo el contexto recuperado, sin respuesta',
        b: QUERY,
        x: FULL_QUERY,
        d: 'Devuelve las entidades, las relaciones y los fragmentos que se le darían al LLM, sin llamarlo para responder. Es lo que usa la traza del grafo.',
        ok: {
          status: 'success',
          message: 'Query processed successfully',
          data: {
            entities: [
              {
                entity_name: 'Silverstone',
                entity_type: 'circuit',
                description: 'Circuito británico.',
                file_path: 'gran_premio_gran_bretana.md'
              }
            ],
            relationships: [
              {
                src_id: 'Lewis Hamilton',
                tgt_id: 'Silverstone',
                description: 'Lewis Hamilton ganó en Silverstone.',
                keywords: 'ganó en',
                weight: 1.0
              }
            ],
            chunks: [
              {
                reference_id: '1',
                content: 'Silverstone acogió la primera carrera…',
                file_path: 'gran_premio_gran_bretana.md',
                chunk_id: 'doc-d916…-chunk-000'
              }
            ],
            references: [{ reference_id: '1', file_path: 'gran_premio_gran_bretana.md' }]
          },
          metadata: {
            query_mode: 'mix',
            keywords: { high_level: ['victorias'], low_level: ['Mercedes', 'Silverstone'] }
          }
        }
      }
    }
  },
  {
    title: 'Documentos · envío',
    column: 0,
    ops: {
      'POST /documents/upload': {
        c: named('informe.pdf'),
        s: 'Subir un archivo',
        d: 'Guarda el archivo y lo pone en cola. El LLM extrae sus entidades y relaciones en segundo plano; el avance está en GET /documents/pipeline_status.',
        ok: sent(
          "File 'informe.pdf' uploaded successfully. Processing will continue in background."
        )
      },
      'POST /documents/text': {
        c: named('notas_de_carrera.txt'),
        s: 'Insertar un texto',
        d: 'Pone en cola un texto como si fuera un documento.',
        b: {
          text: 'Lewis Hamilton ganó en Silverstone con Mercedes.',
          file_source: 'notas_de_carrera.txt'
        },
        ok: sent('Text successfully received. Processing will continue in background.')
      },
      'POST /documents/texts': {
        c: named('uno.txt'),
        s: 'Insertar varios textos',
        d: 'Lo mismo que POST /documents/text con varios textos en una sola llamada.',
        b: { texts: ['Primer texto.', 'Segundo texto.'], file_sources: ['uno.txt', 'dos.txt'] },
        ok: sent('Texts successfully received. Processing will continue in background.')
      },
      'POST /documents/scan': {
        s: 'Escanear la carpeta de entrada',
        d: 'Busca archivos nuevos en la carpeta INPUT_DIR del servicio y los pone en cola. No empieza si hay una ingesta en marcha.',
        ok: {
          status: 'scanning_started',
          message: 'Scanning process has been initiated in the background',
          track_id: 'scan_20261225_171448_ed948639'
        }
      },
      'GET /documents/scan/status/{track_id}': {
        s: 'Estado de un escaneo',
        d: 'Cuántos archivos ha encontrado un escaneo y qué ha hecho con ellos.',
        f: { track_id: 'ID que devolvió POST /documents/scan.' },
        ok: {
          track_id: 'scan_20261225_171448_ed948639',
          status: 'completed',
          counts: { discovered: 1 },
          message:
            'Scanning process completed: 1 discovered, 1 enqueued, 0 resuming, 0 already processed.'
        }
      },
      'GET /documents/track_status/{track_id}': {
        s: 'Estado de un envío',
        d: 'Los documentos que entraron con un mismo envío y en qué estado está cada uno.',
        ok: {
          track_id: DOC.track_id,
          documents: [DOC],
          total_count: 1,
          status_summary: { processed: 1 }
        }
      },
      'GET /documents/supported_file_types': {
        s: 'Formatos admitidos',
        d: 'Extensiones que acepta el servicio y con qué lector se puede leer cada una.',
        ok: {
          supported_extensions: ['.csv', '.docx', '.md', '.pdf', '…'],
          engines: { legacy: ['.csv', '.docx', '…'], native: ['.docx', '.md', '.textpack'] }
        }
      }
    }
  },
  {
    title: 'Documentos · estado y mantenimiento',
    column: 0,
    ops: {
      'POST /documents/paginated': {
        s: 'Listado paginado con filtros',
        d: 'Página de documentos con sus contadores por estado. Para buscar por nombre o por texto, usa GET /documents/list.',
        b: { page: 1, page_size: 20, sort_field: 'updated_at', sort_direction: 'desc' },
        ok: {
          documents: [DOC],
          pagination: {
            page: 1,
            page_size: 20,
            total_count: 1,
            total_pages: 1,
            has_next: false,
            has_prev: false
          },
          status_counts: { processed: 1, all: 1 }
        }
      },
      'GET /documents/status_counts': {
        s: 'Contadores por estado',
        d: 'Cuántos documentos hay en cada estado.',
        ok: { status_counts: { processed: 3, all: 3 } }
      },
      'GET /documents/pipeline_status': {
        s: 'Estado del pipeline',
        d: 'Si hay una ingesta en marcha, cuántos documentos lleva y sus últimos mensajes. cur_batch cuenta los documentos empezados, no los terminados.',
        ok: {
          busy: true,
          job_name: 'Default Job',
          job_start: '2026-12-25T16:17:07Z',
          docs: 3,
          batchs: 3,
          cur_batch: 1,
          latest_message: 'Chunk 1 of 4 extracted 6 Ent + 5 Rel',
          history_messages: ['…']
        }
      },
      'POST /documents/cancel_pipeline': {
        s: 'Cancelar el pipeline',
        d: 'Pide que la ingesta pare. Los documentos sin terminar quedan como fallidos y se pueden reprocesar.',
        ok: {
          status: 'cancellation_requested',
          message: 'Pipeline cancellation has been requested. Documents will be marked as FAILED.'
        }
      },
      'POST /documents/reprocess_failed': {
        s: 'Reprocesar los fallidos',
        d: 'Vuelve a intentar todos los documentos fallidos o que se quedaron a medias. No admite elegir uno.',
        ok: {
          status: 'reprocessing_started',
          message: 'Reprocessing of failed documents has been initiated in background.',
          track_id: ''
        }
      },
      'POST /documents/recovery/force_reset': {
        s: 'Forzar el reinicio del pipeline',
        d: 'Desbloquea la ingesta cuando un borrado o un vaciado se cortó a medias. Úsalo solo si el estado lo pide (recovery_required) y después de revisar los datos.',
        b: { confirm: true },
        ok: { status: 'no_recovery_required', message: 'No recovery_required fence is set.' }
      },
      'DELETE /documents/delete_document': {
        s: 'Borrar documentos por ID',
        d: 'Borra los documentos y las entidades y relaciones que solo existían por ellos. Las que comparten con otros se conservan. Va en segundo plano.',
        b: { doc_ids: [DOC.id], delete_file: false, delete_llm_cache: false },
        ok: {
          status: 'deletion_started',
          message:
            'Document deletion for 1 documents has been initiated. Processing will continue in background.',
          doc_id: DOC.id
        }
      },
      'DELETE /documents': {
        s: 'Borrar todos los documentos',
        d: 'Vacía los documentos, el grafo y los vectores del workspace. No se puede deshacer.',
        ok: { status: 'success', message: 'All documents cleared successfully. Deleted 3 files.' }
      },
      'DELETE /documents/query_cache': {
        s: 'Vaciar la caché de consultas',
        d: 'Borra las respuestas y las palabras clave guardadas, para que las preguntas repetidas se vuelvan a calcular. No toca los documentos.',
        ok: {
          status: 'success',
          deleted: 12,
          cache_types: ['keywords', 'query'],
          message: 'Deleted 12 query cache rows (keywords, query).'
        }
      },
      'GET /documents/source_conflicts': {
        s: 'Conflictos de fuente',
        d: 'Nombres de archivo que tienen más de un documento principal.',
        f: { limit: 'Conflictos por página.' },
        ok: { conflicts: [], next_cursor: null }
      },
      'POST /documents/source_conflicts/repair': {
        c: [
          'Los documentos en conflicto han cambiado',
          'The candidate set changed since the dry-run; re-run the dry-run and commit with the new count/fingerprint.'
        ],
        s: 'Reparar conflictos de fuente',
        d: 'Deja un solo documento principal para un nombre de archivo. Primero simula; para aplicarlo hay que repetir la llamada con lo que devolvió la simulación.',
        b: { canonical_source_key: 'informe.pdf', primary_doc_id: DOC.id, dry_run: true }
      }
    }
  },
  {
    title: 'Interfaz',
    column: 0,
    ops: {
      'GET /ui/customization': {
        s: 'Personalización de la interfaz',
        d: 'Título y logotipo de la interfaz original de LightRAG.',
        ok: { customized: false, brand: { title: 'LightRAG', description: 'Simple and Fast RAG' } }
      },
      'GET /ui/customization/assets/{asset_hash}/{asset_id}': {
        s: 'Imágenes de la personalización',
        d: 'Devuelve una imagen de la personalización.'
      }
    }
  },
  {
    title: 'Grafo',
    column: 1,
    ops: {
      'GET /graphs': {
        s: 'Subgrafo por entidad de partida',
        t: { label: 'Mercedes', max_depth: '2', max_nodes: '200' },
        ok: GRAPH,
        d: 'Devuelve la entidad de partida y sus vecinas hasta la profundidad pedida. Si hay más nodos que el máximo, se quedan primero las más cercanas y, después, las que tienen más relaciones. Las relaciones no tienen dirección: type vale siempre DIRECTED por compatibilidad.'
      },
      'GET /graph/label/list': {
        s: 'Todas las entidades',
        d: 'Los nombres de todas las entidades, por orden alfabético.',
        ok: ['Alain Prost', 'Aston Martin', '…']
      },
      'GET /graph/label/popular': {
        s: 'Entidades con más relaciones',
        d: 'Los nombres de las entidades con más relaciones, de más a menos.',
        f: { limit: 'Cuántas se devuelven.' },
        t: { limit: '10' },
        ok: ['McLaren', 'Scuderia Ferrari', '…']
      },
      'GET /graph/label/search': {
        s: 'Buscar entidades por nombre',
        d: 'Entidades cuyo nombre se parece al texto. Para buscar también en relaciones y documentos, usa GET /search.',
        f: { q: 'Texto que se busca en los nombres.', limit: 'Resultados como máximo.' },
        t: { q: 'merc' },
        ok: ['Mercedes']
      },
      'GET /graph/entity/exists': {
        s: 'Comprobar si existe una entidad',
        d: 'Compara el nombre exacto.',
        t: { name: 'Mercedes' },
        ok: { exists: true }
      },
      'POST /graph/entity/create': {
        c: BUSY,
        s: 'Crear entidad',
        d: 'Crea la entidad y calcula su vector. Si ya existe, responde 400.',
        f: { entity_name: 'Nombre único de la entidad nueva.' },
        b: {
          entity_name: 'Lewis Hamilton',
          entity_data: { entity_type: 'driver', description: 'Piloto de F1.', source_id: 'f1db' }
        },
        ok: {
          status: 'success',
          message: "Entity 'Lewis Hamilton' created successfully",
          data: ENTITY
        }
      },
      'POST /graph/entity/edit': {
        c: BUSY,
        s: 'Editar entidad',
        d: 'Cambia los campos que se envían y recalcula el vector. También sirve para renombrarla.',
        b: {
          entity_name: 'Lewis Hamilton',
          updated_data: { description: 'Piloto británico de Fórmula 1.' },
          allow_rename: false,
          allow_merge: false
        },
        ok: {
          status: 'success',
          message: 'Entity updated successfully',
          data: ENTITY,
          operation_summary: {
            merged: false,
            merge_status: 'not_attempted',
            operation_status: 'success',
            final_entity: 'Lewis Hamilton',
            renamed: false
          }
        }
      },
      'DELETE /graph/entity/delete': {
        c: BUSY,
        s: 'Eliminar entidad',
        d: 'Borra la entidad y todas sus relaciones.',
        b: { entity_name: 'Lewis Hamilton' },
        ok: {
          status: 'success',
          doc_id: '',
          message: "Entity Delete: remove 'Lewis Hamilton' and its 7 relations",
          status_code: 200,
          file_path: null
        }
      },
      'POST /graph/relation/create': {
        c: BUSY,
        s: 'Crear relación',
        d: 'Une dos entidades que ya existen. El orden da igual: entre dos entidades solo puede haber una relación.',
        b: {
          source_entity: 'Lewis Hamilton',
          target_entity: 'Mercedes',
          relation_data: {
            description: 'Pilotó para Mercedes.',
            keywords: 'pilotó para',
            weight: 1.0,
            source_id: 'f1db'
          }
        },
        ok: {
          status: 'success',
          message: "Relation created successfully between 'Lewis Hamilton' and 'Mercedes'",
          data: RELATION
        }
      },
      'POST /graph/relation/edit': {
        c: BUSY,
        s: 'Editar relación',
        d: 'Cambia los campos que se envían de la relación entre dos entidades.',
        f: {
          source_id: 'Una de las dos entidades.',
          target_id: 'La otra entidad. El orden da igual.',
          updated_data: 'Campos que cambian: description, keywords, weight.'
        },
        b: {
          source_id: 'Lewis Hamilton',
          target_id: 'Mercedes',
          updated_data: { keywords: 'pilotó para', weight: 2.0 }
        },
        ok: { status: 'success', message: 'Relation updated successfully', data: RELATION }
      },
      'DELETE /graph/relation/delete': {
        c: BUSY,
        s: 'Eliminar relación',
        d: 'Borra la relación. Las dos entidades se quedan.',
        b: { source_entity: 'Lewis Hamilton', target_entity: 'Mercedes' },
        ok: {
          status: 'success',
          doc_id: '',
          message: 'Relation Delete: `Lewis Hamilton`~`Mercedes` deleted successfully',
          status_code: 200,
          file_path: null
        }
      },
      'POST /graph/entities/merge': {
        c: BUSY,
        s: 'Fusionar entidades',
        d: 'Pasa las relaciones y las descripciones de varias entidades a una y borra las demás. Las descripciones se juntan tal cual, sin llamar al LLM, y de las relaciones repetidas queda el peso mayor.',
        b: { entities_to_change: ['L. Hamilton'], entity_to_change_into: 'Lewis Hamilton' },
        ok: {
          status: 'success',
          message: "Successfully merged 1 entities into 'Lewis Hamilton'",
          data: ENTITY
        }
      }
    }
  },
  {
    title: 'Servidor y acceso',
    column: 1,
    ops: {
      'GET /health': {
        s: 'Estado del servicio',
        d: 'Responde sin credenciales, para las comprobaciones de Railway. Con una sesión añade la configuración activa.',
        ok: { status: 'healthy', auth_mode: 'enabled', core_version: '1.5.9', pipeline_busy: false }
      },
      'GET /auth-status': {
        s: 'Indica si hay autenticación',
        d: 'Dice si la interfaz pide usuario y contraseña. Sin cuentas, devuelve un token de invitado.',
        ok: {
          auth_configured: true,
          api_key_configured: false,
          auth_mode: 'enabled',
          core_version: '1.5.9'
        }
      },
      'POST /login': {
        s: 'Obtener un token de cuenta',
        d: 'Cambia un usuario y una contraseña de AUTH_ACCOUNTS por un token de sesión, que se envía como Authorization: Bearer.',
        ok: { access_token: 'eyJhbGciOiJIUzI1NiIs…', token_type: 'bearer', auth_mode: 'enabled' }
      },
      'GET /auth/verify': {
        s: 'Comprobar que las credenciales valen',
        d: 'Responde 200 si la clave o el token son válidos.',
        ok: { status: 'ok' }
      }
    }
  },
  {
    title: 'Emulación de Ollama',
    column: 1,
    ops: {
      'GET /api/version': {
        s: 'Versión',
        d: 'Versión de Ollama que se imita, para los clientes que la comprueban.',
        ok: { version: '0.9.3' }
      },
      'GET /api/tags': {
        s: 'Modelos disponibles',
        d: 'Un solo modelo, que es este servicio.',
        ok: {
          models: [
            {
              name: 'lightrag:latest',
              model: 'lightrag:latest',
              details: { family: 'lightrag', format: 'gguf' }
            }
          ]
        }
      },
      'GET /api/ps': {
        s: 'Modelos en ejecución',
        d: 'El mismo modelo, siempre cargado.',
        ok: { models: [{ name: 'lightrag:latest', model: 'lightrag:latest' }] }
      },
      'POST /api/generate': {
        s: 'Generar texto',
        d: 'Pasa el texto directamente al LLM, sin consultar el grafo.',
        b: { model: 'lightrag:latest', prompt: 'Saluda en una frase.', stream: false },
        fields: [
          ['model', 'string', '—', 'Vale cualquier nombre: solo hay un modelo.'],
          ['prompt', 'string', '—', 'Texto para el LLM. Obligatorio.'],
          ['system', 'string', 'null', 'Instrucciones del sistema.'],
          ['stream', 'boolean', 'true', 'Respuesta por partes.']
        ],
        ok: { model: 'lightrag:latest', response: 'Hola, ¿en qué te ayudo?', done: true }
      },
      'POST /api/chat': {
        s: 'Chat',
        d: 'Responde con el grafo a la última pregunta. El modo se elige al principio del mensaje: **/local**, **/global**, **/hybrid**, **/naive**, **/mix** o **/bypass**; sin prefijo usa mix.',
        b: {
          model: 'lightrag:latest',
          messages: [{ role: 'user', content: '/mix ¿Quién ganó en Silverstone?' }],
          stream: false
        },
        fields: [
          ['model', 'string', '—', 'Vale cualquier nombre: solo hay un modelo.'],
          [
            'messages',
            'object[]',
            '—',
            'Mensajes con role y content. El último es la pregunta. Obligatorio.'
          ],
          ['system', 'string', 'null', 'Instrucciones añadidas para el LLM.'],
          ['stream', 'boolean', 'true', 'Respuesta por partes.']
        ],
        ok: {
          model: 'lightrag:latest',
          message: {
            role: 'assistant',
            content: 'Lewis Hamilton ganó en Silverstone con Mercedes [1].',
            images: null
          },
          done: true
        }
      }
    }
  }
]

export const OWN: Group[] = [
  {
    title: 'Workspaces',
    column: 0,
    ops: {
      'GET /workspaces': { ok: { workspaces: [WORKSPACE], default: 'f1db' } },
      'POST /workspaces': {
        c: ['Ya existe', 'El workspace «pruebas» ya existe.'],
        b: { id: 'pruebas', description: 'Workspace de pruebas' },
        ok: { id: 'pruebas', ready: true }
      },
      'GET /workspaces/{ws}': { ok: WORKSPACE },
      'PUT /workspaces/{ws}': {
        b: { description: 'Datos de F1DB' },
        ok: { id: 'f1db', description: 'Datos de F1DB' }
      },
      'DELETE /workspaces/{ws}': {
        c: WORKING,
        ok: { workspace: 'pruebas', deleted_rows: { lightrag_graph_nodes: 41 } }
      },
      'GET /workspaces/{ws}/export': { ok: { workspace: 'f1db', ...EXPORT } },
      'POST /workspaces/{ws}/clear': {
        c: WORKING,
        ok: { workspace: 'pruebas', deleted_rows: { lightrag_graph_nodes: 41 } }
      },
      'POST /workspaces/{ws}/reembed': {
        c: WORKING,
        ok: {
          ...JOB,
          kind: 'reembed',
          title: 'Re-embeber f1db',
          status: 'running',
          done: 0,
          message: '',
          detail: {}
        }
      }
    }
  },
  {
    title: 'Ajustes y conexiones',
    column: 0,
    ops: {
      'GET /workspaces/{ws}/settings': {
        ok: {
          workspace: 'f1db',
          values: {
            LLM_MODEL: {
              source: 'global',
              value: 'gpt-4o-mini',
              updated_at: '2026-12-25T16:17:07Z'
            },
            LLM_BINDING_API_KEY: { source: 'global', set: true, hint: '••••a1b2' }
          }
        }
      },
      'PUT /workspaces/{ws}/settings': {
        c: [
          'Se cambian los embeddings mientras se re-embebe',
          'Se está re-embebiendo «f1db»: cambia los embeddings cuando termine.'
        ],
        b: { values: { TOP_K: 40, CHUNK_SIZE: 1200 } },
        ok: {
          workspace: 'f1db',
          values: { TOP_K: { source: 'workspace', value: '40' } },
          reembed_required: false
        }
      },
      'GET /settings/schema': {
        ok: {
          settings: [
            {
              key: 'EMBEDDING_MODEL',
              group: 'embedding',
              kind: 'str',
              secret: false,
              options: [],
              vector_space: true,
              ui_only: false
            }
          ]
        }
      },
      'GET /connections': {
        ok: {
          workspace: 'f1db',
          connections: [
            {
              id: 'llm',
              title: 'LLM principal · extracción y respuesta',
              state: 'ok',
              summary: 'OpenAI · gpt-4o-mini',
              last_test: { ok: true, ms: 812 }
            }
          ]
        }
      },
      'POST /connections/test': {
        b: { id: 'llm', values: {} },
        ok: {
          ok: true,
          detail: 'OpenAI · gpt-4o-mini respondió',
          sample: 'ok',
          ms: 812,
          at: '2026-12-25T17:14:33+00:00'
        }
      },
      'GET /setup/status': {
        ok: {
          database: DATABASE,
          needs_setup: false,
          default_workspace: 'f1db',
          workspace_count: 3
        }
      },
      'GET /storage/status': {
        ok: {
          database: DATABASE,
          workspace: 'f1db',
          tables: [{ table: 'lightrag_graph_nodes', rows: 29, per_workspace: true }]
        }
      },
      'POST /extraction/test': {
        b: { text: 'Lewis Hamilton ganó en Silverstone con Mercedes.' },
        ok: {
          entities: [
            {
              entity_name: 'Lewis Hamilton',
              entity_type: 'driver',
              description: 'Piloto que ganó en Silverstone.'
            }
          ],
          relationships: [
            {
              src_id: 'Lewis Hamilton',
              tgt_id: 'Mercedes',
              keywords: 'pilotó para',
              description: 'Lewis Hamilton pilotó para Mercedes.',
              weight: 1.0
            }
          ],
          ms: 940
        }
      }
    }
  },
  {
    title: 'Importación y trabajos',
    column: 1,
    ops: {
      'POST /graph/import': {
        b: { ...IMPORT, dry_run: true },
        ok: { valid: true, problems: [], entities: 2, relationships: 1 }
      },
      'GET /graph/import/{jid}': { ok: JOB },
      'GET /jobs': { ok: { jobs: [JOB] } },
      'GET /jobs/{jid}': { ok: JOB },
      'POST /jobs/{jid}/cancel': {
        c: ['El trabajo ya ha terminado', 'El trabajo no está en marcha en este proceso.'],
        ok: { id: JOB.id, status: 'cancelling' }
      }
    }
  },
  {
    title: 'Claves de API',
    column: 1,
    ops: {
      'GET /api-keys': { ok: { keys: [KEY] } },
      'POST /api-keys': {
        b: { name: 'n8n · ingesta F1DB', workspace: 'f1db', scope: 'rw' },
        ok: { key: KEY, secret: 'grk_live_…' }
      },
      'DELETE /api-keys/{kid}': { ok: { id: KEY.id, revoked: true } }
    }
  },
  {
    title: 'Búsqueda, grafo y documentos',
    column: 1,
    ops: {
      'GET /search': {
        t: { q: 'hamilton', mode: 'exact' },
        ok: {
          query: 'hamilton',
          workspace: 'f1db',
          mode: 'exact',
          counts: { entities: 1, relations: 7, chunks: 1, documents: 1, all: 10 },
          entities: [
            {
              id: 'Lewis Hamilton',
              type: 'driver',
              description: 'Piloto británico de Fórmula 1.',
              degree: 7,
              match: 'exact'
            }
          ],
          relations: ['…'],
          documents: ['…'],
          chunks: ['…']
        }
      },
      'GET /graph/communities': {
        ok: {
          communities: [
            {
              id: 1,
              name: 'Michael Schumacher',
              size: 9,
              relations: 14,
              external: 25,
              nodes: ['Michael Schumacher', '…']
            }
          ],
          modularity: 0.325,
          resolution: 1.0,
          isolated: 0,
          ungrouped: 0
        }
      },
      'POST /graph/subgraph': {
        b: { entities: ['Lewis Hamilton', 'Mercedes'] },
        ok: { ...GRAPH, missing: [] }
      },
      'GET /graph/stats': {
        ok: {
          entities: 29,
          relations: 69,
          types: [{ type: 'driver', n: 19 }],
          max_nodes: 1000,
          version: '29-1766682455123456-69-1766682455123456'
        }
      },
      'GET /documents/list': {
        t: { q: 'monza' },
        ok: {
          documents: [{ ...DOC, type: 'md' }],
          status_counts: { all: 1, processed: 1, processing: 0, pending: 0, failed: 0 },
          types: [{ type: 'md', n: 1 }],
          chunks: 1,
          pagination: { page: 1, page_size: 20, total_count: 1, total_pages: 1 }
        }
      },
      'GET /documents/{doc_id}/text': { ok: { id: DOC.id, content: 'Monza se inauguró en 1922…' } }
    }
  }
]

/** Campos de las rutas de LightRAG, que los describe en inglés. */
export const FIELDS: Record<string, string> = {
  query:
    'Pregunta. Obligatoria, con al menos 3 caracteres si el modo consulta el grafo o los fragmentos.',
  mode: 'Estrategia de recuperación.',
  only_need_context: 'Devuelve solo el contexto recuperado, sin generar respuesta.',
  only_need_prompt: 'Devuelve solo el prompt generado, sin respuesta.',
  response_type: 'Formato de la respuesta, por ejemplo «Multiple Paragraphs» o «Bullet Points».',
  top_k: 'Entidades (local) o relaciones (global) que se recuperan.',
  chunk_top_k: 'Fragmentos que se recuperan y se conservan tras reordenarlos.',
  max_entity_tokens: 'Presupuesto de tokens para entidades.',
  max_relation_tokens: 'Presupuesto de tokens para relaciones.',
  max_total_tokens: 'Presupuesto total del contexto: entidades, relaciones, fragmentos y prompt.',
  hl_keywords: 'Palabras clave de alto nivel. Con las dos listas vacías las genera el LLM.',
  ll_keywords: 'Palabras clave de bajo nivel.',
  conversation_history:
    'Mensajes anteriores, con role y content. Los ve el LLM; no cambian lo que se recupera.',
  user_prompt: 'Instrucciones añadidas para el LLM. No cambian lo que se recupera.',
  disable_user_prompt_prefix: 'No antepone a user_prompt el texto fijado en el servidor.',
  enable_rerank:
    'Reordena los fragmentos con el reranker. Sin reranker configurado no tiene efecto.',
  include_references: 'Añade la lista de fuentes a la respuesta.',
  include_chunk_content: 'Añade a cada fuente el texto de sus fragmentos.',
  include_retrieval_diagnostics:
    'En /query/data, añade qué fragmentos quedan tras cada paso de la recuperación.',
  include_progress:
    'En /query/stream, cuenta el avance antes de la respuesta y el tiempo total al final.',
  stream: 'Respuesta por partes. No hace falta tocarlo: cada ruta trae su valor.',
  track_id: 'ID que devolvió el envío.',
  cursor: 'next_cursor de la página anterior.',
  canonical_source_key: 'Nombre de archivo en conflicto.',
  primary_doc_id: 'Documento que se queda como principal.',
  expected_candidate_count: 'Valor que devolvió la simulación. Obligatorio con dry_run en false.',
  expected_candidate_fingerprint:
    'Valor que devolvió la simulación. Obligatorio con dry_run en false.',
  dry_run: 'Solo informa, sin cambiar nada.',
  file: 'Archivo que se sube.',
  text: 'Texto que se inserta.',
  file_source: 'Nombre con el que aparece en la lista y en las fuentes de las respuestas.',
  chunking: 'Estrategia de fragmentación y sus parámetros. Sin ella se usa la del workspace.',
  texts: 'Textos que se insertan.',
  file_sources: 'Nombre de cada texto, en el mismo orden.',
  delete_parsed_files: 'Borra también lo que el lector guardó de cada archivo.',
  clear_llm_cache: 'Borra también la caché de llamadas al LLM.',
  cache_type:
    'Qué se borra: respuestas (query) o palabras clave (keywords). Sin indicarlo, las dos.',
  doc_ids: 'ID de los documentos que se borran.',
  delete_file: 'Borra también el archivo subido.',
  delete_llm_cache: 'Borra también la caché de su extracción.',
  status_filter: 'Un solo estado. Se ignora si se envía status_filters.',
  status_filters: 'Uno o varios estados.',
  page: 'Página, empezando por 1.',
  page_size: 'Documentos por página.',
  sort_field: 'Campo por el que se ordena.',
  sort_direction: 'Sentido del orden.',
  confirm: 'Tiene que ser true.',
  label:
    'Entidad de partida. «*» devuelve el grafo entero, empezando por las entidades con más relaciones.',
  max_depth: 'Saltos desde la entidad de partida. Con «*» no cuenta.',
  max_nodes: 'Nodos que se devuelven como máximo. El servicio no pasa de MAX_GRAPH_NODES.',
  name: 'Nombre exacto de la entidad.',
  entity_name: 'Nombre de la entidad.',
  entity_data: 'entity_type, description y, si se quiere, source_id y file_path.',
  updated_data: 'Campos que cambian: entity_type, description o entity_name.',
  allow_rename: 'Permite cambiar entity_name.',
  allow_merge: 'Si el nombre nuevo ya existe, fusiona las dos entidades.',
  source_entity: 'Una de las dos entidades. Tiene que existir.',
  target_entity: 'La otra entidad. El orden da igual.',
  relation_data: 'description, keywords, weight y, si se quiere, source_id.',
  entities_to_change: 'Entidades que desaparecen al fusionarse.',
  entity_to_change_into: 'Entidad que se queda con todo. Si no existe, se crea.',
  locale: 'Idioma, por ejemplo es.',
  asset_hash: 'Versión de la imagen.',
  asset_id: 'Nombre de la imagen.',
  username: 'Usuario de AUTH_ACCOUNTS.',
  password: 'Su contraseña.',
  grant_type: 'Opcional, por compatibilidad con OAuth2.',
  scope: 'Opcional, por compatibilidad con OAuth2.',
  client_id: 'Opcional, por compatibilidad con OAuth2.',
  client_secret: 'Opcional, por compatibilidad con OAuth2.'
}
