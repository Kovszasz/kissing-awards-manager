<script setup>
import { computed } from 'vue'
import { reactionCount } from './review'
const props = defineProps({ images: Array, messages: Object, profiles: Map })
const filters = defineModel({ required: true })
const names = values => [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b, 'hu'))
const counts = values => [...new Set(values.filter(n => n != null))].sort((a,b) => a-b)
const fields = computed(() => [
  ['sender', 'Sender', names(props.images.map(i => i.sender))],
  ['member', 'In photo', names(props.images.flatMap(i => (i.guests || []).map(g => g.name)))],
  ['people', 'People tagged', counts(props.images.map(i => i.guests?.length || 0))],
  ['reactions', 'Message reactions', counts(props.images.map(i => reactionCount(i, props.messages)))],
])
</script>
<template>
  <div class="photo-filters">
    <div v-for="[key, label, values] in fields" :key="key">
      <div v-if="key === 'member'" class="member-field">
        <span id="member-filter-label">In photo</span>
        <details class="members">
        <summary aria-labelledby="member-filter-label member-filter-value"><span id="member-filter-value">{{ filters.member?.length ? filters.member.length + ' selected' : 'Any' }}</span></summary>
        <div class="member-options">
          <label v-for="name in values" :key="name"><input type="checkbox" :checked="(filters.member || []).includes(name)" @change="filters = { ...filters, member: $event.target.checked ? [...(filters.member || []), name] : (filters.member || []).filter(x => x !== name) }" /> {{ profiles.get(name)?.displayName || name }}</label>
          <small v-if="!values.length">No data</small>
        </div>
        </details>
      </div>
      <label v-else>
      {{ label }}
      <select :value="filters[key] ?? ''" :disabled="!values.length"
        @change="filters = { ...filters, [key]: values[$event.target.selectedIndex - 1] }">
        <option value="">{{ values.length ? 'Any' : 'No data' }}</option>
        <option v-for="value in values" :key="value" :value="value">
          {{ profiles.get(value)?.displayName || value }}
        </option>
      </select>
      </label>
    </div>
    <button class="secondary" @click="$emit('reset')">Clear filters</button>
  </div>
</template>
<style scoped>
.photo-filters {display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) auto;gap:12px;align-items:end;margin:0 0 18px}
label {display:grid;gap:5px;font-size:.86rem;min-width:0}
select {width:100%;min-width:0}
.member-field {display:grid;gap:5px;font-size:.86rem;font-weight:700;margin:16px 0} .members {position:relative} .members summary {cursor:pointer;padding:12px;border:1px solid #dcded4;border-radius:8px;list-style:none;background:#fff;color:#25251f;font-size:16px;font-weight:400;display:flex;align-items:center;justify-content:space-between} .members summary::-webkit-details-marker {display:none} .members summary::after {content:"";width:6px;height:6px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);margin:0 2px 3px 8px} .members summary:focus-visible {outline:2px solid #345f4d;outline-offset:2px} .member-options {position:absolute;z-index:5;background:white;border:1px solid #bdccc6;border-radius:8px;padding:10px;max-height:240px;overflow:auto;min-width:100%;box-shadow:0 6px 24px #223a302b} .member-options label {display:flex;align-items:center;padding:5px;white-space:nowrap} .member-options input {width:auto} 
@media(max-width:850px){.photo-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
