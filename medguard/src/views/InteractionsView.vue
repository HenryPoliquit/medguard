<template>
  <div>
    <div class="page-wide check-page">
      <PageHeader
        title="Check medicines together"
        description="Each pair is looked up in DDInter."
      />

      <div class="check-worktable">
        <!-- Bench: fill a card per medicine, then cross-check -->
        <div class="check-bench">
          <ReferenceNote variant="block" class="check-note" />

          <!-- Two ways in, side by side, so pasting is as easy to find as picking (owner,
               2026-10-26: the fold it used to sit in went unnoticed). -->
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

          <!-- Paste a prescription instead of typing each medicine. The names are
               matched against the reference data on the server; anything it did not
               recognise stays the pharmacist's to add, which is why the list it fills
               is editable rather than submitted. -->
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
            <!-- What was read: the pasted text with each recognised name marked, amber for one
                 that matches several products. A line with nothing marked was not read; the
                 parser never lists unmatched words, since a dose is not a missed medicine. -->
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

            <!-- On a phone the findings start below every slot, so the counts sit here too,
                 linking down to them. Hidden where the readout is beside the list. -->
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

        <!-- Readout: the findings -->
        <div id="findings" ref="findingsEl" class="check-readout">
          <FailedState
            v-if="interactionsStore.error"
            :error="interactionsStore.failure"
            kept="Nothing was checked, and your medicines are still here."
            @retry="recheck"
          />

          <!-- Never "on the left": on a phone the findings sit below the medicines. -->
          <EmptyState v-else-if="!showReadout">
            <template v-if="onlyName">{{ onlyName }} is on the list. Add one more and MedGuard checks them together.</template>
            <template v-else>Add two or more medicines and MedGuard checks every pair.</template>
          </EmptyState>

          <LoadingLine
            v-else-if="interactionsStore.loading && !interactionsStore.hasResult"
            doing="Checking" :what="`${drugs.length} medicines`"
          />

          <!-- Every finding, and the rules for showing them, live in one component shared
               with the patient dashboard so the two surfaces cannot drift apart. -->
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

// window.print() is not a template global in Vue, so it needs a real handler.
// The browser's print-to-PDF is the export; no PDF library is involved.
const printSheet = () => window.print()

// Named so App.vue's <keep-alive :exclude> drops it on leave (clears the slots).
defineOptions({ name: 'InteractionsView' })

const interactionsStore = useInteractionsStore()

// A card per medicine. Start with two (the minimum to cross-check); "Add another"
// appends more up to the hyperpolypharmacy ceiling so the pairwise grid stays sane.
const MAX_SLOTS = 10
let uid = 0
// name is the pick (a canonical drug name, or product:<id>); label the name it was picked
// by (Panadol), or null; detail the line beneath it; query words to search for on arrival.
// note says why a pasted pick was made ("Picked by the 25mg in the prescription.").
const emptySlot = () => ({ id: uid++, name: null, label: null, detail: null, query: null, note: null })
const slots = ref([emptySlot(), emptySlot()])

function addSlot() {
  if (slots.value.length < MAX_SLOTS) slots.value.push(emptySlot())
}
// On a phone the next box is simply there once every other is filled, in place of the add button.
const isPhone = useIsPhone()
watch(() => isPhone.value && slots.value.every((s) => s.name), (full) => { if (full) addSlot() }, { immediate: true })

// A phone's counts wait above the tab bar only while the findings are out of view: beside them
// they would say the same thing twice.
const findingsEl = ref(null)
const findingsInView = ref(false)
let findingsWatch = null
onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return
  findingsWatch = new IntersectionObserver(([e]) => { findingsInView.value = e.isIntersecting }, { rootMargin: '0px 0px -65px 0px' })
  findingsWatch.observe(findingsEl.value)
})
onUnmounted(() => findingsWatch?.disconnect())
// Two slots stay, so removing a medicine from one of them empties it instead.
function removeSlot(id) {
  if (slots.value.length > 2) {
    slots.value = slots.value.filter((s) => s.id !== id)
    return
  }
  slots.value = slots.value.map((s) => (s.id === id ? emptySlot() : s))
}

// Try again: the same medicines, checked again.
const recheck = () => interactionsStore.checkInteractions([...drugs.value]).catch(() => {})

// Paste a prescription and fill the slots from it. The extracted names replace the
// slots rather than merging into them, so what is on screen always matches what was
// pasted, and the pharmacist edits from there.
const mode = ref('pick') // the bench's tab: 'pick' or 'paste'
// Said before a paste, so what is not read is no surprise (owner, 2026-10-27).
const PASTE_HINT = 'Any layout works, one per line or separated by commas. Abbreviations such as PCM '
  + 'and misspelt names are not recognised. MedGuard shows you what it read.'
const pasteText = ref('')
const pasting = ref(false)
const pasteNote = ref('')
// The last pasted text in pieces, its recognised names marked (readBack), until the next
// paste or until dismissed; null when there is none.
const read = ref(null)

async function fillFromPaste() {
  pasting.value = true
  pasteNote.value = ''
  try {
    const res = await api.post('/api/drugs/parse', { text: pasteText.value })
    // A name matching several products is settled by the dose beside it when only one comes
    // at that strength (pickByDose); otherwise it is the pharmacist's to pick.
    const found = pickByDose(pasteText.value, (res.data || []).slice(0, MAX_SLOTS))
    if (!found.length) {
      // A paste replaces the list, so one that reads nothing leaves nothing behind.
      slots.value = [emptySlot(), emptySlot()]
      read.value = null
      pasteNote.value = 'No medicines recognised in that text.'
      return
    }
    // A product fills its slot by id; a name matching several products is left in the
    // search box, for the pharmacist to pick (src/util/selection.js).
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

// Canonical, de-duplicated medicines actually chosen (empty slots ignored).
const drugs = computed(() => {
  const seen = new Set()
  const out = []
  for (const s of slots.value) {
    if (s.name && !seen.has(s.name)) { seen.add(s.name); out.push(s.name) }
  }
  return out
})
// The one medicine chosen so far, by the name it was picked by, while only one is.
const onlyName = computed(() => {
  if (drugs.value.length !== 1) return null
  const s = slots.value.find((x) => x.name)
  return s.label || s.name
})
// Canonical name -> the name it was picked by, so the findings say "Aspirin", as the slot
// did, rather than DDInter's "Acetylsalicylic acid".
const labels = computed(() =>
  Object.fromEntries(slots.value.filter((s) => s.name && s.label).map((s) => [s.name, s.label])))
// The rows the reader combined, as the readout counts them: not the pairs only inside one
// product.
const listed = computed(() => interactionsStore.interactions.filter((r) => !insideOnly(r)))

// Re-check only when the distinct set changes (not when an empty slot is added).
// Needs ≥2 drugs for a pair; errors surface inline via interactionsStore.error.
// Join on a delimiter that can't appear in a drug name, so ['ab','c'] and
// ['a','bc'] produce distinct keys and a re-check is never skipped.
// One product is checked on its own too: a combination's maker combined its ingredients; so is
// one combination name (Co-amoxiclav). One drug is not; nothing can be checked against it alone.
const lonePick = (list) => list.length === 1
  && (productIdOf(list[0]) !== null || combinationNameOf(list[0]) !== null)
// The findings show for two or more medicines, or for one combination on its own.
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
    /* surfaced inline via interactionsStore.error */
  }
})

// Don't leave the last check's drug list on a shared counter terminal.
onUnmounted(() => {
  interactionsStore.clear()
})
</script>

<style scoped>
/* Worktable: build the list on the bench (left), read findings on the right. */
.check-worktable {
  display: grid;
  grid-template-columns: minmax(300px, 380px) 1fr;
  gap: var(--space-8);
  margin-top: var(--space-7);
  align-items: start;
}
/* Still side by side on an upright tablet, closer together. */
@media (max-width: 959.98px) {
  .check-worktable { grid-template-columns: minmax(260px, 300px) minmax(0, 1fr); gap: var(--space-5); margin-top: var(--space-5); }
}
@media (max-width: 719.98px) {
  .check-worktable { grid-template-columns: 1fr; gap: var(--space-6); margin-top: var(--space-6); }
}

.check-bench { display: flex; flex-direction: column; }
.check-note { margin-bottom: var(--space-6); }

/* The medicines as a plain list (redesign spec, Check). */
.slot-stack { display: flex; flex-direction: column; border-top: 1px solid var(--rule); }

/* "Add another medicine": a framed icon, not a heavy button. */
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

/* Readout keeps its first finding flush with the top of the bench. */
.check-readout > :first-child { margin-top: 0; }
/* The phone link down to the findings must land below the fixed 84 px app bar, or the
   first thing under it (often the "not in the reference data" warning) is hidden. */
.check-readout { scroll-margin-top: 100px; }

/* Pick or paste: underlined tabs, lighter than a filled switch. */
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

/* The paste area, its action in the footer. */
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

/* What was read: the pasted text, its recognised names marked. */
.readback { background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius); padding: var(--space-3) var(--space-4); margin-bottom: var(--space-4); }
.readback-head { display: flex; align-items: center; gap: var(--space-3); font-size: var(--step-caption); font-weight: 700; color: var(--ink-muted); margin-bottom: var(--space-1); }
.readback-head > span { margin-right: auto; }
.readback-text { margin: 0; white-space: pre-wrap; font-size: var(--step-small); line-height: 1.8; overflow-wrap: anywhere; }
/* Recognised names take the highlighter; one matching several products stays amber. */
.readback-text mark { font-weight: 700; padding: 0 var(--space-1); }
.readback-text mark.is-pick { background: var(--sev-caution-tint); color: var(--sev-caution-text); }
.readback-check { margin: var(--space-2) 0 0; font-size: var(--step-caption); color: var(--ink-muted); }

/* Phone only: the counts under the medicine list, linking down to the findings. */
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
/* A phone: the medicines are rows to the edges, and the counts wait above the tab bar while the
   findings are out of view. The readout keeps its own counts in view. */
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
