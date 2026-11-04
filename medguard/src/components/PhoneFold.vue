<template>
  <!-- Something long that a phone folds under its title, and a wider screen simply shows: an FAQ's
       answer, the formulary's changes. The heading stays a heading inside the fold. -->
  <details v-if="isPhone" class="phone-fold" :open="open">
    <summary class="phone-fold-head">
      <span class="phone-fold-text">
        <component :is="heading || 'span'" class="phone-fold-title">{{ title }}</component>
        <span v-if="sub" class="phone-fold-sub">{{ sub }}</span>
      </span>
      <v-icon class="phone-fold-mark" :icon="mdiChevronDown" size="20" aria-hidden="true" />
    </summary>
    <div class="phone-fold-body"><slot /></div>
  </details>
  <template v-else>
    <component :is="heading" v-if="heading" :class="headingClass">{{ title }}</component>
    <slot />
  </template>
</template>

<script setup>
import { mdiChevronDown } from '@mdi/js'
import { useIsPhone } from '@/composables/useMedia'

defineProps({
  title: { type: String, required: true },
  // A line beneath the title on a phone, saying what is folded.
  sub: { type: String, default: '' },
  // The tag of the title ('h2', 'h3'), when it is a heading. A wider screen shows the title only then.
  heading: { type: String, default: '' },
  headingClass: { type: String, default: '' },
  open: { type: Boolean, default: false },
})

const isPhone = useIsPhone()
</script>

<style scoped>
.phone-fold { border-bottom: 1px solid var(--rule); }
.phone-fold-head {
  display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
  min-height: var(--control-height); padding: var(--space-2) 0; cursor: pointer; list-style: none;
}
.phone-fold-head::-webkit-details-marker { display: none; }
.phone-fold-text { display: grid; min-width: 0; }
.phone-fold-title { margin: 0; font-family: var(--font-body); font-size: var(--step-body); font-weight: 700; line-height: 1.35; color: var(--ink); }
.phone-fold-sub { font-size: var(--step-caption); color: var(--ink-muted); overflow-wrap: anywhere; }
.phone-fold-mark { flex: none; color: var(--rule-strong); transition: transform var(--dur-base) var(--ease-out); }
.phone-fold[open] > .phone-fold-head .phone-fold-mark { transform: rotate(180deg); }
.phone-fold-body { padding-bottom: var(--space-3); }
</style>
