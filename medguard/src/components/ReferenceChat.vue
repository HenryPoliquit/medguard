<template>
  <!-- A professional's questions, from any page (owner, 2026-11-03), laid out as the chatbot most
       people already know. The conversation lives in this component and nowhere else, so it goes
       when the tab closes or reloads, or on sign-out, which unmounts this: a question describes the
       person at the counter, and nothing keeps it. -->
  <div class="no-print">
    <button
      v-show="!open"
      ref="launcher"
      type="button"
      class="chat-launcher"
      aria-label="Reference chat"
      aria-haspopup="dialog"
      @click="show"
    >
      <v-icon :icon="mdiMessageTextOutline" size="24" aria-hidden="true" />
      <v-tooltip activator="parent" text="Reference chat" location="left" :open-delay="200" :disabled="isPhone" />
    </button>

    <transition name="chat">
      <section v-show="open" class="chat-panel" role="dialog" aria-labelledby="chat-title" @keydown.esc="close">
        <div class="chat-head">
          <BrandMark :size="24" />
          <h2 id="chat-title" class="chat-title">Reference chat</h2>
          <button v-if="turns.length" type="button" class="btn-quiet chat-clear" @click="clear">Clear</button>
          <IconButton class="chat-close" :icon="mdiClose" label="Close Reference chat" tip="Close" @click="close" />
        </div>
        <!-- Pinned, not in the log: every answer on screen sits under it, however far it has scrolled. -->
        <ReferenceNote class="chat-note" />

        <div ref="log" class="chat-log" role="log">
          <div class="chat-reply chat-greeting">
            <BrandMark :size="24" />
            <div class="chat-reply-body">
              <div class="chat-bubble">
                <p>Type a question about a medicine or an interaction, such as “Does warfarin interact with aspirin?”</p>
                <p>You can follow up on an answer, such as “And with metformin?”</p>
                <p>Leave out anyone’s name.</p>
              </div>
            </div>
          </div>

          <article v-for="turn in turns" :key="turn.id" class="chat-turn">
            <p class="chat-question">{{ turn.question }}</p>
            <div class="chat-reply">
              <BrandMark :size="24" />
              <div class="chat-reply-body">
                <!-- A 3–8 second wait on the model, so say what is happening. The dots stop for a
                     reader who asks for reduced motion, and the words stay. -->
                <div v-if="turn.pending" class="chat-bubble chat-typing">
                  <span class="chat-dots" aria-hidden="true"><span></span><span></span><span></span></span>
                  Looking up the reference data…
                </div>
                <div v-if="turn.answer" class="chat-bubble answer-block"><AnswerText :text="turn.answer" /></div>
                <!-- An answer with no lookup behind it is a caution about the answer; a request that
                     did not work is a failure. Two states, two strips, each kept with its own question. -->
                <p v-if="turn.unverified" class="warn-strip chat-strip" role="status">
                  MedGuard looked nothing up for this answer. Treat it as unverified.
                </p>
                <FailedState
                  v-if="turn.failure"
                  :error="turn.failure"
                  :message="turn.failureWords"
                  class="chat-strip"
                  @retry="send(turn)"
                />
              </div>
            </div>
          </article>
        </div>

        <div class="chat-compose">
          <div class="chat-box">
            <v-textarea
              id="enquiry"
              v-model="question"
              rows="1"
              max-rows="5"
              auto-grow
              hide-details="auto"
              aria-label="Your question"
              aria-describedby="enquiry-messages"
              :error-messages="refused"
              class="field-input"
              placeholder="Type your question"
              @keydown.enter.exact.prevent="send()"
            ></v-textarea>
            <IconButton
              class="chat-send"
              :icon="mdiSendOutline"
              label="Send"
              :disabled="!question.trim() || loading"
              @click="send()"
            />
          </div>
          <p v-if="remaining !== null" class="remaining">
            {{ remaining }} question{{ remaining === 1 ? '' : 's' }} left today.
          </p>
        </div>
      </section>
    </transition>
  </div>
</template>

<script setup>
import { useIsPhone } from '@/composables/useMedia'
import { nextTick, ref, watch } from 'vue'
import { mdiClose, mdiMessageTextOutline, mdiSendOutline } from '@mdi/js'
import { api } from '@/util/api'
import { failureMessage } from '@/util/states'
import { AnswerText } from '@/util/answerText'
import BrandMark from '@/components/BrandMark.vue'
import FailedState from '@/components/FailedState.vue'
import IconButton from '@/components/IconButton.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const open = ref(false)
const launcher = ref(null)
const log = ref(null)
const turns = ref([]) // each { id, question, pending, answer, unverified, failure, failureWords }
let nextId = 0
const question = ref('')
const refused = ref('') // what the API said of the question itself, gone once it changes
watch(question, () => { refused.value = '' })
const remaining = ref(null) // today's allowance, as the API last reported it
const loading = ref(false)

// What the API accepts: it refuses more, since this is paid for on every model call in the turn.
const EARLIER_TURNS = 3
const EARLIER_ANSWER = 2000

// The turns before this one, so a follow-up can be understood. A failed turn has nothing to give,
// and an unverified answer must not become what the next one builds on, so only its question goes.
function earlierTurns(turn) {
  return turns.value.slice(0, turns.value.indexOf(turn))
    .filter((t) => t.answer)
    .slice(-EARLIER_TURNS)
    .map((t) => (t.unverified ? { question: t.question } : { question: t.question, answer: t.answer.slice(0, EARLIER_ANSWER) }))
}

const focusBox = () => document.getElementById('enquiry')?.focus()

async function show() {
  open.value = true
  await nextTick()
  focusBox()
}

async function close() {
  open.value = false
  await nextTick()
  launcher.value?.focus()
}

function clear() {
  turns.value = []
  question.value = ''
  focusBox()
}

// The newest question at the top of the log, so a long answer reads from its start.
async function showLatest() {
  await nextTick()
  const latest = log.value?.querySelector('.chat-turn:last-of-type')
  if (latest) log.value.scrollTop = latest.offsetTop
}

async function send(again) {
  if (loading.value) return
  let turn = again
  if (!turn) {
    if (!question.value.trim()) return
    turns.value.push({ id: ++nextId, question: question.value.trim() })
    turn = turns.value.at(-1)
    question.value = ''
  }
  Object.assign(turn, { pending: true, answer: '', unverified: false, failure: null, failureWords: '' })
  loading.value = true
  void showLatest()
  try {
    const history = earlierTurns(turn)
    const res = await api.post('/api/chat', history.length ? { message: turn.question, history } : { message: turn.question })
    turn.answer = res.data?.answer || ''
    remaining.value = res.data?.remaining ?? null
    // An answer with no lookup behind it is the one thing this tool must never present
    // as reference data, so say so rather than rendering it like any other result. The agent's
    // fixed refusal has no lookup behind it either, rightly, and states nothing to verify.
    turn.unverified = !!turn.answer && !res.data?.grounded && !res.data?.refused
    if (!turn.answer) {
      turn.failure = new Error('No answer')
      turn.failureWords = 'No answer came back.'
    }
  } catch (e) {
    if (e.fields?.message) {
      // The server has the last word. The question goes back in the box to be changed; the
      // refusal waits a tick, or the watcher above would take it away with the old text.
      turns.value = turns.value.filter((t) => t !== turn)
      question.value = turn.question
      await nextTick()
      refused.value = e.fields.message
      await nextTick()
      focusBox()
      return
    }
    // 501 until MEDGUARD_AGENT_URL is configured; 502 if the agent is unreachable; 429 at the
    // burst limit or once today's questions are spent. The API's words say what a failure meant
    // ("No lookup was performed"), but a burst limit or no answer at all reads as on every page,
    // and the shared words would be false of a spent day: waiting a moment brings nothing back.
    const shared = e.status === undefined || (e.status === 429 && !e.message.startsWith('Daily'))
    turn.failure = e
    turn.failureWords = shared ? failureMessage(e) : e.message
  } finally {
    turn.pending = false
    loading.value = false
    void showLatest()
  }
}

// A tooltip is for a pointer: closing the chat hands focus back, and it would stay up on a phone.
const isPhone = useIsPhone()
</script>

<style scoped>
/* Under the app bar and the phone menu, which are the framework's, from 1001 up. */
.chat-launcher, .chat-panel { position: fixed; right: var(--space-5); bottom: var(--space-5); z-index: 1000; }

/* The accent, with ink on it as on any primary button (owner, 2026-11-04). */
.chat-launcher {
  display: inline-flex; align-items: center; justify-content: center;
  width: calc(var(--control-height) + var(--space-3)); height: calc(var(--control-height) + var(--space-3));
  background: var(--mark); color: var(--ink);
  border: none; border-radius: var(--radius-full); box-shadow: var(--shadow-lift); cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);
}
.chat-launcher:active { transform: scale(0.97); }

.chat-panel {
  display: flex; flex-direction: column;
  width: min(400px, calc(100vw - 2 * var(--space-5)));
  height: min(640px, calc(100dvh - var(--space-9) - var(--space-5)));
  background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lift); overflow: hidden; transform-origin: bottom right;
}
/* It opens from the button, and leaves the same way. */
.chat-enter-active, .chat-leave-active { transition: opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out); }
.chat-enter-from, .chat-leave-to { opacity: 0; transform: scale(0.97); }

/* A phone has no room beside the page, so it takes the whole screen, over the app bar and the tab
   bar. The button sits just above the tab bar, over the page. */
@media (max-width: 599.98px) {
  .chat-launcher { right: var(--space-4); bottom: calc(var(--tabbar-height) + var(--space-3)); }
  .chat-panel { inset: 0; width: 100%; height: 100dvh; border: none; border-radius: 0; z-index: 1010; }
}

.chat-head { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule); }
.chat-title { flex: 1; margin: 0; font-size: var(--step-body); font-weight: 700; color: var(--ink); }
.chat-clear { margin-right: var(--space-2); }
.chat-note { margin: 0; padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule); }

/* position: relative, so a turn's offsetTop counts from here (showLatest). */
.chat-log { position: relative; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: var(--space-4); }
.chat-turn { margin-top: var(--space-4); }

/* The reader on the right, in the brand; MedGuard on the left, beside its mark. A finding inside
   an answer is words, so no severity colour and no accent reach a bubble. */
.chat-question {
  width: fit-content; max-width: 85%; margin: 0 0 var(--space-3) auto; padding: var(--space-2) var(--space-3);
  background: var(--brand); color: var(--surface-card);
  border-radius: var(--radius-lg) var(--radius-lg) var(--radius-sm) var(--radius-lg);
  font-size: var(--step-small); line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere;
}
.chat-reply { display: flex; align-items: flex-start; gap: var(--space-2); }
.chat-reply-body { flex: 1; min-width: 0; }
.chat-bubble {
  width: fit-content; max-width: 100%; padding: var(--space-2) var(--space-3);
  background: var(--surface-panel); color: var(--ink);
  border-radius: var(--radius-sm) var(--radius-lg) var(--radius-lg) var(--radius-lg);
  font-size: var(--step-small); line-height: 1.5; overflow-wrap: anywhere;
}
.chat-bubble p { margin: 0; }
.chat-bubble p + p { margin-top: var(--space-2); }
/* An answer's elements come from util/answerText.js, so these reach into them. */
.answer-block :deep(p), .answer-block :deep(ul), .answer-block :deep(ol) { margin: 0; }
.answer-block :deep(* + p), .answer-block :deep(* + ul), .answer-block :deep(* + ol) { margin-top: var(--space-2); }
.answer-block :deep(p) { white-space: pre-line; }
.answer-block :deep(.answer-head) { font-weight: 700; }
.answer-block :deep(ul), .answer-block :deep(ol) { padding-inline-start: var(--space-4); }
.answer-block :deep(ul) { list-style: disc; }
.answer-block :deep(ol) { list-style: decimal; }
.answer-block :deep(.answer-sub) { margin-inline-start: var(--space-4); list-style: circle; }
.chat-strip { margin-top: var(--space-2); }
.chat-strip:first-child { margin-top: 0; }

.chat-typing { display: flex; align-items: center; gap: var(--space-2); color: var(--ink-muted); }
.chat-dots { display: inline-flex; flex: none; gap: var(--space-1); }
.chat-dots span { width: 6px; height: 6px; border-radius: var(--radius-full); background: var(--ink-muted); animation: chat-dot 1.2s linear infinite; }
.chat-dots span:nth-child(2) { animation-delay: 0.2s; }
.chat-dots span:nth-child(3) { animation-delay: 0.4s; }
@keyframes chat-dot { 0%, 60%, 100% { opacity: 0.3; } 30% { opacity: 1; } }

.chat-compose { padding: var(--space-3) var(--space-4); border-top: 1px solid var(--rule); }
.chat-box { display: flex; align-items: flex-start; gap: var(--space-2); }
.chat-box .field-input { flex: 1; min-width: 0; }
/* The page's one primary action inside the panel, so the accent, with ink on it as on any other. */
.chat-send { width: var(--control-height); height: var(--control-height); background: var(--mark); color: var(--ink); border-radius: var(--radius-full); }
.remaining { margin: var(--space-2) 0 0; font-size: var(--step-caption); color: var(--ink-muted); }

@media (hover: hover) and (pointer: fine) {
  .chat-launcher:hover { background: var(--mark-light); box-shadow: var(--shadow-hover); }
  .chat-send:hover:not(:disabled) { background: var(--mark-light); color: var(--ink); box-shadow: var(--shadow-hover); }
}
</style>
