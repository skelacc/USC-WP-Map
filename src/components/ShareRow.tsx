import { useEffect, useState } from 'react'
import { Share2 } from 'lucide-react'
import { SettingsRow } from '@/components/data/SettingsList'
import { shareApp } from '@/lib/share'

/** hub-530: Zeile in den Einstellungen, immer sichtbar */
export function ShareRow() {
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
  return <SettingsRow icon={<Share2 />} title="Studio Map teilen" sub={<span role="status">{note ?? 'Link zur Karte schicken'}</span>} onClick={() => void onClick()} />
}
