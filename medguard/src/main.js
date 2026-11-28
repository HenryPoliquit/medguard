import './assets/medguard.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import vuetify from './plugins/vuetify'
import { useAuthStore } from './stores/store'
import { api } from './util/api'
import { setPhNames } from './util/phNames'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(vuetify)

// Names only, so a page need not wait for them, and a failure leaves DDInter's, which are true too.
api.get('/api/public/philippine-names').then((res) => setPhNames(res.data)).catch(() => {})

// Hydrate the Firebase auth session before the router starts, so the guard sees it.
// Installing the router runs the first navigation, so it waits too: installed any
// earlier, a signed-in user who reloaded /dashboard was redirected as if signed out.
const authStore = useAuthStore()
// init() never rejects: a profile that cannot be read is a strip on the page (App.vue).
void authStore.init().finally(() => {
  app.use(router)
  app.mount('#app')
})
