// Gallery labels are also the slot keys in the exported story list.
export const places = [3, 2, 1]
export const ranked = [
  ['kozos', 'Shared appearances'],
  ['group', 'Largest group'],
  ['reaction', 'Most reactions on a photo'],
  ['main', 'Main award'],
]

export const sections = [
  ...ranked.map(([id, name]) => ({
    id,
    name,
    tags: places.map((place) => id + '-' + place),
  })),
  { id: 'khh', name: 'KHH cutaway', tags: ['khh-3'] },
  { id: 'cup', name: 'Winner’s cup', tags: ['cup'] },
  { id: 'outro', name: 'Closing video', tags: ['outro'] },
]
export const recapTags = sections.flatMap((section) => section.tags)
export const photoTags = recapTags.filter((tag) => tag !== 'outro')
export const isRecapPhoto = (tag) => photoTags.includes(tag)

// Keep multiple shots in chronological order unless an editor reorders them.
export function arrangeMedia(images, uploads, order = {}) {
  const selected = [...images.filter((item) => item.wrapUp), ...uploads]
  const slots = Object.fromEntries(recapTags.map((tag) => [tag, []]))
  const unassigned = []
  for (const item of selected) {
    const tags = (item.labels || []).filter((tag) =>
      item.kind === 'video' ? tag === 'outro' : isRecapPhoto(tag)
    )
    if (!tags.length) unassigned.push(item)
    for (const tag of new Set(tags)) slots[tag].push(item)
  }
  for (const [tag, rows] of Object.entries(slots)) {
    const ids = order[tag] || []
    const position = (id) => (ids.includes(id) ? ids.indexOf(id) : ids.length)
    rows.sort(
      (a, b) =>
        position(a.id) - position(b.id) ||
        (a.timestamp || 0) - (b.timestamp || 0) ||
        a.id.localeCompare(b.id)
    )
  }
  return { selected, slots, unassigned }
}
