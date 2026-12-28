/**
 * Tabs that switch what is below them: the open one is bold with an accent
 * line, the others have a wash under the pointer. The arrow keys move.
 * Follows TabList of Astryx, Meta's design system (MIT).
 */
export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  label,
}: {
  value: T
  tabs: { id: T; label: string; count?: string }[]
  onChange: (id: T) => void
  label: string // what they switch, for screen readers
}) {
  const step = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (by === undefined) return
    event.preventDefault()
    const at = tabs.findIndex(tab => tab.id === value)
    const next = tabs[(at + by + tabs.length) % tabs.length]
    if (!next) return
    onChange(next.id)
    event.currentTarget
      .querySelectorAll<HTMLElement>('[role=tab]')
      [tabs.indexOf(next)]?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={step}
      className="item-tabs"
    >
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === value}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => onChange(tab.id)}
          className="tab"
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="font-normal text-muted-foreground">
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
