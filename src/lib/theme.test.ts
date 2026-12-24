import html from '../../index.html?raw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { THEME_COLOR, chooseTheme, currentTheme, initTheme, isDark, parseTheme } from './theme'

function fakeBrowser({ stored, systemDark = false }: { stored?: string; systemDark?: boolean } = {}) {
  const store = new Map(stored === undefined ? [] : [['studio-map:theme', stored]])
  const classes = new Set<string>()
  const meta = { content: '#ffffff', setAttribute: (_: string, v: string) => (meta.content = v) }
  const root = { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) }, style: { colorScheme: '' } }
  const query = { matches: systemDark, listeners: [] as (() => void)[], addEventListener: (_: string, fn: () => void) => query.listeners.push(fn) }
  const matchMedia = () => query
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  vi.stubGlobal('document', { documentElement: root, querySelector: () => meta })
  vi.stubGlobal('matchMedia', matchMedia)
  vi.stubGlobal('window', { matchMedia })
  return {
    store,
    state: () => ({ dark: classes.has('dark'), scheme: root.style.colorScheme, meta: meta.content }),
    switchSystem: (dark: boolean) => {
      query.matches = dark
      query.listeners.forEach((fn) => fn())
    },
  }
}
const DARK = { dark: true, scheme: 'dark', meta: THEME_COLOR.dark }
const LIGHT = { dark: false, scheme: 'light', meta: THEME_COLOR.light }

beforeEach(() => vi.unstubAllGlobals())
afterEach(() => vi.unstubAllGlobals())

describe('Darstellung (#18)', () => {
  it('löst System, Hell und Dunkel auf', () => {
    expect([isDark('system', true), isDark('system', false)]).toEqual([true, false])
    expect([isDark('light', true), isDark('dark', false)]).toEqual([false, true])
    expect(['dark', 'light', 'bunt', null].map(parseTheme)).toEqual(['dark', 'light', 'system', 'system'])
  })

  it('folgt ohne Wahl dem Gerät, auch wenn es umschaltet', () => {
    const b = fakeBrowser({ systemDark: true })
    initTheme()
    expect(b.state()).toEqual(DARK)
    b.switchSystem(false)
    expect(b.state()).toEqual(LIGHT)
  })

  it('merkt sich die Wahl und bleibt dann dabei', () => {
    const b = fakeBrowser({ systemDark: true })
    initTheme()
    chooseTheme('light')
    expect(b.state()).toEqual(LIGHT)
    b.switchSystem(true)
    expect(b.state()).toEqual(LIGHT)
    expect(b.store.get('studio-map:theme')).toBe('"light"')
    initTheme()
    expect(currentTheme()).toBe('light')
  })

  const script = /<script id="theme-init">([\s\S]*?)<\/script>/.exec(html)![1]
  it.each([
    [undefined, true],
    [undefined, false],
    ['"dark"', false],
    ['"light"', true],
    ['"system"', true],
    ['kaputt', true],
  ])('das Skript vor dem ersten Bild entscheidet wie die App (gespeichert: %s, Gerät dunkel: %s)', (stored, systemDark) => {
    const early = fakeBrowser({ stored, systemDark })
    new Function(script)()
    const before = early.state()
    const app = fakeBrowser({ stored, systemDark })
    initTheme()
    expect(before).toEqual(app.state())
  })
})
