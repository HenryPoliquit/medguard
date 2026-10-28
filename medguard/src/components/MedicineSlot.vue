<template>
  <div class="med-slot" :class="{ 'is-filled': !!model, 'is-pending': !model && !!pending }">
    <div class="slot-head">
      <span class="slot-letter" aria-hidden="true">{{ letter }}</span>
      <span class="slot-label">Medicine {{ letter }}</span>
      <button
        v-if="removable"
        type="button"
        class="slot-remove"
        :aria-label="`Remove medicine ${letter}`"
        @click="$emit('remove')"
      ><v-icon size="18">{{ mdiClose }}</v-icon></button>
    </div>

    <div class="slot-field">
      <v-icon class="slot-icon" aria-hidden="true">{{ mdiMagnify }}</v-icon>
      <DrugSearchField
        v-model="model"
        v-model:search="search"
        :items="visibleItems"
        :loading="loading"
        :aria-label="`Medicine ${letter}`"
        :placeholder="placeholder"
        class="slot-input"
        @search="onSearch"
        @focus="loadInitial"
      />
    </div>
    <!-- Picked by a brand or alias: what it is, beneath — the reference name it resolved
         to, or what a product contains. -->
    <p v-if="model && detail" class="slot-ref">{{ detail }}</p>
    <!-- Why a pasted name was filled without asking: the dose beside it settled it. -->
    <p v-if="model && note" class="slot-ref slot-why">{{ note }}</p>
    <p v-else-if="pending" class="slot-ref slot-pick">Several products match “{{ pending }}”: pick one.</p>
  </div>
</template>

<script setup>
import { mdiClose, mdiMagnify } from '@mdi/js'
import { computed, onMounted, ref, watch } from 'vue'
import { useDrugSearch } from '@/composables/useDrugSearch'
import DrugSearchField from '@/components/DrugSearchField.vue'

// v-model carries the pick once one is made: a canonical drug name, or `product:<id>` for
// a product. v-model:label is the name it was picked by (Panadol), which the findings
// echo; v-model:detail the line beneath it.
const model = defineModel({ default: null })
const label = defineModel('label', { default: null })
const detail = defineModel('detail', { default: null })
// Why the pick was made for the pharmacist, until they change it.
const note = defineModel('note', { default: null })

const props = defineProps({
  letter: { type: String, required: true },
  removable: { type: Boolean, default: false },
  placeholder: { type: String, default: 'Click to browse, or type a generic or brand name…' },
  exclude: { type: Array, default: () => [] }, // drugs already chosen in other slots
  // Words to search for on arrival, so the list offers what they match: a pasted name
  // that matches several products, for the pharmacist to pick from.
  query: { type: String, default: null },
})

defineEmits(['remove'])

// One search instance per slot so open dropdowns never share results.
const { items, loading, onSearch: searchFor, loadInitial, labelFor, detailFor } = useDrugSearch()
const search = ref(props.query || '')
// A pasted name that matches several products, until one is picked. Its products stay in the
// list even when the box empties: Vuetify resets the search text when the field gains focus
// with nothing picked, which is the moment the pharmacist clicks in to choose (2026-10-26:
// the pasted Voltaren slot showed nothing).
const pending = ref(props.query || null)
const onSearch = (q) => {
  if (pending.value && !model.value && !q?.trim()) return
  if (q?.trim() && q.trim().toLowerCase() !== pending.value?.toLowerCase()) pending.value = null
  searchFor(q)
}
onMounted(() => { if (props.query) searchFor(props.query) })

// Read the name at the moment of the pick: the search that follows replaces the list.
watch(model, (v) => {
  label.value = v ? labelFor(v) : null
  detail.value = v ? detailFor(v) : null
  if (v) pending.value = null
  note.value = null
})

// Hide medicines already picked in another slot so the same one can't be added twice. A
// pick this slot's list never held (a pasted product) is offered under its own name, so
// the field shows the brand rather than its id.
const visibleItems = computed(() => {
  const list = items.value.filter((i) => !props.exclude.includes(i.value))
  if (!model.value || list.some((i) => i.value === model.value)) return list
  const name = label.value || model.value
  return [{ value: model.value, title: name, heading: name, subtitle: detail.value }, ...list]
})
</script>

<style scoped>
.med-slot {
  background: var(--surface-card);
  border: 1px solid var(--rule-strong);
  border-left: 3px solid var(--rule-strong);
  box-shadow: var(--shadow-soft);
  padding: var(--space-3) var(--space-4) 6px;
  transition: border-color var(--dur-fast) var(--ease-out);
}
/* A chosen slot takes the brand on its left edge, so filled vs empty reads at a glance. */
.med-slot.is-filled { border-left-color: var(--brand); }
/* Waiting for a pick, as a pasted name matching several products does: the caution family a
   non-lookup takes (.warn-strip), never a finding. */
.med-slot.is-pending { border-left-color: var(--sev-caution); }
.slot-ref.slot-pick { color: var(--sev-caution-text); font-weight: 600; }
.med-slot:focus-within { border-left-color: var(--focus); box-shadow: var(--shadow-lift); }

.slot-head {
  display: flex; align-items: center; gap: var(--space-3);
  margin-bottom: 6px;
}
.slot-letter {
  flex: none;
  width: 24px; height: 24px;
  display: flex; align-items: center; justify-content: center;
  background: var(--brand);
  color: var(--surface-card);
  font-family: var(--font-body);
  font-size: 0.74rem;
  font-weight: 600;
  border-radius: 50%;
}
.slot-label {
  font-family: var(--font-body);
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--ink-muted);
}
.slot-remove {
  margin-left: auto;
  background: none; border: none; cursor: pointer;
  color: var(--ink-muted);
  display: flex; align-items: center;
  transition: color var(--dur-fast) var(--ease-out);
}
.slot-remove:hover { color: var(--error); }

.slot-field {
  display: flex; align-items: center; gap: var(--space-2);
  border-top: 1px solid var(--rule);
  padding-top: 2px;
}
.slot-icon { color: var(--ink-muted); flex: none; }
/* Aligned with the field's text, past the search icon. */
.slot-ref { margin: -4px 0 6px var(--space-6); font-size: 0.8rem; color: var(--ink-muted); }
.slot-input { flex: 1; }
.slot-input :deep(.v-field) { border-bottom: none !important; padding-bottom: 0; }
.slot-input :deep(.v-field__input) {
  font-family: var(--font-body);
  font-size: 1rem;
  padding-top: 0 !important;
  min-height: 44px;
}
</style>
