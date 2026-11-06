<template>
  <div class="page-wide">
    <PageHeader
      title="Work-email domains"
      description="A verified email on one of these is approved without a licence check. They are changed from the command line, not here."
    />

    <LoadingLine v-if="loading" what="the domains" class="domains-body" />
    <!-- Domains that could not be read are never an empty list. -->
    <FailedState v-else-if="failure" :error="failure" class="domains-body" @retry="load" />
    <ul v-else class="domain-list domains-body">
      <li v-for="d in domains" :key="d.domain"><span class="data-token">{{ d.domain }}</span><span v-if="d.institution">, {{ d.institution }}</span></li>
      <li v-if="!domains.length" class="admin-none">None.</li>
    </ul>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { api } from '@/util/api'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'

// The work-email domains, read-only (docs/audit/2026-11-06-admin-area-spec.md): an account whose
// verified email is on one is approved without a licence check. The API's 403 is the control.
const domains = ref([])
const loading = ref(true)
const failure = ref(null)

async function load() {
  loading.value = true
  failure.value = null
  try {
    domains.value = (await api.get('/api/admin/domains')).data
  } catch (e) {
    failure.value = e
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<style scoped>
.domains-body { margin-top: var(--space-5); }
.admin-none { margin: 0 0 var(--space-3); font-size: var(--step-small); color: var(--ink-muted); }
.domain-list { list-style: none; margin-bottom: 0; padding: 0; display: grid; gap: var(--space-1); font-size: var(--step-small); color: var(--ink); }
</style>
