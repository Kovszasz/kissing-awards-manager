import test from 'node:test'
import assert from 'node:assert/strict'
import { createSaveQueue, matchesPhoto, parseTags, reactionCount } from '../src/review.js'

test('queued reviews snapshot edits, retain locks and recover after errors', async () => {
  const events = []
  let resume
  const pause = new Promise(resolve => { resume = resolve })
  const queue = createSaveQueue(async ({lease, changes}) => {
    events.push([lease, ...changes.labels])
    if (lease === 'first') {
      await pause
      throw Error('failed')
    }
  }, e => events.push(e.message))
  const changes = { labels: ['dance'] }
  queue.enqueue({lease: 'first', changes})
  const released = queue.releaseAfterSave('first', () => events.push('released'))
  changes.labels.push('slow motion')
  queue.enqueue({lease: 'second', changes})
  await Promise.resolve()
  assert.deepEqual(events, [['first','dance']])
  resume()
  await Promise.all([released, queue.drain()])
  assert.deepEqual(events, [['first','dance'], 'failed', 'released', ['second','dance','slow motion']])
})

test('filters combine and distinguish missing message data from zero', () => {
  const item = { sender: 'A', guests: [{name:'B'}], messageId:'m' }
  const messages = { m: { reactions: [] } }
  const filters = { sender:'A', member:'B', people:1, reactions:0 }
  assert.ok(matchesPhoto(item, messages, filters))
  for (const mismatch of [{sender:'B'}, {member:'A'}, {people:0}, {reactions:1}])
    assert.equal(matchesPhoto(item, messages, {...filters, ...mismatch}), false)
  assert.equal(matchesPhoto(item, {}, filters), false)
  assert.equal(reactionCount(item, {m:{reactions:['A','B']}}), 2)
  assert.ok(matchesPhoto({}, {}, {people:0}))
})

test('custom tags keep phrases and skip duplicates and empty values', () => {
  assert.deepEqual(parseTags(' dance, slow motion , ,dance'), ['dance', 'slow motion'])
})

test('selected members must all appear in the photo', () => {
  const item = { guests: [{name:'A'}, {name:'B'}] }
  assert.ok(matchesPhoto(item, {}, {member:['A','B']}))
  assert.equal(matchesPhoto(item, {}, {member:['A','C']}), false)
  assert.ok(matchesPhoto(item, {}, {member:[]}))
})
