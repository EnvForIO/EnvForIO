/**
 * Sentences in other notes that say this note's name without a link, each
 * with a button that makes it one. Nothing is linked by itself.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { linkMention, unlinkMention } from '@/api/note-links'
import { errorText } from '@/api/papers'
import { Parts } from '@/components/Parts'
import { Button } from '@/components/ui/button'
import { noteName } from '@/lib/note-path'
import type {
  LinkedMention,
  UnlinkedMention,
  UnlinkedNotes,
} from '@/lib/tauri-bindings'
import { tip } from '@/lib/tip'
import { cn } from '@/lib/utils'
import { openFrom } from './row/open-in-row'

export function UnlinkedMentions({
  path,
  next,
  found,
  onMore,
}: {
  path: string
  next: string | undefined
  found: UnlinkedNotes
  onMore: () => void
}) {
  const { t } = useTranslation()
  const [isLinking, setIsLinking] = useState(false)
  const list = useRef<HTMLElement>(null)

  // The button used is gone with its sentence: the next one has the keys.
  const used = useRef<number | null>(null)
  useEffect(() => {
    if (used.current === null) return
    const buttons = list.current?.querySelectorAll<HTMLElement>('[data-link]')
    const at = Math.min(used.current, (buttons?.length ?? 0) - 1)
    used.current = null
    if (document.activeElement === document.body)
      buttons?.[at]?.focus({ preventScroll: true })
  }, [found])

  if (found.notes.length === 0) return null

  const undo = (linked: LinkedMention) =>
    void unlinkMention(linked).catch((error: unknown) =>
      toast.error(errorText(error))
    )
  const link = async (
    other: string,
    { place }: UnlinkedMention,
    button: HTMLElement
  ) => {
    const buttons = list.current?.querySelectorAll('[data-link]') ?? []
    const at = [...buttons].indexOf(button)
    setIsLinking(true)
    try {
      const linked = await linkMention(other, place, path)
      used.current = at
      toast(t('links.linkedIn', { note: noteName(other) }), {
        action: { label: t('undo.undo'), onClick: () => undo(linked) },
      })
    } catch (error) {
      toast.error(errorText(error))
    } finally {
      setIsLinking(false)
    }
  }

  return (
    <section ref={list}>
      <h2 className="type-section px-2">{t('links.unlinked')}</h2>
      <p className="px-2 text-xs text-muted-foreground">
        {t('links.unlinkedText')}
      </p>
      {found.notes.map(({ path: other, mentions }) => {
        const name = noteName(other)
        return (
          <div
            key={other}
            className={cn(
              'mt-1.5 rounded-md px-2 py-1.5',
              next === `note:${other}` && 'bg-selected'
            )}
          >
            <button
              type="button"
              {...tip(other)}
              onClick={e =>
                openFrom(
                  { kind: 'note', id: path },
                  { kind: 'note', id: other },
                  e
                )
              }
              className="block max-w-full truncate rounded-sm text-start text-ui font-medium hover:underline"
            >
              {name}
            </button>
            {mentions.map(mention => {
              const { line, at, nth } = mention.place
              return (
                <div key={`${nth} ${at} ${line}`} className="mt-1">
                  <p className="line-clamp-4 text-xs/[18px] break-words text-muted-foreground">
                    <Parts
                      parts={mention.sentence}
                      hitClass="font-medium text-foreground"
                    />
                  </p>
                  <Button
                    data-link
                    size="sm"
                    variant="ghost"
                    // Not `disabled`: that would take the focus away.
                    aria-disabled={isLinking}
                    aria-label={t('links.linkIn', { note: name })}
                    onClick={e => {
                      if (!isLinking) void link(other, mention, e.currentTarget)
                    }}
                    className="-ms-2 h-6 px-2"
                  >
                    {t('links.link')}
                  </Button>
                </div>
              )
            })}
          </div>
        )
      })}
      {found.hasMore && (
        <Button
          size="sm"
          variant="ghost"
          onClick={onMore}
          className="mt-1 px-2"
        >
          {t('links.more')}
        </Button>
      )}
    </section>
  )
}
