import { describe, expect, it } from 'vitest'
import { findSafePosition, hasPlacementOverlap } from './assistantPlacement'

describe('findSafePosition', () => {
  it('moves the assistant away from a nearby interactive control', () => {
    const obstacles = [{ left: 180, top: 180, right: 240, bottom: 240 }]
    const preferred = { x: 190, y: 190 }
    const result = findSafePosition(preferred, 64, { left: 8, top: 8, right: 312, bottom: 680 }, obstacles)

    expect(hasPlacementOverlap(result, 64, obstacles)).toBe(false)
    expect(Math.abs(result.x - preferred.x) + Math.abs(result.y - preferred.y)).toBeLessThan(100)
  })

  it('keeps the assistant inside the available area', () => {
    const result = findSafePosition(
      { x: 400, y: 900 },
      64,
      { left: 8, top: 8, right: 312, bottom: 680 },
      [],
    )

    expect(result).toEqual({ x: 248, y: 616 })
  })
})
