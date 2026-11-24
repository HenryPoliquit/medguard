import { ref } from 'vue'
import { api } from '@/util/api'
import { debounce } from '@/util/debounce'
import { combinationToken, productToken } from '@/util/selection'
import { productDetail } from '@/util/presentation'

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
  // The last search failed, so an empty list says nothing about the name (DrugSearchField words it).
  const failed = ref(false)

  // { title, heading, value, subtitle, detail }. A drug's row leads with `heading`: the
  // generic name, or the alias (Paracetamol) the user typed, which is the name they use. A
  // product's row leads with its brand (owner, 2026-10-26: headed by the ingredient, a brand
  // family read as a stack of identical "Diclofenac" rows), with its countries, ingredients
  // and forms beneath (`productDetail`, spec §6), the same line the slot shows once it is
  // picked. Once picked, the field and every answer show `title`: the name the medicine was
  // found by, so a brand typed in stays the brand on screen, with `detail` beneath it (what
  // it is, when the title does not say). A drug's value is the canonical name the
  // interactions table is keyed on; a brand comes back as a product, whose value is its id
  // (`product:<id>`), since one brand can be several products. A drug's subtitle is its
  // active ingredient, to tell look-alike names apart, omitted when it would just repeat
  // the heading.
  function toItems(rows, q = '') {
    const typed = q.toLowerCase()
    return rows.map((d) => {
      if (d.kind === 'product') {
        const detail = productDetail(d) || null
        return { title: d.brand, heading: d.brand, value: productToken(d.product_id), subtitle: detail, detail }
      }
      // A combination name (Co-amoxiclav) reads as a product does: where products of it are on
      // record, then what it contains. Its value is the name: it means its ingredients.
      if (d.kind === 'combination') {
        const detail = productDetail(d) || null
        return { title: d.name, heading: d.name, value: combinationToken(d.name), subtitle: detail, detail }
      }
      // The API keeps alias and brand apart so neither is ever described as the other.
      const heading = d.matched_alias || d.drug_name
      const ingredient = d.generic_name || d.drug_name
      const subtitle =
        ingredient && ingredient.toLowerCase() !== heading.toLowerCase() ? ingredient : null
      // Found through RxNorm's generic, not DDInter's name ("Aspirin" for "Acetylsalicylic
      // acid"): that generic is the name it was found by. The API reports no match for it.
      const viaGeneric = typed && d.generic_name && !heading.toLowerCase().includes(typed)
        && d.generic_name.toLowerCase().includes(typed)
      const title = viaGeneric ? d.generic_name[0].toUpperCase() + d.generic_name.slice(1) : heading
      return { title, heading, value: d.drug_name, subtitle, detail: title === d.drug_name ? null : d.drug_name }
    })
  }

  // The name a picked value was found by, and the line beneath it. Read them as the pick
  // happens: the next search replaces the list they came from.
  const itemFor = (value) => items.value.find((i) => i.value === value)
  const labelFor = (value) => itemFor(value)?.title ?? null
  const detailFor = (value) => itemFor(value)?.detail ?? null

  // Each request is numbered, and only the latest may set the list: an older answer that
  // arrives last would otherwise replace the rows for what is typed now.
  let latest = 0
  async function fetchItems(url, q) {
    const mine = ++latest
    loading.value = true
    try {
      const { data } = await api.get(url)
      if (mine === latest) { items.value = toItems(data, q); failed.value = false }
    } catch {
      if (mine === latest) { items.value = []; failed.value = true }
    } finally {
      if (mine === latest) loading.value = false
    }
  }

  const runSearch = debounce(
    (q) => fetchItems(`${endpoint}?q=${encodeURIComponent(q)}&limit=${limit}`, q),
    delay,
  )

  // Loading from the keystroke, not from the request: until the search runs, the rows are
  // the last search's, and the field must not pick one of them on Enter.
  function onSearch(q) {
    if (!q || !q.trim()) {
      runSearch.cancel()
      latest++
      items.value = []
      failed.value = false
      loading.value = false
      return
    }
    loading.value = true
    runSearch(q.trim())
  }

  // Populate the list on focus so the field browses all choices before the user
  // types. An empty query returns the alphabetical list (capped by the backend).
  async function loadInitial() {
    if (items.value.length) return
    await fetchItems(`${endpoint}?limit=${initialLimit}`)
  }

  return { items, loading, failed, onSearch, loadInitial, labelFor, detailFor }
}
