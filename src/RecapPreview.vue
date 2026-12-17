<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { imagesCache } from './images'
import { storage } from './firebase'
import { storagePath } from '../recap/src/model.ts'

const props = defineProps({ config: Object })
const element = ref()
const failed = ref(false)
let player
onMounted(async () => {
  try {
    const { mountPreview } = await import('../recap/src/embed.tsx')
    if (!element.value) return
    player = mountPreview(element.value, (uri) =>
      imagesCache.get(storagePath(uri, storage.app.options.storageBucket, props.config.year))
    )
    player.update(props.config)
  } catch {
    failed.value = true
  }
})
watch(
  () => props.config,
  (config) => player?.update(config)
)
onUnmounted(() => player?.destroy())
defineExpose({
  show(id) {
    player?.show(id)
    const bounds = element.value?.getBoundingClientRect()
    if (bounds && (bounds.top < 0 || bounds.bottom > window.innerHeight))
      element.value.scrollIntoView({ block: 'center' })
  },
})
</script>
<template>
  <p v-if="failed" role="alert">Couldn’t load the preview. Reload to try again.</p>
  <div v-else ref="element" class="embedded-preview"></div>
</template>
<style scoped>
.embedded-preview {
  width: 100%;
  aspect-ratio: 9/16;
  overflow: hidden;
  border-radius: 13px;
  background: var(--ink);
}
</style>
