<template>
  <div class="dash-wrap">
    <!-- Page header -->
    <header class="dash-head ink-rise">
      <div>
        <span class="label-eyebrow">§ Patient Ledger</span>
        <h1 class="dash-title">The Counter.</h1>
      </div>
      <div class="dash-meta">
        <div class="mono-line">SESSION {{ sessionId }}</div>
        <div class="mono-line">{{ today }}</div>
      </div>
    </header>

    <div class="dash-grid">
      <!-- Search column -->
      <div class="dash-col search-col">
        <PatientSearch
          :loading="loading"
          @search="handleSearch"
          @scan-qr="handleQRScan"
          @upload-qr="handleQRUpload"
        />
        <div v-if="errorMessage" class="error-strip mono-line ink-rise">
          ⚠ {{ errorMessage }}
        </div>
        <div v-if="feedback && !patientStore.patient" class="error-strip notice-strip mono-line ink-rise">
          {{ feedback }}
        </div>
      </div>

      <!-- Empty state when no patient -->
      <div v-if="!patientStore.patient" class="dash-col empty-col ink-rise delay-2">
        <div class="empty-card">
          <div class="empty-stamp">AWAITING INTAKE</div>
          <div class="empty-figure">⌖</div>
          <p class="empty-text">
            No patient currently <em>on the counter.</em><br />
            Enter an identifier or present a QR to retrieve a record.
          </p>
        </div>
      </div>
    </div>

    <!-- Patient panel -->
    <section v-if="patientStore.patient" class="patient-panel ink-rise delay-2">
      <!-- Sidebar -->
      <aside class="patient-aside">
        <div class="patient-card">
          <div class="patient-avatar">
            <span class="font-display avatar-letter">{{ initials }}</span>
          </div>
          <div class="patient-name">{{ patientStore.patient.name }}</div>
          <div class="mono-line patient-tag">PT—{{ patientStore.patient.nationalId || '—' }}</div>
        </div>

        <nav class="tab-nav">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            class="tab-btn"
            :class="{ 'active-btn': activeTab === tab.key }"
            @click="activeTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </nav>
      </aside>

      <!-- Content -->
      <article class="patient-main">
        <!-- Profile -->
        <div v-if="activeTab === 'profile'" class="content-block">
          <div class="block-head">
            <span class="section-no">§ 02</span>
            <span class="label-eyebrow">Patient profile</span>
          </div>
          <h2 class="block-title">{{ patientStore.patient.name }}</h2>
          <p class="block-lede">
            On record since the patient's most recent intake. All fields below have been
            verified against the national registry.
          </p>

          <dl class="ledger-dl">
            <div class="dl-row"><dt>Name</dt><dd>{{ patientStore.patient.name }}</dd></div>
            <div class="dl-row"><dt>Age</dt><dd>{{ patientStore.patient.age }}</dd></div>
            <div class="dl-row"><dt>Sex</dt><dd>{{ patientStore.patient.sex }}</dd></div>
            <div class="dl-row"><dt>Date of Birth</dt><dd>{{ patientStore.patient.dateOfBirth }}</dd></div>
            <div class="dl-row"><dt>Address</dt><dd>{{ patientStore.patient.address }}</dd></div>
            <div class="dl-row"><dt>Contact</dt><dd>{{ patientStore.patient.contactNumber }}</dd></div>
            <div class="dl-row"><dt>National ID</dt><dd>{{ patientStore.patient.nationalId }}</dd></div>
          </dl>
        </div>

        <!-- Medication history -->
        <div v-if="activeTab === 'medication'" class="content-block">
          <div class="block-head">
            <span class="section-no">§ 03</span>
            <span class="label-eyebrow">Medication ledger</span>
          </div>
          <h2 class="block-title">Prescribed, past &amp; present.</h2>

          <div class="scrollable-content">
            <table v-if="patientStore.patient.medications && patientStore.patient.medications.length" class="ledger-table">
              <thead>
                <tr>
                  <th>Medication</th>
                  <th>Dosage</th>
                  <th>Frequency</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Prescriber</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(med, i) in patientStore.patient.medications" :key="i">
                  <td class="med-name">{{ med.name }}</td>
                  <td>{{ med.dosage }}</td>
                  <td>{{ med.frequency }}</td>
                  <td>{{ med.startDate || '—' }}</td>
                  <td>
                    <span :class="med.endDate ? 'pill-end' : 'pill-active'">
                      {{ med.endDate || 'Ongoing' }}
                    </span>
                  </td>
                  <td><em>{{ med.prescriber || 'Unknown' }}</em></td>
                </tr>
              </tbody>
            </table>
            <div v-else class="empty-inline">
              <v-icon size="32" color="primary">mdi-pill-off</v-icon>
              <p class="mt-2 mono-line">No medication on record.</p>
            </div>
          </div>
        </div>

        <!-- Interaction -->
        <div v-if="activeTab === 'interaction'" class="content-block">
          <div class="block-head">
            <span class="section-no">§ 04</span>
            <span class="label-eyebrow">Interaction analysis</span>
          </div>
          <h2 class="block-title">A second pair of eyes.</h2>

          <div class="scrollable-content">
            <!-- Active medications -->
            <div class="sub-block">
              <div class="sub-head">
                <span class="label-eyebrow">Active regimen</span>
                <span class="mono-line">{{ getCurrentMedications().length }} on record</span>
              </div>
              <div v-if="getCurrentMedications().length" class="chip-row">
                <v-chip
                  v-for="(med, i) in getCurrentMedications()"
                  :key="i"
                  class="ma-1"
                >
                  {{ med.name }} <span class="chip-dose">· {{ med.dosage }}</span>
                </v-chip>
              </div>
              <p v-else class="empty-text mono-line">No current medications.</p>
            </div>

            <!-- Compatibility -->
            <div class="sub-block">
              <div class="sub-head">
                <span class="label-eyebrow">Cross-check with another drug</span>
              </div>

              <v-autocomplete
                v-model="selectedDrug"
                :items="availableDrugs"
                no-filter
                @update:search="onDrugSearch"
                variant="plain"
                hide-details
                auto-select-first
                class="editorial-input drug-select"
                placeholder="Type a drug, generic, or brand name…"
              ></v-autocomplete>

              <p class="reference-note mono-line">
                Reference lookup against published DDInter 2.0 data — not generated clinical advice.
              </p>

              <div v-if="selectedDrug && drugInteractionsByMedication.length > 0" class="results-stack">
                <h3 class="results-title">Potential interactions detected.</h3>

                <div v-for="(group, gi) in drugInteractionsByMedication" :key="gi" class="result-group">
                  <div class="result-group-head">
                    <span class="font-display">{{ group.medicationName }}</span>
                    <span class="mono-line">{{ group.dosage }}</span>
                  </div>

                  <div
                    v-for="(interaction, idx) in group.interactions"
                    :key="idx"
                    class="severity-block"
                    :class="severityClass(interaction)"
                  >
                    <div class="severity-head">
                      <v-icon :color="interaction.severity === 'critical' ? 'error' : (interaction.severity === 'caution' ? 'warning' : 'success')">
                        {{ interaction.severity === 'critical' ? 'mdi-alert-octagon' : (interaction.severity === 'caution' ? 'mdi-alert' : 'mdi-check-decagram') }}
                      </v-icon>
                      <h4>{{ group.medicationName }} <span class="amp">+</span> {{ selectedDrug }}</h4>
                      <span class="severity-tag mono-line">{{ interaction.severity.toUpperCase() }}</span>
                    </div>
                    <div v-if="interaction.class_name_1 || interaction.class_name_2" class="class-tags">
                      <span v-if="interaction.class_name_1" class="class-tag mono-line">
                        {{ interaction.drug_1 }} · {{ interaction.class_atc_1 }} {{ interaction.class_name_1 }}
                      </span>
                      <span v-if="interaction.class_name_2" class="class-tag mono-line">
                        {{ interaction.drug_2 }} · {{ interaction.class_atc_2 }} {{ interaction.class_name_2 }}
                      </span>
                    </div>
                    <dl class="severity-detail">
                      <div><dt>Severity</dt><dd>{{ interaction.severity }}</dd></div>
                      <div><dt>DDInter level</dt><dd>{{ interaction.level }}</dd></div>
                      <div v-if="interaction.mechanism"><dt>Mechanism</dt><dd><em>{{ interaction.mechanism }}</em></dd></div>
                      <div><dt>Source</dt><dd class="mono-line">DDInter 2.0</dd></div>
                    </dl>
                  </div>
                </div>
              </div>

              <div v-else-if="selectedDrug && getCurrentMedications().length > 0" class="cleared-note">
                <v-icon size="24" color="success">mdi-check-decagram</v-icon>
                <span>No interactions detected with current regimen.</span>
              </div>

              <div v-else-if="selectedDrug && getCurrentMedications().length === 0" class="cleared-note muted">
                <v-icon size="24" color="info">mdi-information-outline</v-icon>
                <span>No active regimen to cross-check against.</span>
              </div>

              <!-- Add to regimen — shown whenever the candidate is cleared -->
              <div v-if="canAdd" class="add-med-block">
                <span class="label-eyebrow">→ Cleared for addition</span>
                <h3 class="results-title mt-2">Add to regimen.</h3>
                <div class="add-med-row">
                  <v-text-field
                    v-model="newMedicationDosage"
                    variant="plain"
                    hide-details
                    class="editorial-input"
                    placeholder="Dosage (e.g. 500mg twice daily)"
                  ></v-text-field>
                  <v-btn
                    class="btn-amber"
                    :disabled="!newMedicationDosage"
                    @click="addMedication"
                  >
                    Inscribe →
                  </v-btn>
                </div>
              </div>

              <div v-if="feedback" class="cleared-note mt-4">
                <v-icon size="24" color="success">mdi-feather</v-icon>
                <span>{{ feedback }}</span>
              </div>
            </div>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup>
import { ref, onUnmounted, computed, watch } from 'vue'
import { useInteractionsStore, usePatientStore } from '@/stores/store.js'
import { decodeQrFile } from '@/util/qr'
import PatientSearch from '@/components/PatientSearch.vue'

// Named so App.vue's <keep-alive :exclude> can drop this view (see onUnmounted below).
defineOptions({ name: 'Dashboard' })

const interactionsStore = useInteractionsStore()
const patientStore = usePatientStore()
const loading = ref(false)
const errorMessage = ref('')
const feedback = ref('')
const activeTab = ref('profile')
const selectedDrug = ref(null)
const newMedicationDosage = ref('')

const tabs = [
  { key: 'profile', label: 'Profile' },
  { key: 'medication', label: 'Medication history' },
  { key: 'interaction', label: 'Interaction analysis' },
]

const today = new Date().toLocaleDateString('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric',
}).toUpperCase()

const sessionId = '#' + Math.floor(1000 + Math.random() * 8999)

const initials = computed(() => {
  const name = patientStore.patient?.name || '?'
  return name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase()
})

const getCurrentMedications = () => {
  if (!patientStore.patient || !patientStore.patient.medications) return []
  return patientStore.patient.medications.filter(med => !med.endDate)
}

const availableDrugs = computed(() => interactionsStore.drugs)

// Re-check interactions whenever the candidate drug changes: ask the server for
// interactions among the candidate + the active regimen.
watch(selectedDrug, async (drug) => {
  feedback.value = ''
  if (!drug) {
    interactionsStore.interactions = []
    return
  }
  const activeNames = getCurrentMedications().map(m => m.name)
  try {
    await interactionsStore.checkInteractions([drug, ...activeNames])
  } catch (error) {
    errorMessage.value = `Interaction check failed: ${error.message}`
  }
})

const drugInteractionsByMedication = computed(() => {
  if (!selectedDrug.value || !interactionsStore.interactions) return []
  const currentMeds = getCurrentMedications()
  if (!currentMeds.length) return []
  const result = []
  currentMeds.forEach(medication => {
    const medicationName = medication.name
    const interactions = interactionsStore.interactions.filter(i =>
      (i.drug_1 === selectedDrug.value && i.drug_2 === medicationName) ||
      (i.drug_2 === selectedDrug.value && i.drug_1 === medicationName)
    )
    if (interactions.length > 0) {
      result.push({ medicationName, dosage: medication.dosage, interactions })
    }
  })
  return result
})

const severityClass = (interaction) => {
  if (interaction.severity === 'critical') return 'danger'
  if (interaction.severity === 'caution') return 'warn'
  return ''
}

// True when nothing blocks adding the candidate: no critical/caution findings
// against the active regimen (covers both "all compatible" and "no interactions").
const canAdd = computed(() => {
  if (!selectedDrug.value) return false
  const all = drugInteractionsByMedication.value.flatMap(g => g.interactions)
  return all.every(i => i.severity === 'compatible')
})

const handleSearch = async (code) => {
  loading.value = true
  errorMessage.value = ''
  feedback.value = ''
  selectedDrug.value = null
  try {
    await patientStore.fetchPatientByCode(code)
  } catch (error) {
    errorMessage.value = `Patient not found: ${error.message}`
  } finally {
    loading.value = false
  }
}

// Debounced server-side drug search feeding the cross-check autocomplete.
let searchTimer = null
const onDrugSearch = (q) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    if (q && q.trim()) interactionsStore.searchDrugs(q)
  }, 200)
}

const handleQRScan = () => {
  feedback.value = 'Live camera scanning is not yet available — upload a QR image instead.'
}

const handleQRUpload = async (file) => {
  errorMessage.value = ''
  feedback.value = ''
  try {
    const code = await decodeQrFile(file)
    await handleSearch(code)
  } catch (error) {
    errorMessage.value = error.message
  }
}

const addMedication = async () => {
  if (!patientStore.patient || !selectedDrug.value || !newMedicationDosage.value) return
  try {
    await patientStore.addMedication({
      drug: selectedDrug.value,
      dosage: newMedicationDosage.value,
    })
    feedback.value = `${selectedDrug.value} added to ${patientStore.patient.name}'s ledger.`
    newMedicationDosage.value = ''
    selectedDrug.value = null
    activeTab.value = 'medication'
  } catch (error) {
    errorMessage.value = `Could not add medication: ${error.message}`
  }
}

// Clear the loaded patient (and last interaction result) when leaving the dashboard
// so a previous patient's PII isn't left on a shared counter terminal.
onUnmounted(() => {
  patientStore.clearPatient()
  interactionsStore.interactions = []
})
</script>

<style scoped>
.dash-wrap {
  max-width: 1240px;
  margin: 0 auto;
  padding: 48px 32px 96px;
}

/* Header */
.dash-head {
  display: flex; justify-content: space-between; align-items: flex-end;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 18px;
  margin-bottom: 36px;
  gap: 24px; flex-wrap: wrap;
}
.dash-title {
  font-family: 'Fraunces', serif;
  font-variation-settings: "opsz" 144, "SOFT" 70, "WONK" 1;
  font-size: clamp(2.4rem, 6vw, 4.4rem);
  font-weight: 400;
  letter-spacing: -0.035em;
  line-height: 1;
  margin: 6px 0 0;
}
.dash-meta { text-align: right; }
.dash-meta .mono-line { font-size: 0.74rem; }

/* Grid */
.dash-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 36px;
  align-items: start;
}
@media (max-width: 880px) { .dash-grid { grid-template-columns: 1fr; } }

.error-strip {
  margin-top: 14px;
  border: 1px solid var(--crimson);
  background: #F6E5E2;
  color: var(--crimson);
  padding: 10px 14px;
  font-size: 0.8rem;
}
.notice-strip {
  border-color: var(--amber);
  background: #FBF1E2;
  color: var(--amber);
}

/* Empty */
.empty-col { min-height: 320px; }
.empty-card {
  border: 1px dashed var(--ink);
  padding: 40px 28px;
  background: var(--paper-warm);
  text-align: center;
  height: 100%;
  display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 18px;
  position: relative;
}
.empty-stamp {
  position: absolute;
  top: 20px; left: 20px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.66rem;
  letter-spacing: 0.18em;
  color: var(--amber);
  border: 1px solid var(--amber);
  padding: 3px 8px;
  transform: rotate(-3deg);
}
.empty-figure {
  font-size: 4.5rem;
  color: var(--ink);
  font-family: 'Fraunces', serif;
  line-height: 1;
}
.empty-text {
  font-family: 'Fraunces', serif;
  font-style: italic;
  font-size: 1.05rem;
  color: var(--ink-soft);
  max-width: 320px;
  margin: 0;
}
.empty-text em { color: var(--amber); }
.reference-note {
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  color: var(--ink-mute);
  margin: 10px 0 0;
}
.class-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0 4px;
}
.class-tag {
  font-size: 0.62rem;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  border: 1px solid var(--ink-mute);
  padding: 2px 7px;
}

/* Patient panel */
.patient-panel {
  margin-top: 48px;
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 0;
  border: 1px solid var(--ink);
  background: var(--paper-warm);
}
@media (max-width: 880px) { .patient-panel { grid-template-columns: 1fr; } }

.patient-aside {
  border-right: 1px solid var(--ink);
  padding: 28px 24px;
  display: flex; flex-direction: column;
}
@media (max-width: 880px) { .patient-aside { border-right: none; border-bottom: 1px solid var(--ink); } }

.patient-card {
  text-align: center;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 22px;
  margin-bottom: 22px;
}
.patient-avatar {
  width: 84px; height: 84px;
  border: 1px solid var(--ink);
  background: var(--ink);
  color: var(--paper-warm);
  display: inline-flex; align-items: center; justify-content: center;
  margin-bottom: 12px;
  position: relative;
}
.patient-avatar::after {
  content: ""; position: absolute; inset: 4px;
  border: 1px solid var(--amber);
}
.avatar-letter {
  font-family: 'Fraunces', serif;
  font-size: 2rem;
  font-weight: 400;
}
.patient-name {
  font-family: 'Fraunces', serif;
  font-size: 1.4rem;
  letter-spacing: -0.02em;
  line-height: 1.1;
}
.patient-tag { font-size: 0.7rem; margin-top: 4px; color: var(--ink-mute); }

.tab-nav { display: flex; flex-direction: column; }
.tab-btn {
  font-family: 'JetBrains Mono', monospace !important;
  font-size: 0.74rem !important;
}

.patient-main { padding: 36px 40px; min-height: 460px; }
@media (max-width: 560px) { .patient-main { padding: 28px 22px; } }

.block-head {
  display: flex; gap: 12px; align-items: baseline;
  margin-bottom: 10px;
}
.block-title {
  font-family: 'Fraunces', serif;
  font-variation-settings: "opsz" 144, "SOFT" 50;
  font-size: clamp(1.8rem, 3.6vw, 2.6rem);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.05;
  margin: 0 0 18px;
}
.block-lede {
  font-family: 'Fraunces', serif;
  font-style: italic;
  color: var(--ink-soft);
  font-size: 1rem;
  margin: 0 0 22px;
  max-width: 580px;
  border-bottom: 1px solid var(--rule);
  padding-bottom: 18px;
}

/* Definition list */
.ledger-dl { margin: 0; }
.dl-row {
  display: grid;
  grid-template-columns: 180px 1fr;
  gap: 16px;
  padding: 14px 0;
  border-bottom: 1px solid var(--rule);
}
.dl-row:last-child { border-bottom: 1px solid var(--ink); }
.dl-row dt {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
  padding-top: 2px;
}
.dl-row dd {
  font-family: 'Fraunces', serif;
  font-size: 1.15rem;
  color: var(--ink);
  margin: 0;
}

/* Med table tweaks */
.med-name { font-family: 'Fraunces', serif; font-size: 1.05rem; }
.pill-active {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  color: var(--moss);
  border: 1px solid var(--moss);
  padding: 2px 8px;
  letter-spacing: 0.1em;
}
.pill-end {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.78rem;
  color: var(--ink-mute);
}

/* Sub-blocks */
.sub-block {
  border-top: 1px solid var(--rule);
  padding-top: 22px;
  margin-top: 22px;
}
.sub-block:first-child { border-top: none; padding-top: 0; margin-top: 0; }
.sub-head {
  display: flex; justify-content: space-between; align-items: baseline;
  margin-bottom: 14px;
}
.chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
.chip-dose { color: var(--ink-mute); }

.drug-select :deep(.v-field__input) {
  font-family: 'JetBrains Mono', monospace;
  font-size: 1rem;
}

.results-stack { margin-top: 24px; }
.results-title {
  font-family: 'Fraunces', serif;
  font-size: 1.3rem;
  font-weight: 450;
  margin: 0 0 14px;
  color: var(--ink);
}
.result-group { margin-bottom: 18px; }
.result-group-head {
  display: flex; justify-content: space-between; align-items: baseline;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 8px;
  margin-bottom: 10px;
}
.result-group-head .font-display {
  font-family: 'Fraunces', serif;
  font-size: 1.3rem;
  letter-spacing: -0.015em;
}
.severity-head {
  display: flex; align-items: center; gap: 10px;
  margin-bottom: 10px;
}
.severity-head h4 {
  font-family: 'Fraunces', serif;
  font-size: 1.1rem;
  font-weight: 450;
  margin: 0;
  flex: 1;
}
.severity-head .amp { color: var(--amber); font-style: italic; }
.severity-tag {
  font-size: 0.62rem;
  letter-spacing: 0.2em;
  padding: 2px 8px;
  border: 1px solid currentColor;
}
.severity-block.danger .severity-tag { color: var(--crimson); }
.severity-block.warn .severity-tag { color: var(--amber); }
.severity-block:not(.warn):not(.danger) .severity-tag { color: var(--moss); }

.severity-detail { margin: 0; display: grid; gap: 8px; }
.severity-detail > div { display: grid; grid-template-columns: 110px 1fr; gap: 14px; }
.severity-detail dt {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.66rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
  padding-top: 3px;
}
.severity-detail dd {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--ink);
}

.add-med-block {
  margin-top: 22px;
  border: 1px solid var(--moss);
  background: #EEF3EC;
  padding: 22px 24px;
}
.add-med-row {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 16px;
  align-items: end;
  margin-top: 12px;
}

.cleared-note {
  display: flex; align-items: center; gap: 10px;
  border: 1px solid var(--moss);
  background: #EEF3EC;
  color: var(--moss);
  padding: 14px 16px;
  margin-top: 18px;
  font-family: 'Fraunces', serif;
  font-style: italic;
  font-size: 1rem;
}
.cleared-note.muted {
  border-color: var(--rule-strong);
  background: var(--paper-deep);
  color: var(--ink-soft);
}

.empty-inline {
  border-top: 1px solid var(--rule);
  border-bottom: 1px solid var(--rule);
  padding: 28px;
  text-align: center;
}
</style>
