import { ref } from 'vue'
import { api } from '@/util/api'

// Debounced typeahead for the public "Compare medicines" view. Hits the
// unauthenticated /api/public/drugs endpoint (api.js sends no token when logged
// out). Call once per input — each call keeps its own `items` list.
export function usePublicDrugSearch(delay = 200) {
  const items = ref([])
  let timer = null

  // { title, value, subtitle }: title is the brand the user typed (or the drug
  // name); value is the canonical drug the profile lookup resolves; subtitle is the
  // active ingredient, shown as a second line to tell look-alike names apart —
  // omitted when it would just repeat the title (name already is the generic).
  function toItems(rows) {
    return rows.map((d) => {
      const title = d.matched_brand || d.drug_name
      const ingredient = d.generic_name || d.drug_name
      const subtitle =
        ingredient && ingredient.toLowerCase() !== title.toLowerCase() ? ingredient : null
      return { title, value: d.drug_name, subtitle }
    })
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
