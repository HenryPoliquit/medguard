import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { contentSecurityPolicy } from './src/config/csp.js'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  return {
    plugins: [
      vue(),
      vueDevTools(),
      // Built pages only: the dev server talks to localhost and runs Vite's own client.
      {
        name: 'content-security-policy',
        apply: 'build',
        // Right after the charset, which must come first, and before every link the policy governs.
        transformIndexHtml: (html) => html.replace('<meta charset="UTF-8">', `<meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(
      // The same fallback as src/util/api.js.
      env.VITE_API_BASE_URL || 'http://localhost:3000',
      env.VITE_FIREBASE_AUTH_DOMAIN || 'localhost',
    )}">`),
      },
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      // Vuetify's components import their CSS; processing it through Vite lets a test mount a
      // real field (MedicineSlot.test.js) rather than a stub.
      server: { deps: { inline: ['vuetify'] } },
    },
  }
})
