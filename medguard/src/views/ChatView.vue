<template>
  <div class="paper-bg chat-page">
    <section class="chat-wrap">
      <span class="label-eyebrow">→ Ask a question</span>
      <h1 class="font-display chat-title">Interaction enquiry.</h1>
      <p class="chat-lede">
        Ask in plain language; answers are composed only from MedGuard's published
        reference lookups. This is a professional reference tool for pharmacists —
        <strong>not a source of generated clinical advice.</strong>
      </p>

      <div class="ask-row">
        <v-textarea
          v-model="question"
          variant="plain"
          rows="2"
          auto-grow
          hide-details
          class="editorial-input"
          placeholder="e.g. Does warfarin interact with aspirin?"
        ></v-textarea>
        <v-btn class="btn-amber" :disabled="!question || loading" @click="ask">
          {{ loading ? 'Asking…' : 'Ask →' }}
        </v-btn>
      </div>

      <div v-if="answer" class="answer-block">
        <p>{{ answer }}</p>
      </div>

      <div v-if="notice" class="notice-block">
        <v-icon size="20" color="info">mdi-information-outline</v-icon>
        <span>{{ notice }}</span>
      </div>
    </section>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { api } from '@/util/api'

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
.chat-wrap { max-width: 720px; margin: 0 auto; padding: 64px 24px; }
.chat-title {
  font-size: clamp(2.2rem, 5vw, 3.4rem);
  letter-spacing: -0.02em;
  margin: 8px 0 16px;
}
.chat-lede {
  font-family: 'Inter Tight', sans-serif;
  color: var(--ink-soft);
  max-width: 52ch;
  margin-bottom: 32px;
}
.chat-lede strong { color: var(--crimson); }
.ask-row { display: flex; gap: 16px; align-items: flex-end; border-bottom: 1px solid var(--ink); padding-bottom: 8px; }
.ask-row .editorial-input { flex: 1; }
.answer-block {
  margin-top: 32px;
  font-family: 'Fraunces', serif;
  font-size: 1.1rem;
  color: var(--ink);
}
.notice-block {
  margin-top: 32px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-family: 'Inter Tight', sans-serif;
  color: var(--ink-soft);
}
</style>
