<template>
  <div class="editorial-container home-wrap">
    <!-- Masthead -->
    <header class="masthead">
      <div class="masthead-kicker label-eyebrow ink-rise">Drug-interaction reference</div>

      <h1 class="masthead-title ink-rise delay-1">
        Med<span class="amber">·</span>Guard
      </h1>

      <div class="masthead-rule ink-rise delay-2"></div>

      <p class="masthead-tagline ink-rise delay-3">
        A quiet, careful instrument for those who dispense.<br />
        Drug-interaction lookups, brand and generic resolution, and grounded enquiry,
        kept like specimens and read like a journal.
      </p>
    </header>

    <!-- Hero spread -->
    <section class="hero-spread">
      <div class="hero-left ink-rise delay-3">
        <div class="label-eyebrow mb-3">Premise</div>
        <p class="hero-lead">
          MedGuard is the careful pharmacist's <span class="underline-grow">second set of eyes.</span>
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
      </div>

      <aside class="hero-right ink-rise delay-4">
        <figure class="figure-card stamp">
          <div class="figure-stamp"><span>℞</span></div>
          <img :src="logoImage" alt="MedGuard mark" class="figure-img" />
          <figcaption>
            The MedGuard mark: a shield, a pill, a promise.
          </figcaption>
        </figure>
      </aside>
    </section>

    <!-- Three columns of editorial features -->
    <section class="columns ink-rise delay-5">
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

<script setup>
import { useAuthStore } from '@/stores/store'
import { useRouter } from 'vue-router'
import logoImage from '@/assets/images/medguard-logo.svg'

const authStore = useAuthStore()
const router = useRouter()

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
/* Layout comes from .editorial-container; keep the mobile masthead tuning below. */

/* The tilted Fig.1 stamp card's rotated bounding box pokes a few px past the
   viewport on mobile — clip it here so the page never scrolls sideways. */
.home-wrap { overflow-x: clip; }

/* Masthead */
.masthead { text-align: center; padding-bottom: 32px; }
.masthead-kicker {
  display: block;
  margin-bottom: 24px;
  color: var(--amber);
}
.masthead-title {
  font-family: var(--font-display);
  font-variation-settings: "opsz" 144, "SOFT" 80, "WONK" 1;
  font-weight: 350;
  font-size: clamp(4rem, 14vw, 11rem);
  letter-spacing: -0.045em;
  line-height: 0.85;
  color: var(--ink);
  margin: 0;
}
.masthead-title .amber {
  color: var(--amber);
  font-style: italic;
  font-variation-settings: "opsz" 144, "SOFT" 100, "WONK" 1;
}
.masthead-rule {
  width: 80%; max-width: 720px;
  height: 1px; background: var(--ink);
  margin: 36px auto 24px;
  position: relative;
}
.masthead-rule::before, .masthead-rule::after {
  content: "✦"; position: absolute; top: -10px;
  color: var(--amber); font-size: 0.9rem;
}
.masthead-rule::before { left: -4px; }
.masthead-rule::after  { right: -4px; }
.masthead-tagline {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.15rem;
  color: var(--ink-soft);
  max-width: 640px;
  margin: 0 auto;
  line-height: 1.6;
}

/* Hero spread */
.hero-spread {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 64px;
  margin-top: 80px;
  padding-top: 48px;
  border-top: 1px solid var(--ink);
  align-items: start;
}
@media (max-width: 900px) { .hero-spread { grid-template-columns: 1fr; gap: 40px; } }

.hero-lead {
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 3vw, 2.2rem);
  line-height: 1.3;
  color: var(--ink);
  letter-spacing: -0.015em;
  margin: 0;
}
.hero-cta-row { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.hero-cta-meta {
  font-family: var(--font-body);
  font-size: 0.8rem;
  color: var(--ink-mute);
  letter-spacing: 0;
  display: inline-flex; align-items: center; gap: 8px;
}
.hero-cta-meta .dot {
  width: 7px; height: 7px; background: var(--moss); border-radius: 50%;
  box-shadow: 0 0 0 3px rgba(63,107,74,0.18);
}

.figure-card {
  border: 1px solid var(--ink);
  background: var(--paper-warm);
  box-shadow: var(--shadow-lift);
  padding: 28px;
  position: relative;
}
.figure-stamp {
  position: absolute;
  top: 16px; right: 16px;
  border: 1px solid var(--amber);
  color: var(--amber);
  width: 30px; height: 30px;
  display: flex; align-items: center; justify-content: center;
  font-family: var(--font-display);
  font-size: 1.05rem;
}
.figure-img {
  display: block;
  width: 80%;
  margin: 24px auto 16px;
  filter: sepia(0.4) hue-rotate(70deg) saturate(0.7) brightness(0.85);
  mix-blend-mode: multiply;
}
.figure-card figcaption {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 0.92rem;
  color: var(--ink-soft);
  border-top: 1px solid var(--rule);
  padding-top: 12px;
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
  transition: background 0.25s ease;
}
.column:hover { background: var(--paper-warm); }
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
  background: var(--amber);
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
  color: var(--ink-soft);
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
