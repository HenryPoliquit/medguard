<template>
  <v-footer color="transparent" class="footer-shell px-6 px-md-10 py-8">
    <div class="footer-row">
      <div class="footer-col">
        <div class="footer-brand">
          <BrandMark :size="30" variant="on-ink" />
          <span class="brand-word footer-mark">{{ site.name }}</span>
        </div>
        <p class="footer-line footer-tagline">
          A drug-interaction reference for healthcare professionals, since {{ site.establishedYear }}.
        </p>
      </div>

      <nav
        v-for="group in footerLinks"
        :key="group.title"
        class="footer-col"
        :aria-label="group.title"
      >
        <div class="footer-heading">{{ group.title }}</div>
        <ul class="footer-list">
          <li v-for="link in group.links" :key="link.to">
            <router-link :to="link.to" class="footer-link">{{ link.label }}</router-link>
          </li>
        </ul>
      </nav>

      <div class="footer-col footer-icons">
        <div class="footer-heading">Contact</div>
        <a :href="`mailto:${site.contactEmail}`" class="footer-email footer-line">
          {{ site.contactEmail }}
        </a>
        <div class="footer-socials">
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
      <span class="footer-line">© {{ year }} {{ site.legalEntity }}</span>
    </div>
  </v-footer>
</template>

<script setup>
import { site, footerLinks, socials } from '@/config/site'
import BrandMark from '@/components/BrandMark.vue'

const year = new Date().getFullYear()
</script>

<style scoped>
.footer-shell {
  border-top: 3px solid var(--mark);
  background-color: var(--ink) !important;
  color: var(--surface-page);
  flex-direction: column;
  align-items: stretch !important;
}
.footer-heading { margin-bottom: var(--space-2); font-size: var(--step-small); font-weight: 700; color: var(--surface-page); }
.footer-row {
  display: grid;
  grid-template-columns: 1.4fr 1fr 1fr 1.2fr;
  gap: var(--space-6);
  width: 100%;
}
@media (max-width: 860px) {
  .footer-row { grid-template-columns: 1fr 1fr; gap: var(--space-6); }
}
@media (max-width: 520px) {
  .footer-row { grid-template-columns: 1fr; gap: var(--space-5); }
}
.footer-brand { display: flex; align-items: center; gap: var(--space-3); }
.footer-mark { font-size: var(--step-section); color: var(--surface-page); }
.footer-line {
  font-family: var(--font-body);
  font-size: var(--step-caption);
  color: var(--on-ink-muted);
}
.footer-tagline { margin: var(--space-2) 0 0; }
.footer-socials { display: flex; gap: var(--space-3); margin-top: var(--space-3); }
.footer-list { list-style: none; padding: 0; margin: 0; display: grid; gap: var(--space-2); }
.footer-link {
  font-family: var(--font-body);
  font-size: var(--step-small);
  color: var(--on-ink-muted);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: border-color var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
}
.footer-link:hover { color: var(--surface-page); border-bottom-color: var(--mark-light); }
.footer-email {
  color: var(--surface-page);
  text-decoration: none;
  border-bottom: 1px solid rgba(250, 251, 254, 0.3);
}
.footer-email:hover { border-bottom-color: var(--mark-light); }
.footer-icon {
  width: 36px; height: 36px;
  border: 1px solid rgba(250, 251, 254, 0.35);
  border-radius: var(--radius);
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--on-ink-muted);
  transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out),
    border-color var(--dur-fast) var(--ease-out);
}
.footer-icon:hover { background: var(--mark-tint); color: var(--ink); border-color: var(--mark-tint); }
.footer-rule {
  border-top: 1px solid rgba(250, 251, 254, 0.2);
  margin-top: var(--space-5);
  width: 100%;
}
.footer-bottom {
  display: flex; justify-content: space-between; margin-top: var(--space-4); width: 100%;
  gap: var(--space-4); flex-wrap: wrap;
}
</style>
