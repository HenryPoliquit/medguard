import { fileURLToPath, URL } from 'node:url'
import process from 'node:process'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { contentSecurityPolicy } from './src/config/csp.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd())
  return {
    plugins: [
      vue(),
      vueDevTools(),
      {
        name: 'content-security-policy',
        apply: 'build',
        // After the charset, which must come first, and before every link the policy governs.
        transformIndexHtml: (html) => html.replace('<meta charset="UTF-8">', `<meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(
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
      // Lets a test mount a real Vuetify field rather than a stub.
      server: { deps: { inline: ['vuetify'] } },
    },
  }
})
