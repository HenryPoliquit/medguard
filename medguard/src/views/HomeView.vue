<template>
  <div class="editorial-container">
    <!-- Masthead: the mark and the name. The one moment of motion on the site. -->
    <header class="masthead">
      <div class="masthead-kicker label-eyebrow">Drug-interaction reference</div>

      <h1 class="masthead-title">
        <BrandMark size="0.78em" :animate="playMoment" />
        <span class="brand-word masthead-word" :class="{ 'is-animated': playMoment }">MedGuard</span>
      </h1>

      <div class="masthead-rule"></div>

      <p class="masthead-tagline">
        A drug-interaction reference for the people who dispense.<br />
        Check medicines against each other, find a medicine by any of its names,
        and ask questions answered only from the reference data.
      </p>
    </header>

    <!-- Where to start: the search that opens a medicine's or a brand's page, and beside it the
         signed-in tier's own page (page reorganisation, 2026-10-31). -->
    <section class="hero-cta-row" aria-label="Find a medicine">
      <MedicineFinder id="home-search" class="home-finder" />
      <v-btn v-if="cta" class="btn-ink home-cta" size="x-large" @click="handleGetStarted">
        {{ cta.label }}
      </v-btn>
    </section>

    <!-- Premise -->
    <section class="hero">
      <div class="label-eyebrow mb-3">Premise</div>
      <p class="hero-lead">
        MedGuard is a second set of eyes for pharmacists, doctors and nurses. It is built
        for clinics and pharmacy counters, where a busy shift makes an interaction easy
        to miss.
      </p>
    </section>

    <!-- Three columns of editorial features -->
    <section class="columns">
      <article v-for="col in columns" :key="col.title" class="column">
        <div class="column-head">
          <span class="label-eyebrow">{{ col.tag }}</span>
        </div>
        <h2 class="column-title">{{ col.title }}</h2>
        <p class="column-body">{{ col.body }}</p>
        <div class="column-foot mono-line">{{ col.foot }}</div>
      </article>
    </section>
  </div>
</template>

<script>
// Module scope, so it survives navigation and resets on reload: the mark's moment plays
// once per visit, not every time Home is shown again.
let momentPlayed = false
</script>

<script setup>
import { computed, onDeactivated, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import BrandMark from '@/components/BrandMark.vue'
import MedicineFinder from '@/components/MedicineFinder.vue'

const authStore = useAuthStore()
const router = useRouter()

// Home is kept alive, and a kept-alive page's CSS animations replay when it is shown
// again, so the class goes as soon as the visitor leaves.
const playMoment = ref(!momentPlayed)
momentPlayed = true
onDeactivated(() => {
  playMoment.value = false
})

const columns = [
  {
    tag: 'On interactions',
    title: 'The pairs that matter.',
    body: 'Add the medicines in hand and MedGuard checks every pair against published data. The most serious findings come first, down to the minor ones a busy counter might miss.',
    foot: 'Every pair · Worst first',
  },
  {
    tag: 'On names',
    title: 'One medicine, every name.',
    body: 'A brand and its generic find the same drug. Panadol and paracetamol, or Advil and ibuprofen, give the same interactions, and each drug shows its class.',
    foot: 'Brand or generic',
  },
  {
    tag: 'On evidence',
    title: 'Severity, never guessed.',
    body: 'Every severity is looked up in published DDInter data and shown unchanged. No model makes one up, so you can always trace a result to its source.',
    foot: 'From DDInter 2.0',
  },
]

// The signed-in tier's own page: the checker is for professionals only. Signed out, the search
// stands alone; the menu has Sign in.
const cta = computed(() => {
  if (authStore.isPharmacist) return { label: 'Open the checker →', to: '/check' }
  if (authStore.isAuthenticated) return { label: 'Open My list →', to: '/dashboard' }
  return null
})

function handleGetStarted() {
  router.push(cta.value.to)
}
</script>

<style scoped>
/* Masthead */
.masthead { text-align: center; padding-bottom: var(--space-6); }
.masthead-kicker { display: block; margin-bottom: var(--space-5); }
.masthead-title {
  display: inline-flex;
  align-items: center;
  gap: 0.16em;
  font-size: clamp(3rem, 10vw, 7.5rem);
  color: var(--ink);
  margin: 0;
}
/* The name settles while the halves meet, and finishes with them. */
.masthead-word.is-animated {
  animation: word-in calc(var(--dur-brand) * 0.6) var(--ease-out) calc(var(--dur-brand) * 0.4) both;
}
@keyframes word-in { from { opacity: 0; } }
.masthead-rule {
  width: 80%; max-width: 720px;
  height: 1px; background: var(--ink);
  margin: var(--space-6) auto var(--space-5);
  position: relative;
}
.masthead-rule::before, .masthead-rule::after {
  content: "✦"; position: absolute; top: -10px;
  color: var(--ink-muted); font-size: 0.9rem;
}
.masthead-rule::before { left: -4px; }
.masthead-rule::after  { right: -4px; }
.masthead-tagline {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.15rem;
  color: var(--ink-muted);
  max-width: 640px;
  margin: 0 auto;
  line-height: 1.6;
}

/* Premise */
.hero {
  margin-top: var(--space-9);
  padding-top: var(--space-7);
  border-top: 1px solid var(--ink);
}
.hero-lead {
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 3vw, 2.2rem);
  line-height: 1.3;
  color: var(--ink);
  letter-spacing: -0.015em;
  margin: 0;
  max-width: 38ch;
}
.hero-cta-row {
  display: flex; align-items: flex-start; gap: var(--space-5); flex-wrap: wrap;
  max-width: 880px; margin: var(--space-7) auto 0;
}
.home-finder { flex: 1 1 320px; min-width: 0; }
/* Level with the search box, below its label. */
.home-cta { margin-top: var(--space-5); }

/* Columns */
.columns {
  margin-top: var(--space-9);
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0;
  border-top: 1px solid var(--ink);
  border-bottom: 1px solid var(--ink);
}
@media (max-width: 900px) { .columns { grid-template-columns: 1fr; } }
.column {
  padding: var(--space-6) var(--space-6);
  border-right: 1px solid var(--rule);
  position: relative;
  transition: background var(--dur-fast) var(--ease-out);
}
.column:hover { background: var(--surface-card); }
.column:last-child { border-right: none; }
@media (max-width: 900px) {
  .column { border-right: none; border-bottom: 1px solid var(--rule); }
  .column:last-child { border-bottom: none; }
}
.column-head {
  display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-3);
  margin-bottom: var(--space-4);
}
.column-head::before {
  content: "";
  width: 28px; height: 3px;
  background: var(--brand);
}
.column-title {
  font-family: var(--font-display);
  font-size: 1.65rem;
  font-weight: 450;
  letter-spacing: -0.02em;
  line-height: 1.1;
  margin: 0 0 var(--space-4);
  color: var(--ink);
}
.column-body {
  font-size: 0.96rem;
  line-height: 1.6;
  color: var(--ink-muted);
  margin-bottom: var(--space-4);
}
.column-foot {
  border-top: 1px solid var(--rule);
  padding-top: var(--space-3);
}

/* Closing */
.closing-row {
  display: flex; justify-content: space-between;
  margin-top: var(--space-6);
}
</style>
