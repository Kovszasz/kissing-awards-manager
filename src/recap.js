import { defaults } from '../recap/src/model.ts'
import { places } from './recapTags.js'
import { reactionCount } from './review.js'

const colors = [
  '#713ec5',
  '#f54975',
  '#12836f',
  '#3c60de',
  '#f38a31',
  '#d2bc23',
  '#235344',
  '#cc619f',
]
const number = (value, digits = 0) =>
  value.toLocaleString('hu-HU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
const rate = (value) => number(value * 100, 1) + '%'
const pictures = (value) => number(value) + ' kép'
const byScore = (a, b) => b.score - a.score || a.id.localeCompare(b.id, 'hu')
const sum = (values) => values.reduce((total, x) => total + x, 0)
const dateLabel = (iso, options) =>
  new Date(iso + 'T12:00:00Z').toLocaleDateString('hu-HU', { ...options, timeZone: 'UTC' })
const totalImages = (results) => sum(Object.values(results.personal).map((row) => row.images || 0))
const entry = (place, members, value) => ({ place, members, value })

// Dense ranks match the tied podiums in the reference (especially BigStreaker).
export function podium(personal, score, format = number) {
  const ranks = new Map()
  for (const row of personal
    .map(([id, stats]) => ({ id, score: score(stats) }))
    .filter((row) => row.score > 0)
    .sort(byScore)) {
    if (!ranks.has(row.score)) {
      if (ranks.size === 3) break
      ranks.set(row.score, entry(ranks.size + 1, [], format(row.score)))
    }
    ranks.get(row.score).members.push(row.id)
  }
  return [...ranks.values()]
}

function activity(stories, results, total, prior) {
  const months = Object.entries(results.months || {}).sort((a, b) => b[1] - a[1])
  const days = Object.entries(results.days || {}).sort((a, b) => b[1] - a[1])
  const monthFact = (label, [key, count]) => ({
    label: label + ' · ' + dateLabel(key + '-01', { month: 'long' }),
    value: number(count) + ' poszt',
  })
  if (months.length)
    stories.push({
      id: 'months',
      kind: 'stats',
      seconds: 6,
      title: 'Összesítő',
      facts: [
        monthFact('Legaktívabb hónap', months[0]),
        monthFact('Legkevésbé aktív hónap', months.at(-1)),
      ],
    })
  // Evaluation counts a post once per active day/month, even in a multi-photo post.
  if (days.length) {
    const count = sum(days.map((row) => row[1]))
    stories.push({
      id: 'activity',
      kind: 'stats',
      seconds: 9,
      title: 'Képes posztok',
      facts: [
        ...(months.length
          ? [{ label: 'Havi átlag', value: number(count / months.length, 2) }]
          : []),
        {
          label: 'Legaktívabb nap',
          value: dateLabel(days[0][0], { month: 'short', day: 'numeric' }),
        },
        { label: 'Ezen a napon összesen', value: number(days[0][1]) },
        { label: 'Átlag aktív napokon', value: number(count / days.length, 2) },
      ],
    })
  }
  const facts = [{ label: 'Összes beküldött kép', value: number(total) }]
  if (prior > 0)
    facts.push({
      label: 'Az előző évhez képest',
      value: (total > prior ? '+' : '') + number((total / prior - 1) * 100, 1) + '%',
    })
  stories.push({ id: 'total', kind: 'stats', title: 'Az év képekben', seconds: 6, facts })
}

export function buildRecap({
  year,
  bucket,
  images,
  messages,
  profiles,
  results,
  previous,
  slots,
  settings = defaults,
  newcomers,
  previousTotal,
}) {
  const uri = (path) => 'gs://' + bucket + '/' + path
  const personal = Object.entries(results.personal)
  const people = new Set(personal.map(([name]) => name))
  for (const pair of results.pairs || []) for (const id of pair.members) people.add(id)
  const members = [...people]
    .sort((a, b) => a.localeCompare(b, 'hu'))
    .map((id, i) => {
      const profile = profiles.get(id)
      const avatar = profile?.avatarPath
      const metrics = results.personal[id]
      return {
        id,
        name: profile?.displayName || profile?.name || id,
        color: profile?.color || colors[i % colors.length],
        avatar: avatar ? uri(avatar) : null,
        images: metrics?.images || 0,
        rate: metrics?.memberKissingSuccess || 0,
      }
    })
  const title = settings.title.trim() || defaults.title
  const stories = [
    { id: 'cover', kind: 'cover', title: year + ' ' + title + ' Awards', seconds: 5 },
  ]
  const newIds = (
    newcomers ??
    (previous?.personal
      ? members.filter((m) => !Object.hasOwn(previous.personal, m.id)).map((m) => m.id)
      : [])
  ).filter((id) => people.has(id))
  if (members.length) {
    stories.push({
      id: 'welcome',
      kind: 'welcome',
      seconds: 6,
      title: 'Ebben az évben sem tétlenkedett a csoport',
      entries: [
        entry(
          0,
          newIds,
          newIds.length
            ? 'Idén ' + newIds.length + ' új taggal bővültünk'
            : members.length + ' tag · egy csapat'
        ),
      ],
    })
    for (let i = 0; i < members.length; i += 15) {
      stories.push({
        id: 'roster-' + i,
        kind: 'roster',
        seconds: 6,
        title: 'A csapat',
        entries: [
          entry(
            0,
            members.slice(i, i + 15).map((m) => m.id),
            ''
          ),
        ],
      })
    }
  }
  const prior = previousTotal ?? (previous?.personal ? totalImages(previous) : 0)
  activity(stories, results, totalImages(results), prior)

  function mediaFor(tag, seconds) {
    return (slots[tag] || []).map((item) => ({
      src: uri(item.path),
      seconds: item.duration || seconds,
    }))
  }
  function board(id, title, entries, seconds = 11) {
    if (entries.length) stories.push({ id, title, kind: 'podium', seconds, entries })
  }
  function award(tag, title, rank, length) {
    const media = mediaFor(tag, length)
    if (!rank && !media.length) return
    stories.push({
      id: tag,
      kind: 'award',
      title,
      entries: rank ? [rank] : [],
      media,
      seconds: (rank ? 5 : 0) + media.length * length,
    })
  }

  const pairs = (results.pairs || [])
    .slice(0, 3)
    .map((pair, i) => entry(i + 1, pair.members, number(pair.count)))
  const pairTitle = 'Közös megjelenések'
  for (const place of places) award('kozos-' + place, pairTitle, pairs[place - 1], 2.7)
  board('pairs', pairTitle, pairs, 7)
  board(
    'guest',
    'Vendégpuszilóként legtöbbször megjelenik más képein',
    podium(personal, (row) => row.asGuest)
  )
  board(
    'spammer',
    'Legnagyobb spammer',
    podium(personal, (row) => row.bigSpammer)
  )

  const groups = personal
    .map(([id, row]) => ({ id, score: row.maxGroupSize }))
    .filter((row) => row.score > 0)
    .sort(byScore)
  for (const place of places) {
    const tag = 'group-' + place
    const selected = slots[tag]?.find((item) => item.messageId)
    const fallback = groups[place - 1]
    const id = selected?.sender || fallback?.id
    const count = selected?.guests?.length || (fallback ? fallback.score + 1 : 0)
    award(tag, 'Legnagyobb csoportkép', id && entry(place, [id], count ? count + ' fő' : ''), 6)
  }

  board(
    'given',
    'Legtöbb adott reakció',
    podium(personal, (row) => row.reactionGive)
  )
  board(
    'received',
    'Legtöbb kapott reakció',
    podium(personal, (row) => row.reactionGet)
  )
  board(
    'streak',
    'BigStreaker',
    podium(personal, (row) => row.streak)
  )
  board(
    'success',
    'Legnagyobb puszilós sikerráta',
    podium(personal, (row) => row.memberKissingSuccess, rate)
  )
  board(
    'khh',
    'Legkevesebb helyre hívták · KHH',
    podium(personal, (row) => row.labels?.khh)
  )
  const cutaway = mediaFor('khh-3', 5)
  if (cutaway.length)
    stories.push({
      id: 'khh-3',
      kind: 'feature',
      title: 'GG! Lúzer',
      seconds: 5 * cutaway.length,
      media: cutaway,
    })

  // Reactions attach to a Messenger post, not to an individual file in an album.
  const posts = new Map()
  for (const image of images) {
    const count = reactionCount(image, messages)
    if (count > 0 && !posts.has(image.messageId))
      posts.set(image.messageId, { id: image.sender, score: count })
  }
  const reacted = [...posts.values()].sort(byScore)
  for (const place of places) {
    const tag = 'reaction-' + place
    const selected = slots[tag]?.find((item) => item.messageId)
    const fallback = reacted[place - 1]
    const id = selected?.sender || fallback?.id
    const count = selected ? reactionCount(selected, messages) : fallback?.score
    award(
      tag,
      'Legtöbb reakciót kapott képek',
      id && entry(place, [id], count == null ? '' : number(count)),
      5.5
    )
  }

  const senders = members.filter((m) => m.images > 0).sort((a, b) => b.images - a.images)
  if (senders.length || places.some((place) => slots['main-' + place]?.length)) {
    stories.push({ id: 'main', title: 'Jöjjön a fő kategória', kind: 'main', seconds: 5 })
    for (const place of places) {
      const row = senders[place - 1]
      award(
        'main-' + place,
        'Legtöbb beküldött kép',
        row && entry(place, [row.id], pictures(row.images)),
        2.6
      )
    }
  }
  const cups = mediaFor('cup', 5)
  if (senders.length || cups.length)
    stories.push({
      id: 'cup',
      title: 'Gratulálunk!',
      kind: 'cup',
      seconds: 5 * Math.max(1, cups.length),
      entries: senders.length ? [entry(1, [senders[0].id], '')] : [],
      media: cups,
    })
  for (const [kind, label] of [
    ['totals', 'Összes beküldött kép'],
    ['rates', 'Puszilós sikerráta (%)'],
  ]) {
    const rows = kind === 'totals' ? senders : [...members].sort((a, b) => b.rate - a.rate)
    for (let i = 0; i < rows.length; i += 15)
      stories.push({
        id: kind + '-' + i,
        kind,
        title: label,
        seconds: 6,
        entries: rows
          .slice(i, i + 15)
          .map((row, j) =>
            entry(i + j + 1, [row.id], kind === 'totals' ? number(row.images) : rate(row.rate))
          ),
      })
  }
  const last = senders.at(-1)
  if (senders.length > 1)
    stories.push({
      id: 'last',
      title: 'Idén a legkevesebb képet küldte',
      kind: 'last',
      seconds: 6,
      entries: [entry(senders.length, [last.id], pictures(last.images))],
    })
  stories.push({
    id: 'wish',
    title: 'Puszikban gazdag ' + (Number(year) + 1) + '-es évet kívánunk!',
    kind: 'wish',
    seconds: 5,
  })
  const outro = mediaFor('outro', 4)
  if (outro.length)
    stories.push({
      id: 'outro',
      kind: 'outro',
      title: 'Ráadás',
      seconds: sum(outro.map((item) => item.seconds)),
      media: outro,
    })
  return { version: 1, year, settings: { ...settings, title }, members, stories }
}
