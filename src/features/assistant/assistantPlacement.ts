export interface PlacementPoint {
  x: number
  y: number
}

export interface PlacementRect {
  left: number
  top: number
  right: number
  bottom: number
}

export type PlacementBounds = PlacementRect

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function overlapArea(point: PlacementPoint, size: number, rect: PlacementRect) {
  const width = Math.max(0, Math.min(point.x + size, rect.right) - Math.max(point.x, rect.left))
  const height = Math.max(0, Math.min(point.y + size, rect.bottom) - Math.max(point.y, rect.top))
  return width * height
}

export function hasPlacementOverlap(
  point: PlacementPoint,
  size: number,
  obstacles: PlacementRect[],
) {
  return obstacles.some((rect) => overlapArea(point, size, rect) > 0)
}

/** 找离用户当前位置最近、且不压住交互控件的悬浮球位置。 */
export function findSafePosition(
  preferred: PlacementPoint,
  size: number,
  bounds: PlacementBounds,
  obstacles: PlacementRect[],
  step = 24,
): PlacementPoint {
  const minX = bounds.left
  const minY = bounds.top
  const maxX = Math.max(minX, bounds.right - size)
  const maxY = Math.max(minY, bounds.bottom - size)
  const start = {
    x: clamp(preferred.x, minX, maxX),
    y: clamp(preferred.y, minY, maxY),
  }
  const candidates = new Map<string, PlacementPoint>()
  const add = (x: number, y: number) => {
    const point = { x: clamp(x, minX, maxX), y: clamp(y, minY, maxY) }
    candidates.set(`${point.x}:${point.y}`, point)
  }

  add(start.x, start.y)
  for (let x = minX; x <= maxX; x += step) {
    for (let y = minY; y <= maxY; y += step) add(x, y)
  }
  add(maxX, maxY)

  let best = start
  let bestOverlap = Number.POSITIVE_INFINITY
  let bestDistance = Number.POSITIVE_INFINITY
  for (const point of candidates.values()) {
    const overlap = obstacles.reduce((sum, rect) => sum + overlapArea(point, size, rect), 0)
    const dx = point.x - preferred.x
    const dy = point.y - preferred.y
    const distance = dx * dx + dy * dy
    if (overlap < bestOverlap || (overlap === bestOverlap && distance < bestDistance)) {
      best = point
      bestOverlap = overlap
      bestDistance = distance
      if (bestOverlap === 0 && bestDistance === 0) break
    }
  }
  return best
}
