import { translateDays } from '@/lib/studioText'
import type { StudioTexts } from '@/lib/texts'

/** Lange Texte eines Eintrags zum Aufklappen; „Wichtige Infos“ stehen offen da */
export function LongTexts({ texts }: { texts?: StudioTexts[string] }) {
  const parts = [
    ['Wichtige Infos', texts?.importantInfo?.replace(/\n\n/g, '\n')],
    ['Öffnungszeiten', texts?.openingHours && translateDays(texts.openingHours)],
    ['Beschreibung', texts?.description],
  ] as const
  return parts.map(
    ([title, text], i) =>
      text && (
        <details key={title} className="rounded-md bg-muted/60 p-2 text-xs" open={i === 0}>
          <summary className="-m-2 cursor-pointer p-3 font-semibold">{title}</summary>
          <p className="mt-1 whitespace-pre-line text-muted-foreground">{text}</p>
        </details>
      ),
  )
}
