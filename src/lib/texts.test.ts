import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadTexts, textShard } from './texts'

afterEach(() => vi.unstubAllGlobals())

describe('Texte der Studios', () => {
  it('findet dieselbe Teildatei wie der Import', () => {
    // dieselben Werte prüft scripts/tests/test_pipeline.py
    expect(['urbanSportsClub:official:30104', 'wellpass:official:2113', 'manual:wellpass:Müller'].map(textShard)).toEqual(['47', '6a', '73'])
  })
  it('lädt nur die nötigen Teildateien, jede einmal, und versucht es nach einem Fehler erneut', async () => {
    const [a, b] = ['urbanSportsClub:official:30104', 'wellpass:official:2113']
    const get = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValue({ ok: true, json: async () => ({ [a]: { description: 'Text' } }) })
    vi.stubGlobal('fetch', get)
    expect(await loadTexts([a, b], '1')).toEqual({})
    expect(await loadTexts([a, b], '1')).toEqual({ [a]: { description: 'Text' } })
    await loadTexts([a], '1')
    expect(get).toHaveBeenCalledTimes(3)
    expect(get.mock.calls[2][0]).toContain(`data/texts/${textShard(a)}.json?v=1`)
  })
})
