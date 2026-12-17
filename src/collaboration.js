import { computed, onScopeDispose, ref, watch } from 'vue'
import {
  onDisconnect,
  onValue,
  ref as databaseRef,
  remove,
  set,
} from 'firebase/database'
import { call, realtime } from './firebase'

export function useCollaboration({
  user,
  year,
  page,
  ready,
  imageId,
  onError,
  releaseAfterSave,
}) {
  const session = crypto.randomUUID()
  const presence = ref({})
  const connected = ref(false)
  const offset = ref(0)
  const clock = ref(Date.now())
  const reservation = ref(null)
  const requestedLease = ref(null)
  let activePresence = null
  const held = computed(() =>
    reservation.value?.expiresAt > clock.value + offset.value
      ? reservation.value
      : null,
  )
  const stopConnected = onValue(
    databaseRef(realtime, '.info/connected'),
    (snapshot) => {
      connected.value = snapshot.val() === true
    },
  )
  const stopOffset = onValue(
    databaseRef(realtime, '.info/serverTimeOffset'),
    (snapshot) => {
      offset.value = snapshot.val() || 0
    },
  )
  const ticker = setInterval(() => {
    clock.value = Date.now()
  }, 1000)
  onScopeDispose(() => {
    stopConnected()
    stopOffset()
    clearInterval(ticker)
  })

  watch([year, () => user.value?.uid], ([award, uid], _, onCleanup) => {
    presence.value = {}
    if (!award || !uid) return
    const reference = databaseRef(realtime, `presence/${award}`)
    onCleanup(
      onValue(
        reference,
        (snapshot) => {
          presence.value = snapshot.val() || {}
        },
        onError,
  releaseAfterSave,
      ),
    )
  })

  watch(
    [connected, ready, year, page, imageId, () => user.value?.uid],
    ([online, open, award, view, image, uid], _, onCleanup) => {
      if (!online || !open || !award || !image || !uid || view === 'rankings')
        return
      // Each activity has its own key so delayed disconnect cleanup cannot remove a new activity.
      const reference = databaseRef(
        realtime,
        `presence/${award}/${session}-${crypto.randomUUID()}`,
      )
      let active = true
      activePresence = reference
      onCleanup(() => {
        active = false
        if (activePresence === reference) activePresence = null
        if (connected.value) remove(reference).catch(() => {})
      })
      onDisconnect(reference)
        .remove()
        .then(() => {
          if (!active) return
          return set(reference, {
            uid,
            image,
            action: view === 'gallery' ? 'Selected' : 'Viewing',
            name: user.value.email || 'Reviewer',
          })
        })
        .catch((error) => {
          if (active) onError(error)
        })
    },
  )

  watch(
    [ready, year, page, imageId, () => user.value?.uid],
    ([open, award, view, image, uid], _, onCleanup) => {
      reservation.value = null
      requestedLease.value = null
      if (!open || !award || !image || !uid || view !== 'processor') return
      const target = { year: award, id: image, lease: crypto.randomUUID() }
      requestedLease.value = target.lease
      let active = true
      let pending = false
      const release = () =>
        releaseAfterSave(target.lease, () =>
          call('reserve_image', { ...target, release: true }).catch(() => {}),
        )
      async function renew() {
        if (pending || document.hidden) return
        pending = true
        try {
          const response = await call('reserve_image', target)
          if (!active) {
            if (response.reserved) await release()
            return
          }
          reservation.value = response.reserved
            ? { ...target, ...response }
            : null
        } catch (error) {
          if (active) {
            reservation.value = null
            onError(error)
          }
        } finally {
          pending = false
        }
      }
      const initial = setTimeout(renew, 0)
      const timer = setInterval(renew, 45000)
      document.addEventListener('visibilitychange', renew)
      onCleanup(() => {
        active = false
        clearTimeout(initial)
        clearInterval(timer)
        document.removeEventListener('visibilitychange', renew)
        if (reservation.value?.lease === target.lease) release()
      })
    },
  )

  const byImage = computed(() => {
    const grouped = {}
    for (const [key, activity] of Object.entries(presence.value)) {
      if (!key.startsWith(session))
        (grouped[activity.image] ||= []).push(activity)
    }
    return grouped
  })
  const available = (image) =>
    !image?.reservation ||
    image.reservation.expiresAt.toMillis() <= clock.value + offset.value
  async function clearActivity() {
    if (connected.value && activePresence) await remove(activePresence)
  }
  return { held, byImage, available, requestedLease, clearActivity }
}
