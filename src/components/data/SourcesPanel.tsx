import type { TileState } from '@/hooks/useDataset'
import { WARN_CARD } from '@/lib/tones'
import type { Dataset } from '@/types/studio'
import { Fold, SettingsField, SettingsGroup } from './SettingsList'

function fmt(iso?: string | null) {
  if (!iso) return 'unbekannt'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('de-DE', { dateStyle: 'medium' })
}
const num = (n: number) => n.toLocaleString('de-DE')

/** „Datenstand und Quellen“ */
export function SourcesPanel({ dataset, total, tiles }: { dataset: Dataset | null; total: number; tiles: TileState }) {
  if (!dataset) return <p className="p-1">Kein Datenbestand geladen.</p>
  const wp = dataset.sources.find((s) => s.id === 'wellpass')
  const thirdParty = wp?.kind !== 'official'
  const uscDetails = dataset.studios.find((s) => s.providerDetails.urbanSportsClub?.detailsFetchedAt)?.providerDetails.urbanSportsClub?.detailsFetchedAt
  return (
    <>
      {thirdParty && (
        <p className={`rounded-lg border p-3 ${WARN_CARD}`}>
          <b>Wellpass-Daten unvollständig.</b> Sie stammen von Fair for Fitness (Drittquelle). Ein Studio, das hier nicht als Wellpass markiert ist, kann trotzdem dabei
          sein. Vollständiger wird es mit dem offiziellen Gym-Finder (siehe README, „Wellpass-Daten aus dem Gym-Finder“).
        </p>
      )}
      <SettingsGroup>
        <SettingsField>
          <p className="font-medium">
            {num(total)} Studios, Stand {fmt(dataset.generatedAt)}
          </p>
          <p className="text-xs text-muted-foreground">Privates Projekt, alle Angaben ohne Gewähr. Vor einem Besuch bitte in der App des Anbieters prüfen.</p>
        </SettingsField>
        {dataset.sources.map((s) => (
          <Fold key={s.id} title={s.label.split(' – ')[0]} sub={`${num(s.count ?? 0)} Einträge, abgerufen ${fmt(s.fetchedAt)}`}>
            <p>{s.note}</p>
            {s.id === 'usc' && <p>Plus und Limits: Stand {fmt(uscDetails)}. Geladen werden nur Berlin und Brandenburg.</p>}
            {s.id === 'wellpass' && !thirdParty && <p>Fehlende Straßen sind im Großraum Berlin aus der Kartenposition ermittelt und mit „ca.“ gekennzeichnet.</p>}
            {s.url && (
              <a href={s.url} className="inline-block py-1 break-all text-primary underline" target="_blank" rel="noreferrer">
                {s.url}
              </a>
            )}
          </Fold>
        ))}
        <Fold title="Lücken in den Daten">
          <p>
            Einige Studios haben keine Postleitzahl oder keine Koordinaten. Ohne Koordinaten stehen sie nur in der Liste, nicht auf der Karte. Geschätzte Positionen
            sind als ungefähr gekennzeichnet. Mehr dazu in der README unter „Bekannte Einschränkungen“.
          </p>
        </Fold>
        <Fold title="Karte und Adressen">
          <p>Karte und ungefähre Adressen © OpenStreetMap-Mitwirkende. {thirdParty ? 'Wellpass-Zuordnung' : 'Ergänzende Adressen'}: Fair for Fitness.</p>
        </Fold>
        {tiles.index && (
          <Fold title="Auf diesem Gerät geladen" sub={`${num(dataset.studios.length)} von ${num(total)} Studios`}>
            <p>
              Berlin und alle Studios mit USC sind sofort da, der Rest kommt je Region ({tiles.loadedCells} von {Object.keys(tiles.index.cells).length} geladen).
              Alles auf einmal lädt der Schalter „Ganz Deutschland sofort laden“ oder „Alle“ in der Liste.
            </p>
          </Fold>
        )}
      </SettingsGroup>
    </>
  )
}
