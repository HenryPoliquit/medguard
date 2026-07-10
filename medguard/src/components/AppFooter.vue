<template>
  <v-footer app color="transparent" class="footer-shell px-6 px-md-10 py-6">
    <div class="footer-row">
      <div class="footer-col">
        <div class="label-eyebrow mb-2">Colophon</div>
        <div class="font-display footer-mark">MedGuard</div>
        <div class="mono-line mt-2">Est. {{ new Date().getFullYear() }} — Pharmaceutical Ledger No. 01</div>
      </div>

      <div class="footer-col">
        <div class="label-eyebrow mb-2">Set in</div>
        <div class="mono-line">Fraunces · Inter Tight · JetBrains Mono</div>
        <div class="mono-line mt-1">Printed on bone, in forest ink.</div>
      </div>

      <div class="footer-col footer-icons">
        <div class="label-eyebrow mb-2">Correspondence</div>
        <div class="d-flex" style="gap:14px;">
          <a v-for="icon in icons" :key="icon" href="#" class="footer-icon" @click.prevent>
            <v-icon size="18">{{ icon }}</v-icon>
          </a>
        </div>
      </div>
    </div>

    <div class="footer-rule"></div>
    <div class="footer-bottom">
      <span class="mono-line">© {{ new Date().getFullYear() }} · MedGuard / All Rights Reserved</span>
      <span class="mono-line">§ Vol. I · Issue I</span>
    </div>
  </v-footer>
</template>

<script setup>
const icons = ['mdi-twitter', 'mdi-linkedin', 'mdi-instagram', 'mdi-email-outline']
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
  grid-template-columns: 1.2fr 1fr 1fr;
  gap: 32px;
  width: 100%;
}
@media (max-width: 720px) {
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
