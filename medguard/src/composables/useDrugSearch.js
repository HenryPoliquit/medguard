import { ref } from 'vue'
import { api } from '@/util/api'
import { debounce } from '@/util/debounce'

// Debounced, self-contained drug typeahead. Call once per input — each call keeps
// its own `items` list, so several dropdowns never share results. Point it at the
// authenticated /api/drugs (default) or the public /api/public/drugs endpoint; both
// return the same name / generic / brand shape.
export function useDrugSearch({
  endpoint = '/api/drugs',
  limit = 25,
  initialLimit = 50,
  delay = 200,
} = {}) {
  const items = ref([])
  const loading = ref(false)

  // { title, value, subtitle }: title is the generic name — or the alias (Paracetamol)
  // the user typed, which is the name they use; value stays the canonical drug name the
  // interactions table is keyed on; subtitle is the matched brand (never the headline),
  // else the active ingredient to tell look-alike names apart — omitted when it would
  // just repeat the title (name already is the generic).
  function toItems(rows) {
    return rows.map((d) => {
      // The API keeps alias and brand apart so neither is ever described as the other.
      const title = d.matched_alias || d.drug_name
      if (d.matched_brand) return { title, value: d.drug_name, subtitle: `Brand: ${d.matched_brand}` }
      const ingredient = d.generic_name || d.drug_name
      const subtitle =
        ingredient && ingredient.toLowerCase() !== title.toLowerCase() ? ingredient : null
      return { title, value: d.drug_name, subtitle }
    })
  }

  async function fetchItems(url) {
    loading.value = true
    try {
      const { data } = await api.get(url)
      items.value = toItems(data)
    } catch {
      items.value = []
    } finally {
      loading.value = false
    }
  }

  const runSearch = debounce(
    (q) => fetchItems(`${endpoint}?q=${encodeURIComponent(q)}&limit=${limit}`),
    delay,
  )

  function onSearch(q) {
    if (!q || !q.trim()) {
      runSearch.cancel()
      items.value = []
      return
    }
    runSearch(q.trim())
  }

  // Populate the list on focus so the field browses all choices before the user
  // types. An empty query returns the alphabetical list (capped by the backend).
  async function loadInitial() {
    if (items.value.length) return
    await fetchItems(`${endpoint}?limit=${initialLimit}`)
  }

  return { items, loading, onSearch, loadInitial }
}
