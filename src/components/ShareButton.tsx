import { useEffect, useState } from 'react'
import { Share2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { shareApp } from '@/lib/share'

/** hub-530: im Kopf der Einstellungen, immer sichtbar; am Handy nur das Symbol, damit der Kopf einzeilig bleibt */
export function ShareButton() {
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    if (!note) return
    const t = setTimeout(() => setNote(null), 2500)
    return () => clearTimeout(t)
  }, [note])
  const onClick = async () => {
    const result = await shareApp()
    if (result === 'copied') setNote('Link kopiert')
    if (result === 'failed') setNote('Teilen geht hier nicht')
  }
  return (
    <>
      <Button variant="ghost" className="h-11 min-w-11" aria-label="Studio Map teilen" title="Studio Map teilen" onClick={() => void onClick()}>
        <Share2 /> <span className="hidden sm:inline">Teilen</span>
      </Button>
      {/* schwebt unter dem Kopf, damit nichts verrutscht */}
      <span role="status" className="pointer-events-none absolute top-13 right-4 z-10">
        {note && <span className="rounded-lg bg-foreground px-3 py-1.5 text-sm text-background shadow-md">{note}</span>}
      </span>
    </>
  )
}
