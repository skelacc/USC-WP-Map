/** Farbige Hinweise und Texte, je hell und dunkel lesbar (mindestens 4,5 : 1, geprüft in `contrast.test.ts`). */
export const NOTICE_TONE = {
  warn: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200',
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
  error: 'border-red-300 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950 dark:text-red-200',
}

/** Warnfläche mit normalem Text darauf */
export const WARN_CARD = 'border-amber-300 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/60'
/** Hervorgehobene Zeile, z. B. die gefilterte Aktivität */
export const HIGHLIGHT_ROW = 'bg-amber-50 font-medium dark:bg-amber-950'

export const TEXT_TONE = {
  ok: 'text-emerald-700 dark:text-emerald-400',
  error: 'text-red-700 dark:text-red-400',
  usc: 'text-[#2563eb] dark:text-blue-400',
  wellpass: 'text-orange-700 dark:text-orange-400',
}

/** Rand eines eingeschalteten bzw. ausgeschalteten Filters (mindestens 3 : 1) */
export const CHIP_ON = 'border-foreground/45 bg-background text-foreground shadow-xs'
export const CHIP_OFF = 'border-dashed border-foreground/45 bg-muted/50 text-muted-foreground'
