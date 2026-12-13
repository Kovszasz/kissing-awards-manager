<script setup>
import { computed, ref } from 'vue'
const props = defineProps({ results: Object })
const metric = ref('images')
const metrics = {
  images: 'Photos sent',
  reactionGet: 'Reactions received',
  reactionGive: 'Reactions given',
  streak: 'Longest streak',
  asGuest: 'Guest appearances',
  groupCounter: 'Average guests',
  maxGroupSize: 'Most guests',
  avgGroupSize: 'Average group size',
  memberKissingSuccess: 'Kissing rate',
  groupKissingSuccess: 'Group kissing rate',
  bigSpammer: 'Unannotated posts',
  pairs: 'Shared appearances',
  months: 'Posts by month',
  days: 'Posts by day',
}
const labels = computed(() => [
  ...new Set(
    Object.values(props.results.personal).flatMap((row) =>
      Object.keys(row.labels || {}),
    ),
  ),
])
const rows = computed(() => {
  const key = metric.value
  const data = props.results
  if (key === 'pairs')
    return data.pairs.map((row) => [row.members.join(' & '), row.count])
  const entries = ['months', 'days'].includes(key)
    ? Object.entries(data[key])
    : Object.entries(data.personal).map(([name, row]) => [
        name,
        key.startsWith('tag:') ? row.labels?.[key.slice(4)] || 0 : row[key] ?? 0,
      ])
  return entries.sort((a, b) => b[1] - a[1])
})
</script>
<template>
  <label
    >Rank by<select v-model="metric">
      <option v-for="(title, key) in metrics" :key="key" :value="key">
        {{ title }}
      </option>
      <option v-for="label in labels" :key="label" :value="'tag:' + label">
        Tag · {{ label }}
      </option>
    </select></label
  >
  <div class="results">
    <div v-for="([name, value], i) in rows" :key="name">
      <strong>{{ i + 1 }}. {{ name }}</strong
      >{{
        metric.endsWith('Success')
          ? (value * 100).toFixed(1) + '%'
          : Number(value.toFixed(2))
      }}
    </div>
    <p v-if="!rows.length">No matching annotations yet.</p>
  </div>
</template>
