import { ref } from 'vue'
import { api } from '@/util/api'

// Debounced, self-contained drug typeahead for the authenticated interaction
// checker. Call once per input — each call keeps its own `items` list, so several
// medicine-slot dropdowns never share results. Mirrors usePublicDrugSearch but
// hits the authenticated /api/drugs (name / generic / brand resolution).
export function useDrugSearch(delay = 200) {
  const items = ref([])
  const loading = ref(false)
  let timer = null

  // { title, value, subtitle }: title is the brand a query hit (or the drug name);
  // value stays the canonical drug name the interactions table is keyed on; subtitle
  // is the active ingredient, a second line to tell look-alike names apart — omitted
  // when it would just repeat the title (name already is the generic).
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
    if (!q || !q.trim()) return
    timer = setTimeout(async () => {
      loading.value = true
      try {
        const { data } = await api.get(`/api/drugs?q=${encodeURIComponent(q.trim())}&limit=25`)
        items.value = toItems(data)
      } catch {
        items.value = []
      } finally {
        loading.value = false
      }
    }, delay)
  }

  // Populate the list on focus so the field browses all choices before the user
  // types. An empty query returns the alphabetical list (capped by the backend).
  async function loadInitial(limit = 50) {
    if (items.value.length) return
    loading.value = true
    try {
      const { data } = await api.get(`/api/drugs?limit=${limit}`)
      items.value = toItems(data)
    } catch {
      /* leave empty; typing will still search */
    } finally {
      loading.value = false
    }
  }

  return { items, loading, onSearch, loadInitial }
}
