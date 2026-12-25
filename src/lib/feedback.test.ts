import { describe, expect, it } from 'vitest'
import { feedbackBottom, keepFeedbackUsable } from './feedback'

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

describe('Feedback bei offenem Dialog (#20)', () => {
  const el = (feedback: boolean) => ({ closest: () => (feedback ? {} : null) })
  /** löst am „body“ ein Ereignis mit gesetztem Ziel aus; `true` = es kommt bis zum `document` */
  const reaches = (type: string, props: Record<string, unknown>) => {
    const body = new EventTarget()
    keepFeedbackUsable(body)
    const e = new Event(type, { bubbles: true })
    let stopped = false
    Object.defineProperties(e, { ...Object.fromEntries(Object.entries(props).map(([k, value]) => [k, { value }])), stopPropagation: { value: () => (stopped = true) } })
    body.dispatchEvent(e)
    return !stopped
  }

  it('hält Ereignisse aus dem Feedback vom Dialog fern, alle anderen nicht', () => {
    for (const type of ['focusin', 'pointerdown', 'wheel', 'touchmove']) {
      expect(reaches(type, { target: el(true) }), type).toBe(false)
      expect(reaches(type, { target: el(false) }), type).toBe(true)
    }
  })

  it('lässt den Fokus vom Dialog ins Feedback wechseln', () => {
    expect(reaches('focusout', { target: el(false), relatedTarget: el(true) })).toBe(false)
    expect(reaches('focusout', { target: el(false), relatedTarget: el(false) })).toBe(true)
    expect(reaches('focusout', { target: el(false), relatedTarget: null })).toBe(true)
  })
})
