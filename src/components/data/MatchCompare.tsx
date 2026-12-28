import { useEffect, useState, type ReactNode } from 'react'
import { ExternalLink, Loader2, MapPin, Star } from 'lucide-react'
import { LongTexts } from '@/components/detail/LongTexts'
import { Notice } from '@/components/Notice'
import { compareActivities, comparePhone, compareWebsite, distanceText, sideOf, type CandidateSide, type Verdict } from '@/lib/compare'
import { memberKey, singleFromDetail } from '@/lib/merges'
import { minUscPlan } from '@/lib/plans'
import { addressLines, shortUrl } from '@/lib/studioText'
import { loadTexts, type StudioTexts } from '@/lib/texts'
import { TEXT_TONE } from '@/lib/tones'
import type { MatchCandidate, ProviderDetail, Studio } from '@/types/studio'

const PROV = { urbanSportsClub: 'USC', wellpass: 'Wellpass' } as const

function Row({ title, verdict, children }: { title: string; verdict?: Verdict; children: ReactNode }) {
  return (
    <section className="py-2.5">
      <h4 className="mb-0.5 flex items-baseline gap-2 text-xs font-semibold text-muted-foreground">
        {title}
        {verdict === 'same' && <span className={TEXT_TONE.ok}>gleich</span>}
        {verdict === 'different' && <span className={TEXT_TONE.error}>verschieden</span>}
      </h4>
      {children}
    </section>
  )
}

/** USC links, Wellpass rechts, in denselben Spalten wie die Namen darüber */
const Pair = ({ a, b }: { a: ReactNode; b: ReactNode }) => (
  <div className="grid grid-cols-2 gap-3 [&>div]:min-w-0 [&>div]:break-words">
    <div>{a ?? <Missing />}</div>
    <div>{b ?? <Missing />}</div>
  </div>
)
const Missing = () => <span className="text-muted-foreground">keine Angabe</span>

const Address = ({ d }: { d: ProviderDetail }) => {
  const [l1, l2] = addressLines(d.address)
  return (
    <>
      {l1}
      {l2 && <span className="block text-xs text-muted-foreground">{l2}</span>}
    </>
  )
}
const site = (d: ProviderDetail) =>
  d.website ? (
    <a href={d.website} target="_blank" rel="noreferrer" className="break-all text-primary underline">
      {shortUrl(d.website)}
    </a>
  ) : null
const phone = (d: ProviderDetail) => d.phone || null

function Links({ side, onShow }: { side: CandidateSide; onShow: (id: string) => void }) {
  const link = 'flex min-h-11 items-center gap-1.5 text-primary underline'
  return (
    <>
      {side.member.detail.url && (
        <a href={side.member.detail.url} target="_blank" rel="noreferrer" className={link}>
          <ExternalLink className="size-4 shrink-0" /> {side.member.provider === 'urbanSportsClub' ? 'Bei USC öffnen' : 'Im Gym-Finder'}
        </a>
      )}
      <button type="button" className={link} onClick={() => onShow(side.studio.id)}>
        <MapPin className="size-4 shrink-0" /> Auf der Karte
      </button>
    </>
  )
}

interface Props {
  candidate: MatchCandidate
  byId: ReadonlyMap<string, Studio>
  version: string
  loading: boolean
  onShow: (studioId: string) => void
}

/** Alles, was über beide Einträge bekannt ist, nebeneinander (#25). */
export function MatchCompare({ candidate: c, byId, version, loading, onShow }: Props) {
  const usc = sideOf(c.urbanSportsClub, byId)
  const wp = sideOf(c.wellpass, byId)
  const uscKey = usc && memberKey(usc.member)
  const [texts, setTexts] = useState<StudioTexts>({})
  useEffect(() => {
    if (!uscKey) return
    let current = true
    void loadTexts([uscKey], version).then((t) => current && setTexts(t))
    return () => {
      current = false
    }
  }, [uscKey, version])

  if (!usc || !wp) {
    return loading ? (
      <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Lade Angaben …
      </p>
    ) : (
      <Notice className="mt-3">Angaben konnten nicht geladen werden. Bitte zuklappen und noch einmal öffnen.</Notice>
    )
  }
  const [u, w] = [usc.member.detail, wp.member.detail]
  const acts = compareActivities(u, w)
  const min = minUscPlan(singleFromDetail('urbanSportsClub', u, 'compare'))
  const taken = [usc, wp].filter((s) => s.others.length)
  const entries = 2 + usc.others.length + wp.others.length
  const actRow = (label: string, names: string[]) =>
    names.length > 0 && (
      <p>
        <span className="text-xs text-muted-foreground">
          {label} ({names.length}):
        </span>{' '}
        {names.join(', ')}
      </p>
    )
  return (
    <div className="mt-1 divide-y text-sm">
      {taken.map((s) => (
        <div key={s.member.provider} className="py-2.5">
          <Notice>
            Der {PROV[s.member.provider]}-Eintrag gehört schon zu {s.others.map((o) => `„${o.detail.name}“ (${PROV[o.provider]})`).join(' und ')}. Zusammenführen ergibt ein
            Studio mit {entries} Einträgen.
          </Notice>
        </div>
      ))}
      <Row title="Adresse" verdict={{ exact: 'same', different: 'different', unknown: 'unknown' }[c.addressMatch] as Verdict}>
        <Pair a={<Address d={u} />} b={<Address d={w} />} />
        {c.distanceM !== null && <p className="mt-1 text-xs text-muted-foreground">Auf der Karte {distanceText(c.distanceM)} auseinander</p>}
      </Row>
      {(u.website || w.website) && (
        <Row title="Website" verdict={compareWebsite(u, w)}>
          <Pair a={site(u)} b={site(w)} />
        </Row>
      )}
      {(u.phone || w.phone) && (
        <Row title="Telefon" verdict={comparePhone(u, w)}>
          <Pair a={phone(u)} b={phone(w)} />
        </Row>
      )}
      <Row title="Aktivitäten">
        {actRow('Bei beiden', acts.both)}
        {actRow('Nur USC', acts.onlyA)}
        {actRow('Nur Wellpass', acts.onlyB)}
        {!acts.both.length && <p className="text-xs text-muted-foreground">Keine gemeinsame Aktivität</p>}
      </Row>
      <Row title="Mitgliedschaft">
        <Pair a={[min ? `Ab ${min.size}` : null, u.plus ? 'Plus-Angebot' : null].filter(Boolean).join(', ') || null} b={w.plus1 === undefined ? null : w.plus1 ? 'Auch mit Plus1' : 'Nicht mit Plus1'} />
      </Row>
      <div className="space-y-2 py-2.5">
        {u.image && <img src={u.image} alt={`Bild von ${u.name} bei USC`} loading="lazy" onError={(e) => (e.currentTarget.hidden = true)} className="aspect-video w-full rounded-md object-cover" />}
        {!!u.rating && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Star className="size-3.5 fill-amber-400 text-amber-400" /> {u.rating.toLocaleString('de-DE')} bei USC ({u.ratingCount} Bewertungen)
          </p>
        )}
        {uscKey && <LongTexts texts={texts[uscKey]} />}
      </div>
      <div className="pt-1">
        <Pair a={<Links side={usc} onShow={onShow} />} b={<Links side={wp} onShow={onShow} />} />
      </div>
    </div>
  )
}
