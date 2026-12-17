<script setup>
import { sections } from './recapTags'
defineProps({ labels: Array, disabled: Boolean })
const emit = defineEmits(['add'])
function choose(event) {
  emit('add', event.target.value)
  event.target.value = ''
}
</script>

<template>
  <select aria-label="Add recap tag" :disabled="disabled" @change="choose">
    <option value="" disabled selected>+ Recap tag</option>
    <template v-for="section in sections" :key="section.id">
      <optgroup v-if="section.id !== 'outro'" :label="section.name">
        <option
          v-for="tag in section.tags"
          :key="tag"
          :value="tag"
          :disabled="labels?.includes(tag)"
        >
          {{ tag }}
        </option>
      </optgroup>
    </template>
  </select>
</template>

<style scoped>
select {
  font-size: 14px;
  color: var(--rose);
  background: white;
  font-weight: 700;
}
</style>
