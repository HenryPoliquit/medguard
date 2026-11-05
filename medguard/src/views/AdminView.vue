<template>
  <div>
    <div class="page-wide">
      <PageHeader
        title="Applications"
        description="Check each licence on the PRC's register, then approve or reject it. A decision takes effect on the person's next visit."
      />
      <p class="admin-links"><RouterLink to="/admin/photos" class="btn-quiet">Box photos</RouterLink></p>

      <LoadingLine v-if="loading" what="the applications" class="admin-state" />
      <!-- Applications that could not be read are never an empty list. -->
      <FailedState v-else-if="failure" :error="failure" class="admin-state" @retry="load" />

      <template v-else>
        <p v-if="error" class="error-strip admin-state" role="alert">{{ error }}</p>

        <!-- Each waiting application is a decision to make, so it gets a card of its own. -->
        <section class="admin-section">
          <h2 class="section-title">Waiting <span class="count">{{ data.pending.length }}</span></h2>
          <p v-if="!data.pending.length" class="admin-none">Nothing waiting.</p>
          <ul v-else class="app-cards">
            <li v-for="a in data.pending" :key="a.user_id" class="app-row app-card is-pending">
              <div class="app-head">
                <div class="app-who">
                  <strong class="app-name">{{ a.full_name || NO_NAME }}</strong>
                  <span class="app-prof">{{ PROFESSIONS[a.profession] }}</span>
                </div>
                <span class="app-prof">Applied {{ dateOf(a.created_at) }}</span>
              </div>
              <dl class="app-facts">
                <div><dt>PRC licence</dt><dd class="data-token">{{ a.licence_no || 'Not given' }}</dd></div>
                <div><dt>Email</dt><dd>{{ a.email }}</dd></div>
                <div v-if="a.institution"><dt>Workplace</dt><dd>{{ a.institution }}</dd></div>
              </dl>
              <p v-if="a.decided_at" class="app-before">
                Applied again after not being approved on {{ dateOf(a.decided_at) }}<template v-if="a.decision_reason">: {{ a.decision_reason }}</template>
              </p>
              <div class="app-actions">
                <a :href="PRC_LOOKUP" target="_blank" rel="noopener" class="prc-link">Look up on the PRC site</a>
                <button type="button" class="btn-danger-ghost reject" @click="open(a, 'reject')"><v-icon :icon="mdiClose" size="18" aria-hidden="true" />Reject</button>
                <button type="button" class="btn-primary approve" :disabled="busy === a.user_id" @click="act(a, 'approve')"><v-icon :icon="mdiCheck" size="18" aria-hidden="true" />Approve</button>
              </div>
              <div v-if="asking === key(a, 'reject')" class="app-reason">
                <label class="field-label" :for="`reason-${a.user_id}`">Reason, shown to the applicant (optional)</label>
                <input :id="`reason-${a.user_id}`" v-model="reason" maxlength="200" class="search-input reason-input">
                <button type="button" class="btn-danger confirm-reject" :disabled="busy === a.user_id" @click="act(a, 'reject')">Confirm rejection</button>
              </div>
            </li>
          </ul>
        </section>

        <!-- Decided people are a list to scan: one table, one row a person. Its roles are explicit,
             since its CSS stacks it on a phone. A person's row and their reason share a tbody, so
             they stay together. -->
        <section class="admin-section">
          <h2 class="section-title">Approved <span class="count">{{ data.approved.length }}</span></h2>
          <p v-if="!data.approved.length" class="admin-none">No approved professionals yet.</p>
          <table v-else class="app-table" role="table" aria-label="Approved professionals">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Name</th>
                <th scope="col" role="columnheader">PRC licence</th>
                <th scope="col" role="columnheader">Email</th>
                <th scope="col" role="columnheader">Approved</th>
                <th scope="col" role="columnheader"><span class="d-sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody v-for="a in data.approved" :key="a.user_id" class="app-row is-approved" role="rowgroup">
              <tr role="row">
                <td role="cell">
                  <strong class="app-name">{{ a.full_name || NO_NAME }}</strong>
                  <span v-if="PROFESSIONS[a.profession]" class="app-prof">{{ PROFESSIONS[a.profession] }}</span>
                </td>
                <td role="cell" class="data-token" data-label="PRC licence">{{ a.licence_no }}</td>
                <td role="cell" data-label="Email">{{ a.email }}</td>
                <td role="cell" data-label="Approved">{{ a.decided_at ? dateOf(a.decided_at) : 'By work-email domain' }}</td>
                <td role="cell" class="app-action">
                  <button type="button" class="btn-danger-ghost btn-small revoke" @click="open(a, 'revoke')"><v-icon :icon="mdiCancel" size="18" aria-hidden="true" />Revoke</button>
                </td>
              </tr>
              <tr v-if="asking === key(a, 'revoke')" role="row">
                <td role="cell" colspan="5">
                  <div class="app-reason">
                    <label class="field-label" :for="`revoke-${a.user_id}`">Reason, shown to them (optional)</label>
                    <input :id="`revoke-${a.user_id}`" v-model="reason" maxlength="200" class="search-input reason-input">
                    <button type="button" class="btn-danger confirm-revoke" :disabled="busy === a.user_id" @click="act(a, 'revoke')">Confirm revoke</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section v-if="data.rejected.length" class="admin-section">
          <h2 class="section-title">Not approved <span class="count">{{ data.rejected.length }}</span></h2>
          <table class="app-table" role="table" aria-label="Applications not approved">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Name</th>
                <th scope="col" role="columnheader">PRC licence</th>
                <th scope="col" role="columnheader">Email</th>
                <th scope="col" role="columnheader">Decided</th>
                <th scope="col" role="columnheader"><span class="d-sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody v-for="a in data.rejected" :key="a.user_id" class="app-row is-rejected" role="rowgroup">
              <tr role="row">
                <td role="cell">
                  <strong class="app-name">{{ a.full_name || NO_NAME }}</strong>
                  <span v-if="PROFESSIONS[a.profession]" class="app-prof">{{ PROFESSIONS[a.profession] }}</span>
                </td>
                <td role="cell" class="data-token" data-label="PRC licence">{{ a.licence_no }}</td>
                <td role="cell" data-label="Email">{{ a.email }}</td>
                <td role="cell" data-label="Decided">
                  <template v-if="a.decided_at">{{ dateOf(a.decided_at) }}</template>
                  <span v-if="a.decision_reason" class="app-prof">{{ a.decision_reason }}</span>
                </td>
                <!-- A mistaken rejection is undone here, without the person applying again. -->
                <td role="cell" class="app-action">
                  <a :href="PRC_LOOKUP" target="_blank" rel="noopener" class="prc-link">Look up</a>
                  <button type="button" class="btn-secondary btn-small approve" :disabled="busy === a.user_id" @click="act(a, 'approve')"><v-icon :icon="mdiCheck" size="18" aria-hidden="true" />Approve</button>
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="admin-section">
          <h2 class="section-title">Work-email domains</h2>
          <p class="admin-note">A verified email on one of these is approved without a licence check. They are changed from the command line, not here.</p>
          <ul class="domain-list">
            <li v-for="d in domains" :key="d.domain"><span class="data-token">{{ d.domain }}</span><span v-if="d.institution">, {{ d.institution }}</span></li>
            <li v-if="!domains.length" class="admin-none">None.</li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { mdiCancel, mdiCheck, mdiClose } from '@mdi/js'
import { useAuthStore } from '@/stores/store'
import { api } from '@/util/api'
import { failureWords } from '@/util/states'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'

// The site administrator's page (docs/audit/2026-10-27-professional-access-spec.md §6): the
// professional applications, decided here, and the work-email domains, read-only. The route guard
// keeps everyone else away as a courtesy; the API's 403 is the control.
const PRC_LOOKUP = 'https://verification.prc.gov.ph/'
const PROFESSIONS = { doctor: 'Doctor', nurse: 'Nurse', pharmacist: 'Pharmacist' }
const NO_NAME = '(no name given)'

const auth = useAuthStore()
const data = reactive({ pending: [], approved: [], rejected: [] })
const domains = ref([])
const loading = ref(true)
const failure = ref(null) // the lists could not be read
const error = ref('') // a decision could not be recorded
const busy = ref(null)
const asking = ref(null)
const reason = ref('')

const dateOf = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const key = (a, kind) => `${kind}:${a.user_id}`

async function load() {
  loading.value = true
  failure.value = null
  try {
    const [apps, doms] = await Promise.all([api.get('/api/admin/applications'), api.get('/api/admin/domains')])
    Object.assign(data, { pending: apps.data.pending, approved: apps.data.approved, rejected: apps.data.rejected })
    domains.value = doms.data
    auth.pendingApplications = data.pending.length
  } catch (e) {
    failure.value = e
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
    error.value = failureWords(e)
  } finally {
    busy.value = null
  }
}
</script>

<style scoped>
.admin-state { margin-top: var(--space-5); }
.admin-links { margin: var(--space-3) 0 0; }
.admin-section { margin-top: var(--space-7); }
.section-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-3); margin: 0 0 var(--space-4); font-family: var(--font-body); font-size: var(--step-section); font-weight: 700; color: var(--ink); }
.count { font-size: var(--step-small); font-weight: 400; color: var(--ink-muted); }
.admin-none, .admin-note { margin: 0 0 var(--space-3); font-size: var(--step-small); color: var(--ink-muted); }
.domain-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); font-size: var(--step-small); color: var(--ink); }

.app-name { font-size: var(--step-body); color: var(--ink); }
.app-prof { font-size: var(--step-small); color: var(--ink-muted); }
.prc-link { font-size: var(--step-small); font-weight: 700; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }

/* A waiting application: who, what to check, then the decision. */
.app-cards { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
.app-card { display: grid; gap: var(--space-4); padding: var(--space-5); background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius-lg); }
.app-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-1) var(--space-4); }
.app-who { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); }
.app-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: var(--space-3) var(--space-5); margin: 0; font-size: var(--step-small); }
.app-facts dt { color: var(--ink-muted); }
.app-facts dd { margin: 0; color: var(--ink); overflow-wrap: anywhere; }
.app-before { margin: 0; padding: var(--space-3) var(--space-4); background: var(--surface-panel); border-radius: var(--radius); font-size: var(--step-small); color: var(--ink); }
.app-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-3); }
.app-actions .prc-link { margin-right: auto; }
.app-reason { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
.app-reason .field-label { flex-basis: 100%; margin: 0; }
.reason-input { flex: 1 1 260px; width: auto; }

/* The decided: a table to scan. */
.app-table { width: 100%; border-collapse: collapse; font-size: var(--step-small); }
.app-table th { padding: 0 var(--space-4) var(--space-2) 0; border-bottom: 1px solid var(--rule-strong); text-align: left; font-weight: 500; color: var(--ink-muted); }
.app-table td { padding: var(--space-3) var(--space-4) var(--space-3) 0; border-bottom: 1px solid var(--rule); vertical-align: middle; color: var(--ink); overflow-wrap: anywhere; }
.app-table td .app-prof { display: block; }
.app-action { width: 1%; padding-right: 0 !important; text-align: right; white-space: nowrap; }
.app-action .prc-link { margin-right: var(--space-3); }

/* On a phone each person is a block, each value under its name. */
@media (max-width: 720px) {
  .app-table, .app-table tbody, .app-table tr, .app-table td { display: block; }
  .app-table thead { display: none; }
  .app-table tbody { padding: var(--space-3) 0; border-bottom: 1px solid var(--rule); }
  .app-table td { padding: var(--space-1) 0; border-bottom: none; }
  .app-table td:empty { display: none; }
  .app-table td[data-label]::before { content: attr(data-label); display: block; font-family: var(--font-body); font-size: var(--step-caption); color: var(--ink-muted); }
  .app-action { width: auto; padding-top: var(--space-2) !important; text-align: left; }
  /* The decision's two buttons stay side by side, with the look-up above them. */
  .app-actions .prc-link { flex-basis: 100%; }
}
@media (max-width: 959.98px) { .prc-link { display: inline-flex; align-items: center; min-height: var(--control-height); } }
/* A phone: a waiting application runs to the edges, its two decisions side by side and equal. */
@media (max-width: 599.98px) {
  .admin-section { margin-top: var(--space-5); }
  .app-card { margin-inline: calc(-1*var(--space-4)); padding: var(--space-3) var(--space-4); border-radius: 0; border-width: 1px 0; box-shadow: none; gap: var(--space-3); }
  .app-facts { grid-template-columns: minmax(0, 1fr); gap: var(--space-2); }
  .app-facts dt { font-size: var(--step-caption); }
  .app-actions .reject, .app-actions .approve { flex: 1 1 0; }
}
</style>
