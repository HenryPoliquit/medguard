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
app.use(router)

// Hydrate the Firebase auth session before mounting so the router guard sees it.
const authStore = useAuthStore()
authStore.init().finally(() => {
  app.mount('#app')
})
