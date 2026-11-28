<template>
  <div class="page-wide">
    <PageHeader
      title="Box photos"
      description="A photo belongs to one registered box. Match the number printed on the box to the number here before saving. A saved photo shows on the site straight away."
    >
      <template #crumb><nav aria-label="Breadcrumb"><RouterLink to="/admin">Admin</RouterLink></nav></template>
    </PageHeader>

    <!-- What was sent, for the administrator to check against the box and decide. A rejected photo is
         deleted on the spot: it may show a dispensed box's label. -->
    <section class="photos-section waiting-section">
      <h2 class="section-title">Waiting for review <span v-if="waiting && !waitingFailure" class="count waiting-count">{{ waiting.length }}</span></h2>
      <p v-if="decisionError" class="error-strip waiting-error" role="alert">{{ decisionError }}</p>
      <LoadingLine v-if="!waiting && !waitingFailure" what="the waiting photos" />
      <!-- A list that could not be read is never an empty one. -->
      <FailedState v-else-if="waitingFailure" :error="waitingFailure" @retry="loadWaiting" />
      <p v-else-if="!waiting.length" class="photos-note">Nothing waiting.</p>
      <template v-else>
        <p class="photos-note waiting-note">Check the number on the box matches, and that no patient's details, prices or faces show.</p>
        <ul class="waiting-list">
          <li v-for="s in waiting" :key="s.submissionId" class="waiting-row" :class="{ 'is-large': images[s.submissionId]?.large }">
            <!-- Which box it is, then its number, so it can be matched against the box in hand. -->
            <p class="box-head"><RouterLink v-if="s.productId" :to="`/brands/${s.productId}`" class="photo-brand">{{ s.brand }}</RouterLink><strong v-else>No longer on the register</strong> <span v-if="s.presentation">{{ asWritten(s.presentation) }}</span> <span class="data-token">{{ s.ref }}</span></p>
            <div class="box-media">
              <!-- A number or a label on the box cannot be read at the tile's size, and reading them is the
                   review, so pressing the photo shows it at its own size, in place. -->
              <button
                v-if="images[s.submissionId]?.src" type="button" class="waiting-zoom"
                :aria-expanded="String(images[s.submissionId].large)"
                :aria-label="`Show the photo of ${boxNameOf(s)} ${images[s.submissionId].large ? 'smaller' : 'larger'}`"
                @click="images[s.submissionId].large = !images[s.submissionId].large"
              >
                <img class="box-tile" :src="images[s.submissionId].src" :alt="`Photo of ${boxNameOf(s)}, waiting for review`" width="160" height="160" @error="unreadable(images[s.submissionId])">
              </button>
              <p v-else class="box-tile box-empty">{{ images[s.submissionId]?.failed ? 'This photo could not be read.' : 'Loading…' }}</p>
            </div>
            <div class="box-form">
              <dl class="facts">
                <div><dt>Sent by</dt><dd>{{ s.fullName || 'No name given' }}<template v-if="s.profession">, {{ s.profession }}</template></dd></div>
                <div><dt>PRC licence</dt><dd class="data-token">{{ s.licenceNo || 'Not given' }}</dd></div>
                <div><dt>Sent</dt><dd>{{ dateOf(s.submittedAt) }}</dd></div>
              </dl>
              <div class="box-actions">
                <button type="button" class="btn-danger-ghost reject" @click="askReason(s)"><v-icon :icon="mdiClose" size="18" aria-hidden="true" />Reject</button>
                <button type="button" class="btn-primary approve" :disabled="!images[s.submissionId]?.src || deciding === s.submissionId" @click="decide(s, 'approve')"><v-icon :icon="mdiCheck" size="18" aria-hidden="true" />Approve</button>
              </div>
              <div v-if="rejecting === s.submissionId" class="box-confirm">
                <label class="field-label" :for="`reject-${s.submissionId}`">Reason, shown to the sender (optional)</label>
                <input :id="`reject-${s.submissionId}`" v-model="reason" maxlength="200" class="search-input reject-reason">
                <button type="button" class="btn-danger confirm-reject" :disabled="deciding === s.submissionId" @click="decide(s, 'reject')">Confirm rejection</button>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </section>

    <section class="photos-section">
      <label class="field-label" for="photo-brand">Find a brand</label>
      <DrugSearchField
        id="photo-brand"
        v-model="picked"
        :items="items"
        :loading="searching"
        :failed="searchFailed"
        placeholder="Brand name"
        aria-label="Find a brand"
        @search="onSearch"
        @focus="loadInitial"
      />
      <p v-if="notABrand" class="photos-note" role="status">Pick a brand: a photo belongs to one box.</p>

      <LoadingLine v-if="loadingProduct" what="this brand" class="photos-state" />
      <FailedState v-else-if="productFailure" :error="productFailure" class="photos-state" @retry="loadProduct(productIdOf(picked))" />

      <template v-else-if="product">
        <h2 class="section-title"><span class="picked-brand">{{ product.brand }}</span> <span v-if="boxes.length" class="count boxes-count">{{ boxesWithPhoto }} of {{ boxes.length }} with a photo</span></h2>
        <p v-if="!boxes.length" class="photos-note">This product has no Philippine or Singapore registration, so it has no box to add a photo to.</p>
        <ul v-else class="box-list">
          <li v-for="(b, i) in boxes" :key="b.ref" class="box-row">
            <!-- Which box it is, then its number, so it can be matched against the box in hand. -->
            <p class="box-head"><strong v-if="b.presentation">{{ asWritten(b.presentation) }}</strong> <span class="data-token">{{ b.ref }}</span></p>
            <!-- One place for the picture: what was chosen, else what is live, else that there is none. -->
            <div class="box-media">
              <template v-if="forms[b.ref].preview">
                <img class="box-tile box-preview" :src="forms[b.ref].preview" :alt="`Chosen photo of ${nameOf(b)}, not saved yet`" width="160" height="160" @error="refuse(b.ref)">
                <p class="caption box-note">Not saved yet</p>
              </template>
              <BoxPhoto v-else-if="photoFor(b.ref)" :url="photoFor(b.ref).url" :credit="photoFor(b.ref).credit" :name="nameOf(b)" />
              <p v-else-if="listRead && !listFailure" class="box-tile box-empty">No photo yet</p>
              <!-- Unread is not none: the list failed, or has not answered yet. -->
              <p v-else class="box-tile box-empty">{{ listFailure ? 'Not known: the photo list could not be read' : 'Loading…' }}</p>
            </div>

            <div class="box-form">
              <div class="box-fields">
                <div class="box-field">
                  <label class="field-label" :for="`photo-file-${i}`">{{ photoFor(b.ref) ? 'Replace with' : 'Photo' }}</label>
                  <input :id="`photo-file-${i}`" :key="forms[b.ref].chosen" type="file" accept="image/*" class="box-file" :disabled="forms[b.ref].saving" @change="choose(b.ref, $event)">
                </div>
                <div class="box-field">
                  <label class="field-label" :for="`photo-credit-${i}`">Credit</label>
                  <input
                    :id="`photo-credit-${i}`"
                    v-model="forms[b.ref].credit"
                    maxlength="200"
                    class="search-input credit"
                    :aria-invalid="creditIsShort(b.ref) ? 'true' : undefined"
                    :aria-describedby="`photo-credit-${i}-hint`"
                  >
                  <p :id="`photo-credit-${i}-hint`" class="caption box-hint">Who took it, or where it is from and its licence</p>
                  <p v-if="creditIsShort(b.ref)" class="field-error" role="alert">Say who took it, or where it is from, in 3 characters or more.</p>
                </div>
              </div>

              <p v-if="forms[b.ref].error" class="error-strip" role="alert">{{ forms[b.ref].error }}</p>
              <div class="box-actions">
                <button type="button" class="btn-primary save" :disabled="!canSave(b.ref)" @click="save(b)">{{ forms[b.ref].saving ? 'Saving…' : 'Save' }}</button>
                <span v-if="forms[b.ref].saved" class="caption box-saved" role="status">Saved. <RouterLink :to="`/brands/${product.productId}`">See it on the Brand page</RouterLink></span>
                <span v-else-if="!forms[b.ref].file" class="caption">Choose a photo to save it.</span>
                <button v-if="photoFor(b.ref)" type="button" class="btn-danger-ghost remove" @click="ask(`box:${b.ref}`)"><v-icon :icon="mdiTrashCanOutline" size="18" aria-hidden="true" />Remove</button>
              </div>
              <div v-if="asking === `box:${b.ref}`" class="box-confirm">
                <span>Remove this photo from the site?</span>
                <button type="button" class="btn-danger confirm-remove" :disabled="removing === b.ref" @click="remove(b.ref)">Confirm remove</button>
                <p v-if="removeError" class="error-strip" role="alert">{{ removeError }}</p>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </section>

    <section class="photos-section">
      <h2 class="section-title">Photos so far <span v-if="listRead && !listFailure" class="count photos-count">{{ photos.length }}</span></h2>
      <LoadingLine v-if="!listRead && !listFailure" what="the photos" />
      <!-- A list that could not be read is never an empty one. -->
      <FailedState v-else-if="listFailure" :error="listFailure" @retry="loadList" />
      <p v-else-if="!photos.length" class="photos-note">No photos yet.</p>
      <ul v-else class="photo-list">
        <li v-for="p in photos" :key="p.ref" class="photo-row">
          <BoxPhoto :url="p.url" :credit="p.credit" :name="[p.brand, asWritten(p.presentation)].filter(Boolean).join(', ') || p.ref" />
          <div class="photo-about">
            <RouterLink v-if="p.productId" :to="`/brands/${p.productId}`" class="photo-brand">{{ p.brand }}</RouterLink>
            <strong v-else>No longer on the register</strong>
            <span v-if="p.presentation">{{ asWritten(p.presentation) }}</span>
            <span class="data-token">{{ p.ref }}</span>
            <span class="caption">Added {{ dateOf(p.uploadedAt) }}</span>
            <div class="box-actions">
              <button type="button" class="btn-danger-ghost btn-small remove" @click="ask(`list:${p.ref}`)"><v-icon :icon="mdiTrashCanOutline" size="18" aria-hidden="true" />Remove</button>
            </div>
            <div v-if="asking === `list:${p.ref}`" class="box-confirm">
              <span>Remove this photo from the site?</span>
              <button type="button" class="btn-danger confirm-remove" :disabled="removing === p.ref" @click="remove(p.ref)">Confirm remove</button>
              <p v-if="removeError" class="error-strip" role="alert">{{ removeError }}</p>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, onActivated, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { mdiCheck, mdiClose, mdiTrashCanOutline } from '@mdi/js'
import { useAuthStore } from '@/stores/store'
import { api } from '@/util/api'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { prepareBoxPhoto } from '@/util/photoFile'
import { asWritten } from '@/util/presentation'
import { productIdOf } from '@/util/selection'
import { failureWords } from '@/util/states'
import BoxPhoto from '@/components/BoxPhoto.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'

// The administrator's box photos (docs/audit/2026-11-05-medicine-photos-plan.md). The route guard
// keeps everyone else away as a courtesy; the API's 403 is the control. The product comes from the
// public record, and a photo is saved against one of its registration numbers.
const DEFAULT_CREDIT = 'Photo: MedGuard'
const UNREADABLE = 'This image could not be read. Use a JPEG or PNG.'
const MIN_CREDIT = 3

const { items, loading: searching, failed: searchFailed, onSearch, loadInitial } = useDrugSearch({ endpoint: '/api/public/drugs' })

const auth = useAuthStore()
const photos = ref([])
const listRead = ref(false) // the list has been read at least once
const listFailure = ref(null)
const photoFor = (reference) => photos.value.find((p) => p.ref === reference)
const dateOf = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// A re-read leaves what is on screen until the new list lands.
async function loadList() {
  listFailure.value = null
  try {
    photos.value = (await api.get('/api/admin/photos')).data
    listRead.value = true
  } catch (e) {
    listFailure.value = e
  }
}

// The photos sent for review. Each photo is its own request, since it is private and only this
// route serves it. One that cannot be read says so, and cannot be approved unseen. `large` is
// whether the row shows it at its own size, and goes with the row.
const waiting = ref(null) // null until read
const waitingFailure = ref(null)
const images = reactive({})

async function loadImage(id) {
  if (images[id]?.src) return
  // The entry is held here, so an answer that arrives after its row has gone writes to nothing.
  const entry = reactive({ src: '', failed: false, large: false })
  images[id] = entry
  try {
    entry.src = `data:image/jpeg;base64,${(await api.get(`/api/admin/photo-submissions/${id}/image`)).data.image}`
  } catch {
    entry.failed = true
  }
}

// Bytes that downloaded but do not decode are as unread as bytes that never came: no photo to enlarge,
// and Approve stays off until the image has loaded.
function unreadable(entry) {
  entry.src = ''
  entry.failed = true
  entry.large = false
}

async function loadWaiting() {
  waitingFailure.value = null
  try {
    waiting.value = (await api.get('/api/admin/photo-submissions')).data
    auth.pendingPhotos = waiting.value.length
    for (const id of Object.keys(images)) {
      if (!waiting.value.some((s) => String(s.submissionId) === id)) delete images[id]
    }
    waiting.value.forEach((s) => loadImage(s.submissionId))
  } catch (e) {
    waitingFailure.value = e
  }
}

// The admin area keeps this page alive, so it reads both lists each time it is shown, the first
// time included: a photo sent since, or decided in another tab, shows on the way back.
onActivated(() => {
  void loadList()
  void loadWaiting()
})

const picked = ref(null)
const product = ref(null)
const loadingProduct = ref(false)
const productFailure = ref(null)
const notABrand = computed(() => Boolean(picked.value) && productIdOf(picked.value) === null)
// One form a box; `chosen` remakes the file input once its photo is saved, which is what empties it.
const forms = reactive({})
let seq = 0

// RxNorm has no box row, so a US record is not offered: the API would refuse it.
const boxes = computed(() => (product.value?.registrations ?? []).filter((r) => r.kind === 'fda-ph' || r.kind === 'hsa'))
const boxesWithPhoto = computed(() => boxes.value.filter((b) => photoFor(b.ref)).length)

// The newest pick wins: an earlier product's answer that arrives last is dropped.
async function loadProduct(id) {
  const mine = ++seq
  product.value = null
  productFailure.value = null
  if (id === null) { loadingProduct.value = false; return }
  loadingProduct.value = true
  try {
    const { data } = await api.get(`/api/public/products/${id}`)
    if (mine !== seq) return
    for (const r of data.registrations ?? []) {
      forms[r.ref] ??= { file: null, preview: '', credit: DEFAULT_CREDIT, error: '', saving: false, saved: false, chosen: 0 }
    }
    product.value = { ...data, productId: id }
  } catch (e) {
    if (mine === seq) productFailure.value = e
  } finally {
    if (mine === seq) loadingProduct.value = false
  }
}
watch(picked, (value) => loadProduct(productIdOf(value)))

const nameOf = (b) => [product.value.brand, asWritten(b.presentation)].filter(Boolean).join(', ')
const creditIsShort = (reference) => forms[reference].credit.trim().length < MIN_CREDIT
const canSave = (reference) => Boolean(forms[reference].file) && !creditIsShort(reference) && !forms[reference].saving

function setFile(form, file) {
  if (form.preview) URL.revokeObjectURL(form.preview)
  form.file = file
  form.preview = file ? URL.createObjectURL(file) : ''
}

function choose(reference, event) {
  const form = forms[reference]
  setFile(form, event.target.files[0] ?? null)
  form.error = ''
  form.saved = false
}

// What the browser cannot show, it could not have prepared either, so it says so before Save.
function refuse(reference) {
  const form = forms[reference]
  setFile(form, null)
  form.chosen += 1
  form.error = UNREADABLE
}

// Prepared before anything is sent, so a file the browser cannot read sends nothing. On a failure
// the choice stays, to try again, and the list below still shows the photo that is live.
async function save(box) {
  const form = forms[box.ref]
  // Read now: the search stays live during a save, and another brand may be picked before it answers.
  const { brand, productId } = product.value
  form.saving = true
  form.error = ''
  form.saved = false
  try {
    const image = await prepareBoxPhoto(form.file)
    const { data } = await api.post('/api/admin/photos', { ref: box.ref, credit: form.credit.trim(), image })
    photos.value = [
      { ...data, brand, productId, presentation: box.presentation },
      ...photos.value.filter((p) => p.ref !== box.ref),
    ]
    setFile(form, null)
    form.chosen += 1
    form.saved = true
  } catch (e) {
    // A 502 is the bucket refusing: the API's words say so, where the shared ones would blame the data.
    form.error = e.code === 'unreadable' ? UNREADABLE : e.status === 502 ? e.message : failureWords(e)
  } finally {
    form.saving = false
  }
}

// Removing asks first, in place, as a revoke does on the Admin page. One question at a time.
const asking = ref(null)
const removing = ref(null)
const removeError = ref('')

function ask(where) {
  asking.value = asking.value === where ? null : where
  removeError.value = ''
}

async function remove(reference) {
  removing.value = reference
  removeError.value = ''
  try {
    await api.del(`/api/admin/photos?ref=${encodeURIComponent(reference)}`)
    photos.value = photos.value.filter((p) => p.ref !== reference)
    if (forms[reference]) forms[reference].saved = false
    asking.value = null
  } catch (e) {
    removeError.value = failureWords(e)
  } finally {
    removing.value = null
  }
}

// A decision on a waiting photo. Approving is one press; rejecting asks first, in place, and takes
// an optional reason the sender will see. An approved photo joins the photos so far under its box.
const deciding = ref(null)
const rejecting = ref(null)
const reason = ref('')
const decisionError = ref('')
const boxNameOf = (s) => [s.brand, asWritten(s.presentation)].filter(Boolean).join(', ') || s.ref

function askReason(s) {
  rejecting.value = s.submissionId
  reason.value = ''
}

// The API answers a JSON post with no body 400, so a decision always sends an object. A refusal
// (another tab decided first, or the store failed) reads the list again, so what is shown is what
// is waiting now, with the API's words beside it.
async function decide(s, decision) {
  deciding.value = s.submissionId
  decisionError.value = ''
  try {
    const why = reason.value.trim()
    const { data } = await api.post(`/api/admin/photo-submissions/${s.submissionId}/${decision}`, decision === 'reject' && why ? { reason: why } : {})
    if (decision === 'approve') {
      photos.value = [
        { ...data, brand: s.brand, productId: s.productId, presentation: s.presentation },
        ...photos.value.filter((p) => p.ref !== s.ref),
      ]
    }
    waiting.value = waiting.value.filter((w) => w.submissionId !== s.submissionId)
    delete images[s.submissionId]
    auth.pendingPhotos = waiting.value.length
    rejecting.value = null
  } catch (e) {
    decisionError.value = e.status === 502 ? e.message : failureWords(e)
    await loadWaiting()
  } finally {
    deciding.value = null
  }
}
</script>

<style scoped>
.photos-section { margin-top: var(--space-7); }
.photos-note { margin: var(--space-3) 0 0; font-size: var(--step-small); color: var(--ink-muted); }
.photos-state { margin-top: var(--space-5); }
.section-title { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-3); margin: var(--space-5) 0 var(--space-4); font-family: var(--font-body); font-size: var(--step-section); font-weight: 700; color: var(--ink); }
.photos-section > .section-title:first-child { margin-top: 0; }
.count { font-size: var(--step-small); font-weight: 400; color: var(--ink-muted); }

.box-list, .photo-list, .waiting-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
.box-row, .waiting-row { display: grid; grid-template-columns: var(--box-photo) minmax(0, 1fr); gap: var(--space-4) var(--space-5); padding: var(--space-5); background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius-lg); }
.box-head { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); margin: 0; font-size: var(--step-body); color: var(--ink); overflow-wrap: anywhere; }
.box-media { min-width: 0; }
.box-tile { display: block; width: var(--box-photo); height: var(--box-photo); object-fit: contain; background: var(--surface-panel); border-radius: var(--radius); }
.box-note { margin: var(--space-1) 0 0; font-weight: 700; color: var(--ink); }
.box-empty { display: flex; align-items: center; justify-content: center; margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
.box-form { display: grid; gap: var(--space-4); min-width: 0; }
.box-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); gap: var(--space-4); }
.box-field { min-width: 0; }
.box-field .field-label { margin-bottom: var(--space-1); }
.box-file { display: block; width: 100%; min-height: var(--control-height); font-size: var(--step-small); color: var(--ink); }
/* The browser's own button, dressed as .btn-secondary. */
.box-file::file-selector-button {
  min-height: var(--control-height); margin-right: var(--space-3); padding: var(--space-2) var(--space-5);
  font-family: var(--font-body); font-size: var(--step-small); font-weight: 700; line-height: 1.2; color: var(--ink);
  background: var(--surface-card); border: 1px solid var(--rule-strong); border-radius: var(--radius); cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.box-hint { margin: var(--space-1) 0 0; }
.box-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
.box-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); font-size: var(--step-small); color: var(--ink); }
.box-confirm .error-strip { flex-basis: 100%; margin: 0; }
.box-confirm .field-label { flex-basis: 100%; margin: 0; }
.reject-reason { flex: 1 1 16rem; width: auto; }
.waiting-error { margin: 0 0 var(--space-4); }
/* The photo is a button: at the tile's size, then at its own size across the row, never wider than it. */
.waiting-zoom { display: block; max-width: 100%; min-height: var(--control-height); padding: 0; background: none; border: 0; border-radius: var(--radius); line-height: 0; cursor: zoom-in; transition: box-shadow var(--dur-fast) var(--ease-out); }
.is-large .waiting-zoom { cursor: zoom-out; }
.is-large > .box-media, .is-large > .box-form { grid-column: 1 / -1; }
.is-large .box-tile { width: auto; max-width: 100%; height: auto; }
/* Away from Save, and not moved by what appears beside it. */
.box-form .remove { margin-left: auto; }
.box-saved { color: var(--ink); }
.box-saved a { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }

/* A sheet of every photo, so one that is wrong or crooked shows at a glance. */
.photo-list { grid-template-columns: repeat(auto-fill, minmax(min(14rem, 100%), 1fr)); gap: var(--space-5); }
.photo-row { display: grid; align-content: start; gap: var(--space-3); min-width: 0; }
.photo-about { display: grid; min-width: 0; gap: var(--space-1); justify-items: start; font-size: var(--step-small); color: var(--ink); overflow-wrap: anywhere; }
.photo-about .box-actions { margin-top: var(--space-2); }
.photo-brand { font-size: var(--step-body); font-weight: 700; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
@media (hover: hover) and (pointer: fine) {
  .waiting-zoom:hover { box-shadow: var(--shadow-hover); }
  .box-file:hover:not(:disabled)::file-selector-button { background: var(--mark-hover); box-shadow: var(--shadow-hover); }
}
@media (max-width: 599.98px) {
  .box-row, .waiting-row { grid-template-columns: minmax(0, 1fr); padding: var(--space-4); }
  .box-form .remove { margin-left: 0; }
  .photo-row { padding-bottom: var(--space-4); border-bottom: 1px solid var(--rule); }
}
</style>
