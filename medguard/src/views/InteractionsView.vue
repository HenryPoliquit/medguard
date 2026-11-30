<template>
  <div>
    <div class="page-wide check-page">
      <PageHeader
        title="Check medicines together"
        description="Each pair is looked up in DDInter."
      />

      <div class="check-worktable">
        <div class="check-bench">
          <ReferenceNote variant="block" class="check-note" />

          <div class="bench-tabs" role="tablist" aria-label="How to add medicines">
            <button
              id="tab-pick" type="button" role="tab" aria-controls="panel-pick"
              :aria-selected="mode === 'pick'" @click="mode = 'pick'"
            >Pick medicines<span v-if="drugs.length" class="tab-count">{{ drugs.length }}</span></button>
            <button
              id="tab-paste" type="button" role="tab" aria-controls="panel-paste"
              :aria-selected="mode === 'paste'" @click="mode = 'paste'"
            >Paste a prescription</button>
          </div>

          <!-- Fills an editable list: what the parser missed is the pharmacist's to add. -->
          <div v-show="mode === 'paste'" id="panel-paste" role="tabpanel" aria-labelledby="tab-paste">
            <div class="rx-sheet">
              <textarea
                id="rx-paste"
                v-model="pasteText"
                rows="5"
                aria-label="Prescription text"
                placeholder="Paste the prescription here.&#10;Doses and times can stay in."
              ></textarea>
              <div class="rx-foot">
                <p class="paste-hint" role="status">{{ pasteNote || PASTE_HINT }}</p>
                <button
                  type="button"
                  class="btn-primary rx-fill"
                  :disabled="!pasteText.trim() || pasting"
                  @click="fillFromPaste"
                >
                  {{ pasting ? 'Reading…' : 'Fill the medicines' }}
                </button>
              </div>
            </div>
          </div>

          <div v-show="mode === 'pick'" id="panel-pick" role="tabpanel" aria-labelledby="tab-pick">
            <!-- The parser never lists unmatched words: a dose is not a missed medicine. -->
            <div v-if="read" class="readback">
              <div class="readback-head">
                <span>What MedGuard read</span>
                <IconButton class="readback-edit" :icon="mdiPencilOutline" label="Edit the text" @click="mode = 'paste'" />
                <IconButton class="readback-close" :icon="mdiClose" label="Dismiss what MedGuard read" tip="Dismiss" @click="read = null" />
              </div>
              <p class="readback-text"><template v-for="(seg, i) in read" :key="i"><mark v-if="seg.kind" :class="seg.kind === 'pick' ? 'is-pick' : 'hl'">{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template></p>
              <p class="readback-check">Check the medicines below against the prescription.</p>
            </div>

            <div class="slot-stack">
              <MedicineSlot
                v-for="(slot, i) in slots"
                :key="slot.id"
                v-model="slot.name"
                v-model:label="slot.label"
                v-model:detail="slot.detail"
                v-model:note="slot.note"
                :query="slot.query"
                :index="i"
                :removable="slots.length > 2"
                :exclude="drugs.filter((n) => n !== slot.name)"
                @remove="removeSlot(slot.id)"
              />
            </div>

            <a
              v-if="interactionsStore.hasResult && listed.length && !(isPhone && findingsInView)"
              href="#findings"
              class="bench-summary no-print"
            >
              <SeverityCounts :interactions="listed" />
              <span class="bench-go">{{ isPhone ? 'Findings' : 'See the findings' }}<v-icon v-if="isPhone" :icon="mdiChevronRight" size="20" aria-hidden="true" /></span>
            </a>

            <IconButton
              class="add-slot is-framed" :icon="mdiPlus" label="Add another medicine"
              :disabled="slots.length >= MAX_SLOTS" @click="addSlot"
            />

            <p v-if="slots.length >= MAX_SLOTS" class="slot-note">
              Up to {{ MAX_SLOTS }} medicines at a time.
            </p>
          </div>
        </div>

        <div id="findings" ref="findingsEl" class="check-readout">
          <FailedState
            v-if="interactionsStore.error"
            :error="interactionsStore.failure"
            kept="Nothing was checked, and your medicines are still here."
            @retry="recheck"
          />

          <EmptyState v-else-if="!showReadout">
            <template v-if="onlyName">{{ onlyName }} is on the list. Add one more and MedGuard checks them together.</template>
            <template v-else>Add two or more medicines and MedGuard checks every pair.</template>
          </EmptyState>

          <LoadingLine
            v-else-if="interactionsStore.loading && !interactionsStore.hasResult"
            doing="Checking" :what="`${drugs.length} medicines`"
          />

          <InteractionReadout
            v-else
            :interactions="interactionsStore.interactions"
            :unresolved="interactionsStore.unresolved"
            :duplications="interactionsStore.duplications"
            :unpublished="interactionsStore.unpublished"
            :same-ingredient="interactionsStore.sameIngredient"
            :ambiguous="interactionsStore.ambiguous"
            :entries="interactionsStore.entries"
            :subject-count="drugs.length"
            :disclaimer="DISCLAIMER"
            :updating="interactionsStore.loading"
            :labels="labels"
            fold-cautions
          />

          <button
            v-if="showReadout && !interactionsStore.loading && !interactionsStore.error"
            type="button"
            class="btn-secondary no-print print-btn"
            @click="printSheet"
          ><v-icon :icon="mdiPrinterOutline" size="18" aria-hidden="true" />Print this check</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { mdiChevronRight, mdiClose, mdiPencilOutline, mdiPlus, mdiPrinterOutline } from '@mdi/js'
import IconButton from '@/components/IconButton.vue'
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { DISCLAIMER } from '@/config/site'
import { insideOnly, loneCombination } from '@/config/severity'
import { useIsPhone } from '@/composables/useMedia'
import { useInteractionsStore } from '@/stores/store'
import { api } from '@/util/api'
import { failureWords } from '@/util/states'
import { combinationNameOf, pickByDose, productIdOf, readBack, slotFromParsed } from '@/util/selection'
import PageHeader from '@/components/PageHeader.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import InteractionReadout from '@/components/InteractionReadout.vue'
import SeverityCounts from '@/components/SeverityCounts.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import MedicineSlot from '@/components/MedicineSlot.vue'
import EmptyState from '@/components/EmptyState.vue'

const printSheet = () => window.print()

// Named so App.vue's <keep-alive :exclude> drops it on leave.
defineOptions({ name: 'InteractionsView' })

const interactionsStore = useInteractionsStore()

const MAX_SLOTS = 10
let uid = 0
const emptySlot = () => ({ id: uid++, name: null, label: null, detail: null, query: null, note: null })
const slots = ref([emptySlot(), emptySlot()])

function addSlot() {
  if (slots.value.length < MAX_SLOTS) slots.value.push(emptySlot())
}
const isPhone = useIsPhone()
watch(() => isPhone.value && slots.value.every((s) => s.name), (full) => { if (full) addSlot() }, { immediate: true })

const findingsEl = ref(null)
const findingsInView = ref(false)
let findingsWatch = null
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  findingsWatch = new IntersectionObserver(([e]) => { findingsInView.value = e.isIntersecting }, { rootMargin: '0px 0px -65px 0px' })
  findingsWatch.observe(findingsEl.value)
})
onUnmounted(() => findingsWatch?.disconnect())
function removeSlot(id) {
  if (slots.value.length > 2) {
    slots.value = slots.value.filter((s) => s.id !== id)
    return
  }
  slots.value = slots.value.map((s) => (s.id === id ? emptySlot() : s))
}

const recheck = () => interactionsStore.checkInteractions([...drugs.value]).catch(() => {})

// Replaces the slots rather than merging, so the screen always matches what was pasted.
const mode = ref('pick')
const PASTE_HINT = 'Any layout works, one per line or separated by commas. Abbreviations such as PCM '
  + 'and misspelt names are not recognised. MedGuard shows you what it read.'
const pasteText = ref('')
const pasting = ref(false)
const pasteNote = ref('')
const read = ref(null)

async function fillFromPaste() {
  pasting.value = true
  pasteNote.value = ''
  try {
    const res = await api.post('/api/drugs/parse', { text: pasteText.value })
    const found = pickByDose(pasteText.value, (res.data || []).slice(0, MAX_SLOTS))
    if (!found.length) {
      slots.value = [emptySlot(), emptySlot()]
      read.value = null
      pasteNote.value = 'No medicines recognised in that text.'
      return
    }
    slots.value = found.map((d) => ({ id: uid++, ...slotFromParsed(d) }))
    while (slots.value.length < 2) slots.value.push(emptySlot())
    read.value = readBack(pasteText.value, found)
    mode.value = 'pick'
  } catch (e) {
    pasteNote.value = failureWords(e)
  } finally {
    pasting.value = false
  }
}

const drugs = computed(() => {
  const seen = new Set()
  const out = []
  for (const s of slots.value) {
    if (s.name && !seen.has(s.name)) { seen.add(s.name); out.push(s.name) }
  }
  return out
})
const onlyName = computed(() => {
  if (drugs.value.length !== 1) return null
  const s = slots.value.find((x) => x.name)
  return s.label || s.name
})
const labels = computed(() =>
  Object.fromEntries(slots.value.filter((s) => s.name && s.label).map((s) => [s.name, s.label])))
const listed = computed(() => interactionsStore.interactions.filter((r) => !insideOnly(r)))

// Joined on a delimiter no drug name has, so a re-check is never skipped. One product alone is
// checked; one drug is not.
const lonePick = (list) => list.length === 1
  && (productIdOf(list[0]) !== null || combinationNameOf(list[0]) !== null)
const showReadout = computed(() => drugs.value.length >= 2
  || (drugs.value.length === 1 && loneCombination(interactionsStore.entries)))

watch(() => drugs.value.join('\u0001'), async () => {
  const list = drugs.value
  if (list.length < 2 && !lonePick(list)) {
    interactionsStore.clear()
    return
  }
  try {
    await interactionsStore.checkInteractions([...list])
  } catch {
    // shown inline from interactionsStore.failure
  }
})

// A shared counter terminal must not keep the last check.
onUnmounted(() => {
  interactionsStore.clear()
})
</script>

<style scoped>
.check-worktable {
  display: grid;
  grid-template-columns: minmax(300px, 380px) 1fr;
  gap: var(--space-8);
  margin-top: var(--space-7);
  align-items: start;
}
@media (max-width: 959.98px) {
  .check-worktable { grid-template-columns: minmax(260px, 300px) minmax(0, 1fr); gap: var(--space-5); margin-top: var(--space-5); }
}
@media (max-width: 719.98px) {
  .check-worktable { grid-template-columns: 1fr; gap: var(--space-6); margin-top: var(--space-6); }
}

.check-bench { display: flex; flex-direction: column; }
.check-note { margin-bottom: var(--space-6); }

.slot-stack { display: flex; flex-direction: column; border-top: 1px solid var(--rule); }

.add-slot {
  align-self: flex-start;
  margin-top: var(--space-3);
}

.slot-note {
  font-family: var(--font-body);
  font-size: var(--step-small);
  color: var(--ink-muted);
  margin: var(--space-3) 0 0;
}

.check-readout > :first-child { margin-top: 0; }
/* Lands below the fixed app bar, or the first warning under it is hidden. */
.check-readout { scroll-margin-top: 100px; }

.bench-tabs { display: flex; gap: var(--space-5); border-bottom: 1px solid var(--rule); margin-bottom: var(--space-4); }
.bench-tabs [role="tab"] {
  background: none; border: none; cursor: pointer;
  font-family: var(--font-body); font-size: var(--step-small); font-weight: 700;
  color: var(--ink-muted);
  padding: 0 0 var(--space-3); margin-bottom: -1px;
  border-bottom: 2px solid transparent;
  transition: color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);
}
.bench-tabs [role="tab"]:hover { color: var(--ink); }
.bench-tabs [role="tab"]:not([aria-selected="true"]):hover { border-bottom-color: var(--mark-tint); }
.bench-tabs [role="tab"][aria-selected="true"] { color: var(--ink); border-bottom-color: var(--mark); }
.tab-count {
  display: inline-block; min-width: 1.25rem; margin-left: var(--space-1); padding: 0 var(--space-1);
  background: var(--brand-tint); color: var(--brand); border-radius: var(--radius-full);
  font-size: var(--step-caption); text-align: center;
}
@media (max-width: 719.98px) {
  .bench-tabs { gap: 0; }
  .bench-tabs [role="tab"] { flex: 1; }
}

.rx-sheet { overflow: hidden; background: var(--surface-card); border: 1px solid var(--rule-strong); border-radius: var(--radius); }
.rx-sheet:focus-within { border-color: var(--mark); box-shadow: 0 0 0 1px var(--mark), 0 0 0 4px var(--mark-ring); }
.rx-sheet textarea {
  display: block; width: 100%; resize: vertical; border: none; outline: none;
  padding: var(--space-3) var(--space-4); min-height: 9.5em;
  font-family: var(--font-body); font-size: var(--step-body); line-height: 1.5; color: var(--ink);
  background: none;
}
.rx-sheet textarea::placeholder { color: var(--ink-muted); }
.rx-foot {
  display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); flex-wrap: wrap;
  padding: var(--space-3) var(--space-4); border-top: 1px solid var(--rule); background: var(--surface-panel);
}
.paste-hint { margin: 0; font-size: var(--step-caption); color: var(--ink-muted); line-height: 1.45; }
.rx-fill { margin-left: auto; }

.readback { background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); }
.readback-head { display: flex; align-items: center; gap: var(--space-3); font-size: var(--step-caption); font-weight: 700; color: var(--ink-muted); margin-bottom: var(--space-1); }
.readback-head > span { margin-right: auto; }
.readback-text { margin: 0; white-space: pre-wrap; font-size: var(--step-small); line-height: 1.8; overflow-wrap: anywhere; }
.readback-text mark { font-weight: 700; padding: 0 var(--space-1); }
.readback-text mark.is-pick { background: var(--sev-caution-tint); color: var(--sev-caution-text); }
.readback-check { margin: var(--space-2) 0 0; font-size: var(--step-caption); color: var(--ink-muted); }

.bench-summary { display: none; }
@media (max-width: 719.98px) {
  .bench-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    flex-wrap: wrap;
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-3);
    background: var(--surface-panel);
    border: 1px solid var(--rule);
    color: var(--brand);
    font-size: var(--step-small);
    font-weight: 700;
    text-decoration: none;
  }
}
@media (max-width: 599.98px) {
  .check-worktable { gap: var(--space-5); margin-top: 0; }
  .check-bench .check-note { margin-bottom: var(--space-3); }
  .bench-tabs {
    gap: var(--space-1); margin-bottom: var(--space-2); padding: var(--space-1);
    background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius-lg);
  }
  .bench-tabs [role="tab"] {
    min-height: var(--control-small); margin-bottom: 0; padding: 0 var(--space-1);
    border: 1px solid transparent; border-radius: var(--radius); font-weight: 400; color: var(--ink);
  }
  .bench-tabs [role="tab"][aria-selected="true"] { background: var(--mark-soft); border-color: var(--mark); }
  .slot-stack { margin-inline: calc(-1*var(--space-4)); }
  .add-slot { display: none; }
  .slot-note { margin-top: var(--space-2); }
  .bench-summary {
    position: fixed; left: 0; right: 0; bottom: var(--tabbar-height); z-index: 999; flex-wrap: nowrap;
    margin: 0; padding: var(--space-2) var(--space-4);
    background: var(--surface-card); border-width: 1px 0 0;
  }
  .bench-summary :deep(.sev-counts) { gap: var(--space-1); }
  .bench-go { display: inline-flex; align-items: center; flex: none; }
  .check-readout { scroll-margin-top: var(--space-8); }
}
</style>
