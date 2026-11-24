<template>
  <component
    :is="freeText ? VCombobox : VAutocomplete"
    v-model="model"
    :items="items"
    :loading="loading"
    :no-data-text="noDataText"
    no-filter
    :auto-select-first="!loading"
    variant="plain"
    hide-details
    :menu-icon="mdiChevronDown"
    :prepend-inner-icon="mdiMagnify"
    class="field-input"
    :item-props="(item) => ({ subtitle: item.subtitle, lines: false })"
    v-model:search="search"
    @update:search="$emit('search', $event)"
    @update:focused="onFocused"
  >
    <!-- Enter picks the first row only once the rows answer what is typed: while a search
         loads they are the last search's ("Xyzzy" picked Abacavir, 2026-10-26).
         The list leads with the generic; once picked, the field shows the item's title,
         the name it was found by (a brand typed in stays the brand). The subtitle wraps
         (lines: false): a product's countries and forms come last, and are what tells one
         choice from another, so they must never be cut to an ellipsis. -->
    <template #item="{ props: row, item }">
      <v-list-item v-bind="row" :title="item.raw.heading ?? item.title" />
    </template>
  </component>
</template>

<script setup>
import { mdiChevronDown, mdiMagnify } from '@mdi/js'
import { computed } from 'vue'
import { VAutocomplete, VCombobox } from 'vuetify/components'

// One editorial drug-name field. Both tool views need the same typeahead look and
// the same search / focus wiring; they differ only in whether free text is allowed —
// the checker restricts to the list (autocomplete), Compare lets you type any brand
// and resolve it (combobox). Set `free-text` for the latter. Extra attrs (id,
// aria-label, placeholder) fall through to the underlying field.
const model = defineModel({ default: null })
// The text in the box. A caller may set it, as a pasted prescription does for a name that
// matches several products, so the list offers them; otherwise it is the field's own.
const search = defineModel('search', { default: '' })

const props = defineProps({
  items: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  // The last search failed: an empty list then is not "no match", which reads as not in the data.
  failed: { type: Boolean, default: false },
  freeText: { type: Boolean, default: false },
})

// What an empty list means. The search loads from the keystroke until the answer for what is
// typed arrives (useDrugSearch), so typed, not loading and not failed is that answer: no match.
// A misspelling (Amiodipine) is then said to be outside the data, never left as "Type to search…".
const noDataText = computed(() => {
  if (props.failed) return 'The search did not work. Check your connection and type again.'
  const typed = search.value?.trim()
  if (typed && !props.loading) return `“${typed}” is not in the reference data, so it cannot be checked. Check the spelling.`
  return undefined
})

const emit = defineEmits(['search', 'focus'])
const onFocused = (focused) => { if (focused) emit('focus') }
</script>
