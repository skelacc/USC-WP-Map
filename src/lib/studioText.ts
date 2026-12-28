import type { Address } from '@/types/studio'

/** Adresse in zwei Zeilen: Straße (bzw. Ort) und Rest */
export function addressLines(a?: Address | null): [string, string] {
  if (!a) return ['Adresse unbekannt', '']
  const place = [[a.postalCode, a.city].filter(Boolean).join(' '), a.district, a.region].filter(Boolean).join(' · ')
  // Der Wellpass-Gym-Finder liefert keine Straße – dann den Ort als Hauptzeile
  if (!a.street) return place ? [place, 'Straße unbekannt (siehe Gym-Finder bzw. Route)'] : ['Adresse unbekannt', '']
  return [a.approximate ? `ca. ${a.street}` : a.street, a.approximate ? [place, 'Adresse aus der Kartenposition ermittelt'].filter(Boolean).join(' · ') : place]
}

export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')

const DAYS: Record<string, string> = { Monday: 'Mo', Tuesday: 'Di', Wednesday: 'Mi', Thursday: 'Do', Friday: 'Fr', Saturday: 'Sa', Sunday: 'So' }
export function translateDays(t: string) {
  return t.replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/g, (d) => DAYS[d])
}
