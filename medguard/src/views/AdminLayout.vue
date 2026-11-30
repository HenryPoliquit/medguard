<template>
  <!-- One root: App.vue wraps each route in a transition. -->
  <div class="admin-area">
    <nav id="admin-panel" class="admin-nav" :class="{ 'is-rail': rail }" aria-label="Admin">
      <p v-if="!rail && !isPhone" class="admin-head">Admin</p>
      <ul class="admin-pages">
        <li v-for="p in PAGES" :key="p.name">
          <RouterLink :to="p.to" class="admin-link" :class="{ 'is-here': here(p) }" :aria-current="here(p) ? 'page' : undefined">
            <v-icon :icon="p.icon" :size="rail ? 24 : 20" class="admin-icon" aria-hidden="true" />
            <span class="admin-label" :class="{ 'd-sr-only': rail }">{{ p.label }}</span>
            <template v-if="waitingFor(p)">
              <span class="nav-count" aria-hidden="true">{{ waitingFor(p) }}</span>
              <span class="d-sr-only">{{ waitingFor(p) }} waiting</span>
            </template>
            <v-tooltip activator="parent" :text="p.label" location="end" :open-delay="200" :disabled="!rail" />
          </RouterLink>
        </li>
      </ul>
      <button
        v-if="!isPhone" type="button" class="admin-toggle"
        :aria-expanded="String(!collapsed)" aria-controls="admin-panel"
        :aria-label="collapsed ? OPEN_WORDS : undefined" @click="toggle"
      >
        <v-icon :icon="collapsed ? mdiChevronDoubleRight : mdiChevronDoubleLeft" size="24" aria-hidden="true" />
        <span v-if="!collapsed">Collapse</span>
        <v-tooltip activator="parent" :text="OPEN_WORDS" location="end" :open-delay="200" :disabled="!collapsed" />
      </button>
    </nav>

    <div class="admin-page">
      <router-view v-slot="{ Component }">
        <keep-alive>
          <component :is="Component" />
        </keep-alive>
      </router-view>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  mdiAccountCheckOutline, mdiChevronDoubleLeft, mdiChevronDoubleRight, mdiDomain, mdiImageOutline,
  mdiViewDashboardOutline,
} from '@mdi/js'
import { useAuthStore } from '@/stores/store'
import { useIsPhone } from '@/composables/useMedia'

const PAGES = [
  { name: 'admin', to: '/admin', label: 'Overview', icon: mdiViewDashboardOutline },
  { name: 'admin-applications', to: '/admin/applications', label: 'Applications', icon: mdiAccountCheckOutline },
  { name: 'admin-domains', to: '/admin/domains', label: 'Email domains', icon: mdiDomain },
  { name: 'admin-photos', to: '/admin/photos', label: 'Box photos', icon: mdiImageOutline },
]
const OPEN_WORDS = 'Open the admin menu'
const KEY = 'medguard.adminPanel'

const auth = useAuthStore()
const route = useRoute()
const isPhone = useIsPhone()

// By route name, so an address ending in a slash is marked too.
const here = (p) => route.name === p.name
function waitingFor(p) {
  const n = { 'admin-applications': auth.pendingApplications, 'admin-photos': auth.pendingPhotos }[p.name]
  return n > 0 ? n : 0
}

// A browser that refuses storage still gets a working panel.
function stored() {
  try { return localStorage.getItem(KEY) } catch { return null }
}
const choice = ref(stored())
const collapsed = computed(() => choice.value === 'collapsed')
const rail = computed(() => !isPhone.value && collapsed.value)

function toggle() {
  choice.value = collapsed.value ? 'open' : 'collapsed'
  try { localStorage.setItem(KEY, choice.value) } catch { /* kept for this visit only */ }
}
</script>

<style scoped>
.admin-area { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; }
.admin-page { min-width: 0; container-type: inline-size; }

.admin-nav {
  position: sticky; top: var(--v-layout-top); z-index: 2;
  display: flex; flex-direction: column; gap: var(--space-1);
  width: 200px; height: calc(100dvh - var(--v-layout-top)); overflow-y: auto;
  padding: var(--space-4) var(--space-3);
  background: var(--surface-card); border-right: 1px solid var(--rule);
}
.admin-head { margin: 0; padding: var(--space-1) var(--space-3) var(--space-2); font-size: var(--step-small); font-weight: 700; color: var(--ink-muted); }
.admin-pages { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--space-1); }
.admin-link, .admin-toggle {
  position: relative; display: flex; align-items: center; gap: var(--space-3);
  min-height: var(--control-height); padding: 0 var(--space-3);
  border: 1px solid transparent; border-radius: var(--radius);
  font-family: var(--font-body); font-size: var(--step-small); color: var(--ink); text-decoration: none;
  transition: background-color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);
}
.admin-toggle { margin-top: auto; background: none; color: var(--ink-muted); cursor: pointer; text-align: left; }
.admin-link.is-here { background: var(--mark-soft); border-color: var(--mark); }
.nav-count { margin-left: auto; display: inline-block; min-width: 1.25rem; padding: 0 var(--space-1); background: var(--mark); color: var(--ink); border-radius: var(--radius-full); font-size: var(--step-caption); font-weight: 700; text-align: center; }

.admin-nav.is-rail { width: 72px; align-items: center; padding-inline: 0; }
.is-rail .admin-pages { align-items: center; }
.is-rail .admin-link, .is-rail .admin-toggle { width: 48px; height: 44px; min-height: 0; padding: 0; justify-content: center; }
.is-rail .nav-count { position: absolute; top: var(--space-1); right: var(--space-1); margin: 0; }

@media (hover: hover) and (pointer: fine) {
  .admin-link:not(.is-here):hover, .admin-toggle:hover { background: var(--mark-hover); }
  .admin-link.is-here:hover { background: var(--mark-tint); }
}

@media (max-width: 599.98px) {
  .admin-area { display: block; }
  .admin-nav {
    width: auto; height: auto; overflow: visible; padding: 0;
    background: var(--surface-page); border-right: 0; border-bottom: 1px solid var(--rule);
  }
  /* Its padding is the focus ring's room, since the scroll clips. */
  .admin-pages { flex-direction: row; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding: var(--space-1) var(--space-2); }
  .admin-pages::-webkit-scrollbar { display: none; }
  .admin-pages li { flex: none; }
  .admin-link { white-space: nowrap; }
  .admin-icon { display: none; }
}
</style>
