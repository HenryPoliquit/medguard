<template>
  <RouterLink
    :to="medicineLink(name)" class="med-link"
    :target="newTab ? '_blank' : undefined" :rel="newTab ? 'noopener' : undefined"
  ><slot>{{ name }}</slot></RouterLink>
</template>

<script setup>
import { RouterLink } from 'vue-router'
import { medicineLink } from '@/util/medicineLink'

// Never a severity colour. `newTab` keeps the reader's check when they come back.
defineProps({ name: { type: String, required: true }, newTab: { type: Boolean, default: false } })
</script>
