import { ChevronDown, Heart } from 'lucide-react'
import { CHIP_ON } from '@/lib/tones'
import { cn } from '@/lib/utils'

export type RatingFilter = 'hideDisliked' | 'favorites' | 'all'

const LABEL: Record<RatingFilter, { short: string; long: string }> = {
  hideDisliked: { short: 'Ohne 👎', long: 'Abgelehnte ausblenden' },
  favorites: { short: 'Nur ♥', long: 'Nur Favoriten' },
  all: { short: 'Alle', long: 'Alle (auch abgelehnte)' },
}

/** Filter nach eigener Bewertung. Standard: abgelehnte Studios ausblenden. `compact`: auf schmalen Bildschirmen nur das Symbol. */
export function RatingFilterSelect({ value, onChange, compact }: { value: RatingFilter; onChange: (v: RatingFilter) => void; compact?: boolean }) {
  return (
    <label
      className={cn(
        'relative inline-flex h-8 shrink-0 items-center gap-1 rounded-full border pr-7 pl-2.5 text-xs font-medium shadow-xs',
        compact && 'max-sm:w-8 max-sm:justify-center max-sm:px-0',
        value === 'favorites' ? 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-200' : CHIP_ON,
      )}
      title={`Nach eigener Bewertung filtern: ${LABEL[value].long}`}
    >
      <Heart className={cn('size-3.5', value === 'favorites' && 'fill-rose-500 text-rose-500')} />
      <select value={value} onChange={(e) => onChange(e.target.value as RatingFilter)} aria-label="Nach Bewertung filtern" className="absolute inset-0 cursor-pointer opacity-0">
        {(Object.keys(LABEL) as RatingFilter[]).map((v) => (
          <option key={v} value={v}>
            {LABEL[v].long}
          </option>
        ))}
      </select>
      <span aria-hidden className={cn(compact && 'max-sm:hidden')}>
        {LABEL[value].short}
      </span>
      <ChevronDown aria-hidden className={cn('pointer-events-none absolute right-2 size-3.5 text-muted-foreground', compact && 'max-sm:hidden')} />
    </label>
  )
}
