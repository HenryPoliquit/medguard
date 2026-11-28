<template>
  <div>
    <div class="page-narrow">
      <PageHeader
        title="Get in touch"
        description="Questions about coverage, a drug MedGuard couldn’t find, or how it fits your counter? Send a note. A person reads every one."
      />

      <dl class="facts contact-facts">
        <div>
          <dt>Email</dt>
          <dd><a :href="`mailto:${site.contactEmail}`" class="contact-link">{{ site.contactEmail }}</a></dd>
        </div>
        <div>
          <dt>Elsewhere</dt>
          <dd>
            <ul class="contact-links">
              <li v-for="s in elsewhere" :key="s.label">
                <a
                  :href="s.href"
                  :aria-label="s.label"
                  :target="s.href.startsWith('http') ? '_blank' : undefined"
                  :rel="s.href.startsWith('http') ? 'noopener' : undefined"
                  class="contact-link"
                >{{ s.label }}</a>
              </li>
            </ul>
          </dd>
        </div>
      </dl>
      <p class="contact-note">MedGuard is a student project. I reply when I can, but cannot promise support.</p>

      <form class="contact-form" @submit.prevent="send">
        <div class="field-block">
          <label class="field-label" for="contact-name">Your name</label>
          <v-text-field
            id="contact-name"
            v-model="name"
            hide-details
            class="field-input"
            placeholder="Jane Dela Cruz, RPh"
          ></v-text-field>
        </div>

        <div class="field-block">
          <label class="field-label" for="contact-subject">Subject</label>
          <v-text-field
            id="contact-subject"
            v-model="subject"
            hide-details="auto"
            aria-describedby="contact-subject-messages"
            :error-messages="subjectError"
            class="field-input"
            placeholder="e.g. A brand name MedGuard couldn’t find"
          ></v-text-field>
        </div>

        <div class="field-block">
          <label class="field-label" for="contact-message">Message</label>
          <v-textarea
            id="contact-message"
            v-model="message"
            rows="5"
            auto-grow
            hide-details="auto"
            aria-describedby="contact-message-messages"
            :error-messages="messageError"
            class="field-input"
            placeholder="Write your note here…"
          ></v-textarea>
        </div>

        <v-btn type="submit" class="btn-primary">
          <v-icon :icon="mdiEmailOutline" size="18" aria-hidden="true" />
          Compose in your mail app
        </v-btn>
        <p class="contact-note">
          This opens your email program with the note prefilled. Nothing is sent until you press send there.
        </p>
      </form>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { mdiEmailOutline } from '@mdi/js'
import PageHeader from '@/components/PageHeader.vue'
import { site, socials } from '@/config/site'
import { focusFirstError } from '@/util/forms'

// The address has its own row above.
const elsewhere = socials.filter((s) => !s.href.startsWith('mailto:'))

const name = ref('')
const subject = ref('')
const message = ref('')

// Said once the form has been sent, and gone as soon as the field is filled. The name is optional.
const tried = ref(false)
const subjectError = computed(() => (tried.value && !subject.value.trim() ? 'Add a subject.' : undefined))
const messageError = computed(() => (tried.value && !message.value.trim() ? 'Write your message.' : undefined))

function send() {
  tried.value = true
  if (subjectError.value || messageError.value) {
    void focusFirstError()
    return
  }
  const signoff = name.value ? `\n\nFrom, ${name.value}` : ''
  const body = `${message.value}${signoff}`
  const href = `mailto:${site.contactEmail}`
    + `?subject=${encodeURIComponent(subject.value)}`
    + `&body=${encodeURIComponent(body)}`
  window.location.href = href
}
</script>

<style scoped>
.contact-facts { margin-top: var(--space-6); }
.contact-link { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }
.contact-links { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
.contact-note { margin: var(--space-3) 0 0; font-size: var(--step-caption); line-height: 1.5; color: var(--ink-muted); }
.contact-form { margin-top: var(--space-6); }
@media (max-width: 599.98px) { .contact-facts, .contact-form { margin-top: var(--space-4); } }
</style>
