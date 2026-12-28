/** The search field above the tree. Down and Enter go to the results. */
import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchIcon, XIcon } from 'lucide-react'
import { isEnter } from '@/lib/keys'
import { RESULTS_ID } from './NoteSearchResults'

function toFirstResult(open: boolean): void {
  const first = document.querySelector<HTMLElement>(`#${RESULTS_ID} button`)
  if (open) first?.click()
  else first?.focus()
}

export function NoteSearchField({
  ref,
  search,
  onChange,
}: {
  ref: Ref<HTMLInputElement>
  search: string
  onChange: (search: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="mx-3 flex h-8 items-center gap-2 rounded-md border px-2 focus-within:border-ring">
      <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        ref={ref}
        value={search}
        onChange={e => onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') onChange('')
          if (isEnter(e)) toFirstResult(true)
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            toFirstResult(false)
          }
        }}
        placeholder={t('notes.search')}
        aria-label={t('notes.search')}
        className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
      />
      {search !== '' && (
        <button
          type="button"
          aria-label={t('notes.clearSearch')}
          onClick={() => onChange('')}
          className="rounded-sm text-muted-foreground hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </button>
      )}
    </div>
  )
}
