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
    <!-- Enter picks the first row only once the rows answer what is typed ("Xyzzy" picked Abacavir). -->
    <!-- The subtitle wraps: the countries and forms that tell choices apart are never cut. -->
    <template #item="{ props: row, item }">
      <v-list-item v-bind="row" :title="item.raw.heading ?? item.title" />
    </template>
  </component>
</template>

<script setup>
import { mdiChevronDown, mdiMagnify } from '@mdi/js'
import { computed } from 'vue'
import { VAutocomplete, VCombobox } from 'vuetify/components'

const model = defineModel({ default: null })
const search = defineModel('search', { default: '' })

const props = defineProps({
  items: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  // An empty list after a failure is not "no match", which reads as not in the data.
  failed: { type: Boolean, default: false },
  freeText: { type: Boolean, default: false },
})

// Typed, not loading and not failed is the answer: no match, said as outside the data.
const noDataText = computed(() => {
  if (props.failed) return 'The search did not work. Check your connection and type again.'
  const typed = search.value?.trim()
  if (typed && !props.loading) return `“${typed}” is not in the reference data, so it cannot be checked. Check the spelling.`
  return undefined
})

const emit = defineEmits(['search', 'focus'])
const onFocused = (focused) => { if (focused) emit('focus') }
</script>
