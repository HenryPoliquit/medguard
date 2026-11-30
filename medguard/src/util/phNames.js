import { shallowRef } from 'vue'

// Display only: every lookup stays on DDInter's name. No API client import, so pure helpers can use
// it.
const names = shallowRef({})
const generics = shallowRef({})

export const setPhNames = (map = {}) => {
  names.value = map
  generics.value = Object.fromEntries(Object.entries(map)
    .map(([name, ph]) => [name.toLowerCase(), ph[0].toLowerCase() + ph.slice(1)]))
}
export const phName = (name) => names.value[name] ?? name
export const phGeneric = (ingredient) => generics.value[ingredient.toLowerCase()] ?? ingredient
