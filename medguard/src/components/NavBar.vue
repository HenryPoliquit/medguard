<template>
  <v-app-bar
    flat
    height="84"
    color="transparent"
    class="px-6 px-md-10 nav-bar"
  >
    <router-link to="/" class="d-flex align-center text-decoration-none nav-mark">
      <span class="mono-tag">MG—01</span>
      <span class="ms-3 font-display nav-title">MedGuard</span>
    </router-link>

    <v-spacer></v-spacer>

    <div class="d-none d-sm-flex align-center nav-links">
      <router-link to="/" class="nav-link">
        <span class="num">01</span> Index
      </router-link>
      <template v-if="authStore.isAuthenticated">
        <router-link to="/dashboard" class="nav-link">
          <span class="num">02</span> Ledger
        </router-link>
        <router-link to="/ask" class="nav-link">
          <span class="num">03</span> Ask
        </router-link>
        <button class="nav-link nav-link--btn" @click="handleLogout">
          <span class="num">04</span> Sign out
        </button>
      </template>
      <template v-else>
        <router-link to="/login" class="nav-link">
          <span class="num">02</span> Sign in
        </router-link>
      </template>
    </div>

    <v-app-bar-nav-icon
      class="d-flex d-sm-none"
      color="primary"
      @click="drawer = !drawer"
    ></v-app-bar-nav-icon>
  </v-app-bar>

  <v-navigation-drawer v-model="drawer" temporary location="right" color="surface">
    <v-list class="pa-4">
      <v-list-item to="/" title="Index" class="font-display text-h5"></v-list-item>
      <template v-if="authStore.isAuthenticated">
        <v-list-item to="/dashboard" title="Ledger" class="font-display text-h5"></v-list-item>
        <v-list-item to="/ask" title="Ask" class="font-display text-h5"></v-list-item>
        <v-list-item @click="handleLogout" title="Sign out" class="font-display text-h5"></v-list-item>
      </template>
      <template v-else>
        <v-list-item to="/login" title="Sign in" class="font-display text-h5"></v-list-item>
      </template>
    </v-list>
  </v-navigation-drawer>
</template>

<script setup>
import { useAuthStore } from '@/stores/store'
import { useRouter } from 'vue-router'
import { ref } from 'vue'

const authStore = useAuthStore()
const router = useRouter()
const drawer = ref(false)

const handleLogout = async () => {
  await authStore.logout()
  drawer.value = false
  router.push('/')
}
</script>

<style scoped>
.nav-bar {
  border-bottom: 1px solid var(--ink);
  backdrop-filter: blur(4px);
  background-color: rgba(244, 239, 230, 0.85) !important;
}
.nav-mark { color: var(--ink); }
.nav-title {
  font-family: 'Fraunces', serif;
  font-size: 1.6rem;
  font-weight: 500;
  letter-spacing: -0.02em;
  font-variation-settings: "opsz" 144, "SOFT" 60, "WONK" 1;
}
.mono-tag {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.66rem;
  letter-spacing: 0.18em;
  color: var(--amber);
  border: 1px solid var(--amber);
  padding: 3px 7px;
}
.nav-links { gap: 28px; }
.nav-link {
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.84rem;
  letter-spacing: 0.04em;
  color: var(--ink);
  text-decoration: none;
  background: none;
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 6px 0;
  position: relative;
}
.nav-link .num {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.62rem;
  color: var(--ink-mute);
  letter-spacing: 0.16em;
}
.nav-link::after {
  content: "";
  position: absolute;
  left: 0; bottom: 0; height: 1px; width: 100%;
  background: var(--amber);
  transform: scaleX(0);
  transform-origin: right;
  transition: transform 0.35s cubic-bezier(.7,.1,.2,1);
}
.nav-link:hover::after { transform: scaleX(1); transform-origin: left; }
.nav-link:hover .num { color: var(--amber); }
.router-link-active::after { transform: scaleX(1); background: var(--ink); }
</style>
