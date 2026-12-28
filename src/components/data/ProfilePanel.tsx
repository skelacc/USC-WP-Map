import { useId, useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { USC_PLANS, type UscPlan } from '@/lib/plans'
import { ownStudios, ratingCount, type UserData } from '@/lib/userdata'
import type { Studio } from '@/types/studio'
import { Segments } from './Segments'
import { Fold, SettingsField, SettingsGroup } from './SettingsList'

const PLANS: { id: UscPlan; label: string }[] = [...USC_PLANS.map((p) => ({ id: p.id, label: p.size })), { id: 'all', label: 'Alle' }]

interface Props {
  profile: string
  onProfileChange: (name: string, takeRatings: boolean) => void
  plan: UscPlan
  onPlanChange: (p: UscPlan) => void
  studios: Studio[]
  userData: UserData
  onShow: (studioId: string) => void
}

/** „Profil“ (#25): Name, Mitgliedschaft und alles, was man sich zu Studios gemerkt hat. */
export function ProfilePanel({ profile, onProfileChange, plan, onPlanChange, studios, userData, onShow }: Props) {
  const own = useMemo(() => ownStudios(userData, profile, studios), [userData, profile, studios])
  const chosen = USC_PLANS.find((p) => p.id === plan)
  const list = (title: string, items: Studio[], empty: string) => (
    <Fold title={`${title} (${items.length})`}>
      {items.length ? (
        <ul className="-mx-3 -mb-3 divide-y border-t text-foreground">
          {items.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                onClick={() => onShow(s.id)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block">{s.name}</span>
                  <span className="block text-xs text-muted-foreground">{[s.address.street, s.address.district ?? s.address.city].filter(Boolean).join(', ')}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </Fold>
  )
  return (
    <>
      <NameField key={profile} profile={profile} userData={userData} onSave={onProfileChange} />
      <SettingsGroup title="Deine Mitgliedschaft">
        <SettingsField>
          <Segments name="settingsPlan" legend="Stufe bei Urban Sports Club" options={PLANS} value={plan} onChange={onPlanChange} />
          <p className="text-xs text-muted-foreground">
            {chosen
              ? `${chosen.size} heißt bei USC „${chosen.id}“. Karte und Filter zeigen, was damit buchbar ist.`
              : 'Karte und Filter zeigen alles von USC, egal ab welcher Stufe.'}
          </p>
        </SettingsField>
      </SettingsGroup>
      <SettingsGroup title="Deine Studios">
        {list('Favoriten', own.liked, 'Tippe in den Details eines Studios auf das Herz.')}
        {list('Ausgeblendet', own.hidden, 'Hier landen Studios, die du mit dem Daumen nach unten ausblendest.')}
        {list('Mit deinen Notizen', own.noted, 'Notizen schreibst du in den Details eines Studios.')}
        {own.missing > 0 && (
          <SettingsField>
            <p className="text-xs text-muted-foreground">{own.missing} weitere fehlen hier, weil ihre Region noch nicht geladen ist oder es sie nicht mehr gibt.</p>
          </SettingsField>
        )}
      </SettingsGroup>
    </>
  )
}

function NameField({ profile, userData, onSave }: { profile: string; userData: UserData; onSave: Props['onProfileChange'] }) {
  const id = useId()
  const [name, setName] = useState(profile)
  const [take, setTake] = useState(true)
  const next = name.trim()
  const mine = ratingCount(userData, profile)
  const theirs = ratingCount(userData, next)
  const changed = !!next && next !== profile
  return (
    <SettingsGroup>
      <form
        className="space-y-2 p-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (changed) onSave(next, take && !theirs)
        }}
      >
        <label htmlFor={id} className="block font-medium">
          Dein Name
        </label>
        <div className="flex gap-2">
          <Input id={id} value={name} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} className="h-11" />
          {changed && (
            <Button type="submit" className="h-11">
              Speichern
            </Button>
          )}
        </div>
        {changed && theirs > 0 && (
          <p className="text-xs">
            „{next}“ gibt es schon. Du siehst dann die {theirs} Bewertungen dieses Namens, die von „{profile}“ bleiben gespeichert.
          </p>
        )}
        {changed && !theirs && mine > 0 && (
          <label className="flex min-h-11 items-center gap-2">
            <Checkbox checked={take} onCheckedChange={(v) => setTake(v === true)} />
            {mine === 1 ? 'Meine Bewertung mitnehmen' : `Meine ${mine} Bewertungen mitnehmen`}
          </label>
        )}
        <p className="text-xs text-muted-foreground">Steht an deinen Bewertungen und neuen Notizen. Nimm auf jedem Gerät denselben Namen.</p>
      </form>
    </SettingsGroup>
  )
}
