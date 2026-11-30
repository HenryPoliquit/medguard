<template>
  <div class="med-slot" :class="{ 'is-filled': !!model, 'is-pending': !model && !!pending }">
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
    <p v-if="model && detail" class="slot-ref">{{ detail }}</p>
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

// v-model is a canonical drug name or `product:<id>`; v-model:label the name it was picked by.
const model = defineModel({ default: null })
const label = defineModel('label', { default: null })
const detail = defineModel('detail', { default: null })
const note = defineModel('note', { default: null })

const props = defineProps({
  index: { type: Number, required: true },
  removable: { type: Boolean, default: false },
  placeholder: { type: String, default: 'Add a medicine' },
  exclude: { type: Array, default: () => [] },
  query: { type: String, default: null },
})

defineEmits(['remove'])

const removeName = computed(() => label.value
  || (model.value && !/^(product|combination):/.test(model.value) ? model.value : 'this medicine'))

// One search per slot, so open dropdowns never share results.
const { items, loading, failed, onSearch: searchFor, loadInitial, labelFor, detailFor } = useDrugSearch()
const search = ref(props.query || '')
// Vuetify clears the search text on focus with nothing picked, so a pasted name's products are kept
// here.
const pending = ref(props.query || null)
const onSearch = (q) => {
  if (pending.value && !model.value && !q?.trim()) return
  if (q?.trim() && q.trim().toLowerCase() !== pending.value?.toLowerCase()) pending.value = null
  searchFor(q)
}
onMounted(() => { if (props.query) searchFor(props.query) })

// Read at the pick: the search that follows replaces the list.
watch(model, (v) => {
  label.value = v ? labelFor(v) : null
  detail.value = v ? detailFor(v) : null
  if (v) pending.value = null
  note.value = null
})

// A pick this slot never listed (a pasted product) shows under its own name, not its id.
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
.med-slot.is-filled .slot-input :deep(.v-field) { border-color: transparent !important; background: none !important; padding-inline: 0 !important; }
.med-slot.is-filled .slot-input :deep(.v-field--focused) { padding-inline: var(--space-3) !important; }
.med-slot.is-filled .slot-input :deep(.v-field__input) { font-weight: 700; }
.med-slot.is-filled .slot-input :deep(.v-field__prepend-inner) { display: none; }
.slot-input :deep(.v-field__input) { font-family: var(--font-body); font-size: var(--step-body); }
/* The caution family a non-lookup takes, never a finding. */
.med-slot.is-pending .slot-input :deep(.v-field) { border-color: var(--sev-caution-text) !important; }
.slot-ref { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
.slot-ref.slot-pick { color: var(--sev-caution-text); font-weight: 700; }
@media (max-width: 599.98px) {
  .med-slot { padding: var(--space-1) var(--space-4); }
  .med-slot.is-filled .slot-input :deep(.v-field__append-inner) { display: none; }
  .med-slot.is-filled .slot-input :deep(.v-field__input) { padding-inline-start: 0; }
  .med-slot:not(.is-filled):not(.is-pending) .slot-remove { display: none; }
  .slot-ref { padding-bottom: var(--space-1); font-size: var(--step-caption); }
}
</style>
