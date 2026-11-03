<template>
  <!-- A professional's questions, from any page (owner, 2026-11-03). The conversation lives in this
       component and nowhere else, so it goes when the tab closes or reloads, or on sign-out, which
       unmounts this: a question describes the person at the counter, and nothing keeps it. -->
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
      <v-tooltip activator="parent" text="Reference chat" location="left" :open-delay="200" />
    </button>

    <transition name="chat">
      <section v-show="open" class="chat-panel" role="dialog" aria-labelledby="chat-title" @keydown.esc="close">
        <div class="chat-head">
          <h2 id="chat-title" class="chat-title">Reference chat</h2>
          <button v-if="turns.length" type="button" class="btn-quiet chat-clear" @click="clear">Clear</button>
          <IconButton class="chat-close" :icon="mdiClose" label="Close Reference chat" tip="Close" @click="close" />
        </div>
        <!-- Pinned, not in the log: every answer on screen sits under it, however far it has scrolled. -->
        <ReferenceNote class="chat-note" />

        <div ref="log" class="chat-log" role="log">
          <article v-for="turn in turns" :key="turn.id" class="chat-turn">
            <p class="chat-question">{{ turn.question }}</p>
            <div v-if="turn.answer" class="answer-block"><p>{{ turn.answer }}</p></div>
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
          </article>
          <!-- A 3–8 second wait on the model, so say what is happening. The line is the only
               moving thing here, and it stops for a reader who asks for reduced motion. -->
          <template v-if="loading">
            <div class="chat-wait" aria-hidden="true"></div>
            <p class="chat-status">Looking up the reference data…</p>
          </template>
        </div>

        <div class="chat-compose">
          <label class="field-label" for="enquiry">Your question</label>
          <v-textarea
            id="enquiry"
            v-model="question"
            rows="2"
            max-rows="5"
            auto-grow
            hide-details="auto"
            aria-describedby="enquiry-messages"
            :error-messages="refused"
            class="field-input"
            placeholder="e.g. Does warfarin interact with aspirin?"
            @keydown.enter.exact.prevent="send()"
          ></v-textarea>
          <div class="chat-foot">
            <div class="chat-small">
              <p>Each question is looked up on its own, so name the medicines each time.</p>
              <p v-if="remaining !== null" class="remaining">
                {{ remaining }} question{{ remaining === 1 ? '' : 's' }} left today.
              </p>
            </div>
            <v-btn class="btn-primary chat-send" :disabled="!question.trim() || loading" @click="send()">
              <v-icon :icon="mdiSendOutline" size="18" aria-hidden="true" />
              {{ loading ? 'Asking…' : 'Send' }}
            </v-btn>
          </div>
        </div>
      </section>
    </transition>
  </div>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'
import { mdiClose, mdiMessageTextOutline, mdiSendOutline } from '@mdi/js'
import { api } from '@/util/api'
import { failureMessage } from '@/util/states'
import FailedState from '@/components/FailedState.vue'
import IconButton from '@/components/IconButton.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const open = ref(false)
const launcher = ref(null)
const log = ref(null)
const turns = ref([]) // each { id, question, answer, unverified, failure, failureWords }
let nextId = 0
const question = ref('')
const refused = ref('') // what the API said of the question itself, gone once it changes
watch(question, () => { refused.value = '' })
const remaining = ref(null) // today's allowance, as the API last reported it
const loading = ref(false)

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
  Object.assign(turn, { answer: '', unverified: false, failure: null, failureWords: '' })
  loading.value = true
  showLatest()
  try {
    // Only the question asked: the agent answers each one alone, on a fresh lookup.
    const res = await api.post('/api/chat', { message: turn.question })
    turn.answer = res.data?.answer || ''
    remaining.value = res.data?.remaining ?? null
    // An answer with no lookup behind it is the one thing this tool must never present
    // as reference data, so say so rather than rendering it like any other result.
    turn.unverified = !!turn.answer && !res.data?.grounded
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
    loading.value = false
    showLatest()
  }
}
</script>

<style scoped>
/* Under the app bar and the phone menu, which are the framework's, from 1001 up. */
.chat-launcher, .chat-panel { position: fixed; right: var(--space-5); bottom: var(--space-5); z-index: 1000; }

/* Brand, not the accent: pink is each page's one primary action, and this is on every page. */
.chat-launcher {
  display: inline-flex; align-items: center; justify-content: center;
  width: calc(var(--control-height) + var(--space-3)); height: calc(var(--control-height) + var(--space-3));
  background: var(--brand); color: var(--surface-card);
  border: none; border-radius: var(--radius-full); box-shadow: var(--shadow-lift); cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-out);
}
.chat-launcher:active { transform: scale(0.97); }
@media (hover: hover) and (pointer: fine) {
  .chat-launcher:hover { background: var(--brand-strong); }
}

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

/* A phone has no room beside the page, so it takes the whole screen, over the app bar. */
@media (max-width: 599.98px) {
  .chat-panel { inset: 0; width: 100%; height: 100dvh; border: none; border-radius: 0; z-index: 1010; }
}

.chat-head { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule); }
.chat-title { flex: 1; margin: 0; font-size: var(--step-body); font-weight: 700; color: var(--ink); }
.chat-note { margin: 0; padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule); }

/* position: relative, so a turn's offsetTop counts from here (showLatest). */
.chat-log { position: relative; flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: var(--space-4); }
.chat-turn + .chat-turn { margin-top: var(--space-5); }
.chat-question {
  width: fit-content; max-width: 85%; margin: 0 0 var(--space-3) auto; padding: var(--space-2) var(--space-3);
  background: var(--brand-tint); color: var(--ink); border-radius: var(--radius);
  font-size: var(--step-small); white-space: pre-line; overflow-wrap: anywhere;
}
.answer-block { font-size: var(--step-small); line-height: 1.6; color: var(--ink); }
/* Keep the answer's paragraphs and list items; one <p> otherwise runs them together. */
.answer-block p { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
.chat-strip { margin-top: var(--space-3); }

/* 3 px indeterminate line: linear, so it reads as waiting rather than as progress toward an end
   nobody knows. */
.chat-wait { height: 3px; margin-top: var(--space-4); overflow: hidden; background: var(--brand-tint); }
.chat-wait::after {
  content: "";
  display: block;
  width: 40%;
  height: 100%;
  background: var(--brand);
  animation: chat-wait 1.2s linear infinite;
}
@keyframes chat-wait { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@media (prefers-reduced-motion: reduce) { .chat-wait { display: none; } }
.chat-status { margin: var(--space-2) 0 0; font-size: var(--step-small); color: var(--ink-muted); }

.chat-compose { padding: var(--space-3) var(--space-4) var(--space-4); border-top: 1px solid var(--rule); }
.chat-foot { display: flex; align-items: flex-start; gap: var(--space-3); margin-top: var(--space-3); }
.chat-small { flex: 1; font-size: var(--step-caption); line-height: 1.5; color: var(--ink-muted); }
.chat-small p { margin: 0; }
.chat-send { flex: none; }
</style>
