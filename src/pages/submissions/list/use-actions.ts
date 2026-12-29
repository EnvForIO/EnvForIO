/**
 * What can be done with a paper from the list, for its two menus and its
 * keys: what the user would do next comes first.
 */
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  CircleCheckIcon,
  CornerUpRightIcon,
  ExternalLinkIcon,
  FileTextIcon,
  MailIcon,
  MessageSquareTextIcon,
  MoonIcon,
  SendIcon,
  Trash2Icon,
  UserIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react'
import { errorText } from '@/api/error-text'
import { useDeleteSubmission } from '@/api/submission-edits'
import { useSaveSubmissionDate } from '@/api/submissions'
import { useToday } from '@/api/tasks'
import { useDeleteAndOfferUndo } from '@/hooks/use-undo-toast'
import { notice } from '@/lib/notice'
import type { Submission, SubmissionDate } from '@/lib/tauri-bindings'
import { useUIStore } from '@/store/ui-store'
import { comingDates, short } from '../words'
import { goElsewhere } from './go-elsewhere'
import { focusStop, stopsAround } from './list-keys'
import { useSubmissionList, type Place } from './list-store'
import { openSite, webAddress } from './open-site'
import { canGoElsewhere, deedsFor, deedText, type Deed } from './steps'
import { useNote } from './use-note'

export interface Action {
  id: string
  icon: LucideIcon
  label: string
  run: () => void
  isDelete?: boolean
}

const DEED_ICON: Record<Deed, LucideIcon> = {
  ReplySent: SendIcon,
  RevisionSent: SendIcon,
  FinalSent: SendIcon,
  LetRest: MoonIcon,
  WroteToEditor: MailIcon,
  GiveCoauthor: UsersIcon,
  TakeBack: UserIcon,
}

const IN_MENU = 20 // letters of a date's name, for one line

export function useActions(s: Submission, place: Place) {
  const { t } = useTranslation()
  const openSubmission = useUIStore(state => state.openSubmission)
  const ask = useSubmissionList(state => state.ask)
  const remove = useDeleteSubmission()
  const deleteAndOfferUndo = useDeleteAndOfferUndo()
  const note = useNote(s)
  const asked = [{ id: s.id, place }]

  const open = () => openSubmission(s.id)
  const askNow = () => ask(asked)
  const goToSite = () => {
    if (webAddress(s.site) === null)
      open() // where its address is given
    else openSite(s.site, s.outcome === null ? asked : [])
  }
  const setDeleted = useSubmissionList(state => state.setDeleted)
  const deleteIt = () => {
    const next = stopsAround(`${place} ${s.id}`, s.id)[0]
    const removed = remove.mutateAsync(s.id)
    deleteAndOfferUndo(s.title, removed)
    void removed.then(
      () => {
        // Undo brings it back, and the focus with it.
        setDeleted(`${place} ${s.id}`)
        if (next) requestAnimationFrame(() => focusStop(next))
      },
      () => undefined // said already
    )
  }
  const deeds = deedsFor(s).map(deed => ({
    id: deed,
    icon: DEED_ICON[deed],
    label: deedText('did', deed, s, t),
    run: () => note.did(deed),
  }))
  // The next one only; all are ticked on the paper's page. What the venue
  // asked for is done by sending it, above.
  const saveDate = useSaveSubmissionDate()
  const today = useToday()
  const next = comingDates(s).find(date => date.kind === 'Other')
  const saveDone = ({ id, kind, name, day, dueAt }: SubmissionDate) => {
    // Promises, not mutate's callbacks: the line may be gone by then.
    const save = (doneOn: string | null) =>
      saveDate.mutateAsync({
        submissionId: s.id,
        id,
        date: { kind, name, day, dueAt, doneOn },
      })
    const failed = (error: unknown) => void toast.error(errorText(error))
    if (!today) return
    void save(today).then(
      () =>
        notice(t('submissions.list.dateDone', { name }), {
          action: {
            label: t('undo.undo'),
            onClick: () => void save(null).catch(failed),
          },
        }),
      failed
    )
  }
  const finish: Action[] = next
    ? [
        {
          id: 'done',
          icon: CircleCheckIcon,
          label: t('submissions.list.doneWith', {
            name: short(next.name, IN_MENU),
          }),
          run: () => saveDone(next),
        },
      ]
    : []
  const elsewhere = {
    id: 'elsewhere',
    icon: CornerUpRightIcon,
    label: t('submissions.list.elsewhere'),
    run: () => goElsewhere(s),
  }

  const menu: Action[][] = [
    canGoElsewhere(s) ? [elsewhere, ...deeds] : [...deeds, ...finish],
    [
      {
        id: 'open',
        icon: FileTextIcon,
        label: t('submissions.list.open'),
        run: open,
      },
      {
        id: 'note',
        icon: MessageSquareTextIcon,
        label: t('submissions.list.note'),
        run: askNow,
      },
      {
        id: 'site',
        icon: ExternalLinkIcon,
        label: t(
          webAddress(s.site) === null
            ? 'submissions.list.addSite'
            : 'submissions.list.openSite'
        ),
        run: goToSite,
      },
    ],
    [
      {
        id: 'delete',
        icon: Trash2Icon,
        label: t('submissions.list.delete'),
        run: deleteIt,
        isDelete: true,
      },
    ],
  ]
  return {
    menu: menu.filter(part => part.length > 0),
    open,
    askNow,
    deleteIt,
    goToSite,
  }
}
