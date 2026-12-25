import { useState } from 'react'
import { ArrowUp, EllipsisVertical, Heart, Pencil, ThumbsDown, Trash2 } from 'lucide-react'
import { Notice } from '@/components/Notice'
import { Button } from '@/components/ui/button'
import { ConfirmButton } from '@/components/ui/confirm-button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import type { EditField, Note, Rating } from '@/lib/userdata'
import { cn } from '@/lib/utils'

/** ♥ / 👎 – eigene Bewertung (je Profil). */
export function RatingButtons({ value, onChange, compact }: { value: Rating | null; onChange: (v: Rating | null) => void; compact?: boolean }) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="Bewertung">
      <Button
        size={compact ? 'icon-sm' : 'sm'}
        variant="outline"
        aria-pressed={value === 'like'}
        onClick={() => onChange(value === 'like' ? null : 'like')}
        className={cn(value === 'like' && 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950 dark:text-rose-200')}
        title="Favorit"
      >
        <Heart className={cn(value === 'like' && 'fill-rose-500 text-rose-500')} />
        {!compact && (value === 'like' ? 'Favorit' : 'Gefällt mir')}
      </Button>
      <Button
        size={compact ? 'icon-sm' : 'sm'}
        variant="outline"
        aria-pressed={value === 'dislike'}
        onClick={() => onChange(value === 'dislike' ? null : 'dislike')}
        className={cn(value === 'dislike' && 'border-slate-400 bg-slate-100 text-slate-800 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-100')}
        title="Nicht interessant – wird ausgeblendet"
      >
        <ThumbsDown className={cn(value === 'dislike' && 'fill-slate-500')} />
        {!compact && (value === 'dislike' ? 'Abgelehnt' : 'Nicht interessant')}
      </Button>
    </div>
  )
}

export function UserHint({ hint }: { hint?: string }) {
  if (!hint) return null
  return (
    <Notice className="border">
      <span className="whitespace-pre-line">
        <b>Eigener Hinweis:</b> {hint}
      </span>
    </Notice>
  )
}

const noteDate = (iso: string) => new Date(iso).toLocaleDateString('de-DE')

/** Eigene Notiz: ⋮ klappt „Bearbeiten“ und „Löschen“ (zweistufig) auf (#5). */
function OwnNote({ note, onEdit, onDelete }: { note: Note; onEdit: (text: string) => void; onDelete: () => void }) {
  const [mode, setMode] = useState<'view' | 'menu' | 'edit'>('view')
  const [text, setText] = useState(note.text)
  const save = () => {
    if (!text.trim()) return
    onEdit(text)
    setMode('view')
  }
  if (mode === 'edit') {
    return (
      <li className="space-y-1.5">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
          }}
          rows={Math.min(8, Math.max(3, text.split('\n').length))}
          className="block w-full resize-y rounded-2xl border border-foreground/45 bg-background px-3 py-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label="Notiz bearbeiten"
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" className="h-11" onClick={() => setMode('view')}>
            Abbrechen
          </Button>
          <Button className="h-11" disabled={!text.trim()} onClick={save}>
            Speichern
          </Button>
        </div>
      </li>
    )
  }
  return (
    <li className="flex flex-col items-end gap-1.5">
      <div className="flex max-w-full items-center justify-end">
        <Button size="icon" variant="ghost" className="size-11" aria-label="Notiz-Aktionen" title="Notiz-Aktionen" aria-expanded={mode === 'menu'} onClick={() => setMode(mode === 'menu' ? 'view' : 'menu')}>
          <EllipsisVertical />
        </Button>
        <div className="min-w-0 rounded-2xl rounded-br-sm bg-primary px-3 py-1.5 text-sm text-primary-foreground">
          <p className="break-words whitespace-pre-line">{note.text}</p>
          <p className="mt-0.5 text-[11px] text-primary-foreground/70">
            {noteDate(note.at)}
            {note.editedAt && ` · bearbeitet am ${noteDate(note.editedAt)}`}
          </p>
        </div>
      </div>
      {mode === 'menu' && (
        <div className="flex flex-wrap justify-end gap-2" role="group" aria-label="Notiz-Aktionen">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              setText(note.text)
              setMode('edit')
            }}
          >
            <Pencil /> Bearbeiten
          </Button>
          <ConfirmButton icon={<Trash2 />} label="Notiz löschen" confirmText="Löschen" onConfirm={onDelete} className="h-11 [&_button]:h-11 [&_button]:min-w-11">
            Löschen
          </ConfirmButton>
        </div>
      )}
    </li>
  )
}

interface NotesProps {
  notes: Note[]
  profile: string
  onAdd: (text: string) => void
  onEdit: (id: string, text: string) => void
  onDelete: (id: string) => void
}

/** Notizen als Verlauf: eigene rechts mit ⋮-Menü, andere links (mit Autor). Senden über den Pfeil. */
export function NotesSection({ notes, profile, onAdd, onEdit, onDelete }: NotesProps) {
  const [text, setText] = useState('')
  const send = () => {
    if (!text.trim()) return
    onAdd(text)
    setText('')
  }
  return (
    <section className="rounded-lg border bg-background p-3" aria-label="Notizen">
      <h4 className="mb-2 text-xs font-semibold text-muted-foreground uppercase">Notizen</h4>
      {notes.length > 0 && (
        <ul className="mb-2 flex flex-col gap-1.5">
          {notes.map((n) =>
            n.author === profile ? (
              <OwnNote key={n.id} note={n} onEdit={(t) => onEdit(n.id, t)} onDelete={() => onDelete(n.id)} />
            ) : (
              <li key={n.id} className="flex justify-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-muted px-3 py-1.5 text-sm">
                  <p className="break-words whitespace-pre-line">{n.text}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {n.author} · {noteDate(n.at)}
                    {n.editedAt && ` · bearbeitet am ${noteDate(n.editedAt)}`}
                  </p>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
      <div className="relative">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send()
          }}
          rows={Math.min(4, Math.max(1, text.split('\n').length))}
          placeholder={notes.length ? 'Notiz hinzufügen' : 'z. B. „Massage nur mit 20 € Zuzahlung“'}
          className="block w-full resize-none rounded-2xl border bg-background py-2 pr-11 pl-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label="Neue Notiz"
        />
        <Button
          size="icon-sm"
          className="absolute right-1.5 bottom-1.5 rounded-full"
          disabled={!text.trim()}
          onClick={send}
          aria-label="Notiz speichern"
          title="Notiz speichern"
        >
          <ArrowUp />
        </Button>
      </div>
    </section>
  )
}

const FIELD_LABEL: Record<EditField, string> = {
  name: 'Name',
  street: 'Straße und Hausnummer',
  postalCode: 'PLZ',
  website: 'Website',
  phone: 'Telefon',
  hint: 'Hinweis (z. B. Zuzahlung, Einschränkungen)',
}

interface EditProps {
  current: Record<EditField, string>
  original: Record<EditField, string>
  onSave: (values: Partial<Record<EditField, string | null>>) => void
  onClose: () => void
}

/** Angaben eines Studios korrigieren. Leere Felder = Originalwert. */
export function EditDialog({ current, original, onSave, onClose }: EditProps) {
  const [values, setValues] = useState(current)
  const fields = Object.keys(FIELD_LABEL) as EditField[]
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-3 sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Angaben korrigieren</DialogTitle>
          <DialogDescription>Gilt auf allen Geräten (per Sync). Feld leeren = Angabe der Quelle verwenden.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {fields.map((f) => (
            <label key={f} className="block text-xs">
              <span className="font-medium">{FIELD_LABEL[f]}</span>
              {f === 'hint' ? (
                <textarea
                  value={values[f]}
                  onChange={(e) => setValues({ ...values, [f]: e.target.value })}
                  rows={3}
                  className="mt-1 w-full resize-y rounded-md border bg-background px-2.5 py-1.5 text-sm"
                />
              ) : (
                <Input value={values[f]} placeholder={original[f] || '–'} onChange={(e) => setValues({ ...values, [f]: e.target.value })} className="mt-1" />
              )}
              {f !== 'hint' && original[f] && values[f] && values[f] !== original[f] && <span className="text-[11px] text-muted-foreground">Quelle: {original[f]}</span>}
            </label>
          ))}
        </div>
        <DialogFooter className="flex-row justify-between gap-2">
          <Button variant="ghost" onClick={() => setValues(Object.fromEntries(fields.map((f) => [f, ''])) as Record<EditField, string>)}>
            Alles zurücksetzen
          </Button>
          <Button
            onClick={() => {
              const out: Partial<Record<EditField, string | null>> = {}
              for (const f of fields) {
                const v = values[f].trim()
                if (v !== (current[f] ?? '').trim()) out[f] = v && v !== original[f] ? v : null
              }
              onSave(out)
            }}
          >
            <Pencil /> Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
