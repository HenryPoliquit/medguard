<template>
  <p v-if="offline" class="offline-banner" role="status">{{ message }}</p>
</template>

<script setup>
// One line under the menu while the device is offline; gone when it is back.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { failureMessage } from '@/util/states'

const offline = ref(navigator.onLine === false)
const message = failureMessage({ kind: 'offline' })
const goOffline = () => { offline.value = true }
const goOnline = () => { offline.value = false }
onMounted(() => {
  window.addEventListener('offline', goOffline)
  window.addEventListener('online', goOnline)
})
onBeforeUnmount(() => {
  window.removeEventListener('offline', goOffline)
  window.removeEventListener('online', goOnline)
})
</script>

<style scoped>
.offline-banner {
  margin: 0; padding: var(--space-2) var(--space-5);
  background: var(--ink); color: var(--surface-page); font-size: var(--step-small);
}
</style>
