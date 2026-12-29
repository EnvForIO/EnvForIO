/**
 * The dialog that adds a submission: whether it is open, and what is known
 * already. Any page opens it with `useSubmissionDialog.getState().open({...})`;
 * the dialog itself is in the main window.
 */
import { create } from 'zustand'
import type { NewSubmission } from '@/lib/tauri-bindings'

export type SubmissionPrefill = Partial<NewSubmission>

interface SubmissionDialog {
  prefill: SubmissionPrefill | null // null: closed
  open: (prefill?: SubmissionPrefill) => void
  close: () => void
}

export const useSubmissionDialog = create<SubmissionDialog>(set => ({
  prefill: null,
  open: (prefill = {}) => set({ prefill }),
  close: () => set({ prefill: null }),
}))
