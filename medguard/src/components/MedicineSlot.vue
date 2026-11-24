<template>
  <div class="med-slot" :class="{ 'is-filled': !!model, 'is-pending': !model && !!pending }">
    <!-- A row of the list (docs/audit/2026-11-02-ui-redesign-spec.md, Check): empty, the field
         to add a medicine; filled, its name, what it is beneath, and Remove. -->
    <div class="slot-row">
      <DrugSearchField
        v-model="model"
        v-model:search="search"
        :items="visibleItems"
        :loading="loading"
        :failed="failed"
        :aria-label="model ? `Medicine ${index + 1}` : 'Add a medicine'"
        :placeholder="placeholder"
        class="slot-input"
        @search="onSearch"
        @focus="loadInitial"
      />
      <IconButton
        v-if="removable || model" class="slot-remove" :icon="mdiClose"
        :label="`Remove ${removeName}`" tip="Remove" @click="$emit('remove')"
      />
    </div>
    <!-- Picked by a brand or alias: what it is, beneath: the reference name it resolved
         to, or what a product contains. -->
    <p v-if="model && detail" class="slot-ref">{{ detail }}</p>
    <!-- Why a pasted name was filled without asking: the dose beside it settled it. -->
    <p v-if="model && note" class="slot-ref slot-why">{{ note }}</p>
    <p v-else-if="pending" class="slot-ref slot-pick">Several products match “{{ pending }}”: pick one.</p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { mdiClose } from '@mdi/js'
import { useDrugSearch } from '@/composables/useDrugSearch'
import DrugSearchField from '@/components/DrugSearchField.vue'
import IconButton from '@/components/IconButton.vue'

// v-model carries the pick once one is made: a canonical drug name, or `product:<id>` for
// a product. v-model:label is the name it was picked by (Panadol), which the findings
// echo; v-model:detail the line beneath it.
const model = defineModel({ default: null })
const label = defineModel('label', { default: null })
const detail = defineModel('detail', { default: null })
// Why the pick was made for the pharmacist, until they change it.
const note = defineModel('note', { default: null })

const props = defineProps({
  // Its place in the list, from 0, for the field's name once a medicine is picked.
  index: { type: Number, required: true },
  removable: { type: Boolean, default: false },
  placeholder: { type: String, default: 'Add a medicine' },
  exclude: { type: Array, default: () => [] }, // drugs already chosen in other slots
  // Words to search for on arrival, so the list offers what they match: a pasted name
  // that matches several products, for the pharmacist to pick from.
  query: { type: String, default: null },
})

defineEmits(['remove'])

// A drug from a pasted prescription has no label of its own, and a product's token is no name.
const removeName = computed(() => label.value
  || (model.value && !/^(product|combination):/.test(model.value) ? model.value : 'this medicine'))

// One search instance per slot so open dropdowns never share results.
const { items, loading, failed, onSearch: searchFor, loadInitial, labelFor, detailFor } = useDrugSearch()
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
.med-slot { padding: var(--space-2) 0; border-bottom: 1px solid var(--rule); }
.slot-row { display: flex; align-items: center; gap: var(--space-3); }
.slot-input { flex: 1; min-width: 0; }
/* A filled slot reads as a line of the list, not a box: the name in bold, no frame. */
.med-slot.is-filled .slot-input :deep(.v-field) { border-color: transparent !important; background: none !important; padding-inline: 0 !important; }
/* Being changed, it is a field again, or its name sits against the focus edge. */
.med-slot.is-filled .slot-input :deep(.v-field--focused) { padding-inline: var(--space-3) !important; }
.med-slot.is-filled .slot-input :deep(.v-field__input) { font-weight: 700; }
.med-slot.is-filled .slot-input :deep(.v-field__prepend-inner) { display: none; }
.slot-input :deep(.v-field__input) { font-family: var(--font-body); font-size: var(--step-body); }
/* Waiting for a pick, as a pasted name matching several products does: the caution family a
   non-lookup takes (.warn-strip), never a finding. */
.med-slot.is-pending .slot-input :deep(.v-field) { border-color: var(--sev-caution-text) !important; }
.slot-ref { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
.slot-ref.slot-pick { color: var(--sev-caution-text); font-weight: 700; }
/* A phone: a row to the edges. A picked medicine needs no arrow; its Remove says what it can do. */
@media (max-width: 599.98px) {
  .med-slot { padding: var(--space-1) var(--space-4); }
  .med-slot.is-filled .slot-input :deep(.v-field__append-inner) { display: none; }
  .med-slot.is-filled .slot-input :deep(.v-field__input) { padding-inline-start: 0; }
  /* An empty box has nothing to remove; one waiting for a pick can still be dropped. */
  .med-slot:not(.is-filled):not(.is-pending) .slot-remove { display: none; }
  .slot-ref { padding-bottom: var(--space-1); font-size: var(--step-caption); }
}
</style>
