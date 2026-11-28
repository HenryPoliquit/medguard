<template>
  <v-app-bar
    flat
    :height="barHeight"
    color="transparent"
    class="px-6 px-md-10 nav-bar"
  >
    <!-- A phone's top bar is slim, with the way back on a page within a section, else the logo. -->
    <router-link v-if="isPhone && back" :to="back.to" class="nav-back">
      <v-icon :icon="mdiChevronLeft" size="24" aria-hidden="true" />{{ back.label }}
    </router-link>
    <router-link v-else to="/" class="d-flex align-center text-decoration-none nav-mark">
      <BrandMark :size="markSize" />
      <span class="ms-3 brand-word nav-title">{{ site.name }}</span>
    </router-link>

    <v-spacer></v-spacer>

    <router-link v-if="isPhone && action" :to="action.to" class="nav-action">{{ action.label }}</router-link>

    <!-- Groups, each set apart by a rule: the tools, the reference pages, then the account. -->
    <nav v-if="!isPhone" class="d-flex align-center nav-links" aria-label="Primary">
      <div v-for="g in barGroups" :key="g" class="nav-group">
        <router-link v-for="link in menu[g]" :key="link.label" :to="link.to" class="nav-link" active-class="is-here" v-bind="withinIt(link)">{{ link.label }}</router-link>
      </div>
      <div v-if="menu.account.length" class="nav-group">
        <template v-if="!authStore.isAuthenticated">
          <router-link v-for="link in menu.account" :key="link.label" :to="link.to" class="nav-link" active-class="is-here">{{ link.label }}</router-link>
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

  </v-app-bar>

</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { mdiChevronDown, mdiChevronLeft } from '@mdi/js'
import { useAuthStore } from '@/stores/store'
import { site, menuFor } from '@/config/site'
import BrandMark from '@/components/BrandMark.vue'
import { DESKTOP, useIsPhone, useMedia } from '@/composables/useMedia'

const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()
const isPhone = useIsPhone()
const isDesktop = useMedia(DESKTOP)
// Slim on a phone, and between it and the desktop's on a tablet.
const barHeight = computed(() => (isPhone.value ? 52 : isDesktop.value ? 84 : 72))
const markSize = computed(() => (isPhone.value ? 26 : isDesktop.value ? 34 : 30))
const back = computed(() => route.meta?.back)
const action = computed(() => route.meta?.action?.(route))

// A medicine's page and a brand's page are in Medicines (their routes' meta.section), though not
// nested routes, so the router's own active class never marks the link. No attributes otherwise:
// an undefined aria-current would overwrite the router's own on the page itself.
const isWithin = (link) => Boolean(link.to) && route.meta?.section === link.to
const withinIt = (link) => (isWithin(link) ? { class: 'is-here', 'aria-current': 'true' } : {})

const menu = computed(() => menuFor({
  isAuthenticated: authStore.isAuthenticated, role: authStore.role, isAdmin: authStore.isAdmin,
}))
const barGroups = computed(() => ['tools', 'reference'].filter((g) => menu.value[g].length))

// Applications waiting for the administrator, shown on the account menu itself so it stays seen.
const waiting = computed(() => (authStore.isAdmin ? authStore.pendingApplications : 0))


const handleLogout = async () => {
  await authStore.logout()
  void router.push('/')
}
</script>

<style scoped>
.nav-count { margin-left: var(--space-1); display: inline-block; min-width: 1.25rem; padding: 0 var(--space-1); background: var(--mark); color: var(--ink); border-radius: var(--radius-full); font-size: var(--step-caption); font-weight: 700; text-align: center; }
.nav-bar {
  border-bottom: 1px solid var(--rule);
  backdrop-filter: blur(4px);
  background-color: rgba(250, 251, 254, 0.85) !important; /* --surface-page */
}
.nav-mark { color: var(--ink); }
.nav-title { font-size: var(--step-section); }
.nav-links { gap: var(--space-4); }
.nav-group { display: flex; align-items: center; gap: var(--space-2); }
.nav-group + .nav-group { padding-left: var(--space-4); border-left: 1px solid var(--rule); }
.account-toggle { align-items: center; }
.account-menu { display: grid; min-width: 180px; padding: var(--space-2) 0; }
.account-item {
  display: flex; align-items: baseline; padding: var(--space-2) var(--space-4);
  font-family: var(--font-body); font-size: var(--step-small); color: var(--ink); text-decoration: none;
  background: none; border: none; text-align: left; cursor: pointer;
}
.account-item:hover, .account-item:focus-visible { background: var(--mark-hover); }
.nav-link {
  font-family: var(--font-body);
  font-size: var(--step-small);
  font-weight: 400;
  color: var(--ink);
  text-decoration: none;
  background: none;
  border: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  padding: var(--space-2) var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius);
  transition: background-color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);
}
@media (hover: hover) and (pointer: fine) {
  .nav-link:not(.is-here):hover { background: var(--mark-hover); }
  .nav-link.is-here:hover { background: var(--mark-tint); }
}
/* Between a phone and the desktop every section stays in view, closer together. The word goes
   first, where the links would otherwise run out of room. */
@media (max-width: 959.98px) {
  .nav-links { gap: var(--space-2); }
  .nav-group { gap: var(--space-1); }
  .nav-group + .nav-group { padding-left: var(--space-2); }
  .nav-link { padding-inline: var(--space-2); }
}
@media (max-width: 719.98px) { .nav-title { display: none; } }
@media (max-width: 599.98px) {
  .nav-bar { padding-inline: var(--space-4) !important; }
  .nav-title { display: inline; margin-left: var(--space-2) !important; font-size: var(--step-body); }
  .nav-back {
    display: inline-flex; align-items: center; min-height: var(--control-height); padding-right: var(--space-3);
    font-size: var(--step-small); color: var(--brand); text-decoration: none;
  }
  .nav-action {
    display: inline-flex; align-items: center; min-height: var(--control-height);
    font-size: var(--step-small); font-weight: 700; color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
  }
}
/* The page you are on, as anything selected reads (.seg). The weight stays put: a bolder word
   would push the links beside it along. */
.nav-link.is-here { background: var(--mark-soft); border-color: var(--mark); }
</style>
