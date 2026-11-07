<template>
  <div class="page-wide">
    <PageHeader
      title="Work-email domains"
      description="A verified email on a published domain gets professional access without a licence check."
    />

    <LoadingLine v-if="!loaded && !failure" what="the domains" class="domains-body" />
    <!-- Domains that could not be read are never an empty list. -->
    <FailedState v-else-if="failure" :error="failure" class="domains-body" @retry="load" />

    <template v-else>
      <div v-if="!form" class="domains-body">
        <button type="button" class="btn-primary add-domain" @click="startAdd">Add a domain</button>
      </div>

      <!-- Adding saves a draft, and editing only touches a domain that is not live, so neither
           changes anyone's access and neither asks first. -->
      <form v-else class="domain-form paper-card domains-body" novalidate @submit.prevent="save">
        <h2 class="form-title">{{ form.id ? `Edit ${form.was}` : 'Add a domain' }}</h2>
        <div class="domain-fields">
          <div>
            <label class="field-label" for="domain-name">Domain</label>
            <input
              id="domain-name" v-model="form.domain" class="search-input" maxlength="260"
              autocomplete="off" spellcheck="false" placeholder="hospital.ph"
              :aria-invalid="fieldError ? 'true' : undefined" :aria-describedby="fieldError ? 'domain-name-error' : undefined"
            >
            <p v-if="fieldError" id="domain-name-error" class="field-error" role="alert">{{ fieldError }}</p>
          </div>
          <div>
            <label class="field-label" for="domain-institution">Institution</label>
            <input id="domain-institution" v-model="form.institution" class="search-input" maxlength="160">
          </div>
          <div class="wide">
            <label class="field-label" for="domain-note">Note (only you see it)</label>
            <input id="domain-note" v-model="form.note" class="search-input" maxlength="200">
          </div>
        </div>
        <p v-if="formError" class="error-strip" role="alert">{{ formError }}</p>
        <div class="form-actions">
          <button type="button" class="btn-secondary" @click="form = null">Cancel</button>
          <button type="submit" class="btn-primary" :disabled="saving">{{ form.id ? 'Save' : 'Save as draft' }}</button>
        </div>
      </form>

      <!-- Layout A (owner, 2026-11-06): what is live first, each group with only its own buttons. -->
      <section v-for="g in groups" :key="g.status" class="domain-group">
        <h2 class="section-title">{{ g.title }} <span class="count">{{ g.rows.length }}</span></h2>
        <p v-if="!g.rows.length" class="domain-none">Nothing is published.</p>
        <ul v-else class="domain-list">
          <li v-for="d in g.rows" :key="d.id" class="domain-row">
            <div class="domain-who">
              <span class="data-token">{{ d.domain }}</span>
              <strong v-if="d.institution" class="domain-institution">{{ d.institution }}</strong>
              <span class="domain-meaning">{{ meaning(d) }}</span>
            </div>
            <div class="domain-actions">
              <button v-if="d.status === 'published'" type="button" class="btn-secondary btn-small" @click="ask('unpublish', d)">Unpublish</button>
              <template v-else>
                <button type="button" class="btn-secondary btn-small" @click="startEdit(d)">Edit</button>
                <button type="button" class="btn-danger-ghost btn-small" @click="ask('delete', d)"><v-icon :icon="mdiTrashCanOutline" size="18" aria-hidden="true" />Delete</button>
                <button type="button" class="btn-secondary btn-small" @click="ask('publish', d)">Publish</button>
              </template>
            </div>
          </li>
        </ul>
      </section>
    </template>

    <!-- Publish, Unpublish and Delete each ask first, saying what happens to real accounts. -->
    <v-dialog v-model="dialogOpen" max-width="520">
      <div v-if="dialog" class="paper-card confirm-card">
        <h2 class="confirm-title">{{ TITLES[dialog.kind] }} {{ dialog.domain }}?</h2>
        <template v-if="dialog.kind === 'publish'">
          <p class="confirm-text">Anyone with a verified email on {{ dialog.domain }} who signs in with a password becomes a professional on their next visit.</p>
          <p class="confirm-text">{{ countLine }}</p>
        </template>
        <template v-else-if="dialog.kind === 'unpublish'">
          <p class="confirm-text">{{ countLine }}</p>
          <p class="confirm-text">Anyone you approved through an application keeps their access. You can publish it again later.</p>
        </template>
        <p v-else class="confirm-text">It goes for good. It is not live, so no account changes.</p>
        <p v-if="dialog.error" class="error-strip confirm-text" role="alert">{{ dialog.error }}</p>
        <div class="form-actions">
          <button type="button" class="btn-secondary" @click="dialogOpen = false">Cancel</button>
          <button v-if="dialog.kind === 'delete'" type="button" class="btn-danger confirm-action" :disabled="dialog.busy" @click="confirm">Delete</button>
          <button v-else type="button" class="btn-primary confirm-action" :disabled="dialog.busy" @click="confirm">{{ TITLES[dialog.kind] }}</button>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { mdiTrashCanOutline } from '@mdi/js'
import { api } from '@/util/api'
import { failureWords } from '@/util/states'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'

// The work-email domains (docs/audit/2026-11-06-email-domains-spec.md): a draft first, then Publish,
// which gives every verified email on it professional access; Unpublish takes back what it alone
// gave; Delete removes one that is not live. The API's 403 is the control, and the database
// refuses public mail and malformed names whatever is sent.
const TITLES = { publish: 'Publish', unpublish: 'Unpublish', delete: 'Delete' }

const domains = ref([])
const loaded = ref(false) // the list has been read at least once
const failure = ref(null)
const form = ref(null) // { id?, was?, domain, institution, note } while adding or editing
const saving = ref(false)
const fieldError = ref('')
const formError = ref('')
const dialogOpen = ref(false)
const dialog = ref(null)

const dateOf = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const of = (n, one, many) => `${n} ${n === 1 ? one : many}`

const groups = computed(() => {
  const by = (status) => domains.value.filter((d) => d.status === status)
  return [
    { status: 'published', title: 'Published', rows: by('published') },
    { status: 'draft', title: 'Drafts', rows: by('draft') },
    { status: 'unpublished', title: 'Unpublished', rows: by('unpublished') },
  ].filter((g) => g.status === 'published' || g.rows.length)
})

function meaning(d) {
  if (d.status === 'published') return `${of(d.through_domain, 'person has', 'people have')} access through it`
  if (d.status === 'draft') return `${of(d.accounts, 'account has', 'accounts have')} an email on it`
  return d.changed_at ? `Unpublished ${dateOf(d.changed_at)}` : 'Unpublished'
}

const countLine = computed(() => {
  const d = dialog.value
  if (d.counting) return 'Counting the accounts…'
  if (d.countFailed) return 'MedGuard could not count the accounts just now.'
  if (d.kind === 'publish') return `${of(d.accounts, 'account has', 'accounts have')} an email on it now.`
  return `${of(d.through, 'person', 'people')} got access only through ${d.domain} and lose it on their next visit.`
})

// A re-read leaves the list on screen until the new one lands.
async function load() {
  failure.value = null
  try {
    domains.value = (await api.get('/api/admin/domains')).data
    loaded.value = true
  } catch (e) {
    failure.value = e
  }
}
onMounted(load)

function startAdd() {
  form.value = { domain: '', institution: '', note: '' }
  fieldError.value = ''
  formError.value = ''
}

function startEdit(d) {
  form.value = { id: d.id, was: d.domain, domain: d.domain, institution: d.institution ?? '', note: d.note ?? '' }
  fieldError.value = ''
  formError.value = ''
}

async function save() {
  saving.value = true
  fieldError.value = ''
  formError.value = ''
  const { id, domain, institution, note } = form.value
  const body = { domain, institution: institution || null, note: note || null }
  try {
    if (id) await api.put(`/api/admin/domains/${id}`, body)
    else await api.post('/api/admin/domains', body)
    form.value = null
    await load()
  } catch (e) {
    // The server has the last word, beneath the field it names.
    if (e.fields?.domain) fieldError.value = e.fields.domain
    else formError.value = failureWords(e)
  } finally {
    saving.value = false
  }
}

// Opening a dialog reads the list again, so its count is the count now.
async function ask(kind, d) {
  dialog.value = { kind, id: d.id, domain: d.domain, accounts: d.accounts, through: d.through_domain, counting: true, countFailed: false, error: '', busy: false }
  dialogOpen.value = true
  try {
    const list = (await api.get('/api/admin/domains')).data
    domains.value = list
    const fresh = list.find((r) => r.id === d.id)
    if (fresh) Object.assign(dialog.value, { accounts: fresh.accounts, through: fresh.through_domain })
  } catch {
    dialog.value.countFailed = true
  } finally {
    dialog.value.counting = false
  }
}

async function confirm() {
  const d = dialog.value
  d.busy = true
  d.error = ''
  try {
    if (d.kind === 'delete') await api.del(`/api/admin/domains/${d.id}`)
    else await api.post(`/api/admin/domains/${d.id}/${d.kind}`, {})
    dialogOpen.value = false
    await load()
  } catch (e) {
    d.error = failureWords(e)
    await load()
  } finally {
    d.busy = false
  }
}
</script>

<style scoped>
.domains-body { margin-top: var(--space-5); }
.domain-form { padding: var(--space-5); }
.form-title { margin: 0 0 var(--space-4); font-family: var(--font-body); font-size: var(--step-body); font-weight: 700; color: var(--ink); }
.domain-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: var(--space-4); }
.domain-fields .wide { grid-column: 1 / -1; }
.domain-fields .search-input { width: 100%; }
.form-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: flex-end; margin-top: var(--space-4); }

.domain-group { margin-top: var(--space-7); }
.section-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-3); margin: 0 0 var(--space-4); font-family: var(--font-body); font-size: var(--step-section); font-weight: 700; color: var(--ink); }
.count { font-size: var(--step-small); font-weight: 400; color: var(--ink-muted); }
.domain-none { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
.domain-list { list-style: none; margin: 0; padding: 0; }
.domain-row {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3) var(--space-5);
  padding: var(--space-4) 0; border-top: 1px solid var(--rule);
}
.domain-row:last-child { border-bottom: 1px solid var(--rule); }
.domain-who { flex: 1 1 16rem; display: grid; gap: var(--space-1); min-width: 0; }
.domain-who .data-token { overflow-wrap: anywhere; }
.domain-institution { font-size: var(--step-body); color: var(--ink); }
.domain-meaning { font-size: var(--step-small); color: var(--ink-muted); }
.domain-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }

.confirm-card { padding: var(--space-5); }
.confirm-title { margin: 0; font-family: var(--font-body); font-size: var(--step-section); font-weight: 800; color: var(--ink); overflow-wrap: anywhere; }
.confirm-text { margin: var(--space-3) 0 0; font-size: var(--step-small); color: var(--ink); }

/* A phone: the rows run to the edges, their buttons beneath, side by side. */
@media (max-width: 599.98px) {
  .domain-group { margin-top: var(--space-5); }
  .domain-form { margin-inline: calc(-1*var(--space-4)); padding: var(--space-4); border-radius: 0; border-width: 1px 0; box-shadow: none; }
  .domain-actions { flex-basis: 100%; }
  .domain-actions > button { flex: 1 1 0; }
}
</style>
