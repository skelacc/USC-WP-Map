import { useEffect, useRef } from 'react'
import { ChevronDown, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { candidateSummary } from '@/lib/compare'
import { TEXT_TONE } from '@/lib/tones'
import { cn } from '@/lib/utils'
import type { MatchCandidate, Studio } from '@/types/studio'
import { MatchCompare } from './MatchCompare'

interface Props {
  candidates: MatchCandidate[]
  byId: ReadonlyMap<string, Studio>
  /** Datenstand, für die langen Texte */
  version: string
  loading: boolean
  /** aufgeklappte Vergleiche; bleiben offen, wenn man aus „Zusammenführen“ zurückkommt */
  opened: string[]
  onOpenedChange: (ids: string[]) => void
  onLoad: (studioIds: string[]) => void
  onMerge: (c: MatchCandidate) => void
  onReject: (pair: string) => void
  onShow: (studioId: string) => void
}

/** „Doppelte Studios“: unsichere Paare vergleichen und entscheiden (#25). */
export function MatchReview({ candidates, byId, version, loading, opened, onOpenedChange, onLoad, onMerge, onReject, onShow }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const count = useRef(candidates.length)
  useEffect(() => {
    // der gedrückte Knopf ist mit der Karte verschwunden
    if (candidates.length < count.current && !list.current?.contains(document.activeElement)) list.current?.focus({ preventScroll: true })
    count.current = candidates.length
  }, [candidates.length])

  const toggle = (c: MatchCandidate) => {
    if (opened.includes(c.id)) return onOpenedChange(opened.filter((x) => x !== c.id))
    onOpenedChange([...opened, c.id])
    onLoad([c.urbanSportsClub.studioId, c.wellpass.studioId].filter((x) => x !== null))
  }

  return (
    <div ref={list} tabIndex={-1} className="space-y-3 outline-none">
      <p className="px-1 text-xs text-muted-foreground">
        {candidates.length ? 'Ist das dasselbe Studio? Bis du entscheidest, stehen beide einzeln auf der Karte.' : 'Alles entschieden. Neue Vorschläge kommen mit neuen Daten.'}
      </p>
      {candidates.map((c) => {
        const open = opened.includes(c.id)
        const street = (s: string | null, approximate?: boolean) => (s ? (approximate ? `ca. ${s}` : s) : 'Straße unbekannt')
        return (
          <article key={c.id} aria-label={`${c.urbanSportsClub.name} und ${c.wellpass.name}`} className="rounded-lg border bg-background p-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <p className={cn('text-xs font-semibold', TEXT_TONE.usc)}>USC</p>
                <p className="font-medium break-words hyphens-auto">{c.urbanSportsClub.name}</p>
                <p className="text-xs text-muted-foreground">{street(c.urbanSportsClub.street)}</p>
              </div>
              <div className="min-w-0">
                <p className={cn('text-xs font-semibold', TEXT_TONE.wellpass)}>Wellpass</p>
                <p className="font-medium break-words hyphens-auto">{c.wellpass.name}</p>
                <p className="text-xs text-muted-foreground">{street(c.wellpass.street, c.wellpass.approximate)}</p>
              </div>
            </div>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggle(c)}
              className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 flex-1">{candidateSummary(c)}</span>
              <span className="flex shrink-0 items-center gap-1 font-medium">
                {open ? 'Weniger' : 'Vergleichen'} <ChevronDown aria-hidden className={cn('size-4', open && 'rotate-180')} />
              </span>
            </button>
            {open && <MatchCompare candidate={c} byId={byId} version={version} loading={loading} onShow={onShow} />}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button className="h-11" onClick={() => onMerge(c)}>
                <Link2 /> Zusammenführen…
              </Button>
              <Button className="h-11" variant="outline" onClick={() => onReject(c.id)}>
                Verschieden
              </Button>
            </div>
          </article>
        )
      })}
    </div>
  )
}
