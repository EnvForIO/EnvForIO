/** How the user judges a run, in the order offered, and each one's dot. */
import type { Outcome } from '@/lib/tauri-bindings'

export const OUTCOMES: Outcome[] = ['Worked', 'Failed', 'Unclear']

export const OUTCOME_COLOR: Record<Outcome, string> = {
  Worked: 'var(--finished)',
  Failed: 'var(--destructive)',
  Unclear: 'var(--muted-foreground)',
}
