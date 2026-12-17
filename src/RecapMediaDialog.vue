<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { call } from './firebase'
import { imagesCache } from './images'
import { accepted, savePhotoTags, uploadMedia } from './recapMedia'
import { isRecapPhoto } from './recapTags'
import { parseTags } from './review'
import RecapTagPicker from './RecapTagPicker.vue'
import Photo from './Photo.vue'

const props = defineProps({ year: String, selected: Array, target: String, item: Object })
const emit = defineEmits(['close'])
const dialog = ref()
const editing = ref(props.item)
const file = ref()
const preview = ref('')
const draft = ref('')
const labels = ref([...(props.item?.labels || [])])
const busy = ref(false)
const progress = ref(0)
const error = ref('')
const video = computed(
  () => editing.value?.kind === 'video' || file.value?.type.startsWith('video/')
)
const choices = computed(() =>
  props.selected.filter(
    (item) =>
      !item.labels?.includes(props.target) && (item.kind === 'video') === (props.target === 'outro')
  )
)
const title = computed(() =>
  editing.value ? 'Edit media' : props.target ? 'Add to ' + props.target : 'Upload media'
)
onMounted(() => dialog.value.showModal())
onUnmounted(() => {
  if (preview.value) URL.revokeObjectURL(preview.value)
})

watch(
  [editing, file],
  async ([item, upload], _, cleanup) => {
    let active = true
    cleanup(() => {
      active = false
    })
    if (preview.value) URL.revokeObjectURL(preview.value)
    preview.value = ''
    if (upload) preview.value = URL.createObjectURL(upload)
    else if (item?.kind === 'video') {
      try {
        const blob = await imagesCache.get(item.path)
        if (active) preview.value = URL.createObjectURL(blob)
      } catch {
        if (active) error.value = 'Video unavailable. Reopen this dialog to retry.'
      }
    }
  },
  { immediate: true }
)

function add(value) {
  labels.value = [...new Set([...labels.value, ...parseTags(value)])]
}
function addDraft() {
  add(draft.value)
  draft.value = ''
}
function choose(item) {
  error.value = ''
  editing.value = item
  labels.value = [...(item.labels || [])]
  add(props.target)
}
function selectFile(event) {
  error.value = ''
  file.value = event.target.files[0]
  labels.value = []
  if (!file.value) return
  if (video.value) add('outro')
  else if (props.target && props.target !== 'outro') add(props.target)
}
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    addDraft()
    if (labels.value.some((tag) => (video.value ? isRecapPhoto(tag) : tag === 'outro')))
      throw new Error('Use outro for videos and an image tag for photos.')
    const item = editing.value
    if (!item) {
      await uploadMedia(props.year, file.value, labels.value, (value) => {
        progress.value = value
      })
    } else if (item.kind) {
      await call('manage_recap_media', {
        year: props.year,
        id: item.id,
        revision: item.revision,
        action: 'tag',
        labels: labels.value,
      })
    } else {
      await savePhotoTags(props.year, item, labels.value)
    }
    dialog.value.close()
  } catch (e) {
    error.value = e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    aria-labelledby="media-title"
    @close="emit('close')"
    @cancel="busy && $event.preventDefault()"
  >
    <div class="pager">
      <h2 id="media-title">{{ title }}</h2>
      <button class="quiet" :disabled="busy" @click="dialog.close()">Close ×</button>
    </div>
    <form @submit.prevent="submit">
      <fieldset :disabled="busy">
        <template v-if="!editing">
          <label
            >Choose a file
            <input
              type="file"
              required
              :accept="
                target === 'outro'
                  ? 'video/mp4,video/webm'
                  : target
                    ? 'image/jpeg,image/png,image/webp'
                    : accepted
              "
              @change="selectFile"
            />
          </label>
          <small>JPEG, PNG or WebP up to 20 MB · MP4 or WebM up to 100 MB and 10 minutes</small>
        </template>

        <template v-if="file || editing">
          <div class="media-preview">
            <video v-if="video && preview" :src="preview" controls playsinline muted />
            <img v-else-if="file" :src="preview" alt="Upload preview" />
            <Photo v-else-if="editing && !video" :item="{ ...editing, guests: [] }" />
          </div>
          <strong v-if="editing">{{ editing.filename || editing.sender }}</strong>
          <label
            >Recap placement
            <RecapTagPicker v-if="!video" :labels="labels" @add="add" />
            <button
              v-else-if="!labels.includes('outro')"
              type="button"
              class="secondary"
              @click="add('outro')"
            >
              Add to closing video
            </button>
          </label>
          <div class="custom-tags">
            <button
              v-for="(tag, i) in labels"
              :key="tag"
              type="button"
              class="secondary"
              :aria-label="'Remove tag ' + tag"
              @click="labels.splice(i, 1)"
            >
              {{ tag }} ×
            </button>
          </div>
          <small v-if="!labels.some((tag) => isRecapPhoto(tag) || tag === 'outro')">
            Without a recap tag this stays in Media and won’t appear in the stories.
          </small>
          <label
            >Custom tags
            <input
              v-model="draft"
              placeholder="Separate tags with commas"
              @keydown.enter.prevent="addDraft"
            />
          </label>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <button class="full">
            {{
              busy
                ? editing
                  ? 'Saving…'
                  : 'Uploading ' + progress + '%'
                : editing
                  ? 'Save tags'
                  : 'Upload'
            }}
          </button>
        </template>
        <template v-else-if="target && choices.length">
          <h3>Or choose from Media</h3>
          <div class="choice-grid">
            <button
              v-for="choice in choices"
              :key="choice.id"
              type="button"
              class="secondary"
              @click="choose(choice)"
            >
              <Photo v-if="choice.kind !== 'video'" thumb :item="choice" />
              {{ choice.filename || choice.sender }}
            </button>
          </div>
        </template>
      </fieldset>
    </form>
  </dialog>
</template>

<style scoped>
dialog {
  max-width: 570px;
  padding: 0 22px 24px;
}
.pager {
  position: sticky;
  top: 0;
  z-index: 1;
  background: white;
}
h2 {
  margin: 0;
}
fieldset {
  padding: 0;
  margin: 0;
  border: 0;
  min-width: 0;
}
.media-preview {
  margin: 10px 0;
  text-align: center;
}
.media-preview img,
video,
.media-preview :deep(.image-wrap img) {
  max-width: 100%;
  max-height: 34dvh;
  border-radius: 10px;
}
.media-preview :deep(.image-area) {
  min-height: 80px;
}
.choice-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
  gap: 8px;
}
.choice-grid button {
  padding: 5px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.choice-grid :deep(.thumbnail) {
  border-radius: 5px;
  margin-bottom: 5px;
}
.full {
  background: var(--rose);
}
</style>
