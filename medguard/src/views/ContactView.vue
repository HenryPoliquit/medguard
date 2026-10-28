<template>
  <div>
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="Contact"
        title="Get in touch."
        size="display"
        rule
        lede="Questions about coverage, a drug MedGuard couldn’t find, or how it fits your
              counter? Send a note. A person reads every one."
      />

      <div class="contact-grid mt-12">
        <!-- Direct details -->
        <aside class="contact-aside">
          <div class="label-eyebrow mb-2">Email</div>
          <a :href="`mailto:${site.contactEmail}`" class="contact-email">{{ site.contactEmail }}</a>

          <div class="label-eyebrow mt-8 mb-2">Elsewhere</div>
          <ul class="contact-links">
            <li v-for="s in socials" :key="s.label">
              <a
                :href="s.href"
                :aria-label="s.label"
                :target="s.href.startsWith('http') ? '_blank' : undefined"
                :rel="s.href.startsWith('http') ? 'noopener' : undefined"
              >
                <v-icon size="18" aria-hidden="true" class="me-2">{{ s.icon }}</v-icon>{{ s.label }}
              </a>
            </li>
          </ul>

          <p class="contact-note mono-line mt-8">
            MedGuard is a student project. I reply when I can, but cannot promise support.
          </p>
        </aside>

        <!-- mailto form -->
        <section class="contact-form-panel">
          <form @submit.prevent="send">
            <div class="field-block">
              <label class="field-label" for="contact-name">
                Your name
              </label>
              <v-text-field
                id="contact-name"
                v-model="name"
                hide-details
                class="editorial-input"
                placeholder="Jane Dela Cruz, RPh"
              ></v-text-field>
            </div>

            <div class="field-block">
              <label class="field-label" for="contact-subject">
                Subject
              </label>
              <v-text-field
                id="contact-subject"
                v-model="subject"
                hide-details
                class="editorial-input"
                placeholder="e.g. A brand name MedGuard couldn’t find"
              ></v-text-field>
            </div>

            <div class="field-block">
              <label class="field-label" for="contact-message">
                Message
              </label>
              <v-textarea
                id="contact-message"
                v-model="message"
                rows="5"
                auto-grow
                hide-details
                class="editorial-input"
                placeholder="Write your note here…"
              ></v-textarea>
            </div>

            <v-btn type="submit" class="btn-ink mt-4" size="x-large" :disabled="!canSend">
              Compose in your mail app →
            </v-btn>
            <p class="contact-hint mono-line mt-3">
              This opens your email program with the note prefilled. Nothing is sent until you press send there.
            </p>
          </form>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import EditorialHeader from '@/components/EditorialHeader.vue'
import { site, socials } from '@/config/site'

const name = ref('')
const subject = ref('')
const message = ref('')

const canSend = computed(() => subject.value.trim() && message.value.trim())

function send() {
  if (!canSend.value) return
  const signoff = name.value ? `\n\nFrom, ${name.value}` : ''
  const body = `${message.value}${signoff}`
  const href = `mailto:${site.contactEmail}`
    + `?subject=${encodeURIComponent(subject.value)}`
    + `&body=${encodeURIComponent(body)}`
  window.location.href = href
}
</script>

<style scoped>
.contact-grid {
  display: grid;
  grid-template-columns: 0.8fr 1.2fr;
  gap: var(--space-7);
  align-items: start;
}
@media (max-width: 760px) { .contact-grid { grid-template-columns: 1fr; gap: var(--space-6); } }

.contact-aside {
  border-right: 1px solid var(--rule);
  padding-right: var(--space-6);
}
@media (max-width: 760px) {
  .contact-aside { border-right: none; border-bottom: 1px solid var(--rule); padding-right: 0; padding-bottom: var(--space-6); }
}
.contact-email {
  font-family: var(--font-mono);
  font-size: 0.95rem;
  color: var(--ink);
  text-decoration: none;
  border-bottom: 1px solid var(--brand);
}
.contact-links { list-style: none; padding: 0; margin: 0; display: grid; gap: var(--space-3); }
.contact-links a {
  display: inline-flex;
  align-items: center;
  font-family: var(--font-body);
  font-size: 0.92rem;
  color: var(--ink);
  text-decoration: none;
}
.contact-links a:hover { color: var(--brand); }
.contact-note { color: var(--ink-muted); font-size: 0.7rem; line-height: 1.5; }

.field-block { margin-bottom: var(--space-5); }
.contact-hint { color: var(--ink-muted); font-size: 0.68rem; line-height: 1.5; }
</style>
