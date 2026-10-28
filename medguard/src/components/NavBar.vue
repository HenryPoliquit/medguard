<template>
  <v-app-bar
    flat
    height="84"
    color="transparent"
    class="px-6 px-md-10 nav-bar"
  >
    <router-link to="/" class="d-flex align-center text-decoration-none nav-mark">
      <BrandMark :size="34" />
      <span class="ms-3 brand-word nav-title">{{ site.name }}</span>
    </router-link>

    <v-spacer></v-spacer>

    <nav class="d-none d-md-flex align-center nav-links" aria-label="Primary">
      <template v-for="link in visibleLinks" :key="link.label">
        <button
          v-if="link.action === 'logout'"
          class="nav-link nav-link--btn"
          @click="handleLogout"
        >
          {{ link.label }}
        </button>
        <router-link v-else :to="link.to" class="nav-link">
          {{ link.label }}<span v-if="link.admin && authStore.pendingApplications" class="nav-count">{{ authStore.pendingApplications }}</span>
        </router-link>
      </template>
    </nav>

    <v-app-bar-nav-icon
      class="d-flex d-md-none"
      color="primary"
      aria-label="Open navigation menu"
      @click="drawer = !drawer"
    ></v-app-bar-nav-icon>
  </v-app-bar>

  <v-navigation-drawer v-model="drawer" temporary location="right" color="surface">
    <v-list class="pa-4" aria-label="Primary">
      <template v-for="link in visibleLinks" :key="link.label">
        <v-list-item
          v-if="link.action === 'logout'"
          :title="link.label"
          class="font-display text-h5"
          @click="handleLogout"
        ></v-list-item>
        <v-list-item
          v-else
          :to="link.to"
          :title="titleOf(link)"
          class="font-display text-h5"
        ></v-list-item>
      </template>
    </v-list>
  </v-navigation-drawer>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import { site, navLinks } from '@/config/site'
import BrandMark from '@/components/BrandMark.vue'

const authStore = useAuthStore()
const router = useRouter()
const drawer = ref(false)

// Show a link when it has no auth requirement, or its requirement matches the
// current session.
const visibleLinks = computed(() =>
  navLinks.filter((l) => {
    if (l.auth !== undefined && l.auth !== authStore.isAuthenticated) return false
    // A link with a `role` is only for that tier. Role is null until the profile
    // call lands, so an unknown tier shows neither set rather than flashing the
    // pharmacist links at a patient.
    if (l.role !== undefined && l.role !== authStore.role) return false
    // The admin link only for the site administrator (from /api/auth/me); the API refuses
    // the admin routes to anyone else whatever the menu shows.
    if (l.admin && !authStore.isAdmin) return false
    return true
  }),
)

// The drawer's title for a link: the admin link says how many applications wait.
const titleOf = (l) => (l.admin && authStore.pendingApplications ? `${l.label} (${authStore.pendingApplications} waiting)` : l.label)

const handleLogout = async () => {
  await authStore.logout()
  drawer.value = false
  router.push('/')
}
</script>

<style scoped>
.nav-count { margin-left: 6px; display: inline-block; min-width: 18px; padding: 0 5px; border-radius: 9px; background: var(--brand-tint); color: var(--brand); font-size: 0.72rem; text-align: center; }
.nav-bar {
  border-bottom: 1px solid var(--ink);
  backdrop-filter: blur(4px);
  background-color: rgba(250, 251, 254, 0.85) !important; /* --surface-page */
}
.nav-mark { color: var(--ink); }
.nav-title { font-size: 1.5rem; }
.nav-links { gap: var(--space-6); }
.nav-link {
  font-family: var(--font-body);
  font-size: 0.95rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--ink);
  text-decoration: none;
  background: none;
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: baseline;
  padding: 6px 0;
  position: relative;
}
.nav-link::after {
  content: "";
  position: absolute;
  left: 0; bottom: 0; height: 1px; width: 100%;
  background: var(--brand);
  transform: scaleX(0);
  transform-origin: right;
  transition: transform var(--dur-base) var(--ease-out);
}
.nav-link:hover::after { transform: scaleX(1); transform-origin: left; }
.nav-link.router-link-active { color: var(--brand); }
.nav-link.router-link-active::after { transform: scaleX(1); }
</style>
