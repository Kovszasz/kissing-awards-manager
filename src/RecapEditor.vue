<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { collection, doc, getDoc, onSnapshot, orderBy, query } from 'firebase/firestore'
import { defaults, palettes, timeline, FPS } from '../recap/src/model.ts'
import { call, db, storage } from './firebase'
import { arrangeMedia, sections } from './recapTags'
import { buildRecap } from './recap'
import Photo from './Photo.vue'
import RecapMediaDialog from './RecapMediaDialog.vue'
import RecapPreview from './RecapPreview.vue'

const props = defineProps({
  year: String,
  images: Array,
  messages: Object,
  profiles: Map,
  results: Object,
  stale: Boolean,
  busy: Boolean,
  loading: Boolean,
})
defineEmits(['gallery', 'evaluate'])
const saved = ref()
const previous = ref()
const uploads = ref()
const draft = ref()
const error = ref('')
const saving = ref(false)
const notice = ref('')
const mediaDialog = ref()
const preview = ref()
const view = ref('stories')
const mediaFilter = ref('all')
const settingsDialog = ref()
const base =
  import.meta.env.VITE_RECAP_ORIGIN ||
  (import.meta.env.DEV
    ? location.protocol + '//' + location.hostname + ':5174'
    : 'https://' + storage.app.options.projectId + '-wrapped.web.app')
const url = new URL('/recap/' + props.year, base).href

const initial = () => ({
  settings: { ...defaults },
  order: {},
  newcomers: null,
  previousTotal: null,
})
let unsubscribe
function loadError(e) {
  error.value = e.message
}
async function load() {
  if (hasLocalChanges.value && !window.confirm('Reload the saved recap and discard local edits?'))
    return
  error.value = ''
  const ref = doc(db, 'awards', props.year)
  unsubscribe?.()
  unsubscribe = onSnapshot(
    query(collection(ref, 'recapMedia'), orderBy('createdAt')),
    (snap) => {
      uploads.value = snap.docs.map((d) => ({
        ...d.data(),
        id: d.id,
        timestamp: d.data().createdAt.toMillis(),
      }))
    },
    loadError
  )
  try {
    const [current, prior] = await Promise.all([
      getDoc(doc(ref, 'recaps', 'current')),
      getDoc(doc(db, 'awards', String(Number(props.year) - 1), 'results', 'current')),
    ])
    saved.value = current.data()
    previous.value = prior.data()
    draft.value = saved.value?.editor ? structuredClone(current.data().editor) : initial()
  } catch (e) {
    loadError(e)
  }
}
onMounted(load)
onUnmounted(() => unsubscribe?.())
// Firestore may reorder map keys between reads, including in the settings.
function fingerprint(data) {
  return JSON.stringify(data, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]])
        )
      : value
  )
}
const pending = computed(() => props.loading || !draft.value || !uploads.value)
const media = computed(() => arrangeMedia(props.images, uploads.value || [], draft.value?.order))
const config = computed(() =>
  !pending.value && props.results
    ? buildRecap({
        ...draft.value,
        year: props.year,
        profiles: props.profiles,
        slots: media.value.slots,
        results: props.results,
        previous: previous.value,
        messages: props.messages,
        images: props.images,
        bucket: storage.app.options.storageBucket,
      })
    : null
)
const duration = computed(() => {
  const seconds = Math.round(timeline(config.value).duration / FPS)
  return Math.floor(seconds / 60) + ' min ' + (seconds % 60) + ' sec'
})
const storyIndex = computed(() => new Map(config.value?.stories.map((story) => [story.id, story])))
const hasLocalChanges = computed(
  () => draft.value && fingerprint(draft.value) !== fingerprint(saved.value?.editor || initial())
)
const needsSave = computed(
  () =>
    hasLocalChanges.value ||
    (saved.value && fingerprint(config.value) !== fingerprint(saved.value.config))
)
function beforeUnload(event) {
  event.preventDefault()
  event.returnValue = true
}
watch(hasLocalChanges, (dirty, _, cleanup) => {
  if (!dirty) return
  window.addEventListener('beforeunload', beforeUnload)
  cleanup(() => window.removeEventListener('beforeunload', beforeUnload))
})
defineExpose({
  canLeave: () =>
    !hasLocalChanges.value || window.confirm('Discard unsaved style and ordering changes?'),
})
const currentMedia = computed(() => {
  if (mediaFilter.value === 'unassigned') return media.value.unassigned
  return media.value.selected.filter(
    (item) =>
      mediaFilter.value === 'all' || (mediaFilter.value === 'gallery' ? !item.kind : item.kind)
  )
})
const blocks = [
  {
    title: 'Opening & activity',
    auto: ['cover', 'welcome', 'roster-0', 'months', 'activity', 'total'],
  },
  { id: 'kozos', auto: ['pairs'] },
  { title: 'Guest & spam awards', auto: ['guest', 'spammer'] },
  { id: 'group' },
  { title: 'Reactions, streaks & success', auto: ['given', 'received', 'streak', 'success'] },
  { id: 'khh', auto: ['khh'] },
  { id: 'reaction' },
  { id: 'main', auto: ['main'] },
  { id: 'cup' },
  { title: 'Charts & closing wishes', auto: ['totals-0', 'rates-0', 'last', 'wish'] },
  { id: 'outro' },
].map((block) => ({ ...block, section: sections.find((section) => section.id === block.id) }))
const labels = {
  cover: 'Title',
  welcome: 'Welcome',
  'roster-0': 'Members',
  months: 'Months',
  activity: 'Daily activity',
  total: 'Total',
  pairs: 'Pair podium',
  guest: 'Guests',
  spammer: 'Spammer',
  given: 'Given',
  received: 'Received',
  streak: 'Streak',
  success: 'Success rate',
  khh: 'KHH podium',
  main: 'Main intro',
  'totals-0': 'Photo totals',
  'rates-0': 'Success rates',
  last: 'Last place',
  wish: 'Wishes',
}
function rankLabel(tag) {
  const rank = storyIndex.value.get(tag)?.entries?.[0]
  if (!rank) return ''
  return [...rank.members.map((id) => props.profiles.get(id)?.displayName || id), rank.value]
    .filter(Boolean)
    .join(' · ')
}
function edit(item = null, target = '') {
  mediaDialog.value = { item, target }
}
function move(tag, index, offset) {
  const ids = media.value.slots[tag].map((item) => item.id)
  const [id] = ids.splice(index, 1)
  ids.splice(index + offset, 0, id)
  draft.value.order[tag] = ids
}
function showMedia(filter = 'all') {
  mediaFilter.value = filter
  view.value = 'media'
}
function exportConfig() {
  const json = JSON.stringify({ config: config.value }, null, 2)
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  anchor.download = 'kissing-awards-' + props.year + '.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
}
async function save() {
  error.value = notice.value = ''
  saving.value = true
  const snapshot = JSON.parse(JSON.stringify({ editor: draft.value, config: config.value }))
  try {
    const { revision } = await call('save_recap', {
      ...snapshot,
      year: props.year,
      revision: saved.value?.revision || 0,
    })
    saved.value = { ...snapshot, revision }
    notice.value = 'Recap saved'
  } catch (e) {
    loadError(e)
  } finally {
    saving.value = false
  }
}
watch(config, () => {
  notice.value = ''
})
</script>

<template>
  <div class="recap-editor">
    <div v-if="error" class="warning" role="alert">
      <span>{{ error }}</span
      ><button class="secondary" @click="load">Reload recap</button>
    </div>
    <p v-if="pending" role="status">Loading recap…</p>
    <template v-else>
      <div class="recap-header">
        <div>
          <h2>Year in review</h2>
          <p v-if="config">{{ config.stories.length }} stories · {{ duration }} · Dashboard only</p>
          <p v-else>Arrange your photos and finishing touches.</p>
        </div>
        <div class="actions">
          <span role="status">{{ notice || (needsSave ? 'Changes to save' : '') }}</span>
          <button class="secondary" :disabled="!config" @click="exportConfig">Export JSON</button>
          <button class="save" :disabled="busy || saving || !config" @click="save">
            {{ saving ? 'Saving…' : 'Save recap' }}
          </button>
        </div>
      </div>
      <div v-if="!results || stale" class="warning">
        <span>{{
          results
            ? 'Rankings may be out of date. The preview uses the last evaluation.'
            : 'Evaluate the project to generate stories and enable export.'
        }}</span>
        <button class="secondary" :disabled="busy" @click="$emit('evaluate')">
          {{ busy ? 'Evaluating…' : results ? 'Re-evaluate' : 'Evaluate' }}
        </button>
      </div>
      <div class="layout">
        <aside>
          <div class="preview-panel">
            <RecapPreview v-if="config" ref="preview" :config="config" />
            <p v-else class="empty">The preview will appear here after evaluation.</p>
            <div class="actions">
              <button class="secondary" @click="settingsDialog.showModal()">Style & details</button>
              <a
                v-if="saved || config"
                :href="url"
                target="_blank"
                rel="noopener"
                :title="
                  saved
                    ? 'Watch the last saved recap'
                    : 'Watch the automatic preview using current tags and default styling'
                "
              >
                {{ saved ? 'Open saved' : 'Auto preview' }} ↗
              </a>
            </div>
          </div>
        </aside>

        <div class="board">
          <div class="board-tools">
            <div class="tabs">
              <button :aria-pressed="view === 'stories'" @click="view = 'stories'">Stories</button>
              <button
                :aria-pressed="view === 'media'"
                @click="showMedia()"
              >
                Media · {{ media.selected.length }}
              </button>
            </div>
            <button class="secondary" @click="edit()">+ Upload</button>
          </div>
          <template v-if="view === 'stories'">
            <div v-if="media.unassigned.length" class="warning">
              <span>{{ media.unassigned.length }} items have no recap tag.</span>
              <button class="quiet" @click="showMedia('unassigned')">Assign tags</button>
            </div>
            <p class="hint">
              Select a story to preview it. Use + to add a starred photo or upload a file.
            </p>
            <section v-for="(block, i) in blocks" :key="i" class="block">
              <h3>
                <span>{{ String(i + 1).padStart(2, '0') }}</span
                >{{ block.title || block.section.name }}
              </h3>
              <div v-if="block.auto" class="generated">
                <button
                  v-for="id in block.auto"
                  :key="id"
                  class="quiet"
                  :disabled="!storyIndex.has(id)"
                  @click="preview?.show(id)"
                >
                  ▶ {{ labels[id] }}
                </button>
              </div>
              <div v-for="tag in block.section?.tags" :key="tag" class="slot">
                <div class="slot-title">
                  <button
                    class="story-btn"
                    :disabled="!storyIndex.has(tag)"
                    @click="preview?.show(tag)"
                  >
                    <strong>{{ tag }}</strong>
                    <span v-if="storyIndex.has(tag)" aria-hidden="true">▶</span>
                  </button>
                  <small v-if="rankLabel(tag)">{{ rankLabel(tag) }}</small>
                </div>
                <div class="strip">
                  <div v-for="(item, j) in media.slots[tag]" :key="item.id" class="shot">
                    <button
                      class="thumb"
                      :aria-label="'Edit ' + (item.filename || item.sender) + ' · ' + tag"
                      @click="edit(item)"
                    >
                      <span v-if="item.kind === 'video'">▶ {{ Math.ceil(item.duration) }}s</span>
                      <Photo v-else thumb :item="item" />
                    </button>
                    <div v-if="media.slots[tag].length > 1" class="order">
                      <button
                        :aria-label="'Move ' + tag + ' photo ' + (j + 1) + ' earlier'"
                        :disabled="j === 0"
                        @click="move(tag, j, -1)"
                      >
                        ←
                      </button>
                      <button
                        :aria-label="'Move ' + tag + ' photo ' + (j + 1) + ' later'"
                        :disabled="j + 1 === media.slots[tag].length"
                        @click="move(tag, j, 1)"
                      >
                        →
                      </button>
                    </div>
                  </div>
                  <button class="add" :aria-label="'Add to ' + tag" @click="edit(null, tag)">
                    +
                  </button>
                  <small v-if="!media.slots[tag].length">{{
                    tag === 'cup'
                      ? 'Illustrated cup'
                      : tag === 'outro'
                        ? 'Optional clip'
                        : 'No photo'
                  }}</small>
                </div>
              </div>
            </section>
          </template>
          <template v-else>
            <div class="filters">
              <select aria-label="Show media" v-model="mediaFilter">
                <option value="all">All media</option>
                <option value="gallery">Starred photos</option>
                <option value="uploads">Uploads</option>
                <option value="unassigned">Unassigned</option>
              </select>
              <button class="quiet" @click="$emit('gallery')">Go to gallery ↗</button>
            </div>
            <div class="media-list">
              <button
                v-for="item in currentMedia"
                :key="item.id"
                class="library-item"
                @click="edit(item)"
              >
                <span v-if="item.kind === 'video'" class="thumbnail"
                  >▶ {{ Math.ceil(item.duration) }}s</span
                >
                <Photo v-else thumb :item="item" />
                <strong>{{ item.filename || item.sender }}</strong>
                <small>{{ item.labels?.join(' · ') || 'Add recap tag' }}</small>
              </button>
            </div>
            <p v-if="!currentMedia.length" class="empty">
              {{
                media.selected.length
                  ? 'No matching media.'
                  : 'Star photos in Gallery or upload a file here.'
              }}
            </p>
          </template>
        </div>
      </div>
      <RecapMediaDialog
        v-if="mediaDialog"
        v-bind="mediaDialog"
        :selected="media.selected"
        :year="year"
        @close="mediaDialog = null"
      />

      <dialog ref="settingsDialog" class="settings" aria-label="Style and project details">
        <form method="dialog">
          <div class="pager">
            <h2>Style & details</h2>
            <button class="quiet">Done</button>
          </div>
          <label
            >Title<input v-model="draft.settings.title" maxlength="24" placeholder="Puszilós"
          /></label>
          <div class="palettes">
            <button
              v-for="(palette, key) in palettes"
              :key="key"
              type="button"
              class="secondary"
              :aria-pressed="draft.settings.palette === key"
              @click="draft.settings.palette = key"
            >
              <span
                :style="{
                  background:
                    'linear-gradient(120deg,' +
                    palette.red +
                    ' 38%,' +
                    palette.orange +
                    ' 38% 66%,' +
                    palette.teal +
                    ' 66%)',
                }"
              ></span>
              {{ draft.settings.palette === key ? '✓ ' : '' }}{{ palette.name }}
            </button>
          </div>
          <div class="pair">
            <label
              >Story pace<select v-model.number="draft.settings.pace">
                <option value="0.8">Relaxed</option>
                <option value="1">Original</option>
                <option value="1.25">Quick</option>
              </select></label
            >
            <label
              >Photo fit<select v-model="draft.settings.fit">
                <option value="contain">Entire photo</option>
                <option value="cover">Fill screen</option>
              </select></label
            >
          </div>
          <label
            >Closing credits<input
              v-model="draft.settings.credits"
              maxlength="96"
              placeholder="Optional"
          /></label>
          <label
            >Previous year’s photo total<input
              v-model.number="draft.previousTotal"
              type="number"
              min="0"
              :placeholder="previous?.personal ? 'Use prior rankings' : 'Optional'"
              @change="
                draft.previousTotal =
                  draft.previousTotal === '' ? null : Math.max(0, Math.round(draft.previousTotal))
              "
          /></label>
          <details>
            <summary>
              New members · {{ draft.newcomers === null ? 'Automatic' : draft.newcomers.length }}
            </summary>
            <label class="check"
              ><input
                type="checkbox"
                :checked="draft.newcomers === null"
                @change="draft.newcomers = $event.target.checked ? null : []"
              />
              Compare with previous rankings</label
            >
            <template v-if="draft.newcomers !== null">
              <label v-for="member in config?.members" :key="member.id" class="check">
                <input type="checkbox" :value="member.id" v-model="draft.newcomers" />{{
                  member.name
                }}
              </label>
            </template>
          </details>
          <p>Save the recap to keep these settings and the photo order.</p>
        </form>
      </dialog>
    </template>
  </div>
</template>
<style scoped src="./recap-editor.css"></style>
