<script setup>
import { ref, watch } from 'vue'
import { getBlob, ref as storageRef } from 'firebase/storage'
import { storage } from './firebase'
const props = defineProps({ member: Object, preview: String })
const url = ref('')
watch(
  () => props.member.avatarPath,
  async (path, _, cleanup) => {
    let active = true
    url.value = ''
    cleanup(() => {
      active = false
      if (url.value) URL.revokeObjectURL(url.value)
    })
    if (!path) return
    try {
      const blob = await getBlob(storageRef(storage, path))
      if (active) url.value = URL.createObjectURL(blob)
    } catch {
      /* Keep initials when offline. */
    }
  },
  { immediate: true },
)
</script>
<template>
  <span class="avatar" :style="{ borderColor: member.color || '#ad3651' }">
    <img v-if="preview || url" :src="preview || url" alt="" />
    <template v-else>{{
      (member.displayName || member.id || '?').slice(0, 1).toUpperCase()
    }}</template>
  </span>
</template>
<style scoped>
.avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 56px;
  aspect-ratio: 1;
  border: 3px solid;
  border-radius: 50%;
  overflow: hidden;
  background: #eff2ed;
  color: #21392f;
  font-size: 22px;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
