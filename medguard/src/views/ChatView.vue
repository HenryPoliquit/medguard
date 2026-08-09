<template>
  <div class="chat-page">
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="Ask a question"
        title="Interaction enquiry."
        size="display"
        lede="Ask in plain language. Answers are composed only from MedGuard’s published
              reference lookups. This is a professional tool, not a source of generated clinical advice."
      />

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

      <ReferenceNote variant="block" class="mt-6" />

      <div v-if="answer" class="answer-block">
        <p>{{ answer }}</p>
      </div>

      <div v-if="notice" class="notice-block" role="status">
        <v-icon size="20" color="info" aria-hidden="true">{{ mdiInformationOutline }}</v-icon>
        <span>{{ notice }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { mdiInformationOutline } from '@mdi/js'
import { ref } from 'vue'
import { api } from '@/util/api'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const question = ref('')
const answer = ref('')
const notice = ref('')
const loading = ref(false)

async function ask() {
  answer.value = ''
  notice.value = ''
  loading.value = true
  try {
    const res = await api.post('/api/chat', { message: question.value })
    answer.value = res.data?.answer || ''
    // An answer with no lookup behind it is the one thing this tool must never present
    // as reference data, so say so rather than rendering it like any other result.
    if (answer.value && !res.data?.grounded) {
      notice.value = 'No reference lookup was performed for this answer. Treat it as unverified.'
    }
  } catch (e) {
    // 501 until MEDGUARD_AGENT_URL is configured; 502 if the agent is unreachable.
    notice.value = e.message || 'Chat is not available yet.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.chat-page { min-height: calc(100vh - 84px); }
.ask-row {
  display: flex;
  gap: 16px;
  align-items: flex-end;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 8px;
}
.ask-field { flex: 1; }
.answer-block {
  margin-top: 32px;
  font-family: var(--font-display);
  font-size: 1.1rem;
  line-height: 1.6;
  color: var(--ink);
}
.notice-block {
  margin-top: 24px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: var(--font-body);
  color: var(--ink-soft);
}
</style>
