// Keep compressed blobs only. Each view manages its own short-lived object URLs.
export function createImageCache(download, maxBytes = 48 * 1024 * 1024) {
  const cached = new Map()
  const pending = new Map()
  let bytes = 0

  function get(path) {
    const hit = cached.get(path)
    if (hit) {
      cached.delete(path)
      cached.set(path, hit)
      return Promise.resolve(hit)
    }
    if (pending.has(path)) return pending.get(path)

    const request = download(path).then(blob => {
      // A sign-out or a newer request invalidates earlier downloads.
      if (pending.get(path) !== request || blob.size > maxBytes) return blob
      while (bytes + blob.size > maxBytes || cached.size >= 300) {
        const oldest = cached.keys().next().value
        bytes -= cached.get(oldest).size
        cached.delete(oldest)
      }
      cached.set(path, blob)
      bytes += blob.size
      return blob
    }).finally(() => {
      if (pending.get(path) === request) pending.delete(path)
    })
    pending.set(path, request)
    return request
  }

  function clear() {
    pending.clear()
    cached.clear()
    bytes = 0
  }

  return { get, clear }
}

export function upcomingIndices(items, current, available) {
  const indices = []
  for (let i = current + 1; i < items.length && indices.length < 3; i++) {
    if (available(items[i])) indices.push(i)
  }
  return indices
}
