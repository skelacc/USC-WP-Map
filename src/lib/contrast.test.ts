/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { THEME_COLOR } from './theme'
import { CHIP_OFF, CHIP_ON, HIGHLIGHT_ROW, NOTICE_TONE, TEXT_TONE, WARN_CARD } from './tones'

type Rgb = [number, number, number]
// mit readFileSync, weil Vitest CSS-Importe leert
const css = readFileSync('src/index.css', 'utf8')
const palette = readFileSync('node_modules/tailwindcss/theme.css', 'utf8')

function parse(value: string): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(value)
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255) as Rgb
  const [, l, pct, c, h] = /oklch\(([\d.]+)(%?) ([\d.]+) ([\d.]+)/.exec(value)!
  const L = pct ? +l / 100 : +l
  const a = +c * Math.cos((+h * Math.PI) / 180)
  const b = +c * Math.sin((+h * Math.PI) / 180)
  const [x, y, z] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3)
  const linear = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z]
  return linear.map((v) => Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))) as Rgb
}
const luminance = (c: Rgb) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const block = { light: /:root \{([\s\S]*?)\}/.exec(css)![1], dark: /\.dark \{([\s\S]*?)\}/.exec(css)![1] }
type Mode = keyof typeof block
const token = (name: string, mode: Mode) => new RegExp(`--${name}: ([^;]+);`).exec(block[mode])?.[1]

/** Farbe einer Klasse wie `bg-amber-50/60`, `text-foreground` oder `text-[#2563eb]` auf dem Untergrund */
function color(name: string, mode: Mode, under: Rgb): Rgb {
  const [base, alpha] = name.replace(/^\[(.*)\]$/, '$1').split('/')
  const value = base.startsWith('#') ? base : (token(base, mode) ?? new RegExp(`--color-${base}: ([^;]+);`).exec(palette)![1])
  const share = alpha ? +alpha / 100 : 1
  return parse(value).map((v, i) => v * share + under[i] * (1 - share)) as Rgb
}
/** Welche Farbe in diesem Modus gilt: `dark:` gewinnt im Dunkeln */
function pick(classes: string, prefix: 'bg' | 'text' | 'border', mode: Mode): string | undefined {
  const names = (variant: string) => classes.split(' ').flatMap((c) => new RegExp(`^${variant}${prefix}-((?:[a-z]+-\\d+|foreground|background|muted|muted-foreground|\\[#.*\\])(?:/\\d+)?)$`).exec(c)?.[1] ?? [])
  return (mode === 'dark' ? names('dark:')[0] : undefined) ?? names('')[0]
}

describe.each<Mode>(['light', 'dark'])('Kontrast %s (#18)', (mode) => {
  const page = parse(token('background', mode)!)
  const surfaceOf = (classes: string) => {
    const bg = pick(classes, 'bg', mode)
    return bg ? color(bg, mode, page) : page
  }

  it('Text und gedämpfter Text auf dem Hintergrund', () => {
    for (const name of ['foreground', 'muted-foreground']) expect(contrast(color(name, mode, page), page)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(Object.entries({ ...NOTICE_TONE, ...Object.fromEntries(Object.entries(TEXT_TONE).map(([k, v]) => [`Text ${k}`, v])), CHIP_ON, CHIP_OFF }))('%s: Text mindestens 4,5 : 1', (_, classes) => {
    const surface = surfaceOf(classes)
    expect(contrast(color(pick(classes, 'text', mode)!, mode, surface), surface)).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ['Warnfläche', WARN_CARD],
    ['Hervorgehoben', HIGHLIGHT_ROW],
  ])('%s: normaler und gedämpfter Text lesbar', (_, classes) => {
    const surface = surfaceOf(classes)
    for (const name of ['foreground', 'muted-foreground']) expect(contrast(color(name, mode, surface), surface)).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ['an', CHIP_ON],
    ['aus', CHIP_OFF],
  ])('Rand eines Filters (%s) mindestens 3 : 1', (_, classes) => {
    expect(contrast(color(pick(classes, 'border', mode)!, mode, page), page)).toBeGreaterThanOrEqual(3)
  })

  it('die Leiste des Browsers hat die Farbe der Kopfzeile', () => {
    parse(THEME_COLOR[mode]).forEach((v, i) => expect(v).toBeCloseTo(page[i], 2))
  })
})
