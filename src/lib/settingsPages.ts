/** Unterseiten der Einstellungen (#25) */
export const SETTINGS_PAGES = {
  profile: 'Profil',
  sync: 'Geräte abgleichen',
  matches: 'Doppelte Studios',
  notes: 'Gut zu wissen',
  sources: 'Datenstand und Quellen',
  maintain: 'Daten pflegen',
} as const
export type SettingsPage = keyof typeof SETTINGS_PAGES

/** Gemerkte Stelle; Unbekanntes führt zur Übersicht */
export function settingsPage(saved: unknown): SettingsPage | null {
  return typeof saved === 'string' && Object.hasOwn(SETTINGS_PAGES, saved) ? (saved as SettingsPage) : null
}

/** „heute, 16:02“ bzw. „28.12., 16:02“ */
export function whenText(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
  return `${d.toDateString() === now.toDateString() ? 'heute' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}, ${time}`
}
