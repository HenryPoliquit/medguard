<template>
  <v-footer color="transparent" class="footer-shell px-6 px-md-10 py-8">
    <div class="footer-row">
      <div class="footer-col">
        <div class="label-eyebrow mb-2">Colophon</div>
        <div class="font-display footer-mark">{{ site.name }}</div>
        <div class="mono-line mt-2">
          Est. {{ site.establishedYear }} — Pharmaceutical Ledger {{ site.ledgerNo }}
        </div>
        <div class="mono-line mt-1">Set in {{ site.typefaces }}.</div>
      </div>

      <nav
        v-for="group in footerLinks"
        :key="group.title"
        class="footer-col"
        :aria-label="group.title"
      >
        <div class="label-eyebrow mb-2">{{ group.title }}</div>
        <ul class="footer-list">
          <li v-for="link in group.links" :key="link.to">
            <router-link :to="link.to" class="footer-link">{{ link.label }}</router-link>
          </li>
        </ul>
      </nav>

      <div class="footer-col footer-icons">
        <div class="label-eyebrow mb-2">Correspondence</div>
        <a :href="`mailto:${site.contactEmail}`" class="footer-email mono-line">
          {{ site.contactEmail }}
        </a>
        <div class="d-flex mt-3" style="gap:14px;">
          <a
            v-for="s in socials"
            :key="s.label"
            :href="s.href"
            class="footer-icon"
            :aria-label="s.label"
            :target="s.href.startsWith('http') ? '_blank' : undefined"
            :rel="s.href.startsWith('http') ? 'noopener' : undefined"
          >
            <v-icon size="18" aria-hidden="true">{{ s.icon }}</v-icon>
          </a>
        </div>
      </div>
    </div>

    <div class="footer-rule"></div>
    <div class="footer-bottom">
      <span class="mono-line">© {{ year }} · {{ site.legalEntity }} / All rights reserved</span>
      <span class="mono-line">§ {{ site.volume }} · {{ site.issue }}</span>
    </div>
  </v-footer>
</template>

<script setup>
import { site, footerLinks, socials } from '@/config/site'

const year = new Date().getFullYear()
</script>

<style scoped>
.footer-shell {
  border-top: 1px solid var(--ink);
  background-color: var(--paper-deep) !important;
  flex-direction: column;
  align-items: stretch !important;
}
.footer-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr 1.2fr;
  gap: 32px;
  width: 100%;
}
@media (max-width: 860px) {
  .footer-row { grid-template-columns: 1fr 1fr; gap: 28px; }
}
@media (max-width: 520px) {
  .footer-row { grid-template-columns: 1fr; gap: 24px; }
}
.footer-mark {
  font-family: 'Fraunces', serif;
  font-size: 2rem;
  letter-spacing: -0.02em;
  color: var(--ink);
  line-height: 1;
}
.mono-line {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.74rem;
  color: var(--ink-soft);
  letter-spacing: 0.02em;
}
.footer-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.footer-link {
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.9rem;
  color: var(--ink);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s ease, color 0.2s ease;
}
.footer-link:hover { color: var(--amber); border-bottom-color: var(--amber); }
.footer-email {
  color: var(--ink);
  text-decoration: none;
  border-bottom: 1px solid var(--rule-strong);
}
.footer-email:hover { color: var(--amber); border-bottom-color: var(--amber); }
.footer-icon {
  width: 36px; height: 36px;
  border: 1px solid var(--ink);
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--ink);
  transition: background 0.25s ease, color 0.25s ease;
}
.footer-icon:hover { background: var(--ink); color: var(--paper-warm); }
.footer-rule {
  border-top: 1px solid var(--ink);
  margin-top: 24px;
  width: 100%;
}
.footer-bottom {
  display: flex; justify-content: space-between; margin-top: 14px; width: 100%;
  gap: 16px; flex-wrap: wrap;
}
</style>
