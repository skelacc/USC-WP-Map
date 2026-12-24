import { describe, expect, it } from 'vitest'
import { needsToggle, rowWidth } from './filterBar'

describe('Filterzeile (#17)', () => {
  it('rechnet die Abstände zwischen den Filtern mit', () => {
    expect(rowWidth([])).toBe(0)
    expect(rowWidth([80])).toBe(80)
    expect(rowWidth([80, 90, 89], 6)).toBe(271)
  })

  it('zeigt den Pfeil nur, wenn nicht alles in eine Zeile passt', () => {
    expect(needsToggle(774, 344)).toBe(true)
    expect(needsToggle(907, 594)).toBe(true)
    expect(needsToggle(907, 1100)).toBe(false)
  })

  it('flackert nicht bei halben Pixeln', () => {
    expect(needsToggle(344.6, 344)).toBe(false)
    expect(needsToggle(346, 344)).toBe(true)
  })
})
