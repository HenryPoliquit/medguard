<template>
  <svg
    class="brand-mark"
    :class="[`brand-mark--${variant}`, { 'is-animated': animate }]"
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    aria-hidden="true"
    focusable="false"
  >
    <path class="half half--left" d="M30.5 15.5 L19.5 9.5 L9 13 L9 31 C9 45 18.5 53.5 30.5 58.5 Z" />
    <path class="half half--right" d="M33.5 15.5 L44.5 9.5 L55 13 L55 31 C55 45 45.5 53.5 33.5 58.5 Z" />
  </svg>
</template>

<script setup>
// The MedGuard mark: two halves of a shield held together, two medicines guarded as a
// pair. The top edges fall to the seam and draw the M. Always decorative: every place it
// appears also says "MedGuard" in text.
defineProps({
  // A number is pixels; a string such as "0.8em" sizes it with the surrounding type.
  size: { type: [Number, String], default: 32 },
  // 'colour' on light surfaces, 'on-ink' on the dark footer and sign-in panel, 'mono' to
  // take the surrounding text colour.
  variant: { type: String, default: 'colour' },
  // Home only, once per visit; the caller decides. The halves meet.
  animate: { type: Boolean, default: false },
})
</script>

<style scoped>
.brand-mark { display: block; flex: none; }
.brand-mark--colour .half--left { fill: var(--brand); }
.brand-mark--colour .half--right { fill: var(--brand-half); }
.brand-mark--on-ink .half--left { fill: var(--surface-page); }
.brand-mark--on-ink .half--right { fill: var(--brand-half); }
.brand-mark--mono .half { fill: currentColor; }

.brand-mark.is-animated .half { animation: var(--dur-brand) var(--ease-out) both; }
.brand-mark.is-animated .half--left { animation-name: half-meet-left; }
.brand-mark.is-animated .half--right { animation-name: half-meet-right; }
@keyframes half-meet-left { from { opacity: 0; transform: translateX(-7px); } }
@keyframes half-meet-right { from { opacity: 0; transform: translateX(7px); } }
</style>
