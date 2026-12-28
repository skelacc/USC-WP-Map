interface Props<T extends string> {
  name: string
  legend: string
  options: readonly { id: T; label: string }[]
  value: T
  onChange: (id: T) => void
}

/** Auswahl nebeneinander, genau eines ist an */
export function Segments<T extends string>({ name, legend, options, value, onChange }: Props<T>) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{legend}</legend>
      <div className="flex rounded-lg bg-muted p-[3px]">
        {options.map((o) => (
          <label
            key={o.id}
            className="relative flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md border border-transparent font-medium text-muted-foreground has-checked:border-foreground/45 has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
          >
            <input type="radio" name={name} className="absolute inset-0 cursor-pointer opacity-0" checked={value === o.id} onChange={() => onChange(o.id)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
