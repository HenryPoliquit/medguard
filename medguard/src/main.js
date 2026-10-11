import './assets/medguard.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import vuetify from './plugins/vuetify'
import { useAuthStore } from './stores/store'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(vuetify)

// Hydrate the Firebase auth session before the router starts, so the guard sees it.
// Installing the router runs the first navigation, so it waits too: installed any
// earlier, a signed-in user who reloaded /dashboard was redirected as if signed out.
const authStore = useAuthStore()
authStore.init().finally(() => {
  app.use(router)
  app.mount('#app')
})
