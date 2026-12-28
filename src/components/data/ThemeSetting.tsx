import { useState } from 'react'
import { THEMES, chooseTheme, currentTheme } from '@/lib/theme'
import { Segments } from './Segments'

/** „Darstellung“: wie das Gerät, hell oder dunkel (#18). Gilt sofort. */
export function ThemeSetting() {
  const [value, setValue] = useState(currentTheme)
  return (
    <Segments
      name="theme"
      legend="Darstellung"
      options={THEMES}
      value={value}
      onChange={(id) => {
        chooseTheme(id)
        setValue(id)
      }}
    />
  )
}
