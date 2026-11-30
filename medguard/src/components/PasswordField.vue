<template>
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

const model = defineModel({ type: String, default: '' })
const shown = ref(false)
</script>
