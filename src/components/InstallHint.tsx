// hub-925: „Zum Startbildschirm hinzufügen“ in der App selbst, nicht nur im Browsermenü.
// - In den Einstellungen dauerhaft (`InstallButton`): Chrome/Edge öffnen ihren eigenen Dialog, iPhone/iPad und Firefox
//   bekommen eine kurze Anleitung, weil es dort keine Schnittstelle gibt.
// - Einmal als Fenster nach echter Nutzung (`InstallNudge`): 3 Tage, 60 s auf der Seite, nach „Später“ 30 Tage Ruhe.
// Läuft die Seite schon als installierte App, gibt es beides nicht.
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { INSTALL_MIN_SESSION_MS, addUsageDay, installGuide, isStandalone, shouldAskInstall, usageDay, type InstallGuide } from '@/lib/install'
import { loadSetting, saveSetting } from '@/lib/storage'

const PAGE_START = Date.now()

const GUIDE: Record<InstallGuide, string> = {
  ios: 'In Safari unten auf „Teilen“ tippen, dann „Zum Home-Bildschirm“.',
  android: 'Im Browsermenü (⋮) „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.',
}

/** Was hier möglich ist: echter Dialog, Anleitung oder nichts */
function useInstallOption() {
  const { available, install } = useInstallPrompt()
  const standalone = isStandalone(window)
  const guide = installGuide(navigator.userAgent)
  return { available, install, guide: standalone ? null : guide, show: !standalone && (available || guide !== null) }
}

function InstallDialog({ open, onClose, later = false }: { open: boolean; onClose: (later: boolean) => void; later?: boolean }) {
  const { available, install, guide } = useInstallOption()
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose(later)}>
      <DialogContent onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Studio Map als App</DialogTitle>
          <DialogDescription>Auf dem Startbildschirm öffnet sich die Karte direkt, ohne Browserleiste.</DialogDescription>
        </DialogHeader>
        {!available && guide && <p className="text-sm">{GUIDE[guide]}</p>}
        <DialogFooter className="gap-2">
          {later && (
            <Button variant="outline" onClick={() => onClose(true)}>
              Später
            </Button>
          )}
          {available ? (
            <Button
              onClick={() => {
                void install()
                onClose(false)
              }}
            >
              <Download /> Installieren
            </Button>
          ) : (
            <Button onClick={() => onClose(later)}>OK</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Eintrag im Kopf der Einstellungen */
export function InstallButton() {
  const { available, install, show } = useInstallOption()
  const [open, setOpen] = useState(false)
  if (!show) return null
  return (
    <>
      {/* hub-530: am Handy nur das Symbol, sonst passt der Kopf mit „Teilen“ nicht in eine Zeile */}
      <Button
        variant="ghost"
        className="h-11 min-w-11"
        aria-label="Zum Startbildschirm"
        title="Zum Startbildschirm"
        onClick={() => (available ? void install() : setOpen(true))}
      >
        <Download /> <span className="hidden sm:inline">Zum Startbildschirm</span>
      </Button>
      <InstallDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** Einmal nach echter Nutzung; „Später“ = 30 Tage Ruhe */
export function InstallNudge() {
  const { show } = useInstallOption()
  const [days] = useState(() => {
    const next = addUsageDay(loadSetting<string[]>('installDays', []), usageDay(new Date()))
    saveSetting('installDays', next)
    return next
  })
  const [sessionMs, setSessionMs] = useState(() => Date.now() - PAGE_START)
  useEffect(() => {
    const rest = INSTALL_MIN_SESSION_MS - sessionMs
    if (rest <= 0) return
    const t = setTimeout(() => setSessionMs(Date.now() - PAGE_START), rest + 50)
    return () => clearTimeout(t)
  }, [sessionMs])
  const [laterAt, setLaterAt] = useState(() => {
    const v = loadSetting<string | null>('installLater', null)
    const d = v ? new Date(v) : null
    return d && !Number.isNaN(d.getTime()) ? d : null
  })
  const [closed, setClosed] = useState(false)
  const open = show && !closed && shouldAskInstall({ days, sessionMs, laterAt, now: new Date() })
  return (
    <InstallDialog
      open={open}
      later
      onClose={() => {
        // auch nach „Installieren“ oder OK: 30 Tage Ruhe, falls die Installation nicht zustande kam
        const now = new Date()
        saveSetting('installLater', now.toISOString())
        setLaterAt(now)
        setClosed(true)
      }}
    />
  )
}
