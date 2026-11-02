<template>
  <div class="page-wide">
    <div class="home">
      <div class="home-main">
        <PageHeader
          title="Look up any medicine by any of its names"
          description="Its brands in each country, the forms it comes in, and the Philippine formulary's listing."
        />
        <MedicineFinder id="home-search" class="home-finder" />
        <v-btn v-if="cta" class="btn-primary home-cta" size="large" @click="router.push(cta.to)">{{ cta.label }}</v-btn>
        <dl class="facts home-routes">
          <div>
            <dt>For pharmacists, doctors and nurses</dt>
            <dd><RouterLink to="/check" class="home-route">Check medicines together</RouterLink>: every pair on a prescription, the most serious first.</dd>
          </div>
          <div>
            <dt>For everyone</dt>
            <dd><RouterLink to="/compare" class="home-route">Compare two medicines</RouterLink>: whether two boxes hold the same medicine.</dd>
          </div>
        </dl>
        <p class="home-sources">
          Medicine data from DDInter 2.0, RxNorm and the Philippine National Drug Formulary; brands from the
          Philippine FDA, Singapore's HSA and RxNorm. <RouterLink to="/about">Sources and licences</RouterLink>.
        </p>
      </div>
      <SamplePrescription :animate="playMoment" class="home-rx" />
    </div>
  </div>
</template>

<script>
// Module scope, so it survives the component: Home's moment plays once per visit.
let momentPlayed = false
</script>

<script setup>
import { computed, onDeactivated, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import MedicineFinder from '@/components/MedicineFinder.vue'
import PageHeader from '@/components/PageHeader.vue'
import SamplePrescription from '@/components/SamplePrescription.vue'

const authStore = useAuthStore()
const router = useRouter()

// Home is kept alive, and a kept-alive page's CSS animations replay when it is shown
// again, so the class goes as soon as the visitor leaves.
const playMoment = ref(!momentPlayed)
momentPlayed = true
onDeactivated(() => {
  playMoment.value = false
})

// The signed-in tier's own page: Check is for professionals only. Signed out, the search
// stands alone; the menu has Sign in.
const cta = computed(() => {
  if (authStore.isPharmacist) return { label: 'Open Check', to: '/check' }
  if (authStore.isAuthenticated) return { label: 'Open My list', to: '/dashboard' }
  return null
})
</script>

<style scoped>
.home { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--space-8); align-items: start; }
@media (max-width: 900px) { .home { grid-template-columns: 1fr; gap: var(--space-7); } }
.home-main { display: grid; gap: var(--space-5); align-content: start; }
.home-cta { justify-self: start; }
.home-route { color: var(--brand); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.home-sources { margin: 0; max-width: 64ch; font-size: var(--step-small); color: var(--ink-muted); }
.home-sources a { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.home-rx { margin-top: var(--space-7); }
@media (max-width: 900px) { .home-rx { margin-top: 0; } }
</style>
