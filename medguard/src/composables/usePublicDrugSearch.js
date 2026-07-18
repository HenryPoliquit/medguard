import { ref } from 'vue'
import { api } from '@/util/api'

// Debounced typeahead for the public "Compare medicines" view. Hits the
// unauthenticated /api/public/drugs endpoint (api.js sends no token when logged
// out). Call once per input — each call keeps its own `items` list.
export function usePublicDrugSearch(delay = 200) {
  const items = ref([])
  let timer = null

  // { title, value } so the dropdown can show the brand the user typed
  // ("The Itch Eraser (Diphenhydramine)") while the value stays the drug the
  // profile lookup resolves. When the match was the drug/generic name, show that.
  function toItems(rows) {
    return rows.map((d) => ({
      title: d.matched_brand ? `${d.matched_brand} (${d.drug_name})` : d.drug_name,
      value: d.drug_name,
    }))
  }

  function onSearch(q) {
    clearTimeout(timer)
    if (!q || !q.trim()) {
      items.value = []
      return
    }
    timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`/api/public/drugs?q=${encodeURIComponent(q.trim())}&limit=20`)
        items.value = toItems(data)
      } catch {
        items.value = []
      }
    }, delay)
  }

  // Populate the list on focus so the field isn't empty before the user types.
  // An empty query returns the alphabetical list (capped by the backend).
  async function loadInitial(limit = 50) {
    if (items.value.length) return
    try {
      const { data } = await api.get(`/api/public/drugs?limit=${limit}`)
      items.value = toItems(data)
    } catch {
      /* leave empty; typing will still search */
    }
  }

  return { items, onSearch, loadInitial }
}
