// Install-Knopf (PWA): Chrome/Edge melden mit `beforeinstallprompt`, dass die Seite installierbar ist.
// Das Ereignis kann vor dem ersten Rendern kommen, deshalb lauscht `initInstallPrompt` schon in main.tsx
// und merkt es sich hier. Der Eintrag „App installieren“ erscheint nur, solange ein gemerktes Ereignis da ist
// und die Seite nicht als installierte App läuft (`display-mode: standalone`).

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallWindow {
  addEventListener: (type: string, fn: (e: Event) => void) => void
  matchMedia?: (q: string) => { matches: boolean }
  navigator?: object
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((fn) => fn())

export function isStandalone(win: InstallWindow): boolean {
  return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || (win.navigator as { standalone?: boolean } | undefined)?.standalone)
}

/** Einmal beim Start aufrufen; merkt sich das Installieren-Angebot des Browsers. */
export function initInstallPrompt(win: InstallWindow) {
  win.addEventListener('beforeinstallprompt', (e) => {
    // Browser-eigene Mini-Leiste unterdrücken; wir zeigen den Eintrag in den Einstellungen
    e.preventDefault()
    deferred = isStandalone(win) ? null : (e as BeforeInstallPromptEvent)
    notify()
  })
  win.addEventListener('appinstalled', () => {
    deferred = null
    notify()
  })
}

export function canInstall(): boolean {
  return deferred !== null
}

export function subscribeInstall(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Öffnet den Installieren-Dialog des Browsers. Ein Angebot lässt sich nur einmal nutzen. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const e = deferred
  if (!e) return 'unavailable'
  deferred = null
  notify()
  await e.prompt()
  const { outcome } = await e.userChoice
  return outcome
}

/** Nur für Tests: Zustand zurücksetzen. */
export function resetInstallPrompt() {
  deferred = null
  listeners.clear()
}

// hub-925: Hinweis „Zum Startbildschirm hinzufügen“ auch ohne `beforeinstallprompt` (iPhone/iPad, Firefox) und
// einmal als Fenster nach echter Nutzung. Regeln wie im Hub (`src/shared/install-prompt.ts`, hub-221).

/** Wo der Browser keinen eigenen Dialog anbietet, zeigt die App eine kurze Anleitung */
export type InstallGuide = 'ios' | 'android'

export function installGuide(ua: string): InstallGuide | null {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return null
}

export const INSTALL_MIN_DAYS = 3
export const INSTALL_MIN_SESSION_MS = 60_000
export const INSTALL_PAUSE_DAYS = 30
const MAX_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/** Datum als `JJJJ-MM-TT` in der Ortszeit (nur das Datum) */
export function usageDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Nutzungstage ohne Doppelte und fremde Werte, höchstens die neuesten 30 */
export function addUsageDay(days: readonly string[], day: string): string[] {
  const all = [...new Set([...days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)), day])].sort()
  return all.slice(-MAX_DAYS)
}

/** Fenster nach Nutzung: an mindestens 3 Tagen genutzt, gerade 60 s da, nach „Später“ 30 Tage Ruhe */
export function shouldAskInstall(o: { days: readonly string[]; sessionMs: number; laterAt: Date | null; now: Date }): boolean {
  if (o.days.length < INSTALL_MIN_DAYS || o.sessionMs < INSTALL_MIN_SESSION_MS) return false
  if (o.laterAt && o.now.getTime() - o.laterAt.getTime() < INSTALL_PAUSE_DAYS * DAY_MS) return false
  return true
}
