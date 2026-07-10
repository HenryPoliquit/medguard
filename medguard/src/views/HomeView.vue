<template>
  <div class="home-wrap">
    <!-- Masthead -->
    <header class="masthead">
      <div class="masthead-meta ink-rise">
        <span class="label-eyebrow">Vol. I — Issue I</span>
        <span class="meta-dot">·</span>
        <span class="label-eyebrow">{{ today }}</span>
        <span class="meta-dot">·</span>
        <span class="label-eyebrow">Pharmaceutical Ledger</span>
      </div>

      <h1 class="masthead-title ink-rise delay-1">
        Med<span class="amber">·</span>Guard
      </h1>

      <div class="masthead-rule ink-rise delay-2"></div>

      <p class="masthead-tagline ink-rise delay-3">
        A quiet, careful instrument for those who dispense.<br />
        Patient records, medication histories, and interaction analysis —
        kept like specimens, read like a journal.
      </p>
    </header>

    <!-- Hero spread -->
    <section class="hero-spread">
      <div class="hero-left ink-rise delay-3">
        <div class="label-eyebrow mb-3">§ 01 — Premise</div>
        <p class="hero-lead">
          MedGuard is the careful pharmacist's <span class="underline-grow">second set of eyes.</span>
          Built for clinics, retail counters, and after-hours dispensing — quiet enough
          to disappear, precise enough to catch what mustn't be missed.
        </p>

        <div class="hero-cta-row mt-8">
          <v-btn class="btn-ink px-8 py-5" @click="handleGetStarted">
            {{ authStore.isAuthenticated ? 'Open the Ledger →' : 'Sign in to begin →' }}
          </v-btn>
          <span class="hero-cta-meta">
            <span class="dot"></span>{{ authStore.isAuthenticated ? 'Authenticated' : 'Restricted access' }}
          </span>
        </div>
      </div>

      <aside class="hero-right ink-rise delay-4">
        <figure class="figure-card stamp">
          <div class="figure-stamp">
            <span class="font-mono">Rx · 001</span>
          </div>
          <img :src="logoImage" alt="MedGuard mark" class="figure-img" />
          <figcaption>
            <span class="label-eyebrow d-block mb-1">Fig. 1</span>
            The MedGuard mark — a shield, a pill, a promise.
          </figcaption>
        </figure>
      </aside>
    </section>

    <!-- Three columns of editorial features -->
    <section class="columns ink-rise delay-5">
      <article v-for="(col, i) in columns" :key="col.title" class="column">
        <div class="column-head">
          <span class="section-no">§ 0{{ i + 2 }}</span>
          <span class="label-eyebrow">{{ col.tag }}</span>
        </div>
        <h2 class="column-title">{{ col.title }}</h2>
        <p class="column-body">{{ col.body }}</p>
        <div class="column-foot mono-line">— {{ col.foot }}</div>
      </article>
    </section>

    <!-- Closing rule -->
    <div class="closing-row">
      <span class="mono-line">§ Continued overleaf</span>
      <span class="mono-line">→ {{ authStore.isAuthenticated ? '/dashboard' : '/login' }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAuthStore } from '@/stores/store'
import { useRouter } from 'vue-router'
import logoImage from '@/assets/images/medguard-logo.svg'

const authStore = useAuthStore()
const router = useRouter()

const today = new Date().toLocaleDateString('en-GB', {
  day: '2-digit', month: 'long', year: 'numeric',
}).toUpperCase()

const columns = [
  {
    tag: 'On the patient',
    title: 'Histories, kept whole.',
    body: 'Every patient arrives carrying a record. We assemble it once — name, age, address, national identifier — and keep it within arm\'s reach. Searchable by code, or scanned in a single glance.',
    foot: 'Profile · Identity · Contact',
  },
  {
    tag: 'On medications',
    title: 'A ledger of every dose.',
    body: 'Each medication is recorded with its dosage, frequency, and prescriber. Past and present, side by side, in the typewritten hand of a clinical record.',
    foot: 'Active · Discontinued · Dated',
  },
  {
    tag: 'On vigilance',
    title: 'The interactions that matter.',
    body: 'Before a new drug joins the regimen, MedGuard cross-references the patient\'s active list — surfacing contraindications, toxicities, and the quiet incompatibilities a busy counter might miss.',
    foot: 'Cross-checked · Color-coded · Cautious',
  },
]

function handleGetStarted() {
  router.push(authStore.isAuthenticated ? '/dashboard' : '/login')
}
</script>

<style scoped>
.home-wrap {
  max-width: 1180px;
  margin: 0 auto;
  padding: 56px 32px 96px;
}

/* Masthead */
.masthead { text-align: center; padding-bottom: 32px; }
.masthead-meta {
  display: inline-flex; align-items: center; gap: 12px;
  border: 1px solid var(--ink);
  padding: 6px 16px;
  margin-bottom: 28px;
  background: var(--paper-warm);
}
.meta-dot { color: var(--ink-mute); }
.masthead-title {
  font-family: 'Fraunces', serif;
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
  font-family: 'Fraunces', serif;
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
  font-family: 'Fraunces', serif;
  font-size: clamp(1.5rem, 3vw, 2.2rem);
  line-height: 1.3;
  color: var(--ink);
  letter-spacing: -0.015em;
  margin: 0;
}
.hero-cta-row { display: flex; align-items: center; gap: 24px; flex-wrap: wrap; }
.hero-cta-meta {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  color: var(--ink-mute);
  letter-spacing: 0.14em;
  text-transform: uppercase;
  display: inline-flex; align-items: center; gap: 8px;
}
.hero-cta-meta .dot {
  width: 7px; height: 7px; background: var(--moss); border-radius: 50%;
  box-shadow: 0 0 0 3px rgba(63,107,74,0.18);
}

.figure-card {
  border: 1px solid var(--ink);
  background: var(--paper-warm);
  padding: 28px;
  position: relative;
}
.figure-stamp {
  position: absolute;
  top: 16px; right: 16px;
  border: 1px solid var(--amber);
  color: var(--amber);
  padding: 4px 10px;
  font-size: 0.66rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}
.figure-img {
  display: block;
  width: 80%;
  margin: 24px auto 16px;
  filter: sepia(0.4) hue-rotate(70deg) saturate(0.7) brightness(0.85);
  mix-blend-mode: multiply;
}
.figure-card figcaption {
  font-family: 'Fraunces', serif;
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
}
.column:last-child { border-right: none; }
@media (max-width: 900px) {
  .column { border-right: none; border-bottom: 1px solid var(--rule); }
  .column:last-child { border-bottom: none; }
}
.column-head {
  display: flex; gap: 14px; align-items: baseline;
  margin-bottom: 18px;
}
.column-title {
  font-family: 'Fraunces', serif;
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
