<template>
  <RouterLink :to="medicineLink(name)" class="med-link"><slot>{{ name }}</slot></RouterLink>
</template>

<script setup>
import { RouterLink } from 'vue-router'
import { medicineLink } from '@/util/medicineLink'

// A medicine's name as a link to its page. `name` is DDInter's drug name; the text is the name
// the reader knows it by (the slot), else the DDInter name. In the text's own colour, never a
// severity colour (src/assets/medguard.css, .med-link).
defineProps({ name: { type: String, required: true } })
</script>
