import test from 'node:test'
import assert from 'node:assert/strict'
import { createImageCache, upcomingIndices } from '../src/imageCache.js'

test('shares pending downloads and evicts least recently used blobs', async () => {
  const calls = []
  const cache = createImageCache(async path => {
    calls.push(path)
    return new Blob([path])
  }, 2)
  await Promise.all([cache.get('a'), cache.get('a')])
  for (const path of ['b','a','c','b']) await cache.get(path)
  assert.deepEqual(calls, ['a','b','c','b'])
})

test('old downloads cannot refill a cleared cache or replace new requests', async () => {
  const resolve = []
  const cache = createImageCache(() => new Promise(done => resolve.push(done)))
  const old = cache.get('photo')
  cache.clear()
  const fresh = cache.get('photo')
  resolve[0](new Blob(['old']))
  await old
  assert.equal(cache.get('photo'), fresh)
  resolve[1](new Blob(['new']))
  await fresh
  assert.equal(await (await cache.get('photo')).text(), 'new')
})

test('failed downloads retry and oversized files bypass the cache', async () => {
  let calls = 0
  const cache = createImageCache(async () => {
    if (++calls === 1) throw Error('offline')
    return new Blob(['large'])
  }, 2)
  await assert.rejects(cache.get('image'))
  await cache.get('image')
  await cache.get('image')
  assert.equal(calls, 3)
})

test('processor warms three available images and reuses them on advance', async () => {
  const items = ['current', 'reserved', 'a', 'b', 'c', 'd']
  const calls = []
  const cache = createImageCache(async path => {
    calls.push(path)
    return new Blob([path])
  })
  const warm = current => Promise.all(
    upcomingIndices(items, current, path => path !== 'reserved')
      .map(i => cache.get(items[i]))
  )
  await warm(0)
  assert.deepEqual(calls, ['a', 'b', 'c'])
  await cache.get('a')
  await warm(2)
  assert.deepEqual(calls, ['a', 'b', 'c', 'd'])
  assert.deepEqual(await warm(5), [])
})
