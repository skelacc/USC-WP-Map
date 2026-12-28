import { useId, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'

/** Bausteine der Einstellungen (#25): Gruppen aus weißen Karten, darin Zeilen, Felder und Aufklapper. */
export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={title ? id : undefined}>
      {title && (
        <h3 id={id} className="mb-1.5 px-1 text-xs font-semibold text-muted-foreground">
          {title}
        </h3>
      )}
      <div className="divide-y overflow-hidden rounded-lg border bg-background">{children}</div>
    </section>
  )
}

interface RowProps {
  icon?: ReactNode
  title: string
  sub?: ReactNode
  count?: number
  /** öffnet eine Unterseite (Pfeil rechts) */
  opens?: boolean
  onClick: () => void
  /** Kennung, um nach dem Zurück wieder hierher zu springen */
  id?: string
}

export function SettingsRow({ icon, title, sub, count, opens, onClick, id }: RowProps) {
  return (
    <button
      type="button"
      data-row={id}
      onClick={onClick}
      className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset [&>svg]:size-4.5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground"
    >
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
      </span>
      {count !== undefined && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums">{count.toLocaleString('de-DE')}</span>}
      {opens && <ChevronRight aria-hidden />}
    </button>
  )
}

/** Fester Inhalt einer Karte, z. B. ein Eingabefeld mit Erklärung */
export function SettingsField({ children }: { children: ReactNode }) {
  return <div className="space-y-2 p-3">{children}</div>
}

/** Überschrift immer sichtbar, Inhalt auf Tipp */
export function Fold({ title, sub, open, children }: { title: string; sub?: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="group" open={open}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2 outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          {sub && <span className="block text-xs text-muted-foreground">{sub}</span>}
        </span>
        <ChevronDown aria-hidden className="size-4.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-2 px-3 pb-3 text-muted-foreground">{children}</div>
    </details>
  )
}
