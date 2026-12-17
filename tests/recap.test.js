import test from 'node:test'
import assert from 'node:assert/strict'
import { arrangeMedia, photoTags, recapTags } from '../src/recapTags.js'
import { buildRecap, podium } from '../src/recap.js'
import { defaults, readConfig, storagePath, storyAt, timeline } from '../recap/src/model.ts'

const bucket = 'test-bucket'
function image(id, tags, timestamp = 0) {
  return {
    id,
    path: 'awards/2024/images/' + id + '/original',
    messageId: id,
    sender: 'A',
    labels: tags,
    wrapUp: true,
    timestamp,
    guests: [{}, {}],
  }
}
const results = {
  personal: {
    A: {
      images: 4,
      reactionGet: 3,
      asGuest: 2,
      memberKissingSuccess: 1,
      streak: 3,
      labels: { khh: 4 },
    },
    B: { images: 7, reactionGive: 3, memberKissingSuccess: 0.8, streak: 3 },
    C: { images: 1, memberKissingSuccess: 0.9, streak: 1 },
  },
  pairs: [{ members: ['A', 'B'], count: 4 }],
  days: { '2024-01-02': 3, '2024-02-05': 7 },
  months: { '2024-01': 3, '2024-02': 7 },
}
function fixture() {
  const images = [
    image('pair', ['kozos-1']),
    image('post', ['reaction-2', 'group-1']),
    { ...image('secret', ['main-1']), wrapUp: false },
  ]
  const uploads = [
    { id: 'cup', kind: 'image', labels: ['cup'], path: 'awards/2024/recap/cup' },
    { id: 'clip', kind: 'video', labels: ['outro'], duration: 3.5, path: 'awards/2024/recap/clip' },
  ]
  return {
    year: '2024',
    bucket,
    images,
    messages: { post: { message: 'private text', reactions: ['X', 'Y'] } },
    slots: arrangeMedia(images, uploads).slots,
    profiles: new Map([
      ['A', { displayName: 'Alex', avatarPath: 'members/A/avatars/avatar.jpg' }],
      ['B', { referenceImages: ['private references'] }],
    ]),
    results,
    previous: { personal: { A: { images: 10 } } },
  }
}

test('the 2024 shortlist places all 25 selections without changing existing tags', () => {
  const tags = photoTags.flatMap((tag) =>
    /^(kozos|main)-/.test(tag) ? [tag, tag, tag] : tag === 'cup' ? [] : [tag]
  )
  const images = tags.map((tag, i) => image(String(i), [tag, tag, 'personal'], i))
  const { slots, selected, unassigned } = arrangeMedia(images, [])
  assert.equal(selected.length, 25)
  assert.deepEqual(unassigned, [])
  assert.equal(Object.values(slots).flat().length, 25)
  assert.deepEqual(Object.keys(slots), recapTags)
  assert.equal(slots['khh-3'].length, 1)
  assert.deepEqual(images[0].labels, ['kozos-3', 'kozos-3', 'personal'])
})

test('only stars and uploads participate, manual order precedes new photos, incompatible media stays unassigned', () => {
  const images = [
    image('b', ['main-3'], 2),
    image('a', ['main-3'], 1),
    image('c', ['main-3'], 3),
    { ...image('hidden', ['main-3']), wrapUp: false },
  ]
  const media = arrangeMedia(images, [{ id: 'video', kind: 'video', labels: ['cup'] }], {
    'main-3': ['c', 'old'],
  })
  assert.deepEqual(
    media.slots['main-3'].map((m) => m.id),
    ['c', 'a', 'b']
  )
  assert.deepEqual(
    media.unassigned.map((m) => m.id),
    ['video']
  )
  assert.equal(media.slots.cup.length, 0)
})

test('stories use selected message counts, named profiles, dense ties and only private storage URIs', () => {
  const config = buildRecap(fixture())
  const story = (id) => config.stories.find((s) => s.id === id)
  assert.equal(config.members[0].name, 'Alex')
  assert.equal(config.members[0].avatar, 'gs://test-bucket/members/A/avatars/avatar.jpg')
  assert.equal(config.members[1].avatar, null)
  assert.equal(story('reaction-2').entries[0].value, '2')
  assert.equal(story('group-1').entries[0].value, '2 fő')
  assert.equal(story('main-1').entries[0].value, '7 kép')
  assert.deepEqual(story('kozos-1').entries[0].members, ['A', 'B'])
  assert.deepEqual(story('streak').entries[0].members, ['A', 'B'])
  assert.equal(story('success').entries[1].value, '90,0%')
  assert.deepEqual(story('welcome').entries[0].members, ['B', 'C'])
  assert.equal(story('total').facts[1].value, '+20,0%')
  assert.equal(story('cup').media[0].src, 'gs://test-bucket/awards/2024/recap/cup')
  assert.equal(config.stories.at(-1).id, 'outro')
  assert.doesNotMatch(
    JSON.stringify(config),
    /private text|secret|private references|https:|token=/
  )
  assert.deepEqual(readConfig(JSON.parse(JSON.stringify(config)), '2024', bucket), config)
})

test('ties take a single place and nonparticipants do not fill a podium', () => {
  assert.deepEqual(
    podium(
      [
        ['B', 5],
        ['A', 5],
        ['C', 0],
        ['D', 3],
      ],
      (score) => score
    ),
    [
      { place: 1, members: ['A', 'B'], value: '5' },
      { place: 2, members: ['D'], value: '3' },
    ]
  )
})

test('previews work with no rankings rows, no upload, no previous year and no inferred winner', () => {
  const config = buildRecap({
    ...fixture(),
    results: { personal: {} },
    previous: null,
    slots: {},
    images: [],
  })
  assert.deepEqual(
    config.stories.map((s) => s.kind),
    ['cover', 'stats', 'wish']
  )
  assert.equal(config.stories[1].facts.length, 1)
  assert.deepEqual(readConfig(config, '2024', bucket), config)
})

test('timing is contiguous, seeking is stable and the clip retains its measured length at all story speeds', () => {
  for (const pace of [0.8, 1, 1.25]) {
    const config = buildRecap({ ...fixture(), settings: { ...defaults, pace } })
    const { stories, duration } = timeline(config)
    assert.equal(stories.at(-1).frames, 105)
    assert.equal(stories[0].frames, Math.round(150 / pace))
    assert.equal(duration, stories.at(-1).from + 105)
    for (const [i, story] of stories.entries()) {
      assert.equal(storyAt(stories, story.from), i)
      assert.equal(storyAt(stories, story.from + story.frames - 1), i)
    }
  }
})

test('imports reject foreign media, traversal, mismatched years and invalid timing', () => {
  for (const uri of [
    'https://example.test/a',
    'gs://other/awards/2024/images/x',
    'gs://test-bucket/awards/2023/images/x',
    'gs://test-bucket/awards/2024/images/../imports/x',
    'gs://test-bucket/members/A/references/x',
  ]) {
    assert.throws(() => storagePath(uri, bucket, '2024'))
  }
  const config = buildRecap(fixture())
  assert.throws(() => readConfig(config, '2023', bucket))
  config.stories[0].seconds = 0
  assert.throws(() => readConfig(config, '2024', bucket))
})

test('invalid exports fail before the player loads a scene or downloads a file', () => {
  for (const mutate of [
    ({ stories }) => delete stories.find((s) => s.kind === 'stats').facts,
    ({ stories }) => {
      stories.find((s) => s.kind === 'roster').entries = []
    },
    ({ stories }) => {
      stories.find((s) => s.kind === 'outro').media = {}
    },
    ({ stories }) => {
      stories.find((s) => s.kind === 'rates').entries[0].members = ['missing']
    },
    ({ stories }) => {
      stories.find((s) => s.kind === 'award').seconds = 1
    },
    ({ stories }) => {
      stories.find((s) => s.kind === 'cup').media[0].src = 'gs://test-bucket/members/A/avatars/a'
    },
    ({ members }) => {
      members[0].avatar = 'gs://test-bucket/awards/2024/recap/clip'
    },
    ({ members }) => {
      members[0].id = members[1].id
    },
  ]) {
    const config = buildRecap(fixture())
    mutate(config)
    assert.throws(() => readConfig(config, '2024', bucket), /Invalid recap/)
  }
})

test('a saved order applies to every cup and clip, while only photos follow story pace', () => {
  const uploads = [
    { id: 'a', kind: 'image', labels: ['cup'] },
    { id: 'b', kind: 'image', labels: ['cup'] },
    { id: 'first', kind: 'video', labels: ['outro'], duration: 3.75 },
    { id: 'last', kind: 'video', labels: ['outro'], duration: 5.25 },
    { id: 'unused', kind: 'video', labels: ['extra'], duration: 11 },
  ].map((item) => ({ ...item, path: 'awards/2024/recap/' + item.id }))
  const order = { cup: ['b', 'a'], outro: ['last', 'first'] }
  const { slots } = arrangeMedia([], uploads, order)
  const config = buildRecap({ ...fixture(), slots, settings: { ...defaults, pace: 1.25 } })
  const { stories } = timeline(readConfig(config, '2024', bucket))
  const cup = stories.find((s) => s.id === 'cup')
  const clip = stories.at(-1)
  assert.deepEqual(
    cup.media.map((item) => item.src.split('/').at(-1)),
    order.cup
  )
  assert.deepEqual(
    clip.media.map((item) => item.src.split('/').at(-1)),
    order.outro
  )
  assert.equal(cup.frames, 240)
  assert.equal(clip.frames, 270)
  assert.doesNotMatch(JSON.stringify(config), /unused/)
})

test('project settings and manual comparisons override missing or outdated historical data', () => {
  const settings = { ...defaults, title: 'Az év', credits: '2024', palette: 'dusk', fit: 'cover' }
  const config = buildRecap({
    ...fixture(),
    newcomers: ['C', 'no longer here'],
    previousTotal: 16,
    settings,
  })
  const story = (id) => config.stories.find((s) => s.id === id)
  assert.deepEqual(config.settings, settings)
  assert.equal(story('cover').title, '2024 Az év Awards')
  assert.deepEqual(story('welcome').entries[0].members, ['C'])
  assert.equal(story('total').facts[1].value, '-25,0%')
  assert.equal(defaults.palette, 'classic')
})

test('rosters and charts split long rankings across stories and preserve absolute places', () => {
  const personal = Object.fromEntries(
    Array.from({ length: 31 }, (_, i) => [
      'member-' + i,
      { images: 31 - i, memberKissingSuccess: (31 - i) / 31 },
    ])
  )
  const config = buildRecap({
    ...fixture(),
    results: { personal },
    previous: null,
    slots: {},
    images: [],
  })
  const { stories } = readConfig(config, '2024', bucket)
  const rows = (kind) => stories.filter((s) => s.kind === kind).map((s) => s.entries)
  assert.deepEqual(
    rows('roster').map((page) => page[0].members.length),
    [15, 15, 1]
  )
  for (const kind of ['totals', 'rates']) {
    assert.deepEqual(
      rows(kind).map((page) => page.length),
      [15, 15, 1]
    )
    assert.equal(rows(kind).at(-1)[0].place, 31)
    assert.equal(
      new Set(
        rows(kind)
          .flat()
          .map((row) => row.members[0])
      ).size,
      31
    )
  }
})
