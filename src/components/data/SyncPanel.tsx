import { useRef, useState } from 'react'
import { CheckCircle2, Download, ExternalLink, KeyRound, Loader2, RefreshCw, Upload, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmButton } from '@/components/ui/confirm-button'
import { Input } from '@/components/ui/input'
import type { Decision } from '@/lib/merges'
import { whenText } from '@/lib/settingsPages'
import { issueBody, mergeDecisionLists, parseIssueBody, saveSyncConfig, type SyncConfig, type SyncPayload } from '@/lib/sync'
import { TEXT_TONE } from '@/lib/tones'
import { mergeUserData, type UserData } from '@/lib/userdata'
import { Fold, SettingsField, SettingsGroup } from './SettingsList'

interface Props {
  config: SyncConfig
  onConfigChange: (c: SyncConfig) => void
  decisions: Decision[]
  userData: UserData
  onImport: (p: SyncPayload) => void
  onSync: () => Promise<void>
  status: { state: 'idle' | 'busy' | 'ok' | 'error'; message?: string; at?: string; url?: string }
}

export function SyncPanel({ config, onConfigChange, decisions, userData, onImport, onSync, status }: Props) {
  const [repo, setRepo] = useState(config.repo)
  const [token, setToken] = useState(config.token ?? '')
  const fileRef = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState<string | null>(null)

  const save = () => {
    const next = { repo: repo.trim(), token: token.trim() || null, issue: repo.trim() === config.repo ? config.issue : null }
    saveSyncConfig(next)
    onConfigChange(next)
  }

  const exportFile = () => {
    // gleiches Format wie im Sync-Issue (JSON-Block)
    const json = issueBody({ decisions, userdata: userData }).match(/```json\n([\s\S]*)\n```/)![1]
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `studio-map-zuordnungen-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importFile = async (f: File) => {
    try {
      const text = await f.text()
      JSON.parse(text) // Syntax prüfen
      const incoming = parseIssueBody('```json\n' + text + '\n```')
      if (!incoming.decisions.length && !Object.keys(incoming.userdata.notes).length && !Object.keys(incoming.userdata.ratings).length && !Object.keys(incoming.userdata.edits).length) {
        throw new Error('Keine Daten gefunden')
      }
      const merged: SyncPayload = {
        decisions: mergeDecisionLists(decisions, incoming.decisions),
        userdata: mergeUserData(userData, incoming.userdata),
      }
      onImport(merged)
      setNote(`Importiert und zusammengeführt: ${incoming.decisions.length} Zuordnungen sowie Bewertungen, Notizen und Korrekturen.`)
    } catch (e) {
      setNote(`Import fehlgeschlagen: ${(e as Error).message}`)
    }
  }

  const dirty = repo.trim() !== config.repo || (token.trim() || null) !== config.token

  return (
    <SettingsGroup>
      <SettingsField>
        <p className="font-medium">{status.state === 'busy' ? 'Gleicht ab …' : status.state === 'error' ? 'Abgleich fehlgeschlagen' : status.at ? `Zuletzt ${whenText(status.at)}` : 'Noch nicht abgeglichen'}</p>
        <p className="text-xs text-muted-foreground">
          Bewertungen, Notizen, Korrekturen und {decisions.length} Entscheidungen zu doppelten Studios.{' '}
          {config.token ? 'Dieses Gerät holt sie ab und lädt eigene Änderungen hoch.' : 'Dieses Gerät holt sie nur ab, es lädt nichts hoch.'}
        </p>
        <Button className="h-11" onClick={() => void onSync()} disabled={status.state === 'busy' || dirty}>
          {status.state === 'busy' ? <Loader2 className="animate-spin" /> : <RefreshCw />} Jetzt abgleichen
        </Button>
        {status.message && (
          <p className={`flex items-start gap-1.5 text-xs ${status.state === 'error' ? TEXT_TONE.error : status.state === 'idle' ? 'text-muted-foreground' : TEXT_TONE.ok}`}>
            {status.state === 'error' ? <XCircle className="mt-px size-3.5 shrink-0" /> : <CheckCircle2 className="mt-px size-3.5 shrink-0" />}
            <span>
              {status.message}
              {status.url && (
                <>
                  {' · '}
                  <a href={status.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 underline">
                    Issue <ExternalLink className="size-3" />
                  </a>
                </>
              )}
            </span>
          </p>
        )}
      </SettingsField>

      <Fold title="Auch von diesem Gerät hochladen" sub={config.token ? 'Eingerichtet' : 'Braucht einmal einen GitHub-Token'} open={dirty || (status.state === 'error' && !!config.token)}>
        <p>
          Erstellen unter GitHub → Settings → Developer settings → Fine-grained tokens: nur dieses Repository, Berechtigung <b>Issues: Read and write</b>. Der
          Token bleibt nur in diesem Browser.
        </p>
        <p>Das Issue „Studio Map: Zuordnungen (Sync)“ ist öffentlich sichtbar. Es enthält Studio-IDs, deine Bewertungen, Notizen und deinen Namen.</p>
        <label className="block text-foreground">
          Repository
          <Input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" className="mt-1 h-11" />
        </label>
        <label className="block text-foreground">
          Token
          <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" className="mt-1 h-11" />
        </label>
        <div className="flex flex-wrap items-center gap-2 text-foreground">
          {dirty && (
            <Button className="h-11" onClick={save}>
              Speichern
            </Button>
          )}
          {config.token && (
            <ConfirmButton
              icon={<KeyRound />}
              label="Token von diesem Gerät entfernen"
              confirmText="Entfernen"
              className="h-11 [&_button]:h-11 [&_button]:min-w-11"
              onConfirm={() => {
                setToken('')
                const next = { ...config, token: null }
                saveSyncConfig(next)
                onConfigChange(next)
              }}
            >
              Token entfernen
            </ConfirmButton>
          )}
        </div>
      </Fold>

      <Fold title="Ohne GitHub: als Datei übertragen" open={!!note}>
        <p>Auf dem einen Gerät sichern, auf dem anderen übernehmen. Beides wird zusammengeführt, bei Widersprüchen gilt das Neuere.</p>
        <div className="flex flex-wrap gap-2 text-foreground">
          <Button variant="outline" className="h-11" onClick={exportFile}>
            <Download /> Datei sichern
          </Button>
          <Button variant="outline" className="h-11" onClick={() => fileRef.current?.click()}>
            <Upload /> Datei übernehmen
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importFile(f)
              e.target.value = ''
            }}
          />
        </div>
        {note && <p role="status">{note}</p>}
      </Fold>
    </SettingsGroup>
  )
}
