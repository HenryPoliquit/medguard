<template>
  <div>
    <div class="editorial-container admin-page">
      <EditorialHeader
        eyebrow="Administrator"
        title="Applications"
        size="heading"
        rule
        lede="Check each licence on the PRC's register, then approve or reject it. A decision takes effect on the person's next visit."
      />

      <div v-if="error" class="error-strip mono-line" role="alert">⚠ {{ error }}</div>
      <p v-if="loading" class="mono-line" role="status">Loading…</p>

      <template v-else>
        <section class="admin-section">
          <h2 class="section-title">Waiting <span class="count mono-line">{{ data.pending.length }} waiting</span></h2>
          <p v-if="!data.pending.length" class="admin-none">Nothing waiting.</p>
          <ul class="app-list">
            <li v-for="a in data.pending" :key="a.user_id" class="app-row is-pending">
              <div class="app-who">
                <strong class="app-name">{{ a.full_name || '(no name given)' }}</strong>
                <span class="app-prof">{{ professionOf(a) }}</span>
              </div>
              <dl class="app-facts">
                <div><dt>PRC licence</dt><dd class="data-token">{{ a.licence_no || 'Not given' }}</dd></div>
                <div><dt>Email</dt><dd>{{ a.email }}</dd></div>
                <div v-if="a.institution"><dt>Workplace</dt><dd>{{ a.institution }}</dd></div>
                <div><dt>Applied</dt><dd>{{ dateOf(a.created_at) }}</dd></div>
              </dl>
              <p v-if="a.decided_at" class="app-before">
                Applied again after not being approved on {{ dateOf(a.decided_at) }}<template v-if="a.decision_reason">: {{ a.decision_reason }}</template>
              </p>
              <div class="app-actions">
                <a :href="PRC_LOOKUP" target="_blank" rel="noopener" class="prc-link">Look up on the PRC site</a>
                <button type="button" class="btn-ink btn-small approve" :disabled="busy === a.user_id" @click="act(a, 'approve')">Approve</button>
                <button type="button" class="btn-danger-ghost btn-small reject" @click="open(a, 'reject')">Reject</button>
              </div>
              <div v-if="asking === key(a, 'reject')" class="app-reason">
                <label class="field-label" :for="`reason-${a.user_id}`">Reason, shown to the applicant (optional)</label>
                <input :id="`reason-${a.user_id}`" v-model="reason" maxlength="200" class="reason-input">
                <button type="button" class="btn-danger btn-small confirm-reject" :disabled="busy === a.user_id" @click="act(a, 'reject')">Confirm rejection</button>
              </div>
            </li>
          </ul>
        </section>

        <section class="admin-section">
          <h2 class="section-title">Approved</h2>
          <p v-if="!data.approved.length" class="admin-none">No approved professionals yet.</p>
          <ul class="app-list">
            <li v-for="a in data.approved" :key="a.user_id" class="app-row is-approved">
              <div class="app-who">
                <strong class="app-name">{{ a.full_name || a.email }}</strong>
                <span class="app-prof">{{ professionOf(a) }}</span>
              </div>
              <dl class="app-facts">
                <div v-if="a.licence_no"><dt>PRC licence</dt><dd class="data-token">{{ a.licence_no }}</dd></div>
                <div><dt>Email</dt><dd>{{ a.email }}</dd></div>
                <div><dt>Approved</dt><dd>{{ a.decided_at ? dateOf(a.decided_at) : 'by work-email domain' }}</dd></div>
              </dl>
              <div class="app-actions">
                <button type="button" class="btn-danger-ghost btn-small revoke" @click="open(a, 'revoke')">Revoke</button>
              </div>
              <div v-if="asking === key(a, 'revoke')" class="app-reason">
                <label class="field-label" :for="`revoke-${a.user_id}`">Reason, shown to them (optional)</label>
                <input :id="`revoke-${a.user_id}`" v-model="reason" maxlength="200" class="reason-input">
                <button type="button" class="btn-danger btn-small confirm-revoke" :disabled="busy === a.user_id" @click="act(a, 'revoke')">Confirm revoke</button>
              </div>
            </li>
          </ul>
        </section>

        <section v-if="data.rejected.length" class="admin-section">
          <h2 class="section-title">Not approved</h2>
          <ul class="app-list">
            <li v-for="a in data.rejected" :key="a.user_id" class="app-row is-rejected">
              <div class="app-who">
                <strong class="app-name">{{ a.full_name || a.email }}</strong>
                <span class="app-prof">{{ professionOf(a) }}</span>
              </div>
              <dl class="app-facts">
                <div v-if="a.licence_no"><dt>PRC licence</dt><dd class="data-token">{{ a.licence_no }}</dd></div>
                <div><dt>Email</dt><dd>{{ a.email }}</dd></div>
                <div v-if="a.decision_reason"><dt>Reason</dt><dd>{{ a.decision_reason }}</dd></div>
                <div v-if="a.decided_at"><dt>Decided</dt><dd>{{ dateOf(a.decided_at) }}</dd></div>
              </dl>
              <!-- A mistaken rejection is undone here, without the person applying again. -->
              <div class="app-actions">
                <a :href="PRC_LOOKUP" target="_blank" rel="noopener" class="prc-link">Look up on the PRC site</a>
                <button type="button" class="btn-ghost btn-small approve" :disabled="busy === a.user_id" @click="act(a, 'approve')">Approve</button>
              </div>
            </li>
          </ul>
        </section>

        <section class="admin-section">
          <h2 class="section-title">Work-email domains</h2>
          <p class="admin-note">A verified email on one of these is approved without a licence check. They are changed from the command line, not here.</p>
          <ul class="domain-list">
            <li v-for="d in domains" :key="d.domain"><span class="data-token">{{ d.domain }}</span><span v-if="d.institution"> · {{ d.institution }}</span></li>
            <li v-if="!domains.length" class="admin-none">None.</li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useAuthStore } from '@/stores/store'
import { api } from '@/util/api'
import EditorialHeader from '@/components/EditorialHeader.vue'

// The site administrator's page (docs/audit/2026-10-27-professional-access-spec.md §6): the
// professional applications, decided here, and the work-email domains, read-only. The route guard
// keeps everyone else away as a courtesy; the API's 403 is the control.
const PRC_LOOKUP = 'https://verification.prc.gov.ph/'
const PROFESSIONS = { doctor: 'Doctor', nurse: 'Nurse', pharmacist: 'Pharmacist' }

const auth = useAuthStore()
const data = reactive({ pending: [], approved: [], rejected: [] })
const domains = ref([])
const loading = ref(true)
const error = ref('')
const busy = ref(null)
const asking = ref(null)
const reason = ref('')

const professionOf = (a) => PROFESSIONS[a.profession] ?? 'Approved by work-email domain'
const dateOf = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const key = (a, kind) => `${kind}:${a.user_id}`

async function load() {
  try {
    const [apps, doms] = await Promise.all([api.get('/api/admin/applications'), api.get('/api/admin/domains')])
    Object.assign(data, { pending: apps.data.pending, approved: apps.data.approved, rejected: apps.data.rejected })
    domains.value = doms.data
    auth.pendingApplications = data.pending.length
  } catch (e) {
    error.value = e.message || 'Could not load the applications.'
  } finally {
    loading.value = false
  }
}
onMounted(load)

function open(a, kind) {
  asking.value = key(a, kind)
  reason.value = ''
}

// One decision; the row moves to the list its new status belongs to.
async function act(a, decision) {
  busy.value = a.user_id
  error.value = ''
  try {
    const body = decision === 'approve' ? {} : { reason: reason.value.trim() || undefined }
    const { data: row } = await api.post(`/api/admin/applications/${a.user_id}/${decision}`, body)
    for (const list of ['pending', 'approved', 'rejected']) data[list] = data[list].filter((r) => r.user_id !== a.user_id)
    data[row.status].unshift(row)
    auth.pendingApplications = data.pending.length
    asking.value = null
  } catch (e) {
    error.value = e.message || 'Could not record that decision.'
  } finally {
    busy.value = null
  }
}
</script>

<style scoped>
.admin-page { padding-bottom: var(--space-8); }
.admin-section { margin-top: var(--space-6); }
.section-title { display: flex; align-items: baseline; gap: var(--space-3); font-size: 1.15rem; font-weight: 600; color: var(--ink); margin: 0 0 var(--space-3); }
.count { font-weight: 400; }
.admin-none, .admin-note { color: var(--ink-muted); font-size: 0.92rem; margin: 0 0 var(--space-3); }
.app-list, .domain-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }
.app-row { background: var(--surface-card); border: 1px solid var(--rule); padding: var(--space-4) var(--space-4); }
.app-row.is-pending { border-left: 3px solid var(--brand); }
.app-who { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; }
.app-name { font-size: 1rem; color: var(--ink); }
.app-prof { font-size: 0.86rem; color: var(--ink-muted); }
.app-facts { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-6); margin: var(--space-2) 0 0; }
.app-facts dt { font-size: 0.74rem; color: var(--ink-muted); }
.app-facts dd { margin: 0; font-size: 0.92rem; color: var(--ink); overflow-wrap: anywhere; }
.app-before { margin: var(--space-3) 0 0; padding: 6px var(--space-3); background: var(--surface-panel); border-left: 3px solid var(--rule-strong); font-size: 0.88rem; color: var(--ink); }
.app-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-top: var(--space-3); }
.prc-link { color: var(--brand); font-size: 0.88rem; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; margin-right: auto; }
.app-reason { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-2) var(--space-3); margin-top: var(--space-3); }
.app-reason .field-label { flex-basis: 100%; }
.reason-input {
  flex: 1 1 260px; padding: var(--space-2) var(--space-3); border: 1px solid var(--rule-strong); background: var(--surface-card);
  font-family: var(--font-body); font-size: 0.92rem; color: var(--ink);
}
.domain-list li { font-size: 0.92rem; color: var(--ink); }
</style>
