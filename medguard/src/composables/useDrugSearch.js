import { ref } from 'vue'
import { api } from '@/util/api'
import { debounce } from '@/util/debounce'
import { combinationToken, productToken } from '@/util/selection'
import { productDetail } from '@/util/presentation'

// One call per input, so dropdowns never share results.
export function useDrugSearch({
  endpoint = '/api/drugs',
  limit = 25,
  initialLimit = 50,
  delay = 200,
} = {}) {
  const items = ref([])
  const loading = ref(false)
  const failed = ref(false)

  // A drug row leads with its generic or the alias typed; a product row with its brand.
  // Once picked, the field shows `title`, the name it was found by. A product's value is
  // `product:<id>`.
  function toItems(rows, q = '') {
    const typed = q.toLowerCase()
    return rows.map((d) => {
      if (d.kind === 'product') {
        const detail = productDetail(d) || null
        return { title: d.brand, heading: d.brand, value: productToken(d.product_id), subtitle: detail, detail }
      }
      if (d.kind === 'combination') {
        const detail = productDetail(d) || null
        return { title: d.name, heading: d.name, value: combinationToken(d.name), subtitle: detail, detail }
      }
      const heading = d.matched_alias || d.drug_name
      const ingredient = d.generic_name || d.drug_name
      const subtitle =
        ingredient && ingredient.toLowerCase() !== heading.toLowerCase() ? ingredient : null
      const viaGeneric = typed && d.generic_name && !heading.toLowerCase().includes(typed)
        && d.generic_name.toLowerCase().includes(typed)
      const title = viaGeneric ? d.generic_name[0].toUpperCase() + d.generic_name.slice(1) : heading
      return { title, heading, value: d.drug_name, subtitle, detail: title === d.drug_name ? null : d.drug_name }
    })
  }

  const itemFor = (value) => items.value.find((i) => i.value === value)
  const labelFor = (value) => itemFor(value)?.title ?? null
  const detailFor = (value) => itemFor(value)?.detail ?? null

  // Only the latest request may set the list, or a late older answer would replace it.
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

  // Loading from the keystroke, so Enter never picks the last search's row.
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

  async function loadInitial() {
    if (items.value.length) return
    await fetchItems(`${endpoint}?limit=${initialLimit}`)
  }

  return { items, loading, failed, onSearch, loadInitial, labelFor, detailFor }
}
