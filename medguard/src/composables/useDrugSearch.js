import { computed } from 'vue'
import { useInteractionsStore } from '@/stores/store'

// Debounced server-side drug autocomplete. Bind `onSearch` to a v-autocomplete's
// @update:search and `items` to its :items. The backend resolves name / generic /
// brand, so results are always canonical drug names.
export function useDrugSearch(delay = 200) {
  const store = useInteractionsStore()
  let timer = null

  const items = computed(() => store.drugs)

  function onSearch(q) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (q && q.trim()) store.searchDrugs(q)
    }, delay)
  }

  return { items, onSearch }
}
