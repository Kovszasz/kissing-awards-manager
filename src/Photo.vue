<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { getBlob, ref as storageRef } from 'firebase/storage'
import { storage } from './firebase'
import { boxStyle, boxBounds } from './annotations'

const props = defineProps({ item: Object, profiles: Map, thumb: Boolean, editable: Boolean })
function personName(guest) {
  return props.profiles?.get(guest.name)?.displayName || guest.name || 'Guest'
}
const emit = defineEmits(['draw', 'select'])
const root = ref(),
  photo = ref(),
  url = ref(''),
  failed = ref(false),
  size = ref([])
function drawPreview(canvas, box) {
  const [width,height] = size.value
  const bounds = boxBounds(box,width,height)
  if (!bounds || !photo.value) return false
  const [x,y,w,h] = bounds
  const scale = Math.min(1, 960 / Math.max(w*width,h*height))
  canvas.width = Math.max(1,Math.round(w*width*scale))
  canvas.height = Math.max(1,Math.round(h*height*scale))
  canvas.getContext('2d').drawImage(photo.value,x*width,y*height,w*width,h*height,0,0,canvas.width,canvas.height)
  return true
}
defineExpose({ drawPreview })

const start = ref(null),
  draft = ref(null)
let observer,
  visible = !props.thumb,
  disposed = false,
  pending = false

async function load() {
  if (pending || disposed) return
  pending = true
  failed.value = false
  try {
    const blob = await getBlob(
      storageRef(
        storage,
        (props.thumb && props.item.thumbnailPath) || props.item.path,
      ),
    )
    if (!disposed && visible) url.value = URL.createObjectURL(blob)
  } catch {
    failed.value = true
  } finally {
    pending = false
  }
}
function retry() {
  clear()
  load()
}
function clear() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
  size.value = []
}
onMounted(() => {
  if (!props.thumb) return load()
  observer = new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting
      if (visible) {
        if (!url.value && !failed.value) load()
      } else clear()
    },
    { rootMargin: '320px' },
  )
  observer.observe(root.value)
})
onUnmounted(() => {
  disposed = true
  observer?.disconnect()
  clear()
})

function point(e) {
  const r = photo.value.getBoundingClientRect()
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(
    (n) => Math.max(0, Math.min(1, n)),
  )
}
function begin(e) {
  if (!props.editable || !e.isPrimary || e.button !== 0 || !size.value.length)
    return
  start.value = point(e)
  e.currentTarget.setPointerCapture(e.pointerId)
}
function move(e) {
  if (start.value && e.isPrimary) draft.value = [...start.value, ...point(e)]
}
function finish(e) {
  if (!start.value || !e.isPrimary) return
  const [x, y] = start.value,
    [u, v] = point(e)
  start.value = draft.value = null
  if (props.editable && Math.abs(x - u) > 0.015 && Math.abs(y - v) > 0.015)
    emit('draw', {
      name: 'guest',
      is_kissing: false,
      box: [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)],
    })
}
</script>
<template>
  <div ref="root" :class="thumb ? 'thumbnail' : 'image-area'">
    <template v-if="failed">
      <span v-if="thumb">Preview unavailable</span>
      <button v-else @click="retry">Image unavailable · Retry</button>
    </template>
    <div
      v-else-if="url"
      :class="{ 'image-wrap': !thumb, editable }"
      :style="size.length ? { '--photo-ratio': size[0] / size[1] } : {}"
      @pointerdown="begin"
      @pointermove="move"
      @pointerup="finish"
      @pointercancel="start = draft = null"
    >
      <img
        ref="photo"
        :src="url"
        :alt="'Photo from ' + item.sender"
        draggable="false"
        decoding="async"
        @load="size = [photo.naturalWidth, photo.naturalHeight]"
        @error="failed = true"
      />
      <template v-if="!thumb">
        <button
          v-for="(guest, i) in item.guests"
          :key="i"
          class="box"
          :class="{ kiss: guest.is_kissing }"
          :style="boxStyle(guest.box, ...size)"
          :aria-label="[personName(guest), guest.gender, guest.is_kissing ? 'Kissing' : 'Not kissing'].filter(Boolean).join(', ')"
          @pointerdown.stop
          @click="emit('select', i)"
        >
          <span class="box-label">
            <strong>{{ personName(guest) }}</strong>
            <b v-if="guest.gender === 'male' || guest.gender === 'female'" :aria-label="guest.gender">{{ guest.gender === 'male' ? '♂' : '♀' }}</b>
            <b v-if="guest.is_kissing" aria-hidden="true">♥</b>
          </span>
        </button>
        <div
          v-if="draft"
          class="box draft"
          :style="boxStyle(draft, ...size)"
        ></div>
      </template>
    </div>
    <span v-else role="status">Loading photo…</span>
  </div>
</template>
