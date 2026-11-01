<template>
  <div class="chat-page">
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="Ask a question"
        title="Interaction enquiry."
        size="heading"
        lede="Ask in plain language. Every answer is built from MedGuard’s reference lookups."
      />
      <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
      <ReferenceNote variant="block" class="page-note" />

      <div class="ask-row mt-8">
        <div class="ask-field">
          <label class="field-label" for="enquiry">
            Your question
          </label>
          <v-textarea
            id="enquiry"
            v-model="question"
            rows="2"
            auto-grow
            hide-details
            class="editorial-input"
            placeholder="e.g. Does warfarin interact with aspirin?"
          ></v-textarea>
        </div>
        <v-btn class="btn-ink" size="x-large" :disabled="!question || loading" @click="ask">
          {{ loading ? 'Asking…' : 'Ask →' }}
        </v-btn>
      </div>

      <!-- A 3–8 second wait on the model, so say what is happening. The line is the only
           moving thing on the page, and it stops for a reader who asks for reduced motion. -->
      <div v-if="loading" class="ask-progress" aria-hidden="true"></div>
      <p class="ask-status mono-line" role="status">
        {{ loading ? 'Looking up the reference data…' : '' }}
      </p>


      <div v-if="answer" class="answer-block">
        <p>{{ answer }}</p>
      </div>

      <!-- An answer with no lookup behind it is a caution about the answer; a request that
           did not work is a failure. Two states, two strips. -->
      <p v-if="unverified" class="warn-strip mt-6" role="status">
        MedGuard looked nothing up for this answer. Treat it as unverified.
      </p>
      <p v-if="error" class="error-strip mt-6" role="alert">{{ error }}</p>
      <p v-if="remaining !== null" class="remaining mono-line">
        {{ remaining }} question{{ remaining === 1 ? '' : 's' }} left today.
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { api } from '@/util/api'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const question = ref('')
const answer = ref('')
const unverified = ref(false)
const error = ref('')
const remaining = ref(null) // today's allowance, as the API last reported it
const loading = ref(false)

async function ask() {
  answer.value = ''
  unverified.value = false
  error.value = ''
  loading.value = true
  try {
    const res = await api.post('/api/chat', { message: question.value })
    answer.value = res.data?.answer || ''
    remaining.value = res.data?.remaining ?? null
    // An answer with no lookup behind it is the one thing this tool must never present
    // as reference data, so say so rather than rendering it like any other result.
    unverified.value = !!answer.value && !res.data?.grounded
  } catch (e) {
    // 501 until MEDGUARD_AGENT_URL is configured; 502 if the agent is unreachable; 429
    // once today's questions are spent. A failure, so the error strip.
    error.value = e.message || 'Chat is not available yet.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.chat-page { min-height: calc(100vh - 84px); }
.ask-row {
  display: flex;
  gap: var(--space-4);
  align-items: flex-end;
  border-bottom: 1px solid var(--ink);
  padding-bottom: var(--space-2);
}
.ask-field { flex: 1; }

/* 3 px indeterminate line under the question: linear, so it reads as waiting rather than
   as progress toward an end nobody knows. Duration fixed by the spec. */
.ask-progress { height: 3px; overflow: hidden; background: var(--brand-tint); }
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

.ask-status { min-height: 1.4em; margin: 6px 0 0; color: var(--ink-muted); }

.answer-block {
  margin-top: var(--space-6);
  font-family: var(--font-body);
  font-size: 1.05rem;
  line-height: 1.6;
  color: var(--ink);
}
/* Keep the answer's paragraphs and list items; one <p> otherwise runs them together. */
.answer-block p { margin: 0; white-space: pre-line; }
.remaining { margin-top: var(--space-4); color: var(--ink-muted); }
</style>
