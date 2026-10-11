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
        A quiet, careful instrument for those who dispense.<br />
        Drug-interaction lookups, brand and generic resolution, and grounded enquiry,
        kept like specimens and read like a journal.
      </p>
    </header>

    <!-- Premise -->
    <section class="hero">
      <div class="label-eyebrow mb-3">Premise</div>
      <p class="hero-lead">
        MedGuard is the careful pharmacist's second set of eyes.
        Built for clinics, retail counters, and after-hours dispensing: quiet enough
        to disappear, precise enough to catch what mustn't be missed.
      </p>

      <div class="hero-cta-row mt-8">
        <v-btn class="btn-ink" size="x-large" @click="handleGetStarted">
          {{ authStore.isAuthenticated ? 'Open the checker →' : 'Sign in to begin →' }}
        </v-btn>
        <span class="hero-cta-meta">
          <span class="dot"></span>{{ authStore.isAuthenticated ? 'Authenticated' : 'Restricted access' }}
        </span>
      </div>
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
import { onDeactivated, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import BrandMark from '@/components/BrandMark.vue'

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
    body: 'Add the medicines in hand and MedGuard cross-references them against published data, surfacing the contraindications, toxicities, and quiet incompatibilities a busy counter might miss.',
    foot: 'Cross-checked · Ranked · Cautious',
  },
  {
    tag: 'On names',
    title: 'One medicine, every name.',
    body: 'Brand or generic, MedGuard resolves them to the same record. Panadol and paracetamol, Advil and ibuprofen, all land on the interaction that counts, with the drug\'s class alongside.',
    foot: 'Brand · Generic · Class',
  },
  {
    tag: 'On evidence',
    title: 'Severity, never guessed.',
    body: 'Every severity is a fixed lookup against published DDInter data, read back unchanged, never a figure a model invented. A returned value can always be traced to its source.',
    foot: 'Fixed · Sourced · Auditable',
  },
]

function handleGetStarted() {
  router.push(authStore.isAuthenticated ? '/check' : '/login')
}
</script>

<style scoped>
/* Masthead */
.masthead { text-align: center; padding-bottom: 32px; }
.masthead-kicker { display: block; margin-bottom: 24px; }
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
  margin: 36px auto 24px;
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
  margin-top: 80px;
  padding-top: 48px;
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
.hero-cta-row { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.hero-cta-meta {
  font-family: var(--font-body);
  font-size: 0.8rem;
  color: var(--ink-muted);
  letter-spacing: 0;
  display: inline-flex; align-items: center; gap: 8px;
}
.hero-cta-meta .dot {
  width: 7px; height: 7px; background: var(--brand); border-radius: 50%;
  box-shadow: 0 0 0 3px var(--brand-tint);
}

/* Columns */
.columns {
  margin-top: 80px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0;
  border-top: 1px solid var(--ink);
  border-bottom: 1px solid var(--ink);
}
@media (max-width: 900px) { .columns { grid-template-columns: 1fr; } }
.column {
  padding: 36px 32px;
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
  display: flex; flex-direction: column; align-items: flex-start; gap: 12px;
  margin-bottom: 18px;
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
  margin: 0 0 14px;
  color: var(--ink);
}
.column-body {
  font-size: 0.96rem;
  line-height: 1.6;
  color: var(--ink-muted);
  margin-bottom: 18px;
}
.column-foot {
  border-top: 1px solid var(--rule);
  padding-top: 12px;
}

/* Closing */
.closing-row {
  display: flex; justify-content: space-between;
  margin-top: 32px;
}
</style>
