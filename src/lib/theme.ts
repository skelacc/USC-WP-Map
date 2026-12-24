import { loadSetting, saveSetting } from './storage'

/** Darstellung (#18): wie das Gerät oder fest hell bzw. dunkel. */
export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEMES: { id: ThemeChoice; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Hell' },
  { id: 'dark', label: 'Dunkel' },
]

/** Leiste des Browsers in der Farbe der Kopfzeile (`--background`). Dieselben Werte stehen im Skript in `index.html`. */
export const THEME_COLOR = { light: '#ffffff', dark: '#0a0a0a' }

const KEY = 'theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'

export function parseTheme(value: unknown): ThemeChoice {
  return THEMES.some((t) => t.id === value) ? (value as ThemeChoice) : 'system'
}

export function isDark(choice: ThemeChoice, systemDark: boolean): boolean {
  return choice === 'system' ? systemDark : choice === 'dark'
}

let current: ThemeChoice = 'system'

export function currentTheme(): ThemeChoice {
  return current
}

function apply() {
  const dark = isDark(current, window.matchMedia(DARK_QUERY).matches)
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? THEME_COLOR.dark : THEME_COLOR.light)
}

/** Vom Nutzer gewählt: sofort anwenden und merken. */
export function chooseTheme(choice: ThemeChoice) {
  current = choice
  apply()
  saveSetting(KEY, choice)
}

/** Einmal beim Start. Die erste Farbe setzt schon das Skript in `index.html`; hier kommt das Umschalten des Geräts dazu. */
export function initTheme() {
  current = parseTheme(loadSetting<unknown>(KEY, 'system'))
  apply()
  window.matchMedia(DARK_QUERY).addEventListener('change', apply)
}
