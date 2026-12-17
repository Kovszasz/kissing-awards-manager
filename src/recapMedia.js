import { ref as storageRef, uploadBytesResumable } from 'firebase/storage'
import { call, storage } from './firebase'
import { isRecapPhoto } from './recapTags'

// Use the same lease and revision protocol in both the gallery and the recap.
export async function savePhotoTags(year, item, labels) {
  const target = { year, id: item.id, lease: crypto.randomUUID() }
  const revision = item.annotationRevision || 0
  const lock = await call('reserve_image', target)
  if (!lock.reserved) throw new Error('Another reviewer is editing this photo.')
  try {
    if (lock.revision !== revision)
      throw new Error('Tags changed. Check the latest tags and try again.')
    const changes = { labels }
    if (labels.some((tag) => isRecapPhoto(tag) && !item.labels?.includes(tag)))
      changes.wrapUp = true
    await call('update_image', { ...target, revision, changes })
  } finally {
    await call('reserve_image', { ...target, release: true })
  }
}

export const accepted = 'image/jpeg,image/png,image/webp,video/mp4,video/webm'

export async function checkFile(file) {
  const video = file.type.startsWith('video/')
  if (!accepted.split(',').includes(file.type) || !file.size)
    throw new Error('Choose a JPEG, PNG, WebP, MP4 or WebM file.')
  if (file.size > (video ? 100 : 20) * 1024 ** 2)
    throw new Error('Choose an image up to 20 MB or a video up to 100 MB.')
  const url = URL.createObjectURL(file)
  try {
    if (!video) {
      const img = new Image()
      img.src = url
      await img.decode().catch(() => {
        throw new Error('Cannot open this image. Try another file.')
      })
      return null
    }
    const clip = document.createElement('video')
    await new Promise((resolve, reject) => {
      clip.onloadedmetadata = resolve
      clip.onerror = () => reject(new Error('Cannot open this video. Try another MP4 or WebM.'))
      clip.preload = 'metadata'
      clip.src = url
    })
    if (!Number.isFinite(clip.duration) || clip.duration < 1 / 30 || clip.duration > 600)
      throw new Error('Choose a video up to 10 minutes long.')
    return clip.duration
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function uploadMedia(year, file, labels, onProgress) {
  const duration = await checkFile(file)
  const id = crypto.randomUUID()
  const path = 'awards/' + year + '/recap/' + id
  const task = uploadBytesResumable(storageRef(storage, path), file, { contentType: file.type })
  task.on('state_changed', (snap) =>
    onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100))
  )
  await task
  await call('manage_recap_media', {
    year,
    id,
    action: 'register',
    filename: file.name,
    duration,
    labels,
    revision: 0,
  })
}
