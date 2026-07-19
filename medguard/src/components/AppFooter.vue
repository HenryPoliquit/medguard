<template>
  <v-footer color="transparent" class="footer-shell px-6 px-md-10 py-8">
    <div class="footer-row">
      <div class="footer-col">
        <div class="font-display footer-mark">{{ site.name }}</div>
        <div class="mono-line mt-2">
          A drug-interaction reference for pharmacists · Est. {{ site.establishedYear }}
        </div>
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
        <div class="label-eyebrow mb-2">Contact</div>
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
      <span class="mono-line">© {{ year }} · {{ site.legalEntity }} · All rights reserved</span>
    </div>
  </v-footer>
</template>

<script setup>
import { site, footerLinks, socials } from '@/config/site'

const year = new Date().getFullYear()
</script>

<style scoped>
.footer-shell {
  border-top: 3px solid var(--amber);
  background-color: var(--forest) !important;
  color: var(--paper);
  flex-direction: column;
  align-items: stretch !important;
}
.footer-shell .label-eyebrow { color: var(--amber-soft); }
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
  color: var(--paper-warm);
  line-height: 1;
}
.mono-line {
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.82rem;
  color: rgba(244, 239, 230, 0.65);
  letter-spacing: 0.01em;
}
.footer-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.footer-link {
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.9rem;
  color: var(--paper-deep);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s ease, color 0.2s ease;
}
.footer-link:hover { color: var(--amber-soft); border-bottom-color: var(--amber-soft); }
.footer-email {
  color: var(--paper-warm);
  text-decoration: none;
  border-bottom: 1px solid rgba(244, 239, 230, 0.3);
}
.footer-email:hover { color: var(--amber-soft); border-bottom-color: var(--amber-soft); }
.footer-icon {
  width: 36px; height: 36px;
  border: 1px solid rgba(244, 239, 230, 0.35);
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--paper-deep);
  transition: background 0.25s ease, color 0.25s ease, border-color 0.25s ease;
}
.footer-icon:hover { background: var(--amber); color: var(--forest); border-color: var(--amber); }
.footer-rule {
  border-top: 1px solid rgba(244, 239, 230, 0.2);
  margin-top: 24px;
  width: 100%;
}
.footer-bottom {
  display: flex; justify-content: space-between; margin-top: 14px; width: 100%;
  gap: 16px; flex-wrap: wrap;
}
</style>
