<template>
  <div class="page-narrow not-found">
    <!-- A real page for an unknown address, instead of a silent jump to Home. -->
    <PageHeader :title="`There is no page at ${route.path}`" />
    <p class="nf-say">Look the medicine up instead:</p>
    <MedicineFinder id="not-found-search" />
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'
import MedicineFinder from '@/components/MedicineFinder.vue'
import PageHeader from '@/components/PageHeader.vue'

const route = useRoute()
</script>

<style scoped>
.not-found { display: grid; gap: var(--space-4); }
.nf-say { margin: 0; font-size: var(--step-body); color: var(--ink); }
</style>
