import { ref } from 'vue'
import { api } from '@/util/api'

// Debounced typeahead for the public "Compare medicines" view. Hits the
// unauthenticated /api/public/drugs endpoint (api.js sends no token when logged
// out). Call once per input — each call keeps its own `items` list.
export function usePublicDrugSearch(delay = 200) {
  const items = ref([])
  let timer = null

  function onSearch(q) {
    clearTimeout(timer)
    if (!q || !q.trim()) {
      items.value = []
      return
    }
    timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/api/public/drugs?q=${encodeURIComponent(q.trim())}&limit=20`)
        items.value = data.map((d) => d.drug_name)
      } catch {
        items.value = []
      }
    }, delay)
  }

  return { items, onSearch }
}
