import { describe, expect, it } from 'vitest'
import { feedbackBottom } from './feedback'

describe('feedbackBottom', () => {
  it('sits above the bottom bar', () => {
    expect(feedbackBottom({ sheetOpen: false, barHeight: 68 })).toBe('76px')
    expect(feedbackBottom({ sheetOpen: false, barHeight: 180.4 })).toBe('188px')
  })
  it('clears buttons that overhang the preview cards', () => {
    expect(feedbackBottom({ sheetOpen: false, barHeight: 150, overhang: 48 })).toBe('206px')
  })
  it('sits above an open bottom sheet', () => {
    expect(feedbackBottom({ sheetOpen: true, barHeight: 0 })).toBe('calc(80dvh + 8px)')
  })
  it('never goes below the gap', () => {
    expect(feedbackBottom({ sheetOpen: false, barHeight: -5 })).toBe('8px')
  })
})
