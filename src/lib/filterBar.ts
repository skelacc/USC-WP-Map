/** Abstand zwischen den Filtern (`gap-1.5`). */
export const FILTER_GAP_PX = 6

/** Breite aller Filter nebeneinander in einer Zeile. */
export function rowWidth(widths: number[], gap = FILTER_GAP_PX): number {
  return widths.reduce((sum, w) => sum + w, 0) + Math.max(0, widths.length - 1) * gap
}

/** Pfeil nur, wenn die Filter nicht nebeneinander passen; bis 1 px zählt als Rundung. */
export function needsToggle(contentWidth: number, available: number): boolean {
  return contentWidth > available + 1
}
