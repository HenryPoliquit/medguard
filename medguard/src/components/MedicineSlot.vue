<template>
  <div class="med-slot" :class="{ 'is-filled': !!model }">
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
        :items="visibleItems"
        :loading="loading"
        :aria-label="`Medicine ${letter}`"
        :placeholder="placeholder"
        class="slot-input"
        @search="onSearch"
        @focus="loadInitial"
      />
    </div>
  </div>
</template>

<script setup>
import { mdiClose, mdiMagnify } from '@mdi/js'
import { computed } from 'vue'
import { useDrugSearch } from '@/composables/useDrugSearch'
import DrugSearchField from '@/components/DrugSearchField.vue'

// v-model carries the canonical drug name (a string) once one is picked.
const model = defineModel({ default: null })

const props = defineProps({
  letter: { type: String, required: true },
  removable: { type: Boolean, default: false },
  placeholder: { type: String, default: 'Click to browse, or type a drug, generic, or brand…' },
  exclude: { type: Array, default: () => [] }, // drugs already chosen in other slots
})

defineEmits(['remove'])

// One search instance per slot so open dropdowns never share results.
const { items, loading, onSearch, loadInitial } = useDrugSearch()

// Hide medicines already picked in another slot so the same one can't be added twice.
const visibleItems = computed(() => items.value.filter((i) => !props.exclude.includes(i.value)))
</script>

<style scoped>
.med-slot {
  background: var(--surface-card);
  border: 1px solid var(--rule-strong);
  border-left: 3px solid var(--rule-strong);
  box-shadow: var(--shadow-soft);
  padding: 12px 16px 6px;
  transition: border-color var(--dur-fast) var(--ease-out);
}
/* A chosen slot takes the brand on its left edge, so filled vs empty reads at a glance. */
.med-slot.is-filled { border-left-color: var(--brand); }
.med-slot:focus-within { border-left-color: var(--focus); box-shadow: var(--shadow-lift); }

.slot-head {
  display: flex; align-items: center; gap: 10px;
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
  display: flex; align-items: center; gap: 8px;
  border-top: 1px solid var(--rule);
  padding-top: 2px;
}
.slot-icon { color: var(--ink-muted); flex: none; }
.slot-input { flex: 1; }
.slot-input :deep(.v-field) { border-bottom: none !important; padding-bottom: 0; }
.slot-input :deep(.v-field__input) {
  font-family: var(--font-body);
  font-size: 1rem;
  padding-top: 0 !important;
  min-height: 44px;
}
</style>
