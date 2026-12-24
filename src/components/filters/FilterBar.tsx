import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { usePersistentState } from '@/hooks/usePersistentState'
import { needsToggle, rowWidth } from '@/lib/filterBar'
import { cn } from '@/lib/utils'

const SLIDE_MS = 200
/** Trennlinie zwischen den Gruppen samt Rand (`w-px mx-0.5`) */
const SEPARATOR_PX = 5

interface Props {
  /** Filter der ersten Gruppe; `compact`: aufgeklappt, auf schmalen Bildschirmen verkürzen, damit sie in eine Zeile passen */
  children: (compact: boolean) => ReactNode
  /** Zweite Gruppe (Anbieter), aufgeklappt in einer eigenen Zeile */
  providers: (compact: boolean) => ReactNode
}

/**
 * Filterzeile (#17): eine Zeile zum Wischen. Passt nicht alles hinein, klappt der Pfeil rechts sie auf,
 * dann stehen alle Filter untereinander. Die Karte rückt dabei nach unten, statt verdeckt zu werden.
 */
export function FilterBar({ children, providers }: Props) {
  const [wantOpen, setWantOpen] = usePersistentState<boolean>('filtersOpen', false)
  const [size, setSize] = useState({ content: 0, overflows: false })
  const barRef = useRef<HTMLDivElement>(null)
  const rowsRef = useRef<HTMLDivElement>(null)
  const slideFrom = useRef<number | null>(null)
  const open = wantOpen && size.overflows

  const measure = useCallback(() => {
    const bar = barRef.current
    const rows = rowsRef.current
    if (!bar || !rows) return
    // einzelne Filter statt scrollWidth: gilt so auf- und zugeklappt
    const items = [...rows.querySelectorAll('[data-filter-group] > :not([data-separator])')]
    const content = Math.ceil(rowWidth([SEPARATOR_PX, ...items.map((el) => el.getBoundingClientRect().width)]))
    // Der Rand rechts wächst mit dem Pfeil, deshalb zählt der linke doppelt
    const overflows = needsToggle(content, bar.clientWidth - 2 * parseFloat(getComputedStyle(rows).paddingLeft))
    setSize((prev) => (prev.content === content && prev.overflows === overflows ? prev : { content, overflows }))
  }, [])

  // Beschriftungen ändern sich mit der Auswahl, deshalb nach jedem Rendern messen (ohne Änderung kein neues Rendern)
  useLayoutEffect(measure)
  useEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(barRef.current!)
    void document.fonts?.ready.then(measure)
    return () => observer.disconnect()
  }, [measure])

  useLayoutEffect(() => {
    const el = rowsRef.current
    const from = slideFrom.current
    slideFrom.current = null
    if (!el || from === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.getAnimations().forEach((a) => a.cancel())
    const to = el.getBoundingClientRect().height
    el.animate([{ height: `${from}px`, overflow: 'hidden' }, { height: `${to}px`, overflow: 'hidden' }], { duration: SLIDE_MS, easing: 'ease-out' })
  }, [open])

  const label = open ? 'Filter einklappen' : 'Alle Filter zeigen'
  return (
    <div ref={barRef} className="relative -mx-2 xl:mx-0 xl:min-w-0 xl:basis-(--filters-width)" style={{ '--filters-width': `${size.content}px` } as CSSProperties}>
      <div
        ref={rowsRef}
        className={cn(
          'flex gap-1.5 px-2 xl:px-0',
          open ? 'flex-wrap' : 'overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          // Platz für den Pfeil; davor blenden die Filter weich aus
          size.overflows && !open && 'scroll-pr-12 pr-12 xl:pr-10 mask-r-from-[calc(100%-4rem)] mask-r-to-[calc(100%-2.25rem)]',
        )}
      >
        <div data-filter-group className={cn('flex gap-1.5', open ? 'w-full flex-wrap pr-7 xl:pr-9' : 'shrink-0')}>
          {children(open)}
        </div>
        <div data-filter-group className={cn('flex gap-1.5', open ? 'w-full' : 'shrink-0')}>
          {!open && <span data-separator className="mx-0.5 w-px shrink-0 self-stretch bg-border" aria-hidden />}
          {providers(open)}
        </div>
      </div>
      {size.overflows && (
        <button
          type="button"
          aria-expanded={open}
          aria-label={label}
          title={label}
          onClick={() => {
            slideFrom.current = rowsRef.current?.getBoundingClientRect().height ?? null
            setWantOpen(!open)
          }}
          className="absolute -top-1.5 right-0 flex size-11 items-center justify-end pr-2 xl:pr-0"
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-muted">
            <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')} />
          </span>
        </button>
      )}
    </div>
  )
}
