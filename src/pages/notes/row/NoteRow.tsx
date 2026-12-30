/**
 * The notes open side by side. A link opens its note at the right of the one
 * it is in, and the row slides along; what has no room becomes a strip with
 * its title. In a narrow window one is shown and the bar has the others.
 *
 * What is open is in `ui-store.ts` (`noteRow`), what the row looks like in
 * `scene.ts`, the keys in `use-row-keys.ts`.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { EditorHandle } from '@/components/note-editor'
import { noteName } from '@/lib/note-path'
import { nameOfThing, type NoteRow as Row } from '@/store/note-row'
import { useUIStore } from '@/store/ui-store'
import { NoteView } from '../NoteView'
import { setUsed, takeByKey } from './focus'
import { forgetClicked } from './open-in-row'
import { RowCrumbs } from './RowCrumbs'
import { RowPanel } from './RowPanel'
import type { Panel, Scene } from './scene'
import { isNarrow } from './spots'
import { ThingPanel } from './ThingPanel'
import { useCardTitle, type Card } from './use-card-title'
import { useRowKeys } from './use-row-keys'
import { useScene } from './use-scene'
import './row.css'

const SHOWN_FOR = 900 // ms, that one asked for again is tinted
const SAME_CLICK = { ms: 350, px: 6 }

export function NoteRow() {
  const stage = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<number | null>(null)
  // Before the first paint, and with every step of a window that is dragged.
  useLayoutEffect(() => {
    const box = stage.current
    if (!box) return
    const measure = () => setRoom(box.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  const row = useUIStore(state => state.noteRow)
  const onClickCapture = useSingleClicks()

  return (
    <div ref={stage} className="note-row" onClickCapture={onClickCapture}>
      {room !== null && row.items.length > 0 && (
        <Blocks row={row} room={room} stage={stage} />
      )}
    </div>
  )
}

/** The second click of a double click may meet something else, as the blocks
 *  have moved on under the pointer. */
function useSingleClicks() {
  const last = useRef({ at: 0, x: 0, y: 0, name: '' })
  return (e: React.MouseEvent) => {
    if (e.detail === 0) return // by keyboard
    const { clientX: x, clientY: y, timeStamp: at } = e
    const { noteRow } = useUIStore.getState()
    const name = noteRow.items.map(nameOfThing).join('|')
    const before = last.current
    last.current = { at, x, y, name }
    const isSame =
      at - before.at < SAME_CLICK.ms &&
      Math.hypot(x - before.x, y - before.y) < SAME_CLICK.px
    if (!isSame || name === before.name) return
    e.preventDefault()
    e.stopPropagation()
  }
}

function Blocks({
  row,
  room,
  stage,
}: {
  row: Row
  room: number
  stage: React.RefObject<HTMLDivElement | null>
}) {
  const { scene, onReady } = useScene(row, room)
  const { isSettled } = scene
  const narrow = isNarrow(room, scene.sizes) && scene.row.items.length > 1
  useRowKeys(stage, scene)

  useEffect(() => {
    if (isSettled) forgetClicked()
  }, [isSettled])

  const found = useUIStore(state => state.noteFound)
  const clearFound = useUIStore(state => state.clearNoteFound)
  useEffect(() => {
    if (found === null) return
    const timer = setTimeout(clearFound, SHOWN_FOR)
    return () => clearTimeout(timer)
  }, [found, clearFound])

  return (
    <>
      {narrow && <RowCrumbs row={scene.row} />}
      {scene.panels.map(panel => {
        const { key, item } = panel
        const shared = {
          panel,
          scene,
          isFound: found === nameOfThing(item),
          onReady: () => onReady(key),
        }
        return item.kind === 'note' ? (
          <NoteBlock key={key} {...shared} path={item.id} hasBar={!narrow} />
        ) : (
          <CardBlock key={key} {...shared} card={item} />
        )
      })}
    </>
  )
}

interface BlockProps {
  panel: Panel
  scene: Scene
  isFound: boolean
  onReady: () => void
}

/** What a block has to know of the row, and its focus. */
function useBlock({ panel, scene, isFound }: Omit<BlockProps, 'onReady'>) {
  const box = useRef<HTMLElement>(null)
  const editor = useRef<EditorHandle | null>(null)
  const { row, places, sizes, isSettled } = scene
  const { item, width, look } = panel
  // One that is coming has its index in the row to be.
  const index = look === 'here' ? panel.index : null
  const nextItem = index === null ? undefined : row.items[index + 1]
  const isUsed = index === row.at
  const { goInRow, closeInRow } = useUIStore.getState()
  const go = () => {
    if (index !== null) goInRow(index, { from: places.from, to: places.to })
  }

  // The focus goes with the one in use, unless the hands are elsewhere, in
  // the tree for example. One seen for the first time is there to be read:
  // its keys only scroll.
  const wasUsed = useRef(false)
  useEffect(() => {
    if (!isUsed) return
    const isKnown = wasUsed.current
    wasUsed.current = true
    const { activeElement: at, body } = document
    const block = box.current
    const focus = (toWrite: boolean) => {
      if (editor.current) return editor.current.focus(toWrite)
      block
        ?.querySelector<HTMLElement>('[data-scroll]')
        ?.focus({ preventScroll: true })
    }
    const isFree = at === body || block?.parentElement?.contains(at)
    if (isFree && !block?.contains(at)) {
      block?.toggleAttribute('data-by-key', takeByKey())
      focus(isKnown)
    }
    return setUsed(() => focus(true))
  }, [isUsed])

  return {
    editor,
    next: nextItem && nameOfThing(nextItem),
    onClose: row.items.length > 1 ? () => closeInRow(item) : undefined,
    frame: {
      box,
      panel,
      isFound,
      isSettled,
      editor,
      strip: sizes.strip,
      via: nextItem?.via,
      onStrip: go,
      onUse: () => {
        if (!isUsed && width !== null) go()
      },
    },
  }
}

function NoteBlock({
  path,
  hasBar,
  onReady,
  ...block
}: BlockProps & { path: string; hasBar: boolean }) {
  const { editor, next, onClose, frame } = useBlock(block)
  const isAsked = useUIStore(state => state.notePath === path)
  return (
    <RowPanel {...frame} title={noteName(path)}>
      <NoteView
        path={path}
        isInUse={isAsked}
        hasBar={hasBar && isAsked && block.panel.index !== null}
        next={next}
        editorRef={editor}
        onReady={onReady}
        onClose={onClose}
      />
    </RowPanel>
  )
}

function CardBlock({ card, onReady, ...block }: BlockProps & { card: Card }) {
  const { t } = useTranslation()
  const { next, onClose, frame } = useBlock(block)
  const title = useCardTitle(card)
  return (
    <RowPanel {...frame} title={title ?? t(`notes.row.kind.${card.kind}`)}>
      <ThingPanel
        card={card}
        title={title}
        next={next}
        onReady={onReady}
        onClose={onClose}
      />
    </RowPanel>
  )
}
