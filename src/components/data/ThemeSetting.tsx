import { useState } from 'react'
import { THEMES, chooseTheme, currentTheme } from '@/lib/theme'

/** „Darstellung“: wie das Gerät, hell oder dunkel (#18). Gilt sofort. */
export function ThemeSetting() {
  const [value, setValue] = useState(currentTheme)
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">Darstellung</legend>
      <div className="flex rounded-lg bg-muted p-[3px]">
        {THEMES.map((t) => (
          <label
            key={t.id}
            className="relative flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md border border-transparent font-medium text-muted-foreground has-checked:border-foreground/45 has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name="theme"
              className="absolute inset-0 cursor-pointer opacity-0"
              checked={value === t.id}
              onChange={() => {
                chooseTheme(t.id)
                setValue(t.id)
              }}
            />
            {t.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
