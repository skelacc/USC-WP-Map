/**
 * Lange Texte der Studios (Beschreibung, Wichtige Infos, Öffnungszeiten) liegen
 * auf 256 kleine Dateien verteilt. Beim Öffnen eines Studios werden nur die
 * Dateien seiner Einträge geladen. Format: scripts/studiomap/publish.py
 */
export type StudioTexts = Record<string, { description?: string; importantInfo?: string; openingHours?: string }>

const SHARDS = 256

/** Teildatei eines Eintragsschlüssels (FNV-1a über UTF-8), gleich wie `shard_of` in scripts/studiomap/io.py. */
export function textShard(key: string): string {
  let h = 0x811c9dc5
  for (const b of new TextEncoder().encode(key)) h = Math.imul(h ^ b, 0x01000193) >>> 0
  return (h % SHARDS).toString(16).padStart(2, '0')
}

const loaded = new Map<string, Promise<StudioTexts>>()

function loadShard(shard: string, version: string): Promise<StudioTexts> {
  const url = `${import.meta.env.BASE_URL}data/texts/${shard}.json?v=${encodeURIComponent(version)}`
  let p = loaded.get(url)
  if (!p) {
    p = fetch(url)
      // 404: Zu keinem Eintrag dieser Teildatei gibt es Texte
      .then((r) => (r.ok ? (r.json() as Promise<StudioTexts>) : {}))
      .catch(() => {
        loaded.delete(url) // z. B. kurz offline: beim nächsten Öffnen erneut versuchen
        return {}
      })
    loaded.set(url, p)
  }
  return p
}

/** Texte zu den Eintragsschlüsseln. version: Datenstand, damit neue Daten den Browser-Cache umgehen. */
export async function loadTexts(keys: string[], version: string): Promise<StudioTexts> {
  const parts = await Promise.all([...new Set(keys.map(textShard))].map((s) => loadShard(s, version)))
  return Object.assign({}, ...parts) as StudioTexts
}
