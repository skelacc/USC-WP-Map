import { beforeEach, describe, expect, it, vi } from 'vitest'
import { canInstall, initInstallPrompt, isStandalone, promptInstall, resetInstallPrompt, subscribeInstall } from './install'

function fakeWindow(standalone = false) {
  const target = new EventTarget()
  return {
    addEventListener: (t: string, fn: (e: Event) => void) => target.addEventListener(t, fn),
    dispatch: (e: Event) => target.dispatchEvent(e),
    matchMedia: () => ({ matches: standalone }),
  }
}

function installEvent(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
  e.prompt = vi.fn(async () => {})
  e.userChoice = Promise.resolve({ outcome })
  return e
}

describe('Install-Knopf', () => {
  beforeEach(() => resetInstallPrompt())

  it('erscheint erst nach beforeinstallprompt', () => {
    const win = fakeWindow()
    initInstallPrompt(win)
    expect(canInstall()).toBe(false)
    const changed = vi.fn()
    subscribeInstall(changed)
    const e = installEvent()
    win.dispatch(e)
    expect(canInstall()).toBe(true)
    expect(e.defaultPrevented).toBe(true)
    expect(changed).toHaveBeenCalled()
  })

  it('Tipp öffnet den Browser-Dialog, danach ist der Eintrag weg', async () => {
    const win = fakeWindow()
    initInstallPrompt(win)
    const e = installEvent('dismissed')
    win.dispatch(e)
    await expect(promptInstall()).resolves.toBe('dismissed')
    expect(e.prompt).toHaveBeenCalledOnce()
    expect(canInstall()).toBe(false)
    await expect(promptInstall()).resolves.toBe('unavailable')
  })

  it('verschwindet nach appinstalled', () => {
    const win = fakeWindow()
    initInstallPrompt(win)
    win.dispatch(installEvent())
    win.dispatch(new Event('appinstalled'))
    expect(canInstall()).toBe(false)
  })

  it('erscheint nicht, wenn die Seite als App läuft', () => {
    const win = fakeWindow(true)
    expect(isStandalone(win)).toBe(true)
    initInstallPrompt(win)
    win.dispatch(installEvent())
    expect(canInstall()).toBe(false)
  })
})

describe('Hinweis „Zum Startbildschirm“ (hub-925)', () => {
  it('Anleitung nur auf iPhone/iPad und Android, nicht am PC', async () => {
    const { installGuide } = await import('./install')
    expect(installGuide('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')).toBe('ios')
    expect(installGuide('Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0')).toBe('android')
    expect(installGuide('Mozilla/5.0 (X11; Linux x86_64) Chrome/131')).toBeNull()
  })

  it('Fenster erst nach 3 Tagen und 60 s, nach „Später“ 30 Tage Ruhe', async () => {
    const { shouldAskInstall } = await import('./install')
    const now = new Date('2026-12-21T12:00:00')
    const days = ['2026-12-01', '2026-12-02', '2026-12-21']
    expect(shouldAskInstall({ days: days.slice(0, 2), sessionMs: 90_000, laterAt: null, now })).toBe(false)
    expect(shouldAskInstall({ days, sessionMs: 30_000, laterAt: null, now })).toBe(false)
    expect(shouldAskInstall({ days, sessionMs: 90_000, laterAt: null, now })).toBe(true)
    expect(shouldAskInstall({ days, sessionMs: 90_000, laterAt: new Date('2026-12-10T12:00:00'), now })).toBe(false)
    expect(shouldAskInstall({ days, sessionMs: 90_000, laterAt: new Date('2026-11-10T12:00:00'), now })).toBe(true)
  })

  it('Nutzungstage ohne Doppelte', async () => {
    const { addUsageDay } = await import('./install')
    expect(addUsageDay(['2026-12-01', 'kaputt', '2026-12-01'], '2026-12-02')).toEqual(['2026-12-01', '2026-12-02'])
  })
})
