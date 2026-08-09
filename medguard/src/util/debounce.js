// ponytail: one shared debounce — replaces the three hand-rolled setTimeout timers
// that used to live in the drug-search and profile-lookup composables.
// Returns a debounced wrapper with a `.cancel()` to drop a pending call.
export function debounce(fn, delay = 200) {
  let timer = null
  const debounced = (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), delay)
  }
  debounced.cancel = () => clearTimeout(timer)
  return debounced
}
