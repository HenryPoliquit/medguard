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

    <!-- Groups, each set apart by a rule: the tools, the reference pages, then the account. -->
    <nav class="d-none d-md-flex align-center nav-links" aria-label="Primary">
      <div v-for="g in barGroups" :key="g" class="nav-group">
        <router-link v-for="link in menu[g]" :key="link.label" :to="link.to" class="nav-link">{{ link.label }}</router-link>
      </div>
      <div v-if="menu.account.length" class="nav-group">
        <template v-if="!authStore.isAuthenticated">
          <router-link v-for="link in menu.account" :key="link.label" :to="link.to" class="nav-link">{{ link.label }}</router-link>
        </template>
        <v-menu v-else location="bottom end">
          <template #activator="{ props }">
            <button type="button" class="nav-link nav-link--btn account-toggle" v-bind="props">
              Account<span v-if="waiting" class="nav-count">{{ waiting }}</span>
              <v-icon :icon="mdiChevronDown" size="small" class="ms-1" />
            </button>
          </template>
          <div class="account-menu paper-card">
            <template v-for="link in menu.account" :key="link.label">
              <button v-if="link.action === 'logout'" type="button" class="account-item" @click="handleLogout">{{ link.label }}</button>
              <router-link v-else :to="link.to" class="account-item">
                {{ link.label }}<span v-if="link.admin && waiting" class="nav-count">{{ waiting }}</span>
              </router-link>
            </template>
          </div>
        </v-menu>
      </div>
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
      <template v-for="g in drawerGroups" :key="g.key">
        <div class="label-eyebrow drawer-heading">{{ g.title }}</div>
        <template v-for="link in menu[g.key]" :key="link.label">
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
      </template>
    </v-list>
  </v-navigation-drawer>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { mdiChevronDown } from '@mdi/js'
import { useAuthStore } from '@/stores/store'
import { site, menuFor } from '@/config/site'
import BrandMark from '@/components/BrandMark.vue'

const authStore = useAuthStore()
const router = useRouter()
const drawer = ref(false)

const menu = computed(() => menuFor({
  isAuthenticated: authStore.isAuthenticated, role: authStore.role, isAdmin: authStore.isAdmin,
}))
const barGroups = computed(() => ['tools', 'reference'].filter((g) => menu.value[g].length))
const drawerGroups = computed(() => [
  { key: 'tools', title: 'Tools' }, { key: 'reference', title: 'Reference' }, { key: 'account', title: 'Account' },
].filter((g) => menu.value[g.key].length))

// Applications waiting for the administrator, shown on the account menu itself so it stays seen.
const waiting = computed(() => (authStore.isAdmin ? authStore.pendingApplications : 0))

// The drawer's title for a link: the admin link says how many applications wait.
const titleOf = (l) => (l.admin && waiting.value ? `${l.label} (${waiting.value} waiting)` : l.label)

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
.nav-group { display: flex; align-items: center; gap: var(--space-6); }
.nav-group + .nav-group { padding-left: var(--space-6); border-left: 1px solid var(--rule); }
.account-toggle { align-items: center; }
.account-menu { display: grid; min-width: 180px; padding: var(--space-2) 0; }
.account-item {
  display: flex; align-items: baseline; padding: var(--space-2) var(--space-4);
  font-family: var(--font-body); font-size: 0.95rem; color: var(--ink); text-decoration: none;
  background: none; border: none; text-align: left; cursor: pointer;
}
.account-item:hover, .account-item:focus-visible { background: var(--brand-tint); }
/* Inset as the list items' text is (Vuetify pads each item 16px), so a heading lines up with
   the links beneath it rather than sitting 16px to their left. */
.drawer-heading { margin: var(--space-4) 0 var(--space-1); padding: 0 var(--space-4); }
.drawer-heading:first-child { margin-top: 0; }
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
