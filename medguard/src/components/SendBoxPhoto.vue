<template>
  <!-- A professional's photo of one registered box, sent for the administrator to review. It waits,
       private, until then. The API decides who may send; the page only offers it to those who can. -->
  <div class="send-photo">
    <p v-if="sent" ref="thanks" class="send-thanks" role="status" tabindex="-1">Thanks. It will appear here once it has been reviewed.</p>
    <button v-else-if="!open" type="button" class="btn-secondary btn-small send-open" @click="openForm">Add a photo of this box</button>
    <div v-else class="send-form">
      <div>
        <label class="field-label" :for="id">Photo of this box</label>
        <input :id="id" ref="fileInput" type="file" accept="image/*" class="send-file" :disabled="sending" :aria-describedby="`${id}-hint`" @change="choose">
      </div>
      <img v-if="preview" class="send-preview" :src="preview" :alt="`Chosen photo of ${name}, not sent yet`" width="160" height="160" @error="refuse">
      <p :id="`${id}-hint`" class="caption send-hint">Check the number on the box is <span class="data-token">{{ reference }}</span>.</p>
      <label class="send-confirm">
        <input v-model="confirmed" type="checkbox" :disabled="sending">
        I took this photo, it shows no patient's details, and MedGuard may show it on this site.
      </label>
      <p v-if="error" class="error-strip" role="alert">{{ error }}</p>
      <button type="button" class="btn-primary send" :disabled="!canSend" @click="send">{{ sending ? 'Sending…' : 'Send' }}</button>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, useId } from 'vue'
import { api } from '@/util/api'
import { prepareBoxPhoto } from '@/util/photoFile'
import { failureWords } from '@/util/states'

const props = defineProps({
  // The registration number the photo is of (not `ref`, which Vue keeps for itself).
  reference: { type: String, required: true },
  // What the box is called, for the preview's description ("Chosen photo of …, not sent yet").
  name: { type: String, required: true },
})

const UNREADABLE = 'This image could not be read. Use a JPEG or PNG.'
const TOO_QUICK = 'You are sending photos too quickly. Wait a minute and try again.'

// A registration number can hold spaces, so a field's id is not made from it.
const id = useId()
const open = ref(false)
const file = ref(null)
const preview = ref('')
const confirmed = ref(false)
const sending = ref(false)
const sent = ref(false)
const error = ref('')
const canSend = computed(() => Boolean(file.value) && confirmed.value && !sending.value)
// The button goes when the form opens, and the form when the photo is sent, so each hands focus on.
const fileInput = ref(null)
const thanks = ref(null)

async function openForm() {
  open.value = true
  await nextTick()
  fileInput.value?.focus()
}

function setFile(next) {
  if (preview.value) URL.revokeObjectURL(preview.value)
  file.value = next
  preview.value = next ? URL.createObjectURL(next) : ''
}

function choose(event) {
  setFile(event.target.files[0] ?? null)
  error.value = ''
}

// What the browser cannot show, it could not have prepared either, so it says so before Send.
function refuse() {
  setFile(null)
  error.value = UNREADABLE
}

// Prepared before anything is sent, so a file the browser cannot read sends nothing. On a failure
// the choice stays, to try again.
async function send() {
  sending.value = true
  error.value = ''
  try {
    const image = await prepareBoxPhoto(file.value)
    await api.post('/api/me/photo-submissions', { ref: props.reference, image, confirmed: true })
    setFile(null)
    sent.value = true
    await nextTick()
    thanks.value?.focus()
  } catch (e) {
    // A limit or a refused store reads in the API's own words, where the shared ones would blame the data.
    // The exception is the limiter's own burst text, which no page shows, as ReferenceChat does.
    const burst = e.status === 429 && !e.message.startsWith('You have sent')
    error.value = e.code === 'unreadable' ? UNREADABLE : burst ? TOO_QUICK : e.status === 429 || e.status === 502 ? e.message : failureWords(e)
  } finally {
    sending.value = false
  }
}
</script>

<style scoped>
.send-photo { margin-bottom: var(--space-2); }
.send-thanks { margin: 0; font-size: var(--step-small); color: var(--ink); }
.send-form { display: grid; justify-items: start; gap: var(--space-3); max-width: 32rem; }
.send-form > * { max-width: 100%; }
.send-file { display: block; max-width: 100%; min-height: var(--control-height); font-size: var(--step-small); color: var(--ink); }
/* The browser's own button, dressed as .btn-secondary. */
.send-file::file-selector-button {
  min-height: var(--control-height); margin-right: var(--space-3); padding: var(--space-2) var(--space-5);
  font-family: var(--font-body); font-size: var(--step-small); font-weight: 700; line-height: 1.2; color: var(--ink);
  background: var(--surface-card); border: 1px solid var(--rule-strong); border-radius: var(--radius); cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.send-preview { display: block; width: var(--box-photo); height: var(--box-photo); object-fit: contain; background: var(--surface-panel); border-radius: var(--radius); }
.send-hint { margin: 0; }
.send-confirm { display: flex; align-items: flex-start; gap: var(--space-3); padding: var(--space-2) 0; font-size: var(--step-small); color: var(--ink); cursor: pointer; }
.send-confirm input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--brand); }
@media (hover: hover) and (pointer: fine) {
  .send-file:hover:not(:disabled)::file-selector-button { background: var(--mark-hover); box-shadow: var(--shadow-hover); }
}
</style>
