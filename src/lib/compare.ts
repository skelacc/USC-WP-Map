/** Vergleich zweier Einträge, die dasselbe Studio sein könnten (#25): was gleich ist und was dagegen spricht. */
import type { MatchCandidate, Member, ProviderDetail, Studio } from '@/types/studio'
import { memberKey, membersOf } from './merges'

export type Verdict = 'same' | 'different' | 'unknown'

export interface CandidateSide {
  member: Member
  studio: Studio
  /** weitere Einträge, mit denen dieser schon ein gemeinsames Studio bildet */
  others: Member[]
}

/** Der Eintrag eines Vorschlags samt Studio; null, solange seine Kachel noch nicht geladen ist. */
export function sideOf(entry: { key: string; studioId: string | null }, byId: ReadonlyMap<string, Studio>): CandidateSide | null {
  const studio = entry.studioId ? byId.get(entry.studioId) : undefined
  if (!studio) return null
  const members = membersOf(studio)
  const member = members.find((m) => memberKey(m) === entry.key)
  return member ? { member, studio, others: members.filter((m) => m !== member) } : null
}

const verdict = <T,>(a: T | null, b: T | null): Verdict => (a === null || b === null ? 'unknown' : a === b ? 'same' : 'different')

/** Nur der Rechnername zählt: Unterseiten und www unterscheiden sich oft beim selben Studio. */
function host(url?: string | null): string | null {
  if (!url) return null
  try {
    return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return null
  }
}

/** Ziffern der Nummer ohne Landesvorwahl und führende Null */
function digits(phone?: string | null): string | null {
  const d = (phone ?? '').replace(/\(0\)/, '').replace(/^\s*(\+|00)49/, '').replace(/\D/g, '').replace(/^0+/, '')
  return d || null
}

export const compareWebsite = (a: ProviderDetail, b: ProviderDetail) => verdict(host(a.website), host(b.website))
export const comparePhone = (a: ProviderDetail, b: ProviderDetail) => verdict(digits(a.phone), digits(b.phone))

export const activityNames = (d: ProviderDetail): string[] => d.activities?.map((a) => a.name) ?? d.categories ?? []

export function compareActivities(a: ProviderDetail, b: ProviderDetail) {
  const [x, y] = [activityNames(a), activityNames(b)]
  const sort = (list: string[]) => [...new Set(list)].sort((p, q) => p.localeCompare(q, 'de'))
  return { both: sort(x.filter((n) => y.includes(n))), onlyA: sort(x.filter((n) => !y.includes(n))), onlyB: sort(y.filter((n) => !x.includes(n))) }
}

/** Kartenpositionen sind selten auf den Meter genau */
export function distanceText(m: number): string {
  return m < 10 ? 'weniger als 10 m' : `${Math.round(m)} m`
}

/** Eine Zeile für die Liste, z. B. „Gleiche Adresse, ähnlicher Name, 20 m entfernt“ */
export function candidateSummary(c: MatchCandidate): string {
  const parts = [
    { exact: 'Gleiche Adresse', different: 'Andere Adresse', unknown: 'Adresse nicht vergleichbar' }[c.addressMatch],
    c.nameSimilarity >= 0.99 ? 'gleicher Name' : c.nameSimilarity >= 0.75 ? 'ähnlicher Name' : 'anderer Name',
  ]
  if (c.distanceM !== null) parts.push(`${distanceText(c.distanceM)} entfernt`)
  return parts.join(', ')
}
