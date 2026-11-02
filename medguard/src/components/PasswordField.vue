<template>
  <!-- id, autocomplete, rules and the rest fall through to the framework's field. -->
  <v-text-field
    v-model="model"
    :type="shown ? 'text' : 'password'"
    hide-details="auto"
    class="field-input"
  >
    <template #append-inner>
      <IconButton
        class="password-eye" :icon="shown ? mdiEyeOffOutline : mdiEyeOutline"
        :label="shown ? 'Hide password' : 'Show password'" :aria-pressed="String(shown)"
        @click="shown = !shown"
      />
    </template>
  </v-text-field>
</template>

<script setup>
import { ref } from 'vue'
import { mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js'
import IconButton from '@/components/IconButton.vue'

// A password box with its show and hide eye: every page that asks for a password uses this one.
const model = defineModel({ type: String, default: '' })
const shown = ref(false)
</script>
