import { shallowRef } from 'vue'

// DDInter's name -> the name the Philippine formulary gives it (the API's hand-checked list:
// Acetaminophen is Paracetamol). What a page shows, and nothing else: every lookup, link and key
// stays on DDInter's name. Empty until it has loaded, or if it could not: DDInter's names are
// true too, so a page simply keeps them. This module imports no API client, so that a pure helper
// can use it without starting Firebase.
const names = shallowRef({})
const generics = shallowRef({})

export const setPhNames = (map = {}) => {
  names.value = map
  generics.value = Object.fromEntries(Object.entries(map)
    .map(([name, ph]) => [name.toLowerCase(), ph[0].toLowerCase() + ph.slice(1)]))
}
export const phName = (name) => names.value[name] ?? name
// An ingredient as a strength names it, in lower case: "acetaminophen 325 mg" reads paracetamol.
export const phGeneric = (ingredient) => generics.value[ingredient.toLowerCase()] ?? ingredient
