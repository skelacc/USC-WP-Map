import { describe, expect, it } from 'vitest'
import { settingsPage, whenText } from './settingsPages'

describe('Einstellungen (#25)', () => {
  it('kennt nur eigene Seiten, alles andere führt zur Übersicht', () => {
    expect(settingsPage('matches')).toBe('matches')
    for (const v of ['hints', 'toString', null, 3]) expect(settingsPage(v)).toBeNull()
  })
  it('nennt den Zeitpunkt kurz', () => {
    const now = new Date(2026, 11, 28, 20, 0)
    expect(whenText(new Date(2026, 11, 28, 16, 2).toISOString(), now)).toBe('heute, 16:02')
    expect(whenText(new Date(2026, 11, 27, 9, 5).toISOString(), now)).toBe('27.12., 09:05')
  })
})
