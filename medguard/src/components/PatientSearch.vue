<template>
  <section class="search-card paper-card ink-rise">
    <div class="search-head">
      <div>
        <span class="label-eyebrow">§ 01 — Intake</span>
        <h2 class="search-title">Locate a patient.</h2>
      </div>
      <div class="search-mark">
        <span class="mono-tag">FORM · A1</span>
      </div>
    </div>

    <div class="search-row">
      <label class="field-label" for="patient-code">
        <span class="field-no">Rx</span> Patient identifier
      </label>
      <div class="search-input-wrap">
        <v-text-field
          id="patient-code"
          v-model="patientCode"
          variant="plain"
          hide-details
          class="editorial-input search-input"
          placeholder="e.g. PT—00214"
          @keyup.enter="searchPatient"
        ></v-text-field>
        <v-btn
          class="btn-ink"
          :disabled="!patientCode"
          :loading="loading"
          @click="searchPatient"
        >
          Search →
        </v-btn>
      </div>
    </div>

    <div class="divider-or">
      <span class="line"></span>
      <span class="or-mark">or by other means</span>
      <span class="line"></span>
    </div>

    <div class="alt-grid">
      <button class="alt-card" @click="openQRScanner">
        <v-icon size="36" class="alt-icon">mdi-qrcode-scan</v-icon>
        <div class="alt-title">Scan QR</div>
        <div class="alt-sub mono-line">Camera · live</div>
      </button>

      <button class="alt-card" @click="uploadQR">
        <v-icon size="36" class="alt-icon">mdi-tray-arrow-up</v-icon>
        <div class="alt-title">Upload QR</div>
        <div class="alt-sub mono-line">File · static</div>
      </button>
      <input
        ref="fileInput"
        type="file"
        accept="image/*"
        class="d-none"
        tabindex="-1"
        aria-hidden="true"
        @change="onFileChange"
      />
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  loading: { type: Boolean, default: false },
})

const emit = defineEmits(['search', 'scan-qr', 'upload-qr'])
const patientCode = ref('')
const fileInput = ref(null)

const searchPatient = () => {
  if (!patientCode.value) return
  emit('search', patientCode.value)
}
const openQRScanner = () => emit('scan-qr')
const uploadQR = () => fileInput.value?.click()

const onFileChange = (event) => {
  const file = event.target.files?.[0]
  if (file) emit('upload-qr', file)
  event.target.value = '' // allow re-selecting the same file
}
</script>

<style scoped>
.search-card { padding: 32px 36px 28px; }
.search-head {
  display: flex; justify-content: space-between; align-items: flex-start;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 16px;
  margin-bottom: 24px;
}
.search-title {
  font-family: 'Fraunces', serif;
  font-size: 2.2rem;
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1;
  margin: 8px 0 0;
  color: var(--ink);
}
.search-mark .mono-tag {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.66rem;
  letter-spacing: 0.18em;
  color: var(--amber);
  border: 1px solid var(--amber);
  padding: 4px 8px;
}
.search-row { margin-bottom: 22px; }
.field-label {
  display: flex; align-items: baseline; gap: 10px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
}
.field-no {
  color: var(--amber); border: 1px solid var(--amber);
  padding: 1px 5px; font-size: 0.62rem;
}
.search-input-wrap {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 16px;
  align-items: end;
}
.search-input :deep(input) {
  font-family: 'JetBrains Mono', monospace;
  font-size: 1.05rem;
  letter-spacing: 0.04em;
}

.divider-or {
  display: flex; align-items: center; gap: 16px;
  margin: 28px 0 20px;
}
.divider-or .line {
  flex: 1; height: 1px; background: var(--rule-strong);
}
.or-mark {
  font-family: 'Fraunces', serif;
  font-style: italic;
  color: var(--ink-soft);
  font-size: 0.95rem;
}

.alt-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
@media (max-width: 560px) { .alt-grid { grid-template-columns: 1fr; } }
.alt-card {
  border: 1px solid var(--ink);
  background: var(--paper);
  padding: 22px 18px;
  text-align: left;
  cursor: pointer;
  transition: background 0.25s ease, transform 0.25s ease;
  display: flex; flex-direction: column; gap: 6px;
}
.alt-card:hover {
  background: var(--ink); color: var(--paper-warm);
  transform: translate(-2px, -2px);
  box-shadow: 4px 4px 0 0 var(--amber);
}
.alt-icon { color: var(--amber); }
.alt-card:hover .alt-icon { color: var(--amber-soft); }
.alt-title {
  font-family: 'Fraunces', serif;
  font-size: 1.4rem;
  font-weight: 450;
  margin-top: 6px;
}
.alt-sub { font-size: 0.7rem; color: var(--ink-mute); }
.alt-card:hover .alt-sub { color: var(--paper-deep); }
</style>
