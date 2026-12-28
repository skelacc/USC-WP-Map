import { describe, expect, it } from 'vitest'
import type { MatchCandidate, ProviderDetail, ProviderKey } from '@/types/studio'
import { candidateSummary, compareActivities, comparePhone, compareWebsite, distanceText, sideOf } from './compare'
import { buildStudio } from './merges'

const det = (p: ProviderKey, id: string, extra: Partial<ProviderDetail> = {}): ProviderDetail => ({
  sourceId: id, source: 'official', key: `${p}:official:${id}`, name: `Studio ${id}`, url: null, plans: null, categories: null, fetchedAt: null, ...extra,
})
const usc = (extra?: Partial<ProviderDetail>) => det('urbanSportsClub', '1', extra)
const wp = (extra?: Partial<ProviderDetail>) => det('wellpass', 'a', extra)

describe('Vergleich doppelter Studios (#25)', () => {
  it('Website: nur der Rechnername zählt', () => {
    expect(compareWebsite(usc({ website: 'https://www.yoga.de/berlin/' }), wp({ website: 'http://yoga.de' }))).toBe('same')
    expect(compareWebsite(usc({ website: 'yoga.de' }), wp({ website: 'https://pilates.de' }))).toBe('different')
    expect(compareWebsite(usc({ website: 'https://yoga.de' }), wp())).toBe('unknown')
    expect(compareWebsite(usc({ website: 'http://' }), wp({ website: 'http://' }))).toBe('unknown')
  })
  it('Telefon: Schreibweise und Landesvorwahl sind egal', () => {
    for (const n of ['030 814-0030', '0049 30 8140030', '+49 (0)30 8140030']) expect(comparePhone(usc({ phone: '+49 30 8140030' }), wp({ phone: n }))).toBe('same')
    expect(comparePhone(usc({ phone: '030 1' }), wp({ phone: '030 2' }))).toBe('different')
    expect(comparePhone(usc({ phone: '–' }), wp({ phone: '030 2' }))).toBe('unknown')
  })
  it('Aktivitäten: gemeinsame und einzelne, ohne Aktivitäten zählen die Kategorien', () => {
    const a = usc({ activities: ['Yoga', 'Sauna', 'Fitness'].map((name) => ({ name, limits: null })) })
    expect(compareActivities(a, wp({ categories: ['Yoga', 'Boxen'] }))).toEqual({ both: ['Yoga'], onlyA: ['Fitness', 'Sauna'], onlyB: ['Boxen'] })
  })
  it('zeigt, womit ein Eintrag schon zusammengehört', () => {
    const studio = buildStudio([{ provider: 'urbanSportsClub', detail: usc() }, { provider: 'wellpass', detail: wp() }], 'usc-1')
    const side = sideOf({ key: 'wellpass:official:a', studioId: 'usc-1' }, new Map([['usc-1', studio]]))
    expect(side?.member.detail.name).toBe('Studio a')
    expect(side?.others.map((m) => m.detail.name)).toEqual(['Studio 1'])
  })
  it('noch nicht geladenes Studio ergibt null', () => {
    expect(sideOf({ key: 'x', studioId: 'wp-9' }, new Map())).toBeNull()
    expect(sideOf({ key: 'x', studioId: null }, new Map())).toBeNull()
  })
  it('fasst einen Vorschlag in einer Zeile zusammen', () => {
    const c = { addressMatch: 'exact', nameSimilarity: 0.89, distanceM: 1 } as MatchCandidate
    expect(candidateSummary(c)).toBe('Gleiche Adresse, ähnlicher Name, weniger als 10 m entfernt')
    expect(candidateSummary({ ...c, addressMatch: 'unknown', nameSimilarity: 0.4, distanceM: null })).toBe('Adresse nicht vergleichbar, anderer Name')
    expect(distanceText(151.6)).toBe('152 m')
  })
})
