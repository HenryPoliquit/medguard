<template>
  <div class="page-narrow">
    <PageHeader
      title="Ask a question"
      description="Ask in plain language. Every answer is built from MedGuard’s reference lookups."
    />
    <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
    <ReferenceNote variant="block" class="page-note" />

    <div class="ask-form">
      <label class="field-label" for="enquiry">Your question</label>
      <v-textarea
        id="enquiry"
        v-model="question"
        rows="2"
        auto-grow
        hide-details="auto"
        aria-describedby="enquiry-messages"
        :error-messages="refused"
        class="field-input"
        placeholder="e.g. Does warfarin interact with aspirin?"
      ></v-textarea>
      <v-btn class="btn-primary ask-button" :disabled="!question || loading" @click="ask">
        <v-icon :icon="mdiSendOutline" size="18" aria-hidden="true" />
        {{ loading ? 'Asking…' : 'Ask' }}
      </v-btn>
    </div>

    <!-- A 3–8 second wait on the model, so say what is happening. The line is the only
         moving thing on the page, and it stops for a reader who asks for reduced motion. -->
    <div v-if="loading" class="ask-progress" aria-hidden="true"></div>
    <p class="ask-status" role="status">
      {{ loading ? 'Looking up the reference data…' : '' }}
    </p>

    <div v-if="answer" class="answer-block">
      <p>{{ answer }}</p>
    </div>

    <!-- An answer with no lookup behind it is a caution about the answer; a request that
         did not work is a failure. Two states, two strips. -->
    <p v-if="unverified" class="warn-strip ask-strip" role="status">
      MedGuard looked nothing up for this answer. Treat it as unverified.
    </p>
    <FailedState v-if="failure" :error="failure" :message="failureWords" class="ask-strip" @retry="ask" />
    <p v-if="remaining !== null" class="remaining">
      {{ remaining }} question{{ remaining === 1 ? '' : 's' }} left today.
    </p>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { mdiSendOutline } from '@mdi/js'
import { api } from '@/util/api'
import { focusFirstError } from '@/util/forms'
import { failureMessage } from '@/util/states'
import FailedState from '@/components/FailedState.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const question = ref('')
const answer = ref('')
const unverified = ref(false)
const failure = ref(null)
const failureWords = ref('')
const remaining = ref(null) // today's allowance, as the API last reported it
const refused = ref('') // what the API said of the question itself, gone once it changes
watch(question, () => { refused.value = '' })
const loading = ref(false)

async function ask() {
  answer.value = ''
  unverified.value = false
  failure.value = null
  refused.value = ''
  loading.value = true
  try {
    const res = await api.post('/api/chat', { message: question.value })
    answer.value = res.data?.answer || ''
    remaining.value = res.data?.remaining ?? null
    // An answer with no lookup behind it is the one thing this tool must never present
    // as reference data, so say so rather than rendering it like any other result.
    unverified.value = !!answer.value && !res.data?.grounded
  } catch (e) {
    if (e.fields?.message) {
      refused.value = e.fields.message
      focusFirstError()
      return
    }
    // 501 until MEDGUARD_AGENT_URL is configured; 502 if the agent is unreachable; 429 at the
    // burst limit or once today's questions are spent. The API's words say what a failure meant
    // ("No lookup was performed"), but a burst limit or no answer at all reads as on every page,
    // and the shared words would be false of a spent day: waiting a moment brings nothing back.
    const shared = e.status === undefined || (e.status === 429 && !e.message.startsWith('Daily'))
    failure.value = e
    failureWords.value = shared ? failureMessage(e) : e.message
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.ask-form { margin-top: var(--space-6); }
.ask-button { margin-top: var(--space-4); }

/* 3 px indeterminate line under the question: linear, so it reads as waiting rather than
   as progress toward an end nobody knows. Duration fixed by the spec. */
.ask-progress { height: 3px; margin-top: var(--space-4); overflow: hidden; background: var(--brand-tint); }
.ask-progress::after {
  content: "";
  display: block;
  width: 40%;
  height: 100%;
  background: var(--brand);
  animation: ask-wait 1.2s linear infinite;
}
@keyframes ask-wait { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@media (prefers-reduced-motion: reduce) { .ask-progress { display: none; } }

.ask-status { min-height: 1.4em; margin: var(--space-2) 0 0; font-size: var(--step-small); color: var(--ink-muted); }
.ask-strip { margin-top: var(--space-5); }

.answer-block { margin-top: var(--space-5); font-size: var(--step-body); line-height: 1.6; color: var(--ink); }
/* Keep the answer's paragraphs and list items; one <p> otherwise runs them together. */
.answer-block p { margin: 0; white-space: pre-line; }
.remaining { margin: var(--space-4) 0 0; font-size: var(--step-caption); color: var(--ink-muted); }
</style>
