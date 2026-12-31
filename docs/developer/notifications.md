# Notifications

## Toasts

In-app toasts use Sonner. The main window renders one `<Toaster position="bottom-center">` in `src/components/layout/MainWindow.tsx`, themed from `useTheme()`. Most code calls Sonner directly:

```typescript
import { toast } from 'sonner'

toast.error(errorText(error)) // failed mutation
toast(t('undo.done', { what: label })) // src/hooks/use-undo-toast.ts
```

A message with an action, or about something that ended, is a `notice()` (`src/lib/notice.ts`) instead: ten seconds by default, which do not run while the window is behind another one or the pointer or the focus is on it. Give an `id` where one message should replace the last.

```typescript
notice(t('undo.deleted', { title }), {
  action: { label: t('undo.undo'), onClick: () => undo(change) },
})
```

Translate the text (see [i18n-patterns.md](./i18n-patterns.md)). For failures, see [error-handling.md](./error-handling.md).

## `notify()` Helper

`src/lib/notifications.ts` exports `notify(title, message?, { type, native, duration })` and the shortcuts `notifications.success/error/info/warning`. `CommandContext.showToast` uses it. With `native: true` it calls `commands.sendNativeNotification` (Rust, `src-tauri/src/commands/notifications.rs`, `tauri-plugin-notification`) and falls back to an error toast if that fails.

The plugin is called from Rust only, so the webview needs no `notification` permission.

## When a Job Ends

The main window words the notification (`src/api/jobs.ts`; its title is the run's, see `run-title.ts`) and `src-tauri/src/desktop/job_notice.rs` shows it with the job's id attached. A click comes back through the plugin's `on_action` as the `open-job` event, which opens Monitor at that job. On Windows the plugin reports a click only while the notification is on screen, not from the notification centre.

## Submission Reminders

`src-tauri/src/desktop/submissions.rs` looks every minute for what `service/submissions/reminders.rs` has to say: 48 and 12 hours before a deadline (the evening before when that is at night), at 09:00 the day before and on the day for a date without an hour ("tomorrow" is dropped once that day has come), and from 09:00 on the day to look at a venue's site. Dates the user added count like deadlines while the paper is at the venue, by their name. It works from the saved dates alone. What was said is kept in the `settings` table under `submission_reminders`, by the submission's `created_at`, so each is said once, also after sleep, a restart or a change of the time zone: the keys hold the moment of the deadline, not its local hour (`tests/walk.rs`). A change runs inside `while_changing`: what is past already as the user writes the date is not said, but what came due before the change still is. Several make one notice, and none has a paper's title. A click sends `open-submission` with the id, or `null` when there are several.

## The Focus

A message with a button never costs the user their place (`src/lib/notice-focus.ts`, for all messages): by mouse its buttons do not take the focus, by keyboard (Alt+T) the focus is back where it was before the button does anything, and also when the message goes by itself. So an `onClick` needs no `focus()` of its own; what it opens may take the focus and keeps it.
