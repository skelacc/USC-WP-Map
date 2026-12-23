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
