import { describe, expect, it } from 'vitest'
import { edgeScroll } from '../src/ui/panels/pointer-drag.ts'

describe('B1 pointer drag', () => {
  it('scrolls the page while the pointer is held near the top or bottom edge', () => {
    expect(edgeScroll(10, 600)).toBeLessThan(0)
    expect(edgeScroll(300, 600)).toBe(0)
    expect(edgeScroll(590, 600)).toBeGreaterThan(0)
  })
})
