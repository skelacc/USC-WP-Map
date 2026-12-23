import { describe, expect, it, vi } from 'vitest'
import { SHARE_TEXT, shareApp } from './share'

const origin = 'https://karte.example'
const failWith = (name: string) => vi.fn(async () => Promise.reject(Object.assign(new Error(name), { name })))

describe('Studio Map teilen (hub-530)', () => {
  it('öffnet das Teilen-Menü mit der Startadresse', async () => {
    const share = vi.fn(async () => {})
    const copy = vi.fn(async () => {})
    expect(await shareApp({ origin, share, copy })).toBe('shared')
    expect(share).toHaveBeenCalledWith({ title: 'Studio Map', text: SHARE_TEXT, url: 'https://karte.example/' })
    expect(copy).not.toHaveBeenCalled()
  })

  it('kopiert die Adresse, wenn der Browser kein Teilen kennt oder es scheitert', async () => {
    const copy = vi.fn(async () => {})
    expect(await shareApp({ origin, copy })).toBe('copied')
    expect(await shareApp({ origin, share: failWith('NotAllowedError'), copy })).toBe('copied')
    expect(copy.mock.calls).toEqual([['https://karte.example/'], ['https://karte.example/']])
  })

  it('macht beim Abbrechen nichts', async () => {
    const copy = vi.fn(async () => {})
    expect(await shareApp({ origin, share: failWith('AbortError'), copy })).toBe('cancelled')
    expect(copy).not.toHaveBeenCalled()
  })

  it('meldet, wenn auch das Kopieren nicht geht', async () => {
    expect(await shareApp({ origin })).toBe('failed')
    expect(await shareApp({ origin, copy: failWith('NotAllowedError') })).toBe('failed')
  })
})
