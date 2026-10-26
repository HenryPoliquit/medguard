import { ref } from 'vue'
import { api } from '@/util/api'
import { debounce } from '@/util/debounce'
import { productToken } from '@/util/selection'
import { formsLine } from '@/util/presentation'
import { countryLabel } from '@/composables/usePublicDrugProfile'

// Where a product is on record and what it comes as. In one country: "Philippines" and its
// forms, as two parts. In several, each country with its own forms ("Philippines: tablet
// 25 mg · Singapore: suppository 12.5 mg"), since a brand is national and a form one country
// registers must never read as the other's.
function whereAndForms(row) {
  const codes = row.country_codes || []
  const forms = (code) => formsLine((row.presentations || []).filter((p) => !code || p.country === code), { brand: row.brand })
  if (codes.length < 2) return [codes.map(countryLabel).join(''), forms()]
  return codes.map((c) => [countryLabel(c), forms(c)].filter(Boolean).join(': '))
}

// A product's line beneath its name: its countries, ingredients and forms, each part only
// when there is one.
export const productDetail = (row) => {
  const [first, ...rest] = whereAndForms(row)
  const ingredients = (row.ingredients || []).join(' + ')
  // One country reads "Philippines · Diclofenac · forms"; several lead with the ingredients.
  const parts = (row.country_codes || []).length < 2 ? [first, ingredients, ...rest] : [ingredients, first, ...rest]
  return parts.filter(Boolean).join(' · ')
}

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

  // { title, heading, value, subtitle, detail }. The list row leads with `heading`: the
  // generic name, or the alias (Paracetamol) the user typed, which is the name they use.
  // Once picked, the field and every answer show `title`: the name the medicine was found
  // by, so a brand typed in stays the brand on screen, with `detail` beneath it (what it
  // is, when the title does not say). A drug's value is the canonical name the
  // interactions table is keyed on; a brand comes back as a product, whose value is its
  // id (`product:<id>`), since one brand can be several products. subtitle is the brand
  // or what a combination contains (never the list headline), else the active ingredient
  // to tell look-alike names apart — omitted when it would just repeat the heading.
  //
  // A product says where it is on record and what it comes as (spec §6), so one brand in three
  // countries reads as three choices: the detail is "Philippines · Diclofenac · tablet 25 mg",
  // and a single product's row keeps its brand in front of it, since its heading is the ingredient.
  function toItems(rows, q = '') {
    const typed = q.toLowerCase()
    return rows.map((d) => {
      if (d.kind === 'product') {
        const value = productToken(d.product_id)
        const contains = (d.ingredients || []).join(' + ')
        const detail = productDetail(d)
        if ((d.ingredients || []).length > 1) return { title: d.brand, heading: d.brand, value, subtitle: detail, detail }
        const where = whereAndForms(d).filter(Boolean)
        return { title: d.brand, heading: contains || d.brand, value, subtitle: [`Brand: ${d.brand}`, ...where].join(' · '), detail: detail || null }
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

  async function fetchItems(url, q) {
    loading.value = true
    try {
      const { data } = await api.get(url)
      items.value = toItems(data, q)
    } catch {
      items.value = []
    } finally {
      loading.value = false
    }
  }

  const runSearch = debounce(
    (q) => fetchItems(`${endpoint}?q=${encodeURIComponent(q)}&limit=${limit}`, q),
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

  return { items, loading, onSearch, loadInitial, labelFor, detailFor }
}
