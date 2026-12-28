# Interfaz

Aplicación de una sola página en React 19 y TypeScript, compilada con Vite. El servidor la sirve en `/webui/`; no necesita un servidor propio.

## Trabajar en ella

Hace falta [Bun](https://bun.sh) 1.3 o posterior.

```bash
bun install
bun run dev      # http://localhost:5173, con recarga al guardar
```

`bun run dev` manda las peticiones de la API a `http://localhost:9621`. Si tu servidor está en otra dirección, ponla en `lightrag_webui/.env.local`:

```bash
VITE_BACKEND_URL=https://mi-servicio.up.railway.app
```

| Orden            | Qué hace                                                                            |
| ---------------- | ----------------------------------------------------------------------------------- |
| `bun run build`  | Compila y deja el resultado en `lightrag/api/webui/`, de donde lo sirve el servidor |
| `bun run check`  | Tipos, ESLint, formato y pruebas: lo mismo que comprueba GitHub en cada cambio      |
| `bun run format` | Da formato a todo con Prettier                                                      |
| `bun test`       | Solo las pruebas                                                                    |

## Dónde está cada cosa

```
src/
├── main.tsx, App.tsx, Layout.tsx   arranque, rutas y marco común
├── pages/                          una por pantalla: Graph, Documents, Query, Api, Status, Settings, Setup, Login
├── features/                       lo que solo usa una pantalla
│   ├── graph/                      lienzo, comunidades, reparto de los puntos y traza
│   ├── documents/                  subida, tabla, filtros y avance de la ingesta
│   ├── query/                      conversación y contexto recuperado
│   ├── endpoints/                  página de la API: probar, copiar código y claves
│   ├── settings/                   conexiones, workspaces, embeddings y fragmentación
│   └── auth/                       comprobación del acceso
├── components/                     lo que usan varias: cabecera, buscador, iconos
│   └── ui/                         botones, campos, diálogos, menús y avisos
├── lib/                            cliente de la API, sesión, estado común y utilidades
├── styles/                         un archivo por tema; `tokens.css` tiene los colores y las medidas
└── test/                           ayudas para las pruebas
```

## Cómo está escrita

- Los nombres del código están en inglés; los comentarios y los textos de la pantalla, en español.
- Un componente por responsabilidad. Lo que no pinta nada (cálculos, estado, peticiones) va en archivos `.ts` aparte, que se prueban sin navegador.
- Las peticiones pasan siempre por `lib/api.ts`: `api` son las rutas de este proyecto y `lightrag` las del motor.
- El estado común vive en `lib/store.ts` (Zustand) y los filtros de cada pantalla en la dirección, para poder compartirla.
- Los colores salen de `styles/tokens.css`, que define a la vez el tema claro y el oscuro. No se escriben colores en los componentes.
- El dibujo del grafo (`features/graph/scene.ts`) no sabe nada de React: recibe entidades y relaciones ya preparadas por `buildScene.ts`.
