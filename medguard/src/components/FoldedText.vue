<template>
  <!-- Long label text, as published: its first whole sentences, the rest on request. Nothing is
       cut away, and it prints whole. -->
  <div class="fold">
    <p class="fold-text">
      <span class="fold-lead">{{ lead }}</span><span v-show="open" class="fold-rest">{{ rest }}</span>
    </p>
    <button v-if="rest" type="button" class="fold-more" :aria-expanded="String(open)" @click="open = !open">
      {{ open ? 'Show less' : more }}
    </button>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  text: { type: String, required: true },
  more: { type: String, required: true },
})

const open = ref(false)

// Text over FOLD characters shows its first whole sentences, up to LEAD characters (at least
// one); with no sentence end early enough, up to the last space before LEAD, else LEAD itself.
// openFDA gives a section as one paragraph, so sentences are the unit.
const FOLD = 600
const LEAD = 400
const cut = computed(() => {
  const t = props.text
  if (t.length <= FOLD) return t.length
  const ends = [...t.matchAll(/[.!?](?=\s)/g)].map((m) => m.index + 1)
  const space = t.lastIndexOf(' ', LEAD)
  return ends.filter((i) => i <= LEAD).at(-1) ?? (ends[0] <= FOLD ? ends[0] : (space > 0 ? space : LEAD))
})
const lead = computed(() => props.text.slice(0, cut.value))
const rest = computed(() => props.text.slice(cut.value))
</script>

<style scoped>
.fold-text { margin: 0; font-size: 0.95rem; line-height: 1.6; color: var(--ink); overflow-wrap: anywhere; }
.fold-more {
  margin-top: var(--space-2); padding: var(--space-1) 0; background: none; border: none; cursor: pointer;
  font: inherit; font-size: 0.9rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}
@media print {
  .fold-rest { display: inline !important; }
  .fold-more { display: none; }
}
</style>
