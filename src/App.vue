<script setup>
import { watchPostEffect } from 'vue'
import {
  defineAsyncComponent,
  ref,
  computed,
  watch,
  nextTick,
  shallowRef,
} from 'vue'
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { collection, doc, onSnapshot, query, orderBy } from 'firebase/firestore'
import { ref as storageRef, uploadBytesResumable } from 'firebase/storage'
import { auth, db, storage, call } from './firebase'
import PhotoFilters from './PhotoFilters.vue'
import RecapTagPicker from './RecapTagPicker.vue'
import { isRecapPhoto, photoTags } from './recapTags'
import { savePhotoTags } from './recapMedia'
import { createSaveQueue, matchesPhoto, parseTags, reactionCount } from './review'
import Photo from './Photo.vue'
import { upcomingIndices } from './imageCache'
import { imagesCache } from './images'
import { tagsFor } from './annotations'
import { useCollaboration } from './collaboration'

const RecapEditor = defineAsyncComponent(() => import('./RecapEditor.vue'))
const Rankings = defineAsyncComponent(() => import('./Rankings.vue'))
const recapEditor = ref()
function canLeaveRecap() { return recapEditor.value?.canLeave() !== false }
const loadingResults = ref(false)
async function evaluateProject() {
  await call('evaluate_project', {year: year.value})
}
const user = ref(null),
  email = ref(''),
  password = ref(''),
  error = ref(''),
  busy = ref(false)
const projects = ref([]),
  year = ref(''),
  newYear = ref(''),
  project = ref(null),
  images = shallowRef([]),
  messages = shallowRef({}),
  members = ref([]),
  membersReady = ref(false),
  messagesReady = ref(false)
const page = ref('processor'),
  position = ref(0),
  selectedId = ref(null),
  photoFilters = ref({}),
  selectedFile = ref(null),
  progress = ref(0),
  selectedThread = ref('')
const filter = ref(''),
  reviewFilter = ref('pending'),
  results = ref(null),
  editing = ref(null),
  tag = ref(''),
  limit = ref(36),
  dialog = ref(),
  loading = ref(false)
const tagged = computed(
  () =>
    new Map(
      images.value.map((item) => [
        item.id,
        tagsFor(item, messages.value[item.messageId]),
      ]),
    ),
)
const options = computed(() =>
  [...new Set([...tagged.value.values()].flat())].sort(),
)
const processorPhoto = ref()
const previewCanvas = ref()
const previewReady = ref(false)
const personDialog = ref()
const person = ref(null)
watchPostEffect(() => {
  previewReady.value = !!(previewCanvas.value && person.value && processorPhoto.value?.drawPreview(previewCanvas.value,person.value.box))
})
const managingMembers = ref(false)
const Members = defineAsyncComponent(()=>import('./Members.vue'))
const profiles = computed(()=>new Map(members.value.map(m=>[m.id,m])))
const memberNames = computed(() => {
  const names = new Set(members.value.map(member => member.id))
  for (const message of Object.values(messages.value)) names.add(message.sender)
  for (const image of images.value) {
    names.add(image.sender)
    for (const guest of image.guests || []) names.add(guest.name)
  }
  for(const m of members.value) if(m.archived) names.delete(m.id)
  names.delete('guest')
  return ['guest', ...[...names].filter(Boolean).sort((a,b)=>a.localeCompare(b,'hu'))]
})
const personIndex = ref(-1)
const expanded = ref(true)
function editPerson(guest, index) {
  person.value = { ...guest, name: guest.name || 'guest', is_kissing: !!guest.is_kissing }
  personIndex.value = index
  nextTick(() => {
    personDialog.value?.showModal()
    personDialog.value?.querySelector('form')?.scrollTo(0,0)
  })
}
function addGuest(guest) {
  editPerson(guest, editing.value.guests.length)
}
function commitPerson(remove = false) {
  if (!canAnnotate.value || busy.value) return
  const guests = editing.value.guests
  if (remove) guests.splice(personIndex.value, 1)
  else
    guests[personIndex.value] = {
      ...person.value,
      name: person.value.name.trim() || 'guest',
    }
  personDialog.value.close()
}
function resetFilters() {
  photoFilters.value = {}
  filter.value = tag.value = ''
  reviewFilter.value = 'all'
}
function focusGuest(i) {
  editPerson(editing.value.guests[i], i)
}
const galleryDraft = ref('')
const pendingLabels = ref(null)
function select(item) {
  galleryDraft.value = ''
  error.value = ''
  gallerySelection.value = item.id
  nextTick(() => dialog.value?.showModal())
}
async function changeGalleryTags(removeIndex = null, section = '') {
  const item = displayImage.value
  if (busy.value || !item || !available(item)) return
  const labels = [...(item.labels || [])]
  if (removeIndex !== null) labels.splice(removeIndex, 1)
  else {
    for (const tag of section ? [section] : parseTags(galleryDraft.value)) {
      if (!labels.includes(tag)) labels.push(tag)
    }
    if (labels.length === (item.labels || []).length) {
      galleryDraft.value = ''
      return
    }
  }

  pendingLabels.value = labels
  await run(async () => {
    await savePhotoTags(year.value, item, labels)
    if (removeIndex === null && !section) galleryDraft.value = ''
  })
  pendingLabels.value = null
}
function toggleWrap(item) {
  return run(() =>
    call('update_image', {
      year: year.value,
      id: item.id,
      lease: crypto.randomUUID(),
      revision: item.annotationRevision || 0,
      changes: { wrapUp: !item.wrapUp },
    }),
  )
}
const gallerySelection = ref(null),
  specificImage = ref(false)
let unsubProjects, unsubProject, unsubImages, unsubMessages, unsubMembers
onAuthStateChanged(auth, async (current) => {
  imagesCache.clear()
  if (current) {
    try {
      if (!(await current.getIdTokenResult()).claims.dashboard)
        throw new Error('Dashboard access required. Contact the project owner.')
    } catch (e) {
      showError(e)
      await signOut(auth)
      return
    }
    if (auth.currentUser !== current) return
  } else members.value = []
  user.value = current
  unsubProjects?.()
  unsubMembers?.()
  membersReady.value = false
  if (current) {
    unsubProjects = onSnapshot(
      collection(db, 'awards'),
      (snap) =>
        (projects.value = snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      showError,
    )
    unsubMembers = onSnapshot(
      collection(db, 'members'),
      (snap) => {
        members.value = snap.docs.map((d) => ({ ...d.data(), id: d.id }))
        membersReady.value = true
      },
      showError,
    )
  } else {
    managingMembers.value=false
    projects.value = []
    year.value = ''
  }
})
function showError(e) {
  error.value = e.message
}
async function run(fn) {
  error.value = ''
  busy.value = true
  try {
    await fn()
  } catch (e) {
    showError(e)
  } finally {
    busy.value = false
  }
}
async function logout() {
  if (!canLeaveRecap()) return
  try {
    await queue.drain()
    await clearActivity()
  } finally {
    year.value = ''
    await signOut(auth)
  }
}
async function login() {
  await run(() => signInWithEmailAndPassword(auth, email.value, password.value))
  password.value = ''
}
async function create() {
  await run(async () => {
    await call('create_project', { year: newYear.value })
    year.value = newYear.value
    newYear.value = ''
  })
}
watch([year, page], ([award, view], _, cleanup) => {
  if (!award || !['rankings', 'recap'].includes(view)) return
  loadingResults.value = true
  cleanup(onSnapshot(doc(db, 'awards', award, 'results', 'current'), snapshot => {
    const saved = snapshot.data()
    results.value = saved?.personal ? {months:{}, days:{}, pairs:[], ...saved} : null
    loadingResults.value = false
  }, error => {
    loadingResults.value = false
    showError(error)
  }))
})
watch(year, (value) => {
  unsubProject?.()
  images.value = []
  messages.value = {}
  messagesReady.value = false
  project.value = null
  index.value = 0
  gallerySelection.value = null
  specificImage.value = false
  filter.value = tag.value = selectedThread.value = ''
  selectedFile.value = results.value = null
  progress.value = 0
  switchPage('gallery')
  loading.value = true
  if (!value) return
  unsubProject = onSnapshot(
    doc(db, 'awards', value),
    (snap) => (project.value = snap.data()),
    showError,
  )
})
watch(
  () => project.value?.status,
  (status, _, cleanup) => {
    if (status !== 'ready') return
    const value = year.value
    cleanup(() => {
      unsubImages?.()
      unsubMessages?.()
    })
    unsubImages = onSnapshot(
      query(collection(db, 'awards', value, 'images'), orderBy('timestamp')),
      (snap) => {
        images.value = snap.docs.map((d) => ({ ...d.data(), id: d.id }))
        loading.value = false
      },
      showError,
    )
    unsubMessages = onSnapshot(
      collection(db, 'awards', value, 'messages'),
      (snap) => {
        messagesReady.value = true
        messages.value = Object.fromEntries(
          snap.docs.map((d) => [d.id, d.data()]),
        )
      },
      showError,
    )
  },
)
const filtered = computed(() =>
  images.value.filter((item) => {
    if (!matchesPhoto(item, messages.value, photoFilters.value)) return false
    const labels = tagged.value.get(item.id)
    if (tag.value && !labels.includes(tag.value)) return false
    const text = filter.value.trim().toLowerCase()
    const match =
      !text ||
      [item.sender, ...labels, ...(item.guests || []).map((g) => g.name)].some(
        (x) =>
          String(x || '')
            .toLowerCase()
            .includes(text),
      )
    return (
      match &&
      (reviewFilter.value === 'all' ||
        (reviewFilter.value === 'pending' && !item.curated) ||
        (reviewFilter.value === 'curated' && item.curated) ||
        (reviewFilter.value === 'revise' && item.revise) ||
        (reviewFilter.value === 'wrap' && item.wrapUp))
    )
  }),
)
// Earlier saves can remove rows from the pending list while this photo is edited.
const index = computed({
  get() {
    const found = filtered.value.findIndex(item => item.id === selectedId.value)
    return found >= 0 ? found : Math.max(0, Math.min(position.value, filtered.value.length - 1))
  },
  set(i) {
    position.value = i
    selectedId.value = filtered.value[i]?.id
  },
})
const current = computed(
  () => filtered.value[Math.min(index.value, filtered.value.length - 1)],
)
watch(() => current.value?.id, id => {
  position.value = index.value
  selectedId.value = id
})
const displayImage = computed(() =>
  page.value === 'gallery'
    ? images.value.find((item) => item.id === gallerySelection.value)
    : page.value === 'processor' ? current.value : null,
)
const saving = ref(0)
const queue = createSaveQueue(
  payload => call('update_image', payload),
  e => showError(new Error('Review could not be saved. Reopen the photo to retry. ' + e.message)),
)
function warnBeforeLeaving(event) {
  event.preventDefault()
  event.returnValue = true
}
watch(saving, (count, _, cleanup) => {
  if (!count) return
  window.addEventListener('beforeunload', warnBeforeLeaving)
  cleanup(() => window.removeEventListener('beforeunload', warnBeforeLeaving))
})
const { held, byImage, available, requestedLease, clearActivity } =
  useCollaboration({
    user,
    year,
    page,
    ready: computed(() => project.value?.status === 'ready'),
    imageId: computed(() => displayImage.value?.id),
    onError: showError,
    releaseAfterSave: queue.releaseAfterSave,
  })
const canAnnotate = computed(
  () =>
    held.value?.id === current.value?.id &&
    held.value?.revision === (editing.value?.annotationRevision || 0),
)
watch([page, current, () => available(current.value)], ([view, item, free]) => {
  if (
    view !== 'processor' ||
    !item ||
    free ||
    specificImage.value ||
    item.reservation?.lease === requestedLease.value ||
    busy.value
  )
    return
  const alternate = filtered.value.findIndex((candidate) =>
    available(candidate),
  )
  if (alternate >= 0) index.value = alternate
})
function switchPage(tab) {
  if (tab !== 'recap' && year.value && !canLeaveRecap()) return
  gallerySelection.value = null
  index.value = 0
  photoFilters.value = {}
  filter.value = tag.value = ''
  specificImage.value = false
  page.value = tab
  if (tab === 'gallery') reviewFilter.value = 'all'
  if (tab === 'processor') reviewFilter.value = 'pending'
}
function moveTo(target) {
  specificImage.value = false
  index.value = target
}
const upcoming = computed(() =>
  upcomingIndices(filtered.value, index.value, available),
)
const nextIndex = computed(() => upcoming.value[0] ?? -1)
watch(
  () => page.value === 'processor'
    ? upcoming.value.map(i => filtered.value[i].path)
    : [],
  paths => {
    // Let the mounted photo start first. Failed downloads retry on display.
    for (const path of paths) imagesCache.get(path).catch(() => {})
  },
  { flush: 'post' },
)
function openSelected() {
  if (busy.value) return
  const selected = filtered.value.findIndex(
    (item) => item.id === gallerySelection.value,
  )
  if (selected < 0) return
  specificImage.value = true
  index.value = selected
  page.value = 'processor'
}
function collaborators(item) {
  const reservation = available(item) ? null : item.reservation
  const activities = (byImage.value[item.id] || [])
    .filter(
      (activity) =>
        activity.action !== 'Viewing' || activity.uid !== reservation?.uid,
    )
    .map((activity) => `${activity.action}: ${activity.name}`)
  if (reservation && reservation.lease !== held.value?.lease)
    activities.unshift(`Labeling: ${reservation.name}`)
  if (item.lastAnnotatedBy)
    activities.push(`Last labeled by ${item.lastAnnotatedBy}`)
  return [...new Set(activities)]
}
const tagDraft = ref('')
const savedTags = computed(() => [...new Set([...photoTags, ...images.value.flatMap(item => item.labels || [])])].sort())
function addTags(section = '') {
  const labels = editing.value.labels
  for (const name of section ? [section] : parseTags(tagDraft.value)) {
    if (labels.includes(name)) continue
    labels.push(name)
    if (isRecapPhoto(name)) editing.value.wrapUp = true
  }
  if (!section) tagDraft.value = ''
}
function reload() {
  tagDraft.value = ''
  const item = current.value
  editing.value = item
    ? JSON.parse(
        JSON.stringify({ labels: [], guests: [], wrapUp: false, ...item }),
      )
    : null
}
watch([page, year, () => current.value?.id], () => {
  personDialog.value?.close()
  expanded.value = true
})
watch([year, page, () => current.value?.id], reload)
watch([filter, reviewFilter, tag, photoFilters], () => {
  index.value = 0
  limit.value = 36
})
async function upload() {
  if (!selectedFile.value) return
  await run(async () => {
    const award = year.value
    const path = `awards/${award}/imports/${crypto.randomUUID()}/messages.zip`
    await new Promise((resolve, reject) => {
      const task = uploadBytesResumable(
        storageRef(storage, path),
        selectedFile.value,
        { contentType: 'application/zip' },
      )
      task.on(
        'state_changed',
        (snap) =>
          (progress.value = Math.round(
            (snap.bytesTransferred / snap.totalBytes) * 100,
          )),
        reject,
        resolve,
      )
    })
    await call('preprocess', { year: award, path })
  })
}
async function continueImport() {
  await run(() =>
    call('preprocess', {
      year: year.value,
      path: project.value.archive,
      thread: selectedThread.value,
    }),
  )
}
async function save(changes, next = false) {
  if (!canAnnotate.value) return
  addTags()
  const { year: award, id, lease, revision } = held.value
  if (next && nextIndex.value >= 0) {
    saving.value++
    queue.enqueue({ year: award, id, lease, revision, changes })
      .finally(() => saving.value--)
    moveTo(nextIndex.value)
    return
  }
  await run(async () => {
    await call('update_image', { year: award, id, lease, revision, changes })
    if (year.value !== award || page.value !== 'processor') return
    if (editing.value?.id !== id) return
    editing.value.annotationRevision = revision + 1
    if (held.value?.lease === lease) held.value.revision = revision + 1
  })
}
function applySuggestions() {
  const { labels, guests } = current.value.suggestions
  editing.value.labels = [
    ...new Set([...(editing.value.labels || []), ...labels]),
  ]
  if (!editing.value.guests?.length)
    editing.value.guests = JSON.parse(JSON.stringify(guests))
}
</script>
<template>
  <main v-if="!user" class="login">
    <div class="login-card">
      <span class="eyebrow">KISSING AWARDS</span>
      <h1>Welcome back.</h1>
      <p>Sign in to your awards workspace.</p>
      <form @submit.prevent="login">
        <label
          >Email<input
            v-model="email"
            type="email"
            required
            autocomplete="username" /></label
        ><label
          >Password<input
            v-model="password"
            type="password"
            required
            autocomplete="current-password" /></label
        ><button :disabled="busy">Sign in</button>
      </form>
      <p v-if="error" class="error">{{ error }}</p>
    </div>
  </main>
  <div v-else class="app">
    <header>
      <button class="brand" @click="managingMembers=false; if (canLeaveRecap()) year = ''">
        K<span>✦</span> <b>Kissing Awards</b>
      </button>
      <div class="header-right">
        <span>{{ user.email }}</span><button class="quiet" @click="logout">
          Sign out
        </button>
      </div>
    </header>
    <div v-if="error" class="notice error">
      {{ error }} <button class="quiet" @click="error = ''">Dismiss</button>
    </div>
    <Members v-if="managingMembers" :members="members" @back="managingMembers=false"/>
    <main v-else-if="!year" class="container">
      <button style="float:right" class="secondary" @click="managingMembers=true">Members</button>
      <div class="page-title">
        <div>
          <span class="eyebrow">YOUR WORKSPACE</span>
          <h1>Awards projects</h1>
          <p>Choose a year to continue, or start a new project.</p>
        </div>
      </div>
      <form class="create" @submit.prevent="create">
        <input
          aria-label="Award year"
          inputmode="numeric"
          v-model="newYear"
          placeholder="Year, e.g. 2026"
          pattern="[0-9]{4}"
          required
        /><button :disabled="busy">Create project <span>→</span></button>
      </form>
      <div class="project-grid">
        <button
          v-for="p in projects"
          :key="p.id"
          class="project-card"
          @click="year = p.id"
        >
          <span class="eyebrow">AWARDS PROJECT</span><strong>{{ p.id }}</strong
          ><span class="project-footer">{{ p.status }} <span>↗</span></span>
        </button>
      </div>
      <p v-if="!projects.length" class="empty">
        Your projects will appear here.
      </p>
    </main>
    <main v-else class="container">
      <button class="back" @click="canLeaveRecap() && (year = '')">← All projects</button>
      <div class="project-heading">
        <div>
          <span class="eyebrow">AWARDS PROJECT</span>
          <h1>{{ year }}</h1>
        </div>
        <span v-if="project?.status === 'ready'" class="summary"
          >{{ images.filter((x) => x.curated).length }} reviewed · ★
          {{ images.filter((x) => x.wrapUp).length }} selected</span
        ><span v-else class="status">{{ project?.status || 'Loading' }}</span>
      </div>
      <section
        v-if="project && ['empty', 'failed'].includes(project.status)"
        class="panel upload"
      >
        <h2>Bring your messages in</h2>
        <p>Upload your Messenger export to get started.</p>
        <input
          type="file"
          accept=".zip,application/zip"
          @change="selectedFile = $event.target.files[0]"
        /><button :disabled="!selectedFile || busy" @click="upload">
          {{ busy ? `Processing ${progress}%` : 'Upload and preprocess' }}
        </button>
        <p v-if="project.error" class="error">{{ project.error }}</p>
      </section>
      <section v-if="project?.status === 'select_thread'" class="panel">
        <h2>Choose a conversation</h2>
        <select v-model="selectedThread">
          <option value="" disabled>Select a conversation</option>
          <option v-for="thread in project.threads" :key="thread">
            {{ thread }}
          </option></select
        ><button :disabled="!selectedThread || busy" @click="continueImport">
          Preprocess
        </button>
      </section>
      <section v-if="project?.status === 'processing'" class="panel">
        <h2>Processing your messages</h2>
        <p>{{ project.processed || 0 }} / {{ project.total || '…' }}</p>
      </section>
      <template v-if="project?.status === 'ready'"
        ><nav>
          <button
            v-for="tab in ['gallery', 'processor', 'rankings', 'recap']"
            :key="tab"
            :class="{ active: page === tab }"
            @click="switchPage(tab)"
          >
            {{ tab }}
          </button>
        </nav>
        <RecapEditor ref="recapEditor" v-if="page === 'recap'" :key="year"
          :year="year" :images="images" :messages="messages" :profiles="profiles"
          :results="results" :stale="project.evaluationStale" :busy="busy"
          :loading="loading || loadingResults || !messagesReady || !membersReady"
          @evaluate="run(evaluateProject)" @gallery="switchPage('gallery')" />
        <section v-else-if="page !== 'rankings'">
          <div class="toolbar">
            <input
              type="search"
              aria-label="Search people or labels"
              v-model="filter"
              placeholder="Search people or labels"
            /><select aria-label="Annotation tag" v-model="tag">
              <option value="">All tags</option>
              <option v-for="name in options" :key="name">
                {{ name }}
              </option></select
            ><select aria-label="Review status" v-model="reviewFilter">
              <option value="all">All images</option>
              <option value="pending">To review</option>
              <option value="curated">Reviewed</option>
              <option value="revise">Needs revision</option>
              <option value="wrap">Wrap-up</option></select
            ><span>{{ filtered.length }} images</span>
          </div>
          <PhotoFilters v-if="page === 'gallery'" v-model="photoFilters"
            :images="images" :messages="messages" :profiles="profiles" @reset="resetFilters" />
          <small v-if="saving" role="status">Saving {{ saving }}…</small>
          <p v-if="loading" role="status">Loading images…</p>
          <p v-else-if="!filtered.length && (page !== 'gallery' || !gallerySelection)" class="empty">
            No images match these filters.
            <button @click="resetFilters">Show all images</button>
          </p>
          <template v-else-if="page === 'gallery'">
            <div class="gallery">
              <article
                v-for="item in filtered.slice(0, limit)"
                :key="item.id"
                class="tile"
              >
                <button class="gallery-item" @click="select(item)">
                  <Photo thumb :item="item" />
                  <strong>{{ item.sender }}</strong><span
                    >{{ new Date(item.timestamp).toLocaleDateString() }} ·
                    {{
                      item.revise
                        ? 'Needs revision'
                        : item.curated
                          ? 'Reviewed'
                          : 'To review'
                    }}</span
                  >
                  <span>{{ item.guests?.length || 0 }} tagged · {{ reactionCount(item, messages) ?? '—' }} reactions</span>
                  <span
                    v-for="activity in collaborators(item)"
                    :key="activity"
                    >{{ activity }}</span
                  >
                </button>
                <button
                  class="star"
                  :aria-pressed="item.wrapUp"
                  :aria-label="'Wrap-up selection for ' + item.sender"
                  :disabled="busy || !available(item)"
                  @click="toggleWrap(item)"
                >
                  {{ item.wrapUp ? '★' : '☆' }}
                </button>
                <div class="chips">
                  <button
                    v-for="name in tagged.get(item.id)"
                    :key="name"
                    @click="tag = name"
                  >
                    {{ name }}
                  </button>
                </div>
              </article>
            </div>
            <button
              v-if="limit < filtered.length"
              class="full secondary"
              @click="limit += 36"
            >
              Show more · {{ filtered.length - limit }} remaining
            </button>
            <dialog ref="dialog" @cancel="busy && $event.preventDefault()" @close="gallerySelection = null">
              <template v-if="displayImage">
                <div class="pager">
                  <strong>{{ displayImage.sender }}</strong><button
                    class="quiet"
                    :disabled="busy" @click="dialog.close()"
                  >
                    Close ×
                  </button>
                </div>
                <Photo :profiles="profiles"
                  :key="displayImage.path"
                  :item="displayImage"
                  @select="openSelected"
                />
                <form class="gallery-tags" @submit.prevent="changeGalleryTags()">
                  <label for="gallery-tag">Custom tags</label>
                  <small role="status">{{ pendingLabels ? 'Saving…' : !available(displayImage) ? 'Photo locked for editing' : 'Saves automatically' }}</small>
                  <div class="custom-tags">
                    <button v-for="(name, i) in pendingLabels ?? displayImage.labels" :key="i"
                      type="button" class="secondary" :aria-label="'Remove tag ' + name"
                      :disabled="busy || !available(displayImage)" @click="changeGalleryTags(i)">
                      {{ name }} <span aria-hidden="true">×</span>
                    </button>
                    <input id="gallery-tag" v-model="galleryDraft" list="gallery-suggestions"
                      autocomplete="off" placeholder="Add a tag" :disabled="busy || !available(displayImage)" />
                    <button :disabled="busy || !available(displayImage) || !galleryDraft.trim()">Add tag</button>
                  </div>
                  <div class="recap-suggestion">
                    <RecapTagPicker :labels="displayImage.labels" :disabled="busy || !available(displayImage)"
                      @add="changeGalleryTags(null, $event)" />
                    <small>Adding a recap tag also stars this photo.</small>
                  </div>
                  <datalist id="gallery-suggestions">
                    <option v-for="name in savedTags" :key="name" :value="name" />
                  </datalist>
                  <small v-if="error" class="error" role="alert">{{ error }}</small>
                </form>
                <p>{{ messages[displayImage.messageId]?.message }}</p>
                <div class="pager">
                  <button
                    class="secondary"
                    :disabled="busy || !available(displayImage)"
                    @click="toggleWrap(displayImage)"
                  >
                    {{
                      displayImage.wrapUp ? '★ Selected' : '☆ Add to wrap-up'
                    }}
                  </button>
                  <button :disabled="busy" @click="openSelected">Open in Processor</button>
                </div>
              </template>
            </dialog>
          </template>
          <div
            v-else-if="page === 'processor' && current && editing"
            class="review"
            :class="{ expanded }"
          >
            <dialog
              ref="personDialog"
              class="person-dialog"
              aria-labelledby="person-title" @close="person=null"
            >
              <div v-if="person" class="person-split">
              <div class="detail-preview">
                <canvas ref="previewCanvas" v-show="previewReady" aria-label="Selected area"></canvas>
                <span v-if="!previewReady">Preview unavailable</span>
              </div>
              <form @submit.prevent="commitPerson()">
                <h2 id="person-title">Person {{ personIndex + 1 }}</h2>
                <fieldset :disabled="!canAnnotate || busy">
                  <div class="person-options" role="group" aria-label="Member">
                    <button v-for="name in memberNames" :key="name" type="button"
                      :aria-pressed="person.name===name"
                      @click="person.name=person.name===name?'guest':name">
                      <span v-if="person.name===name" aria-hidden="true">✓</span>
                      {{name==='guest'?'Guest':profiles.get(name)?.displayName||name}}
                    </button>
                  </div>
                  <details :key="personIndex" :open="!memberNames.includes(person.name)">
                    <summary>Other name</summary>
                    <input v-model="person.name" aria-label="Other name" @focus="$event.target.select()">
                  </details>
                  <div class="person-options traits" role="group" aria-label="Gender">
                    <button v-for="(icon,gender) in {male:'♂', female:'♀'}" :key="gender"
                      type="button" :aria-pressed="person.gender===gender"
                      @click="person.gender=person.gender===gender?null:gender">
                      <span aria-hidden="true">{{icon}}</span>{{gender==='male'?'Male':'Female'}}
                    </button>
                  </div>
                  <button type="button" class="kiss-toggle" :aria-pressed="person.is_kissing"
                    @click="person.is_kissing=!person.is_kissing">
                    <span aria-hidden="true">{{person.is_kissing?'♥':'♡'}}</span>
                    {{ person.is_kissing?'Kissing':'Not kissing' }}
                  </button>
                  <button type="submit" class="full">Done</button>
                </fieldset>
                <div class="pager">
                  <button
                    type="button"
                    class="quiet"
                    @click="personDialog.close()"
                  >
                    Cancel
                  </button>
                  <button
                    v-if="personIndex < editing.guests.length"
                    type="button"
                    class="quiet"
                    :disabled="!canAnnotate || busy"
                    @click="commitPerson(true)"
                  >
                    Remove box
                  </button>
                </div>
                <small>Save the review to keep your changes.</small>
              </form>
              </div>
            </dialog>
            <div class="canvas">
              <div class="mobile-bar">
                <button class="secondary" @click="expanded = !expanded">
                  {{ expanded ? 'Review details' : 'Full screen' }}
                </button>
                <button
                  :disabled="!canAnnotate || busy"
                  @click="
                    save(
                      {
                        guests: editing.guests,
                        labels: editing.labels,
                        wrapUp: editing.wrapUp,
                        curated: true,
                        revise: false,
                      },
                      true,
                    )
                  "
                >
                  {{ nextIndex >= 0 ? 'Save and next' : 'Save review' }}
                </button>
              </div>
              <Photo :profiles="profiles"
                ref="processorPhoto" :key="current.path"
                :item="editing"
                :editable="canAnnotate && !busy"
                @draw="addGuest"
                @select="focusGuest"
              />
              <small class="mobile-hint" role="status">{{
                error ||
                (canAnnotate
                  ? 'Tap a box to edit · Drag to add a person'
                  : 'Waiting for editing access…')
              }}</small>
              <div class="pager">
                <button
                  class="secondary"
                  :disabled="index <= 0"
                  @click="moveTo(index - 1)"
                >
                  ← Previous</button
                ><span>{{ index + 1 }} / {{ filtered.length }}</span
                ><button
                  class="secondary"
                  :disabled="nextIndex < 0"
                  @click="moveTo(nextIndex)"
                >
                  Next →
                </button>
              </div>
              <div class="message">
                <strong>{{ current.sender }}</strong><span>{{
                  new Date(current.timestamp).toLocaleString()
                }}</span>
                <p>{{ messages[current.messageId]?.message }}</p>
              </div>
            </div>
            <aside class="panel">
              <h2>Review image</h2>
              <p v-if="!canAnnotate" role="status">
                {{
                  available(current)
                    ? 'Waiting for an annotation reservation.'
                    : `Labeling: ${current.reservation.name}`
                }}
              </p>
              <button
                v-if="held && !canAnnotate"
                class="secondary"
                @click="reload()"
              >
                Reload latest annotations
              </button>
              <fieldset :disabled="!canAnnotate || busy">
                <button
                  v-if="current.suggestions"
                  class="secondary full"
                  @click="applySuggestions"
                >
                  Apply auto-annotation suggestions
                </button>
                <p>Draw a box over a person to annotate them.</p>
                <button
                  v-for="(guest, i) in editing.guests"
                  :key="i"
                  class="secondary full"
                  @click="focusGuest(i)"
                >
                  {{ i + 1 }} · {{ guest.name }}
                  {{ guest.is_kissing ? '♥' : '' }} · Edit
                </button>
                <label>Custom tags
                  <input v-model="tagDraft" list="saved-tags" placeholder="Add a tag"
                    @keydown.enter.prevent="addTags()" />
                </label>
                <button type="button" class="secondary" :disabled="!tagDraft.trim()" @click="addTags()">Add tag</button>
                <RecapTagPicker :labels="editing.labels" @add="addTags" />
                <datalist id="saved-tags">
                  <option v-for="name in savedTags" :key="name" :value="name" />
                </datalist>
                <small>Press Enter or separate tags with commas.</small>
                <div class="custom-tags">
                  <button v-for="(name, i) in editing.labels" :key="i" class="secondary"
                    :aria-label="'Remove tag ' + name" @click="editing.labels.splice(i, 1)">{{ name }} ×</button>
                </div>
                <label class="check"
                  ><input v-model="editing.wrapUp" type="checkbox" /> Include in
                  wrap-up</label
                ><button
                  :disabled="busy"
                  @click="
                    save(
                      {
                        guests: editing.guests,
                        labels: editing.labels,
                        wrapUp: editing.wrapUp,
                        curated: true,
                        revise: false,
                      },
                      true,
                    )
                  "
                >
                  {{ nextIndex >= 0 ? 'Save and next' : 'Save review' }}</button
                ><button
                  class="secondary full"
                  :disabled="busy"
                  @click="
                    save(
                      {
                        guests: editing.guests,
                        labels: editing.labels,
                        wrapUp: editing.wrapUp,
                        revise: true,
                      },
                      true,
                    )
                  "
                >
                  Needs revision
                </button>
              </fieldset>
            </aside>
          </div>
        </section>
        <section v-else class="panel">
          <h2>Rankings</h2>
          <p v-if="loadingResults">Loading saved rankings…</p>
          <p v-else-if="results">Last evaluated {{ results.computedAt?.toDate().toLocaleString() }}</p>
          <p v-else>Evaluate this project to save its first rankings.</p>
          <button :disabled="busy || loadingResults" @click="run(evaluateProject)">
            {{busy ? 'Evaluating…' : results ? 'Re-evaluate' : 'Evaluate'}}
          </button>
          <p v-if="project.evaluationStale">Your results need updating.</p>
          <Rankings v-if="results" :results="results" />
        </section>
      </template>
    </main>
  </div>
</template>
