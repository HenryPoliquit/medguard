<template>
  <div class="paper-bg">
    <div class="editorial-container editorial-container--narrow ink-rise">
      <EditorialHeader
        eyebrow="Contact"
        title="Get in touch."
        size="display"
        rule
        lede="Have a question about coverage, a drug that didn’t resolve, or how MedGuard fits
              your counter? Send a note. It reaches a real inbox."
      />

      <div class="contact-grid mt-10">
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
            MedGuard is a student project. Replies are best-effort, not a support guarantee.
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
                variant="plain"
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
                variant="plain"
                hide-details
                class="editorial-input"
                placeholder="e.g. A brand name that didn’t resolve"
              ></v-text-field>
            </div>

            <div class="field-block">
              <label class="field-label" for="contact-message">
                Message
              </label>
              <v-textarea
                id="contact-message"
                v-model="message"
                variant="plain"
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
  gap: 48px;
  align-items: start;
}
@media (max-width: 760px) { .contact-grid { grid-template-columns: 1fr; gap: 36px; } }

.contact-aside {
  border-right: 1px solid var(--rule);
  padding-right: 32px;
}
@media (max-width: 760px) {
  .contact-aside { border-right: none; border-bottom: 1px solid var(--rule); padding-right: 0; padding-bottom: 28px; }
}
.contact-email {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.95rem;
  color: var(--ink);
  text-decoration: none;
  border-bottom: 1px solid var(--amber);
}
.contact-links { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
.contact-links a {
  display: inline-flex;
  align-items: center;
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.92rem;
  color: var(--ink);
  text-decoration: none;
}
.contact-links a:hover { color: var(--amber); }
.contact-note { color: var(--ink-mute); font-size: 0.7rem; line-height: 1.5; }

.field-block { margin-bottom: 26px; }
.field-label {
  display: flex; align-items: baseline; gap: 10px;
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.82rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--ink-soft);
  margin-bottom: 4px;
}
.contact-hint { color: var(--ink-mute); font-size: 0.68rem; line-height: 1.5; }
</style>
