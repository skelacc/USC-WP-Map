/** Abstand des schwebenden Feedback-Knopfs des Hubs (#4) vom unteren Rand, damit er keine Bedienelemente verdeckt. */
export const FEEDBACK_GAP_PX = 8
/** Höhe der Knopfzeile über den Vorschaukarten (`-top-12` in PreviewCarousel). */
export const PREVIEW_OVERHANG_PX = 48

/**
 * Wert für `--hub-feedback-bottom`:
 * - Handy mit offener Detailansicht: über dem Bottom-Sheet (max. 80 dvh), im freien Kartenstreifen.
 * - sonst: über der unteren Leiste (Standort-Knopf bzw. Vorschaukarten), deren Höhe `barHeight` ist,
 *   plus `overhang` für Knöpfe, die über die Leiste hinausragen (Heranzoomen/Schließen der Vorschau).
 */
export function feedbackBottom(opts: { sheetOpen: boolean; barHeight: number; overhang?: number }): string {
  if (opts.sheetOpen) return `calc(80dvh + ${FEEDBACK_GAP_PX}px)`
  return `${Math.max(0, Math.round(opts.barHeight + (opts.overhang ?? 0))) + FEEDBACK_GAP_PX}px`
}

/** Knopf, Fenster und Zeichen-Editor des Hubs; sie hängen direkt am `body`, neben jedem Dialog. */
export const FEEDBACK_SELECTOR = 'hub-feedback, [data-hub-annotate]'

/** Kommt das Ereignis aus dem Feedback des Hubs? (Shadow DOM: `target` ist dann der Host) */
export const isFeedback = (t: EventTarget | null): boolean => !!(t as Element | null)?.closest?.(FEEDBACK_SELECTOR)

/**
 * Feedback bleibt bei offenem Dialog bedienbar (#20): Ein modaler Radix-Dialog lauscht am `document` und holt sonst den Fokus
 * zurück, schließt sich beim Tipp daneben und sperrt das Scrollen. Was aus dem Feedback kommt, endet deshalb schon am `body`.
 * Klicks lässt `index.css` durch (`pointer-events`), Escape behandelt `DialogContent`.
 */
export function keepFeedbackUsable(body: EventTarget): void {
  for (const type of ['focusin', 'pointerdown', 'wheel', 'touchmove'])
    body.addEventListener(type, (e) => { if (isFeedback(e.target)) e.stopPropagation() }, { passive: true })
  body.addEventListener('focusout', (e) => { if (isFeedback((e as FocusEvent).relatedTarget)) e.stopPropagation() })
}
