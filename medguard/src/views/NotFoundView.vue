<template>
  <div class="editorial-container editorial-container--narrow not-found">
    <!-- A real page for an unknown address, instead of a silent jump to Home. -->
    <h1 class="nf-title">There is no page at {{ route.path }}</h1>
    <p class="nf-say">Look the medicine up instead:</p>
    <MedicineFinder id="not-found-search" />
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'
import MedicineFinder from '@/components/MedicineFinder.vue'

const route = useRoute()
</script>

<style scoped>
.not-found { display: grid; gap: var(--space-4); }
.nf-title { margin: 0; font-size: var(--step-title); font-weight: 800; letter-spacing: -0.015em; line-height: 1.15; color: var(--ink); overflow-wrap: anywhere; }
.nf-say { margin: 0; font-size: var(--step-body); color: var(--ink); }
</style>
