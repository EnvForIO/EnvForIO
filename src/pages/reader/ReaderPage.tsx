/**
 * The RSS reader: feeds on the left (paste a feed or a
 * site's address to add one; right-click to remove), their items in the
 * middle with cover images, newest first, and the selected item on the
 * right. In a narrow window the feeds are folded away behind a button.
 * Opening an item marks it read. Feeds refresh on start and every
 * three hours.
 */
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  AlertCircleIcon,
  CheckCheckIcon,
  Loader2Icon,
  PanelLeftIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  useAddFeed,
  useFeedItems,
  useFeedSync,
  useFeeds,
  useMarkFeedRead,
  useRefreshFeeds,
  useRemoveFeed,
  useSetFeedItemRead,
} from '@/api/feeds'
import { errorText } from '@/api/papers'
import { DayText } from '@/components/DayText'
import { FieldNote } from '@/components/FieldNote'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import { formatDate } from '@/lib/day-label'
import type { FeedItem } from '@/lib/tauri-bindings'
import { cn } from '@/lib/utils'
import { navCountClass, navItemClass } from '@/components/layout/nav-item'
import { Segmented } from '@/components/ui/segmented'
import { inputProps, useField } from '@/hooks/use-field'
import { checkFeed } from '@/lib/checks'
import { useWindowWidth } from '@/hooks/use-window-width'
import { ItemView } from './ItemView'
import { useGrowing } from '@/hooks/use-growing'
import { isEnter } from '@/lib/keys'
import { EmptyState } from '@/components/ui/empty'
import { tip } from '@/lib/tip'

export function ReaderPage() {
  const { t } = useTranslation()
  useFeedSync()
  const { data: feeds = [] } = useFeeds()
  const [feedId, setFeedId] = useState<number | null>(null)
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const { data: items = [] } = useFeedItems(feedId, unreadOnly)
  const { count, end } = useGrowing(`${feedId} ${unreadOnly}`, 50)
  // Until the user chooses: folded in a narrow window.
  const [shownFeeds, setShownFeeds] = useState<boolean | null>(null)
  const isWide = useWindowWidth() >= 1200
  const showsFeeds = shownFeeds ?? isWide
  const add = useAddFeed()
  const remove = useRemoveFeed()
  const refresh = useRefreshFeeds()
  const markAll = useMarkFeedRead()
  const setRead = useSetFeedItemRead()
  const [address, setAddress] = useState('')
  const field = useField(address, setAddress, checkFeed)
  const noteId = useId()

  const totalUnread = feeds.reduce((sum, f) => sum + f.unread, 0)
  const item = items.find(i => i.id === selected) ?? null

  const subscribe = () => {
    if (address.trim() === '' || add.isPending || !field.commit()) return
    add.mutate(address, {
      onSuccess: feed => {
        setAddress('')
        setFeedId(feed.id)
      },
    })
  }

  const open = (i: FeedItem) => {
    setSelected(i.id)
    if (!i.isRead) setRead.mutate({ id: i.id, read: true })
  }

  return (
    <div className="panes">
      {showsFeeds && (
        <aside className="pane flex w-60 shrink-0 flex-col gap-2 px-2 pt-(--page-top) pb-2">
          <div className="page-head -mb-0 ps-3">
            <h1 className="flex-1 type-page">{t('reader.title')}</h1>
            <Button
              size="icon-sm"
              variant="ghost"
              title={t('reader.refresh')}
              disabled={refresh.isPending || feeds.length === 0}
              onClick={() =>
                refresh.mutate(undefined, {
                  onError: e => toast.error(errorText(e)),
                })
              }
            >
              {refresh.isPending ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                <RefreshCwIcon className="size-3.5" />
              )}
            </Button>
          </div>
          <div className="field gap-2">
            {add.isPending ? (
              <Loader2Icon className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
            ) : (
              <PlusIcon className="size-3.5 shrink-0 text-muted-foreground" />
            )}
            <input
              {...inputProps(field, noteId)}
              onKeyDown={e => isEnter(e) && subscribe()}
              placeholder={t('reader.addPlaceholder')}
              aria-label={t('reader.addPlaceholder')}
              className="min-w-0 flex-1 bg-transparent text-ui outline-none placeholder:text-muted-foreground"
            />
          </div>
          <FieldNote id={noteId} className="break-words">
            {field.problem
              ? t(field.problem)
              : // What the address led to, until another is typed.
                add.variables === address && add.error && errorText(add.error)}
          </FieldNote>
          <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
            <FeedButton
              label={t('reader.all')}
              unread={totalUnread}
              active={feedId === null}
              onClick={() => setFeedId(null)}
            />
            {feeds.map(f => (
              <ContextMenu key={f.id}>
                <ContextMenuTrigger asChild>
                  <div>
                    <FeedButton
                      label={f.title}
                      unread={f.unread}
                      error={f.error && errorText(f.error)}
                      active={feedId === f.id}
                      onClick={() => setFeedId(f.id)}
                    />
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onSelect={() => markAll.mutate(f.id)}>
                    <CheckCheckIcon />
                    {t('reader.markAllRead')}
                  </ContextMenuItem>
                  <ContextMenuItem
                    variant="destructive"
                    onSelect={() => {
                      remove.mutate(f.id)
                      if (feedId === f.id) setFeedId(null)
                    }}
                  >
                    <Trash2Icon />
                    {t('reader.remove')}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            ))}
          </nav>
          {feeds.length === 0 && (
            <p className="text-xs text-muted-foreground">{t('reader.empty')}</p>
          )}
        </aside>
      )}

      <section className="pane flex w-85 shrink-0 max-[1150px]:w-75 flex-col">
        <div className="flex items-center gap-1 p-2">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={t('reader.toggleFeeds')}
            title={t('reader.toggleFeeds')}
            aria-pressed={showsFeeds}
            onClick={() => setShownFeeds(!showsFeeds)}
          >
            <PanelLeftIcon />
          </Button>
          <Segmented
            value={unreadOnly ? 'unread' : 'all'}
            options={[
              { value: 'all', label: t('reader.everything') },
              { value: 'unread', label: t('reader.unread') },
            ]}
            onChange={v => setUnreadOnly(v === 'unread')}
            label={t('reader.showLabel')}
          />
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto"
            onClick={() => markAll.mutate(feedId)}
          >
            <CheckCheckIcon />
            {t('reader.markAllRead')}
          </Button>
        </div>
        <div className="list-pad flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-2">
          {items.length === 0 ? (
            <EmptyState compact title={t('reader.noItems')} />
          ) : (
            items.slice(0, count).map(i => (
              <button
                key={i.id}
                type="button"
                onClick={() => open(i)}
                className={cn(
                  'list-row flex w-full shrink-0 gap-3 py-2 text-start hover:bg-accent',
                  selected === i.id && 'bg-selected hover:bg-selected'
                )}
              >
                {i.image && (
                  <img
                    src={i.image}
                    alt=""
                    loading="lazy"
                    className="h-12 w-16 shrink-0 rounded object-cover"
                  />
                )}
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span
                    className={cn(
                      'line-clamp-2 text-sm leading-snug',
                      i.isRead ? 'text-muted-foreground' : 'font-medium'
                    )}
                  >
                    {i.title}
                  </span>
                  <span className="flex gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{i.feedTitle}</span>
                    <DayText
                      date={formatDate(new Date(i.dateMs))}
                      className="shrink-0"
                    />
                  </span>
                </span>
              </button>
            ))
          )}
          {items.length > count && <div ref={end} />}
        </div>
      </section>

      <div className="pane min-w-0 flex-1">
        {item ? (
          <ItemView key={item.id} item={item} />
        ) : (
          <EmptyState
            title={t('reader.pick')}
            description={t('reader.pickHint')}
          />
        )}
      </div>
    </div>
  )
}

function FeedButton(props: {
  label: string
  unread: number
  active: boolean
  error?: string | null
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      {...tip(props.error ?? undefined)}
      className={cn(navItemClass(props.active), 'w-full')}
    >
      <span className="min-w-0 truncate">{props.label}</span>
      {props.error && (
        <AlertCircleIcon className="size-3.5 shrink-0 text-destructive" />
      )}
      {props.unread > 0 && (
        <span className={navCountClass()}>{props.unread}</span>
      )}
    </button>
  )
}
