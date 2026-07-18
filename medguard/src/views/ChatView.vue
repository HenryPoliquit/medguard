<template>
  <div class="paper-bg chat-page">
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="→ Ask a question"
        title="Interaction enquiry."
        size="display"
        lede="Ask in plain language. Answers are composed only from MedGuard’s published
              reference lookups. This is a professional tool, not a source of generated clinical advice."
      />

      <div class="ask-row mt-8">
        <div class="ask-field">
          <label class="field-label" for="enquiry">
            <span class="field-no">?</span> Your question
          </label>
          <v-textarea
            id="enquiry"
            v-model="question"
            variant="plain"
            rows="2"
            auto-grow
            hide-details
            class="editorial-input"
            placeholder="e.g. Does warfarin interact with aspirin?"
          ></v-textarea>
        </div>
        <v-btn class="btn-amber" :disabled="!question || loading" @click="ask">
          {{ loading ? 'Asking…' : 'Ask →' }}
        </v-btn>
      </div>

      <ReferenceNote variant="block" class="mt-6" />

      <div v-if="answer" class="answer-block">
        <p>{{ answer }}</p>
      </div>

      <div v-if="notice" class="notice-block" role="status">
        <v-icon size="20" color="info" aria-hidden="true">mdi-information-outline</v-icon>
        <span>{{ notice }}</span>
      </div>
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
const notice = ref('')
const loading = ref(false)

async function ask() {
  answer.value = ''
  notice.value = ''
  loading.value = true
  try {
    const res = await api.post('/api/chat', { message: question.value })
    answer.value = res.answer || ''
  } catch (e) {
    // Layer 4 (AI orchestration) is deferred; the endpoint returns 501 for now.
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
.field-label {
  display: flex; align-items: baseline; gap: 10px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
  margin-bottom: 4px;
}
.field-no {
  color: var(--amber); border: 1px solid var(--amber);
  padding: 1px 6px; font-size: 0.62rem;
}
.answer-block {
  margin-top: 32px;
  font-family: 'Fraunces', serif;
  font-size: 1.1rem;
  line-height: 1.6;
  color: var(--ink);
}
.notice-block {
  margin-top: 24px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: 'Inter Tight', sans-serif;
  color: var(--ink-soft);
}
</style>
