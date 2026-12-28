import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Database, Info, Layers, RefreshCw, Settings, UserRound, Wrench } from 'lucide-react'
import { InstallRow } from '@/components/InstallHint'
import { ShareRow } from '@/components/ShareRow'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { usePersistentState } from '@/hooks/usePersistentState'
import type { TileState } from '@/hooks/useDataset'
import type { LoadMode } from '@/lib/filter'
import { getStatus, type ApiStatus } from '@/lib/importApi'
import type { Decision } from '@/lib/merges'
import { planLabel, type UscPlan } from '@/lib/plans'
import { SETTINGS_PAGES, settingsPage, whenText, type SettingsPage } from '@/lib/settingsPages'
import { loadSetting, saveSetting } from '@/lib/storage'
import type { SyncConfig, SyncPayload } from '@/lib/sync'
import { TEXT_TONE } from '@/lib/tones'
import type { UserData } from '@/lib/userdata'
import type { Dataset, MatchCandidate, Studio } from '@/types/studio'
import { FileImport } from './FileImport'
import { ImportPanel } from './ImportPanel'
import { MatchReview } from './MatchReview'
import { NotesPanel } from './NotesPanel'
import { ProfilePanel } from './ProfilePanel'
import { Fold, SettingsField, SettingsGroup, SettingsRow } from './SettingsList'
import { SourcesPanel } from './SourcesPanel'
import { SyncPanel } from './SyncPanel'
import { ThemeSetting } from './ThemeSetting'

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  dataset: Dataset | null
  byId: ReadonlyMap<string, Studio>
  api: ApiStatus
  onDataChanged: () => void
  decisions: Decision[]
  onImportDecisions: (p: SyncPayload) => void
  userData: UserData
  onMergeCandidate: (c: MatchCandidate) => void
  onRejectCandidate: (pair: string) => void
  onShowStudio: (id: string) => void
  /** Studios eines Vorschlags aus einer noch nicht geladenen Kachel holen */
  onLoadStudios: (ids: string[]) => void
  profile: string
  onProfileChange: (name: string, takeRatings: boolean) => void
  plan: UscPlan
  onPlanChange: (p: UscPlan) => void
  syncConfig: SyncConfig
  onSyncConfigChange: (c: SyncConfig) => void
  onSync: () => Promise<void>
  syncStatus: { state: 'idle' | 'busy' | 'ok' | 'error'; message?: string; at?: string; url?: string }
  loadMode: LoadMode
  onLoadModeChange: (m: LoadMode) => void
  tiles: TileState
}

type Scrolls = Record<string, number>

/** Einstellungen (#25): eine Übersicht nach Aufgaben, jede Zeile öffnet eine Seite mit genau einem Thema. */
export function DataDialog(props: Props) {
  const { open, onOpenChange: setOpen, dataset, api, onDataChanged, decisions, userData, profile, plan, syncConfig, syncStatus, tiles, onShowStudio } = props
  const [status, setStatus] = useState<ApiStatus>(api)
  // Zuletzt geöffnete Seite und ihre Scrollposition merken
  const [saved, setSaved] = usePersistentState<string | null>('settingsPage', null)
  const page = settingsPage(saved)
  const scrollKey = page ?? 'overview'
  const scrollRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [comparing, setComparing] = useState<string[]>([])
  /** nach einem Seitenwechsel: Zeile, auf die der Fokus zurückgeht, oder die Überschrift */
  const moved = useRef<{ row: SettingsPage | null } | null>(null)

  const go = useCallback(
    (to: SettingsPage | null) => {
      moved.current = { row: to ? null : page }
      setSaved(to)
    },
    [page, setSaved],
  )
  useEffect(() => {
    if (!open) return
    const top = loadSetting<Scrolls>('settingsScroll', {})[scrollKey] ?? 0
    const target = moved.current
    moved.current = null
    // nach dem Rendern der Inhalte wiederherstellen
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ top })
        if (!target) return
        const row = target.row && scrollRef.current?.querySelector<HTMLElement>(`[data-row="${target.row}"]`)
        ;(row || titleRef.current)?.focus({ preventScroll: true })
      }),
    )
    return () => cancelAnimationFrame(id)
  }, [open, scrollKey])
  const onScroll = () => {
    const el = scrollRef.current
    if (el) saveSetting('settingsScroll', { ...loadSetting<Scrolls>('settingsScroll', {}), [scrollKey]: Math.round(el.scrollTop) })
  }

  useEffect(() => {
    if (open) void getStatus().then(setStatus)
  }, [open])

  const total = dataset ? dataset.studios.length - tiles.loadedStudios + (tiles.index?.total ?? 0) : 0
  const candidates = dataset?.matchCandidates ?? []
  const syncFailed = syncStatus.state === 'error' && !!syncConfig.token
  const show = (id: string) => {
    setOpen(false)
    onShowStudio(id)
  }
  const syncSub = syncFailed ? (
    <span className={TEXT_TONE.error}>Letzter Versuch fehlgeschlagen</span>
  ) : syncStatus.state === 'busy' ? (
    'Gleicht ab …'
  ) : syncStatus.state === 'ok' && syncStatus.at ? (
    `Zuletzt ${whenText(syncStatus.at)}`
  ) : (
    'Bewertungen und Notizen auf allen Geräten'
  )

  const body = () => {
    switch (page) {
      case 'profile':
        return (
          <ProfilePanel
            profile={profile}
            onProfileChange={props.onProfileChange}
            plan={plan}
            onPlanChange={props.onPlanChange}
            studios={dataset?.studios ?? []}
            userData={userData}
            onShow={show}
          />
        )
      case 'sync':
        return (
          <SyncPanel
            config={syncConfig}
            onConfigChange={props.onSyncConfigChange}
            decisions={decisions}
            userData={userData}
            onImport={props.onImportDecisions}
            onSync={props.onSync}
            status={syncStatus}
          />
        )
      case 'matches':
        return (
          <MatchReview
            candidates={candidates}
            byId={props.byId}
            version={dataset?.generatedAt ?? ''}
            loading={tiles.loading}
            opened={comparing}
            onOpenedChange={setComparing}
            onLoad={props.onLoadStudios}
            onMerge={(c) => {
              setOpen(false)
              props.onMergeCandidate(c)
            }}
            onReject={props.onRejectCandidate}
            onShow={show}
          />
        )
      case 'notes':
        return <NotesPanel />
      case 'sources':
        return <SourcesPanel dataset={dataset} total={total} tiles={tiles} />
      case 'maintain':
        return (
          <>
            {!status.available && <p className="px-1 text-xs text-muted-foreground">Geht nur, wenn die Studio Map am eigenen Rechner läuft.</p>}
            <SettingsGroup>
              <Fold title="Daten aktualisieren" open>
                <div className="text-foreground">
                  <ImportPanel
                    apiAvailable={status.available}
                    initialReport={status.staging}
                    onApplied={() => {
                      onDataChanged()
                      void getStatus().then(setStatus)
                    }}
                  />
                </div>
              </Fold>
              <Fold title="Eigene Datei importieren">
                <div className="text-foreground">
                  <FileImport apiAvailable={status.available} />
                </div>
              </Fold>
            </SettingsGroup>
          </>
        )
      default:
        return (
          <>
            <SettingsGroup title="Für dich">
              <SettingsRow opens id="profile" icon={<UserRound />} title={SETTINGS_PAGES.profile} sub={`${profile}, USC ${planLabel(plan)}`} onClick={() => go('profile')} />
              <SettingsRow opens id="sync" icon={<RefreshCw />} title={SETTINGS_PAGES.sync} sub={syncSub} onClick={() => go('sync')} />
              <SettingsField>
                <ThemeSetting />
              </SettingsField>
            </SettingsGroup>
            <SettingsGroup title="Studios">
              <SettingsRow
                opens
                id="matches"
                icon={<Layers />}
                title={SETTINGS_PAGES.matches}
                sub="Gleiches Studio bei USC und Wellpass?"
                count={candidates.length}
                onClick={() => go('matches')}
              />
              {tiles.index && (
                <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Ganz Deutschland sofort laden</span>
                    <span className="block text-xs text-muted-foreground">
                      {props.loadMode === 'all' ? 'Beim Start kommen rund 0,6 MB dazu.' : 'Aus: Studios außerhalb Berlins kommen erst, wenn du die Karte dorthin schiebst.'}
                      {tiles.error && <span className={TEXT_TONE.error}> {tiles.error}</span>}
                    </span>
                  </span>
                  <Switch checked={props.loadMode === 'all'} onCheckedChange={(on) => props.onLoadModeChange(on ? 'all' : 'viewport')} />
                </label>
              )}
            </SettingsGroup>
            <SettingsGroup title="Hilfe">
              <SettingsRow opens id="notes" icon={<Info />} title={SETTINGS_PAGES.notes} sub="Limits, „Plus“ und wo USC fehlt" onClick={() => go('notes')} />
              <SettingsRow
                opens
                id="sources"
                icon={<Database />}
                title={SETTINGS_PAGES.sources}
                sub={dataset ? `${total.toLocaleString('de-DE')} Studios, Stand ${new Date(dataset.generatedAt).toLocaleDateString('de-DE')}` : 'Noch nichts geladen'}
                onClick={() => go('sources')}
              />
            </SettingsGroup>
            <SettingsGroup title="App">
              <InstallRow />
              <ShareRow />
              <SettingsRow opens id="maintain" icon={<Wrench />} title={SETTINGS_PAGES.maintain} sub="Import, nur am eigenen Rechner" onClick={() => go('maintain')} />
            </SettingsGroup>
          </>
        )
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="relative" aria-label="Einstellungen">
          <Settings /> <span className="hidden sm:inline">Einstellungen</span>
          {syncFailed && <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-red-500" aria-label="Fehler beim Abgleichen" />}
        </Button>
      </DialogTrigger>
      {/* feste Höhe, damit das Fenster beim Wechsel der Seiten nicht springt */}
      <DialogContent className="flex h-[min(90dvh,46rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl [&>[data-slot=dialog-close]]:top-1 [&>[data-slot=dialog-close]]:right-1 [&>[data-slot=dialog-close]]:size-11" onOpenAutoFocus={(e) => e.preventDefault()}>
        <header className="flex h-13 shrink-0 items-center gap-1 border-b pr-12 pl-1">
          {page ? (
            <Button variant="ghost" className="size-11" onClick={() => go(null)} aria-label="Zurück zu den Einstellungen" title="Zurück zu den Einstellungen">
              <ArrowLeft className="size-5" />
            </Button>
          ) : (
            <span className="w-2" />
          )}
          <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">
            {page ? SETTINGS_PAGES[page] : 'Einstellungen'}
          </DialogTitle>
          <DialogDescription className="sr-only">Profil, Abgleich, Darstellung, Studios und Hilfe.</DialogDescription>
        </header>
        <div key={scrollKey} ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain rounded-b-xl bg-muted/50 p-3 text-sm">
          {body()}
        </div>
      </DialogContent>
    </Dialog>
  )
}
