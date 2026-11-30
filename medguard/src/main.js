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

// A failure leaves DDInter's names, which are true too.
api.get('/api/public/philippine-names').then((res) => setPhNames(res.data)).catch(() => {})

// The router waits for the auth session, or a reload of /dashboard was redirected as signed out.
const authStore = useAuthStore()
// init() never rejects: a profile that cannot be read is a strip on the page (App.vue).
void authStore.init().finally(() => {
  app.use(router)
  app.mount('#app')
})
