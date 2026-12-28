/**
 * Links of an idea (Overleaf, a repository, a shared document): open one in
 * the browser, take it away, or add one by pasting it, with a name if wanted.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useAddIdeaLink, useDeleteIdeaLink } from '@/api/ideas'
import { AddRow } from '@/components/AddRow'
import { useKeptText } from '@/hooks/use-kept-text'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import type { IdeaLink } from '@/lib/tauri-bindings'
import { placeOf, readLink } from './link-text'
import { AddLine, Part, RemoveButton, Rest } from './Part'
import { lineKey, type Line, split } from './parts'

const SHOWN = 5

export function IdeaLinks({
  ideaId,
  links,
  line,
}: {
  ideaId: number
  links: IdeaLink[]
  line: Line
}) {
  const { t } = useTranslation()
  const addLink = useAddIdeaLink()
  const [text, setText] = useKeptText(lineKey(ideaId, 'links'))
  const [isWrong, setIsWrong] = useState(false)
  if (links.length === 0 && line.focus === null) return null
  const [shown, more] = split(links, SHOWN)
  const row = (link: IdeaLink) => <LinkRow key={link.id} link={link} />

  const add = () => {
    if (text.trim() === '') return
    const link = readLink(text)
    if (!link) return setIsWrong(true)
    addLink.mutate(
      { ideaId, ...link },
      { onSuccess: () => setText(''), onError: () => setIsWrong(true) }
    )
  }

  return (
    <Part name="links" title={t('ideas.links')} onAdd={line.open}>
      {line.focus !== null && (
        <AddLine focus={line.focus} onEmpty={line.close}>
          <AddRow
            value={text}
            onChange={next => (setText(next), setIsWrong(false))}
            onAdd={add}
            placeholder={t('ideas.linkUrl')}
          />
          {isWrong && (
            <p role="alert" className="text-xs text-destructive">
              {t('ideas.badLink')}
            </p>
          )}
        </AddLine>
      )}
      {shown.map(row)}
      {more.length > 0 && (
        <Rest label={t('ideas.more', { count: more.length })}>
          {more.map(row)}
        </Rest>
      )}
    </Part>
  )
}

function LinkRow({ link }: { link: IdeaLink }) {
  const { t } = useTranslation()
  const remove = useDeleteIdeaLink()
  const offerUndo = useDeleteAndOfferUndo()
  return (
    <div className="group relative py-1.5">
      <button
        type="button"
        onClick={() => void openUrl(link.url)}
        className="group/link flex w-full min-w-0 flex-col rounded-sm text-start"
      >
        <span className="line-clamp-2 w-full text-ui break-words group-hover/link:underline">
          {link.label}
        </span>
        {link.label !== link.url && (
          <span className="w-full truncate text-xs text-muted-foreground">
            {placeOf(link.url)}
          </span>
        )}
      </button>
      <RemoveButton
        label={t('ideas.deleteLink')}
        onClick={() => offerUndo(link.label, remove.mutateAsync(link.id))}
      />
    </div>
  )
}
