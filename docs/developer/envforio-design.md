# EnvForIO design

The lasting decisions behind EnvForIO: technology, the libraries used instead of our own code, how the code is laid out and how a request flows, the development environment, and the safety line rules.

## Technical decisions

| Item                   | Decision                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name                   | EnvForIO (renamed from EnvIO): `EnvForIO` in the UI and for the repository folder, `envforio` for the npm package, the crate and `envforio.exe`. The app identifier is `io.github.envforio`. Kept from the old name so existing data and files still work: `envio.db` and the research archive's `envio-research` format tag |
| Desktop shell          | Tauri 2                                                                                                                                                                                                                                                                                                                      |
| Frontend               | React + TypeScript + Tailwind                                                                                                                                                                                                                                                                                                |
| Package manager        | npm (not pnpm)                                                                                                                                                                                                                                                                                                               |
| Drag and drop / charts | dnd-kit / uPlot or ECharts                                                                                                                                                                                                                                                                                                   |
| Backend                | Rust (comes with Tauri)                                                                                                                                                                                                                                                                                                      |
| Storage                | Local SQLite only, and Markdown files for notes; no accounts, no cloud sync                                                                                                                                                                                                                                                  |
| UI language            | English, and prepared for Simplified and Traditional Chinese and Japanese: see [i18n-patterns.md](./i18n-patterns.md). Only the interface is translated; technical terms stay English.                                                                                                                                       |
| Docs language          | English                                                                                                                                                                                                                                                                                                                      |

## Look

White blocks on a tinted ground, and room. Everything a page shows is in a block; the sidebar and the top bar lie on the ground itself. The look avoids what makes a UI read as generated: a lavender selection tint, hairlines on everything, a row of big figures over small labels, middle-dot meta strings, gradients and glass.

Where it is defined: tokens for every window in `src/theme-variables.css`, the frame (sidebar, bar, blocks) in `src/frame.css`, what pages share inside their blocks (titles, task rows, a note's column) in `src/pages.css`. The rules:

- **Blocks**: a page is one `.pane`; a page of several panes (Library, Ideas, Notes, Reader) stands as separate blocks in `.panes`, 8px apart, with a radius of 12px. **No frame** round a block, a card, a list or a group, and no box in a box: white on the ground is edge enough, in dark too, and inside a block groups are made with space and type. A pale fill is for one thing to use or to move (a field, a board card), never one fill in another nor several under each other. A 1px line only between the rows of a table or list, under tabs, and between a fixed part and what scrolls. What floats has its shadow and no line. The Monitor's tiles are such blocks, on the ground itself. A page's column is a `.page-col`. **It begins 24px from the left of its block on every page and at every width**, so a title never jumps from page to page; columns differ at the right only: 84rem for a page, `.page-item` 45rem (a paper, an article), 58rem for an idea, `.reading` about 65 characters; Calendar and Monitor take the whole width. The head and the content under it are each a `.page-col`, and the scroll area is as wide as the block, so everything ends at one edge and the scroll bar is at the block's. From 1600px Today's hours and the details are wider, so they stay beside the list.
- **Colour**: the palette is "Petrol", and all of it is in two blocks (light and dark) of `src/theme-variables.css`; components only use its tokens, so another palette is a change in one place. One accent (`--primary`) for what can be done, links, today, ticked boxes and the user's own jobs and GPUs (`--mine`); its pale tint (`--selected`, on the ground `--selected-ground`) for what is chosen; `--accent` and `--pressed` are the washes under the pointer. `--destructive` is late or failed, `--soon` due soon or needs a look, `--finished` read, done, worked; the Monitor's levels are the same three, as text (`--level-*`) and as a fill (`--level-*-fill`), and a word always stands beside them. Page icons are grey, the open page's in the accent and faintly filled.
- **The user's colours**: projects and calendars take one of eight `--data-*` tokens (`components/ColorPicker.tsx`). The database keeps hex values; `lib/user-colors.ts` turns any, also those of older palettes, into the nearest token, and the files in `api/` translate both ways. The stages of an idea are the blue scale of the paper map.
- **Contrast**: text is at least 4.5:1 on what it lies on, in light and dark, also on a chosen row. Muted text is `text-muted-foreground`, never an opacity; an old reading in the Monitor is `grayscale`. With more contrast text is 7:1, and edges and marks are 3:1; see "When the system asks for more".
- **Type**: Segoe UI Variable, its display cut for titles, YaHei for Chinese. In px at a root of 16px, on lines of whole px: 13.5 on 20 (`text-xs`; `text-2xs` on 18), 14.5 on 20 (`text-ui`, `text-sm`), 17 on 24 (section heads, `type-section`) and 21 on 28 for titles (`type-page`, `type-item`). A note's text is 17, so its title is 24 on 32 (`type-note`): a title is about 1.4 times the text under it. Weights 400 and 600. Rank by weight and colour before size. No px literals. In a list the titles are 400 and only the chosen one is 600; `IdeaCard` keeps the room of the bold title, so that choosing moves nothing.
- **Task rows** (`.task-row`): 6px over and under the text whether it has one line or two, at least 40px (32px for a subtask), so a mixed list keeps one rhythm.
- **Empty panes** are `EmptyState`: centred, its first line 38 % from the top of the block, title of 17px. It lays itself over the block; `inFlow` keeps it in its place on a page that has more, `compact` is for a list or a tile.
- **What scrolls in a dialog** is `.dialog-scroll`: it reaches into the margin by the width of the scroll bar, so fields end where the buttons do.
- **Fields**: one look for all, in pages, dialogs and settings: `--field` as a fill, no line, a ring while in use (`Input`, `Textarea`, `SelectTrigger`, `DatePicker`, `.field`, an add row at the head of a column). On a page that reads like text a field is its text until it is pointed at (`QUIET_CONTROL`, `PAGE_TEXT`). A select that filters a page is a word with an arrow (`FILTER_SELECT`).
- **Actions in words** are in the accent: `ghost` and `link` buttons do it by themselves, others take `text-primary`. Grey is only for facts, and a thing's own name (a task, a project, a machine) stays in ink also where it opens the thing. Buttons that are only an icon stay in ink.
- **Back** is the arrow in the top bar (Alt+Left) and no other. What a page has open belongs in a store and in `lib/history/places.ts`, never in `useState`. A page inside another says where it is with `BarCrumbs`.
- **Title row**: `.page-head`, the same on every page: 16px under the block's top, 32px high as the controls in it, 12px above the content. The title and what is said beside it (a date, counts) are in a `.page-title` and share a baseline; the row is centred, which puts the title's capitals level with those of the buttons.
- **Chinese**: `font-medium` is 600, because YaHei has no medium and gives its regular below 550. Chinese is never slanted (`font-synthesis-style: none`).
- **Text size**: Small, Default or Large in Preferences sets the root's font size (15, 16 or 18px) in every window, so in Default 1/16rem is a whole px and nothing falls between two. All sizes are in rem, so rows, spacing and icons follow. Code that needs px, such as the height of rows it places itself, takes it from `useScaled`. See `lib/text-size.ts`.
- **Columns**: `components/layout/Resizer.tsx` between two of them: drag, arrow keys, double click for the first width. Widths and limits are in `store/layout-store.ts`, remembered on this PC; the lists of Library and Ideas start as a share of the window. The sidebar folds to a rail of icons, by itself in a window under 1100px (`hooks/use-rail.ts`).
- **Top bar**: `components/layout/AppBar.tsx`. There is no app name in it: a page puts its tabs or its place there with `BarSlot`, so the page itself starts with its content. Empty parts need `data-tauri-drag-region`, each element for itself.
- **Motion** only helps to follow a change. The times and curves are tokens (`--move-in` 160 ms, `--move-out` 120 ms, `--slide` 200 ms, `--ease-move`, `--ease-slide` in `theme-variables.css`); code goes through `lib/motion.ts`.
  - Only `transform` and `opacity` move, never a width or a colour. The place, the focus and what a click hits are right from the first frame, and a new motion takes over from one that still runs.
  - **Blocks stand still.** A change of page changes them at once; what is in them comes from 8px away and can be read from the first frame (`arrive`): from below when the page is further down in the sidebar, from above when it is further up, from the side between the tabs of Research (`hooks/use-page-motion.ts`; pages do nothing for it). It moves the children of each `.pane`; put `data-still` on one that must not move, as a map. The Monitor's tiles, the paper map and the graph do not move.
  - **A pane slides in once**, from 2rem at its side (`slideIn`), and stands still while its content changes: the next task comes from where its row is. What leaves is a picture of it (`slideOut`); the pane itself is gone at once, so its texts are saved.
  - Light and dark fade as one picture in every window (`lib/theme-class.ts`), the only view transition: one holds back the next page by its own work (a calendar 400 ms instead of 170) and takes no clicks.
  - Folding the sidebar is at once; on opening, its names arrive. Menus and dialogs have the same times.
  - Rows that move in a list glide for 180 ms (`hooks/use-glide.ts`: a ref on the list, `data-glide` with the id on each row), but not in the first 400 ms of a list, when its page may still be moving. No fade on the rows of a list. Not on Monitor's lists, whose order changes with each reading, nor on the Library's.
  - With reduced motion nothing moves. Animations in code have to ask (`isStill`); `App.css` only stops those in CSS.
- **Control heights**: 28px inside rows, 32px in a toolbar (`size="sm"`, `size="icon-sm"`, `Segmented`, `FilterChip`), 36px for form fields and search (`Input`, `DatePicker`, `.field`); they are not mixed in one row. A select takes its height from `size`, not from an `h-` class. At most one button in the accent per region; the others are a pale fill (`outline`) or plain (`ghost`).
- **Glass** (`.glass`, 92 % solid, 94 in dark) is the material of the control layer: the palette, and the card of the paper picked on a map. It leaves every text readable over anything. Nothing else has it.
- **Corners and heights**: 4px for ticks and chips, 8px for controls and rows, 12px for blocks and what floats. Two shadows: `--float` (menus, popovers, toasts) and `--float-high` (dialogs). Dialogs are 420px (a question), 560px (a form) or 720px (a table) wide.
- **Parts after Astryx** (Meta's design system, MIT; the code is ours): `ui/tabs`, `ui/banner` (a notice in a page), `ui/empty` (an empty pane: what, why, next step), `ui/progress-bar`, toasts and tooltips in the opposite of the page's colours.
- **Brush**: the logo (`components/Wordmark.tsx`), the tick and the cross (`CheckIcon`, `XIcon` in `components/marks.tsx`, not Lucide's) are strokes of a brush. No text is: it is hard to read when small. The Reader, the mini mode's own buttons and the window's buttons keep theirs.
- **Bare icons** (a star, a cross in a row) are an `IconButton` (`src/components/IconButton.tsx`): it looks like the icon alone, takes clicks on 28px and has a tip and a name.
- **Tips**: one tooltip per window, `components/ui/tips.tsx`. A control has one through `title` on a `Button`, `label` on an `IconButton`, or `{...tip(text, keys)}` (`lib/tip.ts`) on anything else; not the browser's `title`. It also shows the whole text of whatever `truncate` or `line-clamp-*` cuts off, so that needs no `title`; `data-no-tip` turns it off. A button that is off for a known reason takes `whyDisabled`, not `disabled`.
- **Hover cards**: `components/ui/hover-card.tsx`, one card for a group of things, only to read. Used for a GPU (`components/monitor/GpuCard.tsx`) and for a link in a note (`pages/notes/LinkCard.tsx`, which only looks things up and never calls `followLink`).
- **Fields that can be wrong**: `useDraft` (saves by itself) and `useField` (in a form) take a check from `lib/checks.ts`; `FieldInput` shows what is wrong under the field and keeps the text. Nothing that cannot be read is sent to Rust. Estimates are read by the same rules on both sides, tested with `src-tauri/src/domain/duration_cases.json`.
- **Copying one value**: `CopyButton`. In a menu, a toast says it.
- **Unknown is not none**: until a machine has answered, Monitor says that it is being read or shows its last reading as such (`components/monitor/readings.ts`). "No GPU is free" is only said once every machine has answered. When none answers, one block says why (`silence.ts` turns ssh's words into what to do) and the blocks that would know nothing are not shown.
- **Small window** (under 1150px): the sidebar is a rail. Check 1000x700 with Large.
- **Lists**: every list is flat rows, without boxes: hover is a 5% wash, the selected row `bg-selected`, both reaching a little past the text. Board cards have a pale fill because they are dragged, finished ones have none, and both select the same way. In task rows, the estimate and the date sit in aligned columns at the right (`TaskRow`); subtasks are indented behind a grey rule, and the arrow that folds them hangs in the margin; the star shows on hover unless set. By keyboard a list is one Tab stop (`useTabStop` in `SortableTasks`) and the row has the keys (`useRowKeys`); buttons inside a row have `tabIndex={-1}` and their action a key or a place in the menu.
- **Dates**: `lib/day-label.ts` is the only place that writes a day or a time (an ast-grep rule sees to it). A day is `shortDay`: Today, Tomorrow, Yesterday, a weekday within the next week, else `Dec 27`; `fullDay` is its tooltip, and the title where a page or a dialog is about that day. `DayText` is both in one. Times are `15:07` without seconds (`clock`, `moment` with the day when it is not today), ranges `Dec 27 to Jan 3` (`dayRange`); in a sentence they go through `inText`. No year within about half a year. A typed day is read by `lib/read-day.ts`, in `DatePicker` and at the end of a title.
- **Task edits** go through `useSaveTask` (one field on the newest row, see `api/saves.ts`), ticking through `useSetDone` (with its Undo message), changes to several picked tasks through `useManyActions` (one command, one undo; what is picked is in `store/picked-tasks-store.ts`), and add fields through `TaskAddRow`, which reads a day and an estimate off the title (`read-title.ts`) and always shows what it read.
- **Task details** (`TaskDetailsPane`) are a pane beside the list from 1200px, only on the task lists and projects, and lie over every other page; `frame.css` decides, not code.
- **Adding**: one row, `components/AddRow.tsx` (a + and a text field), wherever a list takes new items: over a line above tasks, as a grey field at the head of a column.
- **Scrolling lists**: use `components/FitScrollArea.tsx` where rows hold long titles. The plain `ScrollArea` grows to its longest line, so titles do not truncate and the right side is cut off. `components/ListDetail.tsx` is the list beside the selected item for papers added by hand. A list that can have thousands of rows puts only those in sight in the page (`pages/papers/LibraryList.tsx`). Its rows are as high as their title, one line or two; `row-tops.ts` measures the text to know where each one starts.
- **Item pages** read like a page, not a form (`PaperDetail`): the title is a borderless text area that grows, then the properties as `components/PropertyRow.tsx` lines (a muted name in a fixed column, its value as text), then the parts. Controls in those lines take `QUIET_CONTROL` (`components/quiet-control.ts`): their outline shows on hover, on keyboard focus and while open. An empty value says "Add ..." or "None".
- **An idea's page** (`pages/ideas/IdeaDetail.tsx`) has all of an idea on one page. The facts are one line of text controls (`IdeaFacts`, look in `fact.ts`). A part is a `Part` with an `AddLine` and a `Rest` (`Part.tsx`): it is there when it has something or its line is open, else it is a word in the `Missing` row. Everything is read before the page shows (`use-idea-parts.ts`), so no part pushes another down. A link into it is `openIdea(id, section)`: the page scrolls to that part once and sets `ideaSection` back to null (`use-page-place.ts`, which also keeps where each idea was left). A text waiting in an add line is kept by `hooks/use-kept-text.ts`. Buttons that take a row away hang in the margin, so the ends of all rows line up.
- **Window**: opens at 1360x830, at least 1000x700, and never larger than the screen's work area (`preventOverflow`). The size is set in every `src-tauri/tauri*.conf.json`, because a platform file replaces the whole window list. After the first run the window-state plugin restores the last size instead.
- **Today and to plan**: today's tasks are `tasks::query::list(MyDay)` and those to plan `tasks::schedule::unscheduled`, for the sidebar, the tray, My Day, mini mode and the calendar. Count with `topTasks` or `countOpen` (`pages/tasks/nest.ts`): a subtask counts with its task.
- **Ticks**: a task's is the circle `components/TaskCheck.tsx`; the square `Checkbox` is for steps, note lines and options in dialogs.
- **Undo** (`service/undo`): undoing gives the opposite change, whose id (`Undone.back`) is what Redo undoes. The message always names what it was about (`use-undo-toast.ts`). One that cannot be undone says why, and what to do first (`refusals.rs`): what breaks a rule of the database is found before it is tried, for its own words help nobody.
- **Day strip** (`pages/plans/DayStrip.tsx`) beside My Day: the day's available time as a column, a block per project's share of today's safety line and per other task in My Day with an estimate or a time slot, tasks too short for a name as one block, the free time left white, and a dark rule with the available time ("6h") where the day runs out. How that is drawn is worked out in `day-blocks.ts`; the number is over the list.
- **Switches**: `components/ui/segmented.tsx` on native radio buttons for every one-of-a-few choice; many filters are chips (`FilterChip`), on the page or, above the idea list, in a menu.
- **Calendar days**: a task is its title after a ring in the project's color or the due mark, without a fill; only what lasts all day is a filled bar, and in the hours of a week everything is a block. Long titles take a second line while the day has room. Days show as many events and tasks as fit, what is done last, and the rest behind "+3 more" (`pages/calendar/DayItems.tsx`).
- **The week as hours** (`pages/calendar/week/`): what is where is worked out in `lay-out.ts`, with tests. The numbers of the hours stand in the page's margin, so the days stay under the weekday names. A dragged task's length is kept in `dragged.ts`, as a page cannot read what a drag carries before the drop.
- **Calendars from outside** (`domain/ics/`, `service/calendars/`): a file's own text is kept (`calendars.source`, without what is never read), because the file may be gone and repeating events must go on; `files::go_on` works its dates out anew once a week. A date is known again by its `key`: the UID, and for one of several its first planned start. That is how a newer file replaces the calendar an older one is in, and how a task (`tasks.event_key`) follows its event. Reading is lenient (a broken event is named, the others stay) and bounded: 30 MB, 20,000 events and dates, 6 seconds of counting repeats. Because a panic ends the app, `no_file_is_too_odd` feeds it damaged files. A new property to read goes into `component.rs` and into the list of what is kept in `keep.rs`.
- **Meetings and the day's time**: `CapacityTable` (`service/capacity`) is the one place that takes meetings off a day, so every number agrees. `on` is what is left, `busy_on` what was taken, to be said beside it.
- **Overview pages** (Research, Stats): the numbers are one sentence (`Summary` in `components/ui/ledger.tsx`), and sections open with a title and space, not a rule. Stats sits in one column capped at `max-w-5xl`.
- **Charts** (`pages/stats/`): every bar column has a faint track, so an empty period still reads as a chart, with one line saying it is empty; today's column is in the solid accent and keeps its label. The year heatmap fills the width, with month and weekday labels and a less-to-more key. Label placement and heatmap levels are in `chart-layout.ts`, with tests.
- **Monitor** has two views. Both are titled Monitor; the switch names them. Machines is coloured by load (green, yellow, red) in its blocks, curves and bars; a figure, and the bar of a store, is red only for a trouble. Load never makes a status: "Needs attention" is heat, full memory or a full drive (`troubles` in `components/monitor/machine.ts`). The line under both titles comes from `summary` with `tally`, the one count of in use, held and free. Runs shows what is free and every GPU before the user's runs. Runs is coloured by whose a GPU is: the accent is the user's, grey someone else's, hatched held without computing, green free; its rules are in `components/monitor/jobs/facts.ts`.
- **Paper map** (`pages/papers/map/`): the rules for closeness are in `domain/paper_map`, the layout in `layout.ts`. It runs to its end before the first paint and starts from fixed places, so the same map always looks the same. It moves only to show a change: papers grow out of the centre when a map opens, glide to their new places when another paper becomes the centre, and light up under the pointer. With reduced motion it changes at once. It is drawn on a canvas in its own card and keeps its own colours (`--map-*`). The picture is hidden from screen readers; the lists beside it do all it does.
- **What draws a map** is in `components/map/` and knows nothing of papers or notes: it takes a `Picture` (dots, lines, who gets a name) and has the moving (`scene.ts`), drawing (`draw.ts`), names (`labels.ts`, `captions.ts`) and pointer (`stage.ts`). The paper map and the graph each make a `Picture` of their own data (`picture.ts` in both). It has to stay under 7 ms a frame with 2,300 dots and 6,000 lines: look things up through `grid.ts`, draw and name only what is near sight, and keep what is pointed at out of the components that make the picture.
- **Notes side by side** (`pages/notes/row/`): what is open is one value, `noteRow` in `ui-store.ts`, with its rules in `store/note-row.ts`; `notePath` follows from it (the note in use) and is never set alone. How many are whole, how wide and where is arithmetic on the row and the room (`spots.ts`), so it is stored nowhere else and Back needs only the row. `scene.ts` says what stays, comes and goes, `NoteRow.tsx` draws it.
  - Widths change once, at the start, then only `transform` moves. A new note is drawn out of sight first and the row waits for it (150 ms at most), as drawing 20,000 words takes longer than a frame. Measured with notes of 20,000 words, 290 formulas, tables and images: one frame of 14 to 28 ms at the start, then 7 ms each at 144 Hz.
  - The words at the top, or the link that was clicked, stay at their height when lines get another length (`note-editor/preview/width.ts`); CodeMirror alone keeps only the paragraph. Beside another note, lines are as long as they will be with all strips there (`--lines`), so they stay the same while the row grows.
  - Editors stay mounted under their strips: cursor, scroll place and undo are the editor's own. A rename must not change the key of a block (`keys.ts`) or of its editor (`moveEditors` in `api/notes.ts`).
  - The link to what is open beside is tinted by a rule on `data-to`, not by the editor. A card never shows what a commit says, only commit, branch and the number of changed files.
  - `RowPanel` is a `.pane`; its strip has `data-still`. The row never slides with a change of page: the first scene stands still.
- **Graph of the notes** (`pages/notes/graph/`, `service/notes/graph.rs`): made anew from the notes in memory each time, with names from the database; nothing is stored. First the notes, then the database, never both at once. A deleted idea, paper or run is not in it, a note not written yet is one dot by its name. Where dots rest is worked out in `arrange.ts`, for more than 250 of them in a worker, from places that follow from each dot's id: the same folder gives the same picture. From 400 linked dots on, groups are found first (`groups.ts`) and laid out apart, or all is a ball, and a long line is paler than a short one. Hiding a kind moves nothing. The list has the focus on arrival and when what had it is gone (`use-arrival-focus.ts`). Notes are in the accent, the other kinds in `--data-*` colours (`kind-colours.ts`), and the words below the picture are legend and filter in one. Below a radius of 2.1 px on screen a dot has no name until one zooms in, except those with the most links (10 to 20).
- **Job alerts** are off until switched on for a server. With no window watching, `desktop/monitor.rs` reads once a minute only the servers with alerts on and a job still running; whether a job has ended is decided in `domain/job_end.rs`, and a failed reading never counts. On other servers only the jobs with a title are followed (`note_job`), with the readings an open Monitor makes anyway, and nothing notifies when they end.
- **A request for free GPUs** (`service/machines/card_request.rs`) is one JSON value in `settings`, so there is at most one and it survives a restart. While it waits, `desktop/monitor.rs` reads its servers once a minute together with those of the job alerts (`wanted`), never twice. When the cards count as free is decided in `domain/free_cards.rs`: two minutes in a row, on one server, and any error starts the two minutes again. `components/monitor/jobs/wish.ts` answers at once what an open Monitor shows free already. Only SSH machines are asked.
- **A run's name** is `runTitle` (`components/monitor/jobs/run-title.ts`) wherever a run is shown: what it is testing, else its script and start. A command's arguments are never read into the app (`domain/linux_monitor/own.rs`), and its folder only when it is a Git repository.
- **The code of a run** (`RunCode`) is what Git said of its folder when EnvForIO first saw it. The script asks beside its loop, once for each new program of this account's own, so Git can neither hold up a reading nor break one: the answer is one piece with marks of its own, which can come in the middle of any line and is cut out of it (`domain/linux_monitor/code.rs`). It is written to the `jobs` row once (`keep_code`) and never again, with the time it was read, and the page says that time. No Git, no commit or no answer: nothing is shown, not an empty line. `commit_before` (`service/machines/earlier.rs`) compares only runs of one script from one folder. All words are in `components/monitor/jobs/run-code.ts`.
- **An ended run to answer** is `EndedRun` (`components/monitor/jobs/EndedRun.tsx`) with `useEndedJobs`, in Monitor and on My Day; there is no second answer form.
- **What earlier runs say of a run** (`service/machines/earlier.rs`): the idea it may be for, whether it was unusually short (`domain/usual_run.rs`) and whether its commit is another are worked out on reading and never stored. Only that the user wants no idea on a run is (`idea_declined`), so a suggestion taken off does not return.
- **Results of runs** are columns of the `jobs` row (`service/machines/records.rs`), written one field at a time (`JobChange`), so a text saved late cannot undo a choice. Deleting an idea only clears the connection. A job that is no longer followed (machine removed, backup restored) is deleted unless the user wrote on it; then it stays with `followed = 0`, and the next reading that shows it takes it up again. Switching alerts off drops the running jobs without words and goes on with the others. Text fields for runs are `components/monitor/jobs/RunText.tsx`, which also saves when its row goes away while typing.
- **The start of My Day** (`pages/tasks/day-start/`): news since the user last worked, where they stopped, and the day's number. "Last worked" is the last use of the main window before a night (`domain/use_times.rs`): the app lives in the tray, so neither its start nor its window tells. Clearing a run there sets `jobs.off_my_day` and leaves Monitor alone. A moved deadline is one a download changed (`service/conferences/moved.rs`), not any difference. Where writing stopped is kept as the words before that place, not as a position (`domain/notes/last_words.rs`): the text may change elsewhere.
- **Submissions elsewhere in the app** (`pages/submissions/around/`): every line about a paper comes from `list_submissions` and `get_submission_news`, and its words from `submissions/words.ts`, so all places say the same. What is due comes one by one from `dueItems` (`due-items.ts`): what the venue asks for now (`needs`), and each open date the user added (`openDates` in `submissions/dates.ts`), so a paper can have several. On My Day and the calendar a deadline stands on the day to finish on, and its text says the hour; one without an hour has the whole day and is late the day after. On the overview the end of the row is the deadline itself ("Thu 04:00", `dueLabel`), said once, and the day to finish on is under it. Only a date of the kind Other is ticked on My Day (**Done**): the others are done by noting that they were sent. My Day has at most four lines (`MyDayLines`): the first two things to do (`toDo`: what can still be met today or tomorrow, then late, without a date, within 7 days), what to look at, one project to ask about: a conference's after its deadline, a journal's after the user's target date, and that only for an idea. It asks when a paper is planned there since before that day, or when a hand has put the idea there, and no paper was sent there (`news::is_waited_for`, `projects::unasked`). What a coauthor has (what the venue asks for, not the user's own dates) is on the calendar and the overview, but is never amber or red on the calendar and never on My Day. An idea's status is only ever offered (`offerFor`), on its page until answered and once in a message; Done waits until no date is open either. "Not yet", the calendar's switch and offers turned down are kept on this PC (`kept.ts`). The sidebar has no mark for it: only the task lists have a count there, and Monitor, with runs to answer, has none either.
- **Messages about a paper** go once they are no longer true: `noticeWhile` (`around/told.ts`) takes a test on the list of submissions, and `useSubmissionNotices` asks it whenever the list is read anew. An acceptance stays up for a minute, so use it, not `notice`, for what a step did.
- **Where a paper goes next** (`list/PlanNext.tsx`, `service/submissions/planning.rs`): a plan is a project for the paper's idea. A conference is picked in the project's dialog, a journal is typed, with an optional target date; either joins the project that is there. Project, idea and the step `Planned` are one command (`plan_next_venue`) and one Undo. The step keeps the project's id, so a plan follows its project when that is renamed or moved. The choice stays open below it: `needs` is hidden only while there is a plan, so without the project the paper asks again. In History only the last plan can still be one; the others "Was planned for". `plan.rs` alone says which paper is planned for where (`of_papers`): the list, planning, sending on and My Day ask it. A step `Planned` holds its idea in the project (`submission_events.idea_id`, migration 0039), unless a hand had put it there; an idea is where the newest step that holds it says, else where a hand put it (`ideas.home_id`), and a move by hand ends what earlier steps held (`ideas.home_step`). So deleting a step only asks again where the idea is (`let_go`), and undo does so after plans were undone out of their order (`settle`). The project and its tasks are never deleted with a step. A step from before 0039 holds nothing, so its idea stays; `submissions.is_plan_deleted` then says that being there is no plan of this paper. An Undo that would bring back a step but not its plan, for the idea was moved by hand since, is refused (`check_plan`).
- **Submissions in mini mode** (`pages/duo/papers/`): counts, order and dates come from the page (`list/tally.ts`, `words.ts`); only the short form is its own (`short-next.ts`). The title has its line alone at every width, the venue and what is next stand under it, and the role dots have a column of 18px, so all titles begin at one edge. It lies on the desktop, where others see it: a paper's line never has a decision, a score only if the user wants it, and of what a venue asks for the day, not the name; that is in the tip. Tasks and Month are as they were.
- **The head of the small card** (`pages/duo/CardHead.tsx`) is one line at every width from 240px, with every tab in it and the day whole; only a day with its year puts the tabs on a second line there. What gives way is in `head-fit.ts`, in this order: the names of Submissions and GPUs, the words "Back to today", the names of Tasks and Month, the air round the signs. A new tab or button goes in there, not beside it.
- **Cards in their own windows** (`desktop/cards/`, `pages/duo/OwnCard.tsx`): each of mini mode's four can be taken out and put back; `CardBody` is the same in both. A window exists only while its card is out, closing it in any way puts the card back (written down only after 10 seconds: whoever ends EnvForIO from outside asks its windows to close first), and neither mini mode nor the main window hides it. Where one may stand is decided in `domain/card_place.rs`: always whole on a screen that is there. A card whose screen is away stands on the main one, but the place it was left at is kept until the user moves it. Mini mode goes through the same rule (`beside_main` in `duo.rs`). Each window has a web process of its own (about 40 MB a card), on purpose: a page that is busy does not hold up the others. They stay open for days beside the main window, so what a card shows must follow changes made elsewhere (`tasks-changed`, `machines-changed`, `storage`) and a new day. In mini mode a picked day stays until another is picked, as before.
- **The GPUs card** (`pages/duo/gpus/`) takes what is free and whose a run is from `jobs/facts.ts`. It never starts the reading once a second: `useGlanceFeed` asks for one every 30 seconds (`Pace::Glance` in `desktop/monitor.rs`), and any window with Monitor open makes it once a second for all. A reading is current for 90 seconds; an older one is grey, has its time and is not counted.
- **Asking and keeping** (submissions, `NoteStep.tsx` and the small forms on a paper's page): the answers to one question are equal chips and none of them sends; under them stand only the fields of the chosen one, then one **Save**. A popover with a button keeps only by the button or Enter: a click outside closes it and keeps the draft for the next opening, Escape drops it. One with nothing but numbers saves on leaving. One region has one filled button: while the question is open, that of the bar is quiet.
- **The bar at the head of a paper** has a row for each thing to do, with its own actions beside it, so that no button is about something else than the words before it.
- **Marks in a paper's dates**: a ring of 16px is for what the user does and can be ticked, a dot of 8px for a day of the venue. Size and colour never say "next" by themselves, and a date that is missing is not amber: amber is soon, red late.
- **Submission dates on the calendar** (`around/marks.ts`, `MarkChip`): a paper plane in the place of a task's ring, no fill, before events and tasks, so that a full day hides them last. In the hours of a week they are on top, not blocks: they take no time. A submission's own open task on the day to finish replaces the mark there; the mark of a deadline at night is then on the day it ends, and one that ends the same day gives its hour to the task (`hourOn`), so nothing stands twice and the hour is always seen. They are not counted, dragged, ticked or exported, and mini mode does not have them.
- **How long today is** is worked out in one place, `domain/today_hours.rs` with `service/plans/hours.rs`: the safety line's shares plus the tasks of My Day the line does not know. The number over the list and the day strip both read it. What could wait is tried out with the whole calculation, because the safety line fills room with other work.
- **The machines on My Day** (`pages/tasks/day-start/MachinesLine.tsx`) show what was read anyway, with the time of the oldest part (`components/monitor/jobs/glance.ts`); they never start a reading.
- **Notes** has two cards: the tree and search, and the note in a column of about 72 characters with **Linked from** at its right, which is not there when no note links here and goes below the note in a narrow window. The title is as large as a first heading in the text.
- **Version history** (`pages/notes/history/`) takes the place of all the notes that are open; the tree stays. The chosen version is at the start, the list with the cross at the end; in a window narrower than 720px they take turns, and Escape goes back one step. Which note it is of is `historyOf` in `notes-store.ts`: it follows a rename, and goes with another note or page. The notes stay on the page below, `inert`, so they are as they were afterwards, and a restored version is put into the note's own editor. New and old words are told by a color and by a line below or through them.
- **No middle dots** joining facts: commas in a phrase, separate spans with space for two facts.
- **Access**: one focus ring for every control (`App.css`); text can be selected except in chrome; checkboxes and radios are native inputs; `::selection`, `scrollbar-color`, `accent-color` and `color-scheme` follow the theme.
- **Checks**: `npm run dev` opens the frontend in a browser at localhost:1420 with the backend mocked (`src/dev/browser-mock.ts`, answers recorded into the git-ignored `src/dev/fixture.local.json`), so the skills' checkers can run on it.
- **Preferences**: a name and what it does at the start, its control at the end of the same line (`SettingsField`).

### When the system asks for more

`src/system-settings.css` acts only when the system asks for more contrast, for solid surfaces or for a contrast theme; the everyday look is not decided there. It changes tokens first and adds rules only where a token cannot do it. There, and only there, blocks, fields and what floats get an edge.

- A surface is written solid and gets its transparency only under `(prefers-reduced-transparency: no-preference)`, because the web view of macOS does not know that setting.
- In a Windows contrast theme the colours are the system's, and shadows and gradients are gone. A `div` or `span` without text is there for its colour (a dot, a bar) and keeps it, so do not draw a mark any other way.
- For new parts: `.track` on what a bar runs in, `.heat` on a block of a heat map, `.segment-on` on the chosen one of a home-made switch; what floats without a Radix popper goes into the list of floating parts there. Never tell a state by its colour alone.
- With reduced motion (`App.css`) nothing moves or spins, and nothing is said by motion only.

## Words

One word for one thing, in the app, its messages and the user guide. Short sentences, sentence case, American spelling, no exclamation marks. A button says what it does ("Delete phase"), an empty list says the next step, and an error says what to do. Not every name in the code follows (`Job`, `Module`, `OpenTodo`, `Preferences`): these are the words on screen.

| Say                                                 | For                                                                         | Not                        |
| --------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------- |
| task                                                | anything to do, also one that belongs to an idea                            | todo, to-do                |
| subtask                                             | a task under a task                                                         | child, step                |
| step                                                | a line of an idea's checklist                                               | subtask                    |
| phase                                               | a part of a project, with or without an end date                            | module                     |
| project, idea, paper                                | the three things that hold work, thoughts and reading                       |                            |
| idea states                                         | Spark, Researching, In progress, Writing, Submitted, Done, On hold, Dropped | other names for them       |
| active idea                                         | one that is Researching, In progress or Writing                             | being worked on            |
| unfinished idea                                     | one that is not Done or Dropped                                             | open idea                  |
| run                                                 | one start of a script of the user's, going or ended                         | job                        |
| program                                             | anything on a GPU, whoever started it                                       | process, job               |
| machine                                             | anything Monitor reads: this PC, WSL or a server                            | host, node                 |
| server                                              | a machine reached over SSH                                                  | SSH host                   |
| GPU                                                 | a graphics card                                                             | card                       |
| alerts                                              | the notifications when a run ends                                           | reminders                  |
| due date                                            | when a task must be done                                                    | deadline                   |
| deadline                                            | when a project, idea or conference round closes                             | due date                   |
| late                                                | past either of them; "Overdue" only as a project's state                    | over                       |
| plan, do on                                         | to give a task a day, and that day                                          | schedule                   |
| available time                                      | the hours of a day the user can work                                        | daily time, capacity       |
| safety line                                         | the project work needed today to be on time                                 | quota, daily goal          |
| done, finish                                        | the state, and what one does                                                | complete                   |
| important                                           | marked with the star                                                        | flagged, starred           |
| pin                                                 | kept at the top of a list                                                   | favorite                   |
| delete                                              | the thing itself goes                                                       | remove                     |
| remove                                              | it leaves this place and lives on elsewhere                                 | detach, disconnect, unlink |
| add to an idea                                      | tie a run or a paper to an idea                                             | connect, link              |
| link                                                | an address, or `[[` in a note                                               |                            |
| connect                                             | only for Zotero                                                             |                            |
| rebuttal due, response letter due, camera-ready due | the names of dates, as venues call them (`kindName`)                        | reply date                 |
| decision                                            | what the venue decided, in its own words: "Major revision"                  | result, status             |
| recommendation                                      | what one reviewer advises: "Weak accept"                                    | decision                   |
| note the status                                     | what the user does after looking at the site                                | update, check, sync        |
| R1, R2                                              | the first, the second revision the venue has                                | round 1, version 2         |
| mark ... as sent                                    | the button; "sent" alone is a state                                         | submit, done               |
| submission                                          | one paper at one venue; sent on, it is a new one                            | entry, manuscript          |
| venue                                               | a conference or journal                                                     | outlet                     |
| publisher                                           | whose site it was sent through: OpenReview, IEEE                            | platform, portal           |
| open site                                           | open that site in the user's browser                                        | portal, sync, check now    |
| noted                                               | what the user says the site said, with its day                              | updated, synced            |
| reply                                               | the answer to reviews                                                       | rebuttal, response         |
| final version                                       | what is sent after acceptance                                               | camera-ready               |
| turned down                                         | in a sentence; the outcome is Rejected                                      | failed, lost               |
| Settings                                            | the dialog behind Ctrl+,                                                    | Preferences                |
| Quick add                                           | the small box from Ctrl+Shift+.                                             | quick pane, quick capture  |
| mini mode                                           | the small window with today's tasks                                         | Todo Duo, sticky, widget   |
| card (of mini mode)                                 | Tasks, Month, Submissions or GPUs, in mini mode or in its own window        | widget, panel, gadget      |
| search                                              | Ctrl+K                                                                      | command palette            |
| image                                               | a file in a note                                                            | picture                    |

Dates are in the interface's language: `Jan 15` or `1月15日`, and `14:05` with 24 hours (see "Dates"; notes that EnvForIO writes have the English of `day::written`). Errors from Rust are texts in `locales/` too, whole sentences with a capital; a path stands in quotes. What SQLite or the network library says goes to the log, not to the user.

## What we do not build ourselves

Rule: the project skeleton and general capabilities come from mature open-source projects; only logic specific to EnvForIO is written by us.

**Skeleton**: the community template `dannysmith/tauri-template` (copied in from commit `8e0db1e` and renamed to EnvForIO).

- MIT, single maintainer. It fits the main-window shape:
  - Collapsible, resizable left and right sidebars around a main area: the three panes above
  - A floating window opened by a global shortcut: becomes quick capture, and is the example for other small windows
  - Built in: i18n, preferences, theme synced across windows, command palette, type-safe Rust–TS bridge (tauri-specta), shadcn/ui, Zustand, TanStack Query, test and lint tooling
  - Differences: cross-compiled builds are NSIS installers, not the template's default `.msi`, and the template's auto-updater is not used. It uses npm, like EnvForIO.
  - Not in the template: SQLite (`rusqlite`), tray and autostart (official Tauri plugins)
- The alternative, the official scaffold `create-tauri-app` (React + TypeScript + Vite), maintained by the Tauri team, gives only a minimal skeleton.

**Ready-made libraries** (candidates; check licence and maintenance when each is adopted):

| Need                                                                              | Use                                               |
| --------------------------------------------------------------------------------- | ------------------------------------------------- |
| UI components                                                                     | shadcn/ui (Radix + Tailwind)                      |
| State and data fetching                                                           | Zustand, TanStack Query                           |
| i18n                                                                              | i18next, react-i18next                            |
| Drag and drop, kanban                                                             | dnd-kit                                           |
| Month / week calendar                                                             | FullCalendar or Schedule-X                        |
| Heatmaps, trends, monitor charts                                                  | ECharts                                           |
| Local database                                                                    | Rust `rusqlite` (SQLite), accessed only from Rust |
| Tray, autostart, window position, global shortcut, single instance, notifications | Official Tauri plugins                            |
| Blur and acrylic window effects                                                   | `window-vibrancy` (maintained by the Tauri team)  |
| Local CPU, memory, disk, network, processes                                       | Rust `sysinfo`                                    |
| GPU                                                                               | `nvidia-smi` or Rust `nvml-wrapper`               |
| SSH                                                                               | Rust `russh`                                      |
| RSS parsing                                                                       | Rust `feed-rs`                                    |
| Markdown and LaTeX rendering                                                      | `react-markdown` + KaTeX                          |
| The recycle bin                                                                   | Rust `trash`                                      |
| Paper metadata from DOI / arXiv                                                   | Crossref and arXiv public APIs                    |
| Laying out a graph                                                                | `d3-force`, drawn on our own canvas               |
| The user's own paper library                                                      | Zotero's local API, read only                     |

## Directory structure

The layout follows the modular, interface-first style of HoPGoldy's and LokiSharp's projects. The top level keeps the community template's layout.

### Influences

| Source                              | Pattern borrowed                                                                                                                                                                                                                                                      | Licence                   |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| HoPGoldy `cube-diary` / `cube-note` | One folder per backend module, `controller` only handles requests, `service` holds logic; data shapes defined once and shared by frontend and backend; modules wired together in one place; `docs/how-to-build-a-new-module.md` gives fixed steps for adding a module | GPL-3.0, ideas only       |
| HoPGoldy `tiny-translator`          | A single `index.html`; each window picks its view by URL; window code in `src/windows/`                                                                                                                                                                               | None declared, ideas only |
| LokiSharp `CatallaX`                | A data source as one interface with several implementations, chosen by a factory; one repository class per table; project rules fixed in `AGENTS.md`                                                                                                                  | MIT                       |
| LokiSharp `workerd-manager`         | Rust layered as schema / migrations / service / API; queries and mutations kept apart; tests next to the code                                                                                                                                                         | MIT                       |

### Layout

**Naming follows LokiSharp.** Split by layer first (`api` / `service` / `entity` / `domain` / `providers`), then one file per resource inside each layer, with the same name for a resource in every layer. Rust uses snake_case; collections are plural (`tasks`), a single table is singular (`task`); migrations are numbered with a description. Frontend file names follow the template's conventions.

```
EnvForIO/
├─ AGENTS.md              Project rules, for humans and AI
├─ docs/
│  ├─ userguide/         How to use the app
│  └─ developer/         How the code is built (this file and the pattern guides)
├─ index.html             The only HTML entry, shared by all windows
├─ locales/en.json        UI strings, English only
├─ src/                   Frontend: display and interaction only
│  ├─ main.tsx            Picks a window from windows/ by URL (?window=main | quick-pane | duo-capsule | duo-card | card-gpus ...)
│  ├─ windows/            One folder per window; only assembles pages: main/  quick-pane/  duo/
│  ├─ api/                The only way to call the backend; mirrors backend api/: tasks.ts  projects.ts ...
│  ├─ pages/              Pages: tasks/  projects/  calendar/  research/  ideas/  papers/  notes/  reader/  monitor/  stats/  duo/ ...
│  ├─ components/         Shared UI pieces (layout/, preferences/, monitor/ ...); ui/ is generated by shadcn
│  └─ lib/  hooks/  store/  services/  i18n/   lib/bindings.ts is generated from Rust, never edited by hand
└─ src-tauri/             Backend: all business logic and data
   ├─ migrations/         Append only: 0001_initial_schema.sql, 0002_projects.sql ...
   └─ src/
      ├─ main.rs  lib.rs  bindings.rs (the command list for tauri-specta)
      ├─ config.rs        AppState: database connection, undo stack
      ├─ errors.rs        Shared error type (AppError)
      ├─ db/              Opening SQLite and running migrations
      ├─ api/             Commands the frontend can call, one file per resource; request/response only
      │  └─ tasks.rs  projects.rs  plans.rs  ideas.rs  papers.rs  calendar.rs  stats.rs  monitor.rs  feeds.rs ...
      ├─ service/         Business logic, one folder per resource; the only layer that writes SQL
      │  └─ tasks/
      │     ├─ mod.rs
      │     ├─ query.rs     Reads
      │     └─ mutation.rs  Writes
      ├─ entity/          One file per table: task.rs  project.rs  idea.rs ...
      ├─ domain/          Pure computation, no database, with tests: safety_line.rs  day.rs  ics/ ...
      ├─ providers/       External data sources
      │  └─ monitor/
      │     ├─ base.rs      Trait and shared data shapes
      │     ├─ factory.rs   Builds the implementation for the selected target
      │     ├─ local.rs  remote.rs (WSL and SSH)  targets.rs
      │     └─ nvidia.rs    NVIDIA readings through NVML
      ├─ desktop/         Desktop features outside business logic: tray.rs  duo.rs  monitor.rs  job_notice.rs  refresh.rs
      └─ commands/        Commands kept from the template: preferences, quick pane, recovery, notifications
```

Tests sit next to the code (`#[cfg(test)]` modules, using an in-memory database from `db::open_in_memory()`).

`desktop/` and the frontend folder names are not from LokiSharp (his repositories have no equivalent); they are EnvForIO's own.

### How a request flows

Example: ticking a task as done.

1. The UI calls `completeTask(id)` in the frontend `api/tasks.ts`
2. That calls the generated `lib/bindings.ts`; the types come from Rust, so a mismatch fails to compile
3. Rust `api/tasks.rs` receives the call and hands it to `service/tasks/mutation.rs`
4. `mutation.rs` marks the task done, records the actual time, then calls `domain/safety_line.rs` to recompute
5. The result is written to SQLite

### Rules

- **Define interfaces once.** Request and response shapes live in Rust `api/`; TS types are generated, like the shared schema in HoPGoldy's projects.
- **Do not skip layers.** `api` only handles requests and never writes SQL; SQL appears only in `service`; `domain` only computes and never touches the database; `providers` are called only from `service`.
- **The frontend only displays.** All business computation is in Rust, including the safety line, so the main window and every small window always show the same numbers.
- **Only Rust touches the database**, with `rusqlite`, not `tauri-plugin-sql`. SQLite is the single source of truth, except for notes, which are the user's own files (see `data-persistence.md`); the frontend stores no business data.
- **Schema changes only through new migration files**; never edit existing ones.
- **Remote monitoring details stay inside their provider.** SSH and WSL specifics live only in their implementation files; the UI sees one shared data shape.
- **Strict types.** TS strict mode, no `any`; Rust passes clippy.
- **Same name for a resource in every layer.** To change "tasks", look for the `tasks` / `task` files in each layer.
- **Only one `index.html`**, shared by every window.
- **No separate Rust crates or npm packages.** Naming follows `workerd-manager`, but it splits each layer into its own crate; EnvForIO uses folders until compile times make splitting worthwhile.

## Development environment

- **No Rust, gcc, MSVC or any other compiler toolchain on Windows.** Everything lives in WSL (Ubuntu 24.04).
- **Code lives in the WSL filesystem**: `~/EnvForIO`, reachable from Windows at `\\wsl.localhost\Ubuntu-24.04\home\<you>\EnvForIO`. Not on a Windows drive, because WSL access to Windows drives is slow and hurts builds, installs and hot reload.
- In WSL: Node with npm, Rust through rustup (the version is pinned in `rust-toolchain.toml`), build-essential, curl, wget, file, libssl-dev, llvm, pkg-config, git. WSLg and running Windows programs from WSL must both work.
- Also needed in WSL:
  - Tauri Linux dependencies: `libwebkit2gtk-4.1-dev` (2.52.6), `libxdo-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`
  - Cross-compiling for Windows: `nsis`, `lld`, `clang`, Rust target `x86_64-pc-windows-msvc`, `cargo-xwin` 0.23.1
  - The Tauri CLI is installed per project with npm, not globally
- `clang-cl` is not required: the cross-compile, including SQLite's C code, works through `cargo-xwin` without it. If a dependency with C code errors, install `clang-tools` or add a `clang-cl` link to `clang`.
- rustup in WSL comes from snap and has no `~/.cargo/env`, so the npm scripts do not source it.
- `cargo-xwin` lives in `~/.cargo/bin`, which is not on PATH; link it into `~/.local/bin`.
- Nothing to install on Windows; WebView2 ships with Windows 11.
- `sudo` in WSL needs a password, so system packages are installed by hand.
- How Windows builds are produced:
  - Day to day: cross-compile an exe in WSL with `cargo-xwin` and run it on Windows. Tauri marks this experimental, and it only produces NSIS installers.
  - Releases: the Windows runner on GitHub Actions. macOS builds will go the same way later.
- Windows window behaviours (transparency, linked windows, edge triggers) cannot be tested in a WSL Linux window, so the cross-compiled exe is the main way to verify them.

## Safety line algorithm

The rules the implementation follows (written from scratch for EnvForIO):

1. **Only work days count.** A day with available time set to 0 is a rest day and gets no share. Someone who never set it has every day as a work day.
2. **Work back from the plan date.** Plan date = deadline − buffer days. Once today is past the plan date, the target falls back to the real deadline.
3. **A project's daily need** = remaining hours ÷ work days from today (or the start date, if the project has not started) to the target. Remaining hours = sum of task estimates − hours done. For an overdue project, everything left is due today.
4. **Level across projects (on by default).** Process projects from earliest end date; cut remaining work into 15-minute chunks and place each on the day with the lightest total load that is still under that day's available time, within the project's own start and end. Only when every day is full does a chunk go to the relatively least crowded day, allowing overflow.
5. **Earliest deadline first (off by default).** When on, the earliest project uses only the first 70% of its window, the second earliest the first 85%.
6. **Today's line is frozen in the morning.** The first open each day records how much each project needs today; finishing work does not lower the line; only changing the plan recomputes it. The next day compares it with what was actually done.
7. **What counts as done.** Only tasks placed in a project and given an estimate count.
