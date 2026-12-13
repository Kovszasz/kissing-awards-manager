export function boxBounds(box, width, height) {
  if (
    !width ||
    !height ||
    !Array.isArray(box) ||
    box.length !== 4 ||
    !box.every(Number.isFinite)
  )
    return null
  // Legacy Messenger annotations use source pixels. New drawings use fractions.
  const pixels = box.some((value) => Math.abs(value) > 1)
  const [x, y, u, v] = box.map(
    (value, i) =>
      Math.min(
        1,
        Math.max(0, value / (pixels ? (i % 2 ? height : width) : 1)),
      ),
  )
  if (x === u || y === v) return null
  return [Math.min(x,u), Math.min(y,v), Math.abs(u-x), Math.abs(v-y)]
}

export function boxStyle(box,width,height) {
  const bounds = boxBounds(box,width,height)
  if (!bounds) return {display:'none'}
  const [left,top,w,h] = bounds.map(value=>value*100+'%')
  return {left,top,width:w,height:h}
}

export function tagsFor(item, message) {
  const tags = new Set([...(item.labels || []), ...(message?.labels || [])])
  if (item.guests?.some((g) => g.is_kissing)) tags.add('Kissing')
  if (item.guests?.length) tags.add('People')
  if (item.suggestions && !item.curated) tags.add('Suggested')
  return [...tags].filter(Boolean)
}
