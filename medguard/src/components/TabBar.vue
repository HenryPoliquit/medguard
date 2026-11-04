<template>
  <!-- A phone's menu (owner, 2026-11-04): five labelled sections, always in view, where a thumb
       reaches them. Docked and flat, since a floating glass bar is the phone's own to draw. What is
       selected reads as anything selected does: the soft fill and the pink edge. -->
  <nav v-if="isPhone" class="tab-bar no-print" aria-label="Primary">
    <router-link
      v-for="t in tabs" :key="t.to" :to="t.to" class="tab"
      :class="{ 'is-here': currentOf(t) }" :aria-current="currentOf(t)"
    >
      <v-icon :icon="currentOf(t) ? t.iconHere : t.icon" size="24" aria-hidden="true" />
      <span>{{ t.label }}</span>
      <template v-if="t.to === '/account' && waiting">
        <span class="tab-count" aria-hidden="true">{{ waiting }}</span>
        <span class="d-sr-only">{{ waiting }} waiting</span>
      </template>
    </router-link>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { tabsFor } from '@/config/site'
import { useIsPhone } from '@/composables/useMedia'
import { useAuthStore } from '@/stores/store'

const authStore = useAuthStore()
const route = useRoute()
const isPhone = useIsPhone()

const tabs = computed(() => tabsFor({ isAuthenticated: authStore.isAuthenticated, role: authStore.role }))
// Applications waiting for the administrator, kept in view as the top menu keeps them.
const waiting = computed(() => (authStore.isAdmin ? authStore.pendingApplications : 0))

// The tab's own page, or a page within its section (a medicine's page is in Medicines). Undefined
// otherwise, so the attribute is absent rather than false.
const currentOf = (t) => {
  if (route.path === t.to) return 'page'
  return route.meta?.section === t.to ? 'true' : undefined
}
</script>

<style scoped>
.tab-bar {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 1000; height: var(--tabbar-height);
  display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: var(--space-1);
  padding: var(--space-1) var(--space-1) var(--space-2);
  background: var(--surface-card); border-top: 1px solid var(--rule);
}
.tab {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center;
  min-width: 0; border: 1px solid transparent; border-radius: var(--radius);
  font-size: var(--step-caption); line-height: 1.2; color: var(--ink-muted); text-decoration: none;
  transition: background-color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);
}
.tab.is-here { background: var(--mark-soft); border-color: var(--mark); color: var(--ink); }
.tab-count {
  position: absolute; top: var(--space-1); left: 55%; min-width: 1.25rem; padding: 0 var(--space-1);
  background: var(--mark); color: var(--ink); border-radius: var(--radius-full);
  font-weight: 700; text-align: center;
}
/* The narrowest phones: five labels need the whole width. */
@media (max-width: 359.98px) { .tab-bar { gap: 0; padding-inline: 0; } }
@media (hover: hover) and (pointer: fine) {
  .tab:not(.is-here):hover { background: var(--mark-hover); }
  .tab.is-here:hover { background: var(--mark-tint); }
}
</style>
