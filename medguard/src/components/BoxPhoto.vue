<template>
  <!-- An extra, so an image that cannot load leaves nothing behind, not even its caption. -->
  <figure v-if="!failed" class="box-photo">
    <a :href="url" target="_blank" rel="noopener noreferrer" class="box-photo-link">
      <img :src="url" :alt="`Box of ${name}`" width="120" height="120" loading="lazy" @error="failed = true">
    </a>
    <figcaption class="caption">Example packaging; it may differ. {{ credit }}</figcaption>
  </figure>
</template>

<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  url: { type: String, required: true },
  credit: { type: String, required: true },
  // The words after "Box of" in the image's description.
  name: { type: String, required: true },
})

const failed = ref(false)
watch(() => props.url, () => { failed.value = false })
</script>

<style scoped>
.box-photo { margin: 0; display: grid; justify-items: start; gap: var(--space-1); }
.box-photo-link { display: block; line-height: 0; border-radius: var(--radius); }
.box-photo img { display: block; width: 120px; height: 120px; object-fit: contain; background: var(--surface-panel); border-radius: var(--radius); }
</style>
