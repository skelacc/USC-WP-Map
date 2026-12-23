// hub-530: Studio Map weitergeben. In der installierten App fehlt die Adressleiste, deshalb gibt es einen eigenen Knopf.

export const SHARE_TITLE = 'Studio Map'
export const SHARE_TEXT = 'Sportstudios von Urban Sports Club und Wellpass auf einer Karte'

interface ShareEnv {
  origin: string
  share?: (data: ShareData) => Promise<void>
  copy?: (text: string) => Promise<void>
}

export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'failed'

function browserEnv(): ShareEnv {
  return {
    origin: location.origin,
    share: typeof navigator.share === 'function' ? (d) => navigator.share(d) : undefined,
    copy: navigator.clipboard ? (t) => navigator.clipboard.writeText(t) : undefined,
  }
}

/** Teilen-Menü mit der Startadresse (ohne Filter und Studio); ohne Menü oder bei einem Fehler wird die Adresse kopiert */
export async function shareApp(env: ShareEnv = browserEnv()): Promise<ShareResult> {
  const url = `${env.origin}/`
  if (env.share) {
    try {
      await env.share({ title: SHARE_TITLE, text: SHARE_TEXT, url })
      return 'shared'
    } catch (e) {
      // Menü geschlossen: nichts kopieren und nichts melden
      if (e instanceof Error && e.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    if (!env.copy) return 'failed'
    await env.copy(url)
    return 'copied'
  } catch {
    return 'failed'
  }
}
