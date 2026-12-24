import type { ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import { NOTICE_TONE } from '@/lib/tones'
import { cn } from '@/lib/utils'

const ICON = { warn: AlertTriangle, ok: CheckCircle2, error: XCircle }

/** Farbiger Hinweis mit Symbol: Warnung, Erfolg oder Fehler. */
export function Notice({ tone = 'warn', className, children }: { tone?: keyof typeof NOTICE_TONE; className?: string; children: ReactNode }) {
  const Icon = ICON[tone]
  return (
    <div className={cn('flex gap-2 rounded-md p-2 text-xs', NOTICE_TONE[tone], className)}>
      <Icon className="size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
