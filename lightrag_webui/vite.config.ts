import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
// Ruta relativa: el alias `@` solo existe al empaquetar, no al leer este archivo.
import { normalizePrefix } from './src/lib/config.ts'

const here = (file: string) => path.resolve(import.meta.dirname, file)

/** En desarrollo escribe en la página la misma configuración que pone el servidor en producción. */
function runtimeConfig(apiPrefix: string): Plugin {
  const config = JSON.stringify({ apiPrefix }).replaceAll('</', '<\\/')
  return {
    name: 'runtime-config',
    apply: 'serve',
    transformIndexHtml: (html) =>
      html.replace(
        '<!-- __LIGHTRAG_RUNTIME_CONFIG__ -->',
        `<script>window.__LIGHTRAG_CONFIG__ = ${config}</script>`
      )
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname)
  const apiPrefix = normalizePrefix(env.VITE_DEV_API_PREFIX)

  return {
    plugins: [react(), runtimeConfig(apiPrefix)],
    resolve: { alias: { '@': here('src') } },
    // Direcciones relativas: la misma compilación sirve en la raíz del dominio o en una carpeta.
    base: './',
    build: {
      outDir: here('../lightrag/api/webui'),
      emptyOutDir: true,
      rollupOptions: { input: { index: here('index.html'), workspace: here('workspace.html') } }
    },
    server: {
      proxy: {
        // Lo que no es de Vite es de la API.
        [`^${apiPrefix}/(?!$|[?@]|src/|node_modules/|index\\.html|favicon)`]: {
          target: env.VITE_BACKEND_URL || 'http://localhost:9621',
          changeOrigin: true
        }
      }
    }
  }
})
