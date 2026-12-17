export function reactionCount(item, messages) {
  const reactions = messages[item.messageId]?.reactions
  return Array.isArray(reactions) ? reactions.length : null
}

export function matchesPhoto(item, messages, filters) {
  const guests = item.guests || []
  return (!filters.sender || item.sender === filters.sender) &&
    (filters.people == null || guests.length === filters.people) &&
    (!filters.member || (Array.isArray(filters.member) ? filters.member : [filters.member]).every(name => guests.some(g => g.name === name))) &&
    (filters.reactions == null || reactionCount(item, messages) === filters.reactions)
}

// Keep the lease until its write settles, even if the reviewer navigates away.
export function createSaveQueue(write, onError) {
  const jobs = new Map()
  let tail = Promise.resolve()
  function enqueue(payload) {
    const snapshot = JSON.parse(JSON.stringify(payload))
    const job = tail.then(() => write(snapshot)).catch(onError)
    jobs.set(snapshot.lease, job)
    tail = job.finally(() => jobs.delete(snapshot.lease))
    return tail
  }
  async function releaseAfterSave(lease, release) {
    await jobs.get(lease)
    return release()
  }
  return { enqueue, releaseAfterSave, drain: () => tail }
}

export function parseTags(text) {
  return [...new Set(text.split(',').map(tag => tag.trim()).filter(Boolean))]
}
