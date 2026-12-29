/** What the search (Ctrl+K) can do with submissions: go to them, add one. */
import { PlusIcon, SendIcon } from 'lucide-react'
import type { AppCommand } from '@/lib/commands/types'
import { useUIStore } from '@/store/ui-store'
import { useSubmissionDialog } from '../dialog-store'

export const submissionCommands: AppCommand[] = [
  {
    id: 'open-page-submissions',
    labelKey: 'submissions.title',
    descriptionKey: 'research.title',
    icon: SendIcon,
    group: 'pages',
    keywords: ['go to submissions'],
    execute: () => useUIStore.getState().openSubmission(null),
  },
  {
    id: 'add-submission',
    labelKey: 'submissions.around.add',
    descriptionKey: 'submissions.title',
    icon: PlusIcon,
    group: 'pages',
    execute: () => useSubmissionDialog.getState().open(),
  },
]
