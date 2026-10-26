<template>
  <RouterLink
    :to="medicineLink(name)" class="med-link"
    :target="newTab ? '_blank' : undefined" :rel="newTab ? 'noopener' : undefined"
  ><slot>{{ name }}</slot></RouterLink>
</template>

<script setup>
import { RouterLink } from 'vue-router'
import { medicineLink } from '@/util/medicineLink'

// A medicine's name as a link to its page. `name` is DDInter's drug name; the text is the name
// the reader knows it by (the slot), else the DDInter name. In the text's own colour, never a
// severity colour (src/assets/medguard.css, .med-link).
// `newTab` for a link out of a page that is not kept when left (Check, the shelf), so the
// reader's check is still there when they come back.
defineProps({ name: { type: String, required: true }, newTab: { type: Boolean, default: false } })
</script>
