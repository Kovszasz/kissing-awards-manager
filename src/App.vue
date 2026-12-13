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
import Photo from './Photo.vue'
import { imagesCache } from './images'
import { tagsFor } from './annotations'
import { useCollaboration } from './collaboration'

const Rankings = defineAsyncComponent(() => import('./Rankings.vue'))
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
  members = ref([])
const page = ref('processor'),
  index = ref(0),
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
  filter.value = tag.value = ''
  reviewFilter.value = 'all'
}
function focusGuest(i) {
  editPerson(editing.value.guests[i], i)
}
function select(item) {
  gallerySelection.value = item.id
  nextTick(() => dialog.value?.showModal())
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
  if (current) {
    unsubProjects = onSnapshot(
      collection(db, 'awards'),
      (snap) =>
        (projects.value = snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      showError,
    )
    unsubMembers = onSnapshot(
      collection(db, 'members'),
      (snap) =>
        (members.value = snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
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
  try {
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
  if (!award || view !== 'rankings') return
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
watch(
  () => filtered.value.length,
  (n) => (index.value = Math.max(0, Math.min(index.value, n - 1))),
)
const current = computed(
  () => filtered.value[Math.min(index.value, filtered.value.length - 1)],
)
const displayImage = computed(() =>
  page.value === 'gallery'
    ? images.value.find((item) => item.id === gallerySelection.value)
    : current.value,
)
const { held, byImage, available, requestedLease, clearActivity } =
  useCollaboration({
    user,
    year,
    page,
    ready: computed(() => project.value?.status === 'ready'),
    imageId: computed(() => displayImage.value?.id),
    onError: showError,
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
  gallerySelection.value = null
  index.value = 0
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
const nextIndex = computed(() =>
  filtered.value.findIndex((item, i) => i > index.value && available(item)),
)
function openSelected() {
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
function reload() {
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
watch([filter, reviewFilter, tag], () => {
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
  const { year: award, id, lease, revision } = held.value
  const nextId = filtered.value[nextIndex.value]?.id
  await run(async () => {
    await call('update_image', { year: award, id, lease, revision, changes })
    if (year.value !== award || page.value !== 'processor') return
    if (editing.value?.id !== id) return
    editing.value.annotationRevision = revision + 1
    if (held.value?.lease === lease) held.value.revision = revision + 1
    if (next && nextId && filtered.value.some((item) => item.id === id)) {
      const target = filtered.value.findIndex((item) => item.id === nextId)
      if (target >= 0) moveTo(target)
    }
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
      <button class="brand" @click="managingMembers=false; year = ''">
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
      <button class="back" @click="year = ''">← All projects</button>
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
            v-for="tab in ['gallery', 'processor', 'rankings']"
            :key="tab"
            :class="{ active: page === tab }"
            @click="switchPage(tab)"
          >
            {{ tab }}
          </button>
        </nav>
        <section v-if="page !== 'rankings'">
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
          <p v-if="loading" role="status">Loading images…</p>
          <p v-else-if="!filtered.length" class="empty">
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
            <dialog ref="dialog" @close="gallerySelection = null">
              <template v-if="displayImage">
                <div class="pager">
                  <strong>{{ displayImage.sender }}</strong><button
                    class="quiet"
                    @click="dialog.close()"
                  >
                    Close ×
                  </button>
                </div>
                <Photo :profiles="profiles"
                  :key="displayImage.path"
                  :item="displayImage"
                  @select="openSelected"
                />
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
                  <button @click="openSelected">Open in Processor</button>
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
                <label
                  >Labels
                  <input
                    :value="(editing.labels || []).join(', ')"
                    placeholder="Add labels, separated by commas"
                    @change="
                      editing.labels = $event.target.value
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean)
                    " /></label
                ><label class="check"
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
