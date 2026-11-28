<template>
  <div class="page-wide">
    <PageHeader title="Admin" description="What needs you now." />

    <!-- What needs the administrator, each with the button that deals with it, and nothing else.
         Each row loads and fails on its own, and a list that could not be read is never a 0. -->
    <ul class="todo">
      <li class="todo-row apps-row">
        <FailedState v-if="apps.failure" :error="apps.failure" @retry="loadApps" />
        <LoadingLine v-else-if="apps.count === null" what="the applications" />
        <p v-else-if="!apps.count" class="todo-none">Nothing needs you right now.</p>
        <template v-else>
          <span class="todo-n">{{ apps.count }}</span>
          <div class="todo-words"><strong class="todo-what">{{ apps.count === 1 ? 'application' : 'applications' }} waiting</strong></div>
          <RouterLink to="/admin/applications" class="btn-primary">Review</RouterLink>
        </template>
      </li>

      <!-- Sent for review: a row only while some wait, or while the list cannot be read, which is
           not the same as none waiting. -->
      <li v-if="sent.failure || sent.count" class="todo-row sent-row">
        <FailedState v-if="sent.failure" :error="sent.failure" @retry="loadSent" />
        <template v-else>
          <span class="todo-n">{{ sent.count }}</span>
          <div class="todo-words"><strong class="todo-what">{{ sent.count === 1 ? 'photo' : 'photos' }} waiting for review</strong></div>
          <RouterLink to="/admin/photos" class="btn-primary">Review</RouterLink>
        </template>
      </li>

      <li class="todo-row photos-row">
        <FailedState v-if="photos.failure" :error="photos.failure" @retry="loadPhotos" />
        <LoadingLine v-else-if="photos.count === null" what="the photos" />
        <template v-else>
          <span class="todo-n">{{ photos.count }}</span>
          <div class="todo-words">
            <strong class="todo-what">{{ photos.count === 1 ? 'box' : 'boxes' }} with a photo</strong>
            <span class="todo-aim">{{ aim }}</span>
            <div class="todo-bar" aria-hidden="true"><i :style="{ width: `${(Math.min(photos.count, PHOTO_TARGET.most) * 100) / PHOTO_TARGET.most}%` }" /></div>
          </div>
          <RouterLink to="/admin/photos" class="btn-secondary">Add photos</RouterLink>
        </template>
      </li>
    </ul>
  </div>
</template>

<script setup>
import { computed, onActivated, reactive } from 'vue'
import { useAuthStore } from '@/stores/store'
import { api } from '@/util/api'
import { PHOTO_TARGET } from '@/config/site'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'

// The admin area's first page (docs/audit/2026-11-06-admin-area-spec.md): applications waiting, the
// box photos sent for review, then box photos toward the owner's target. The count has no age:
// created_at is a person's first application, and a re-application keeps it. The route guard is a
// courtesy; the API's 403 is the control.
const auth = useAuthStore()
const apps = reactive({ count: null, failure: null })
const photos = reactive({ count: null, failure: null })
const sent = reactive({ count: null, failure: null })

const aim = computed(() => (photos.count >= PHOTO_TARGET.most
  ? `Aim met: ${PHOTO_TARGET.most} or more`
  : `Aim: at least ${PHOTO_TARGET.least}, up to ${PHOTO_TARGET.most}`))

// A re-read keeps the last count on screen until the new one lands; a failed read clears it.
async function loadApps() {
  apps.failure = null
  try {
    apps.count = (await api.get('/api/admin/applications')).data.pending.length
    auth.pendingApplications = apps.count
  } catch (e) {
    apps.failure = e
    apps.count = null
  }
}

async function loadPhotos() {
  photos.failure = null
  try {
    photos.count = (await api.get('/api/admin/photos')).data.length
  } catch (e) {
    photos.failure = e
    photos.count = null
  }
}

async function loadSent() {
  sent.failure = null
  try {
    sent.count = (await api.get('/api/admin/photo-submissions')).data.length
    auth.pendingPhotos = sent.count
  } catch (e) {
    sent.failure = e
    sent.count = null
  }
}

// The admin area keeps its pages alive, so this runs each time the Overview is shown, the first
// time included: a decision on Applications or Box photos, or a photo saved, shows on the way back.
onActivated(() => {
  void loadApps()
  void loadSent()
  void loadPhotos()
})
</script>

<style scoped>
.todo { list-style: none; max-width: 48rem; margin: var(--space-6) 0 0; padding: 0; display: grid; gap: var(--space-4); }
.todo-row {
  display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) var(--space-5);
  padding: var(--space-5); background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius-lg);
}
.todo-row > .failed-state, .todo-row > .loading-line, .todo-none { flex: 1 1 100%; }
.todo-n { min-width: 2ch; font-size: var(--step-title); font-weight: 800; line-height: 1; color: var(--ink); }
.todo-words { flex: 1 1 14rem; display: grid; gap: var(--space-1); min-width: 0; }
.todo-what { font-size: var(--step-body); color: var(--ink); }
.todo-aim { font-size: var(--step-small); color: var(--ink-muted); }
.todo-none { margin: 0; font-size: var(--step-body); color: var(--ink); }
.todo-bar { height: 6px; margin-top: var(--space-1); background: var(--surface-panel); border-radius: var(--radius-full); overflow: hidden; }
.todo-bar i { display: block; height: 100%; background: var(--brand); }
/* A phone: each row runs to the edges, as a waiting application does. */
@media (max-width: 599.98px) {
  .todo { gap: 0; margin-top: var(--space-4); }
  .todo-row { margin-inline: calc(-1*var(--space-4)); padding: var(--space-3) var(--space-4); border-radius: 0; border-width: 1px 0; }
  .todo-row + .todo-row { border-top: 0; }
}
</style>
