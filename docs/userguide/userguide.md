# EnvForIO User Guide

EnvForIO is a desktop app for researchers. It covers tasks, planning back from deadlines, research ideas and papers, conference deadlines, calendars, a feed reader, and monitoring of your machines and GPU servers. It runs on Windows. Everything is stored locally in `%APPDATA%\io.github.envforio\envio.db`, except your notes, which are files in a folder you choose.

## Getting around

The left sidebar has the task lists (My Day, Important, Tasks) and Calendar; Research (with its Overview, Ideas and Library tabs), Notes and Reader; then Monitor and Stats. Your projects are listed below them, and Settings is at the foot. The magnifier at its top opens the command palette.

The button at the top of the sidebar folds it to a row of icons. Drag the gap beside the sidebar, or between two columns in Ideas, Library and Notes, to make them wider or narrower; a double click there brings the first width back. EnvForIO remembers the widths on this PC.

Preferences → Appearance has the colour theme and the **Text size**: Small, Default or Large, for all windows.

Clicking a task opens its details on the right. Closing the window hides EnvForIO to the tray; to quit, use the tray menu's **Quit EnvForIO**. Right-click the tray icon for the tray menu: the running timer with a stop button, **My Day** with its open tasks, **Quick add task**, **Show EnvForIO**, **Mini mode** and **Quit EnvForIO**. Preferences → General → **Launch at login** starts EnvForIO hidden in the tray when you sign in, and **Open EnvForIO on** picks the page it starts with (My Day unless you change it).

| Shortcut     | Action                                                                        |
| ------------ | ----------------------------------------------------------------------------- |
| Ctrl+K       | Command palette: open a page, project or note by name, or run a command       |
| Ctrl+,       | Preferences                                                                   |
| Ctrl+1       | Fold the left sidebar to icons, or open it                                    |
| Ctrl+2       | Show or hide the details pane                                                 |
| Ctrl+J       | Today's note                                                                  |
| Ctrl+Z       | Undo the last task change or deletion (outside text boxes)                    |
| Ctrl+Shift+. | Quick pane: write a task or an idea from anywhere (changeable in Preferences) |

Right-clicking empty space does nothing. In text boxes, or on selected text, right-click still gives cut, copy and paste.

## Tasks

- **My Day**: what you are doing today. It holds the tasks planned for today, the tasks due today, and overdue tasks that are still open. At the top are a line about your servers, if you added any (jobs running and ended, GPUs free, and when that was last read; click it to open Monitor), today's safety line and a line of note for the day. At the bottom, **To schedule** lists open tasks with no day to do them on.
- **Two dates per task**: **Do on** is the day you plan to work on it, **Due** is its deadline. A task shows on both days everywhere: My Day, Todo Duo, the calendar and the heatmap. "Add to My Day" sets **Do on** to today. A task you planned for a day and did not finish goes back to **To schedule** the next day; it does not move to today by itself.
- **Important**: flagged tasks.
- **Tasks**: every task that is not in a project. Filters at the top narrow it down:
  - **All** (the default), **With deadline** (open tasks with a due date, soonest first) or **Done** (most recent first).
  - The project picker: **Not in a project** (the default), **All projects**, or one project.
- **Order**: drag a task up or down to reorder My Day, Important, Tasks (under **All**) or a project module. **With deadline** and **Done** are sorted by date. Ctrl+Z undoes it.
- **Quick capture**: start a title with a time and it becomes the task's time slot. Examples: `14:00-15:00 group meeting`, `9:30 call`.
- **Quick pane**: Ctrl+Shift+. opens a small box over any app. Type a task and press Enter to add it to My Day. Press Tab, while typing or before, to save an idea instead; it goes to Research, Ideas. The box starts on Task, unless text you have not saved is still in it. If saving fails, it stays open and says why.
- **Details pane**: title, subtasks, timer, My Day, flag, pin, the Do on and Due dates, estimate (`45m`, `1h30m`, `1.5h`) and note. A task that came from an idea shows **Todo of idea …**; click it to open the idea.
- **Subtasks**: break a task into smaller ones under **Subtasks** in the details pane, with an optional estimate. A subtask is a full task: click it to give it its own Do on and Due dates, estimate or timer, and **Subtask of …** takes you back to the parent. Subtasks go one level deep, and have no pin: they keep their place under the parent.
  - In lists they sit under their parent, indented; the chevron folds them. A subtask that is in a list without its parent (planned for today, say, in My Day) shows the parent's name.
  - Finishing the parent finishes its open subtasks. Deleting it deletes them.
  - **Time**: the parent's estimate is a budget, like a phase's. Subtasks with an estimate count their own; those without share what is left of the parent's. A subtask with no dates of its own follows the parent's, and is not listed in **To schedule** (its parent is). A parent with no estimate counts its subtasks' total.
- **Timer**: the play button on a task row starts it (starting another stops the first). Stopping adds the time to the task. **Did part of it** finishes the part you did and moves the rest to the next work day.
- **Task menu**: right-click a task (in a list, a project or its board) to open it, add it to My Day, flag, pin or finish it, or delete it (with its subtasks).
- **Undo**: Ctrl+Z undoes the last change. The Undo button that appears after deleting something brings back that very thing: a task, an idea, a step, link, todo, problem or log entry of an idea, a paper or a project module. An idea comes back with its steps, notes, log, todos and papers. Undo keeps the last 50 changes until EnvForIO closes.
  - Undo never removes work done after the change: subtasks, recorded time and later edits stay. If a new task has been used since, undo leaves it; delete it instead.
  - If a change cannot be undone, EnvForIO says why, and the next Ctrl+Z goes on with the change before it.
  - A deleted paper that you have added again comes back without the DOI or arXiv id the new one has; the message says so.
  - A deleted task whose timer was running comes back with the timer stopped and its time up to the deletion recorded.

## Todo Duo (mini mode)

The float button at the top right (or **Mini mode** in the tray menu) shrinks EnvForIO into a small sticky: a capsule with today's progress and a pin, and a card under it. Drag either one to move both. The capsule's expand button, or a click on the tray icon, brings the window back.

The card has two tabs:

- **Todo**: the day's tasks, with an add box that plans the new task for that day.
- **Month**: the month calendar.
  - **Shading**: how full each day is, comparing the time of the tasks scheduled on it with the time you have that day. Blue means room left, yellow nearly full, red over (or work planned on a rest day).
  - **Dots**: deadlines that day (projects and tasks due, so a conference project's deadline and abstract too).
  - **Click** a day to list it below and to set the Todo tab to it.
  - **Double-click** a day to open the main calendar there.

Preferences → Appearance sets the sticky's material, font and text size; its text also follows the text size of the whole app.

## Projects and the safety line

- **Project menu**: right-click a project in the sidebar to open, edit or delete it. Deleting asks first and removes the project's tasks too.
- **New project** (the + next to Projects): template, name, colour, start date, deadline, **Finish early** days, and the project's phases.
  - **Conference paper**: type the conference's name and pick one of its open rounds. The list comes from ccfddl's open list of computer-science conference deadlines (CCF ranks included); it is downloaded the first time and again when it is a week old. Picking a round sets the name and the deadline (the paper deadline, in your local time), and the abstract deadline becomes a task. A conference that is not on the list: leave it out and set the deadline yourself.
  - **Journal paper**: the same phases; the deadline is optional.
  - **Proposal (开题)**: literature review until −30 days, proposal until −7, presentation until the deadline.
  - **Grant** and **Thesis**: start with their modules, without dates.
  - **Blank**: starts empty.
- **Phases**: a module with an end date is a phase. A paper's phases are experiments until 21 days before the deadline, writing until 7 days before, and revise and submit until the deadline. The dialog shows them with their dates; change, add or remove them before creating. On the project page, each module has its end date and budget next to its name.
  - The safety line plans a phase's tasks between the end of the phase before it and its own end, so experiments are not spread over the writing weeks.
  - A **budget** (e.g. `40h`) is the time you expect the phase to take. Its tasks without an estimate share what the estimated ones leave of it, and a phase with no tasks yet counts its whole budget until it ends. So you can plan before every task is estimated.
- **Project page**: dates, progress, today's share of the safety line and a health badge. A conference project also shows its round: a countdown to the paper deadline, the abstract and paper deadlines in your local time (the conference's own time zone on hover) and the website. If ccfddl later moves the deadline, the page says so; **Use the new deadline** updates the project (it never changes by itself). The switch at the top right toggles between two views:
  - **Health**: the worst phase decides it, and the badge says which ("needs 12h a day for phase Method, ending Sun, Nov 22"). **On track**, **Tight** (needs over 80% of your available time), **Behind** (needs more than your available time or more than 24 hours a day, or a phase ended with work left), **Overdue** (past the deadline), **Done**, **Not estimated** (no tasks, or open tasks without estimates or budgets), or **Daily time not set** (EnvForIO cannot judge until you set your available time; **Set daily time** opens it).
  - **List**: tasks grouped by module, each with an add row that takes a title and an estimate. **Add a module** is at the bottom.
  - **Board**: To do / Doing / Done. Drag cards between the columns. Starting a task's timer moves it to Doing. Moving a card to Done completes it, and moving a card back to To do stops its timer.
- **Available time**: set per weekday in Preferences → Planning (0 = rest day). On the calendar, right-click a day to change it for that date only.
- **Safety line**: each morning EnvForIO works out how much of each project's estimated work to do today, so that each phase finishes by its end and the rest by the plan date (the deadline minus the finish-early days). It spreads the work over your work days.
  - A task's own dates come first: a task with **Do on** today or later is asked for on that day, and a task **Due** before its phase or project ends is planned up to its due date. A **Do on** day that passed with the task unfinished no longer counts.
  - My Day shows the line, your streak, yesterday's shortfall and a 14-day load forecast with each day's hours. When today asks more than your available time (or more than 24 hours), the line turns red and lists the projects and phases causing it.
  - Phases that end on the same day share their days.
  - Estimates are adjusted by how long tasks really take once you have timed a few.
  - Preferences → Planning sets the day start, levelling, and "earliest deadline first". A new day starts at midnight; if you often work past midnight, set the day start later (04:00, say) and that late work counts for the day before.

## Calendar

- **Views**: month or week, with **To schedule** on the right.
- **Scheduling**: drag a task onto a day to plan it for that day, or back onto **To schedule** to take its day away. A task also shows on its due day, with a due marker.
- **Busy days** show what has room, what is done last. **+3 more** opens the whole day; its tasks can be dragged from there too.
- **Day dialog**: double-click or right-click a day to add a task, write the day's note, or set its available time.
- **Export**: writes the month or week on screen as CSV (for Excel) or ICS. Project pages export the same way.
- **Calendars**: subscribes to read-only calendars from ICS links, such as Outlook / Office 365 or a course timetable.
  - In Outlook, go to Settings → Calendar → Shared calendars → **Publish a calendar**, then copy the ICS link.
  - Events show in their calendar's colour above the tasks; hover for the time and place.
  - Calendars are downloaded when EnvForIO starts and every hour. Each one can be hidden, removed, or refreshed now.
  - The links stay on your computer.

## Stats

- **Stats**: week, month or year, covering:
  - tasks done, time tracked, completion rate and active days
  - a trend chart
  - time per project
  - your weekly rhythm
  - the completion heatmap and project progress

  In Year view, **Year in review** saves a share card as an image.

## Research

One sidebar entry with three tabs: **Overview**, **Ideas** and **Library**.

- **Overview**: these sections:
  - counts of unfinished ideas, open todos, open problems and papers to read
  - ideas by status, and the ideas in progress
  - upcoming deadlines from ideas, projects, tasks, and ideas' target conferences (the next open round; once that edition has a project, the project's deadline stands for it)
  - open todos and problems

  **Export JSON** saves all ideas and papers to one file.

- **Ideas**: each idea has a status (Spark → Researching → In progress → Writing → Submitted → Done, or On hold or Dropped), a priority, a pin, tags, a target venue and a deadline.
  - **Filters**: the two menus above the list, **All** (every idea, pinned, unfinished or one status) and **Tag**. They work together; the cross beside a tag shows all tags again. New tags are made in the tag menu.
  - **Inside an idea**: the title, a description and its properties, which you edit by clicking them. The pin at the top right keeps an idea first in the list. Below are the tabs:
    - **Progress**: an 8-step checklist and links.
    - **Todos**: tasks with optional due dates. They are real tasks, so they show in My Day, Tasks (with deadline, all projects), the calendar and the heatmap.
    - **Notes**: Markdown with LaTeX.
    - **Problems**: each with its solution.
    - **Log**: dated entries, and the results of runs you connected to the idea (see Monitor).
    - **Papers**: papers from the library attached to the idea. Click a title to open the paper in the Library.
  - **Project link**: link an idea to a project and its todos become that project's tasks, so they count toward its safety line once estimated.
  - **Target conference**: if the idea's venue is a conference on ccfddl's list (for example MICCAI), the idea shows its next deadline. **Plan submission** opens the new-project dialog for that round; the project it makes is linked to the idea. This is also how to keep an eye on a conference you have not committed to yet.
- **Library**: your Zotero library, once you click **Connect**. EnvForIO only reads; nothing in Zotero changes.
  - **Before connecting**: Zotero 10 or newer must be open, with **Settings > Advanced > Miscellaneous > Allow other applications on this computer to communicate with Zotero** ticked. If something is missing, the page says what to do.
  - **Sync**: EnvForIO reads My Library and all your group libraries, and only when you click **Connect** or **Sync** (or pick "Sync with Zotero" in Ctrl+K), never by itself. The time of the last sync is beside the button, and afterwards what changed. In between you see the last copy, also when Zotero is closed.
  - **Finding papers**: on the left My Library and each of your group libraries, with their collections and the same numbers as in Zotero (the button beside the search hides that column). To include the collections inside a collection, turn on **Show items from subcollections** in the **...** menu. A paper in several libraries is once in **All papers**, with one status and one set of notes. There is a search over title, authors, venue and year.
  - **Reading**: **Open PDF** and **Show in Zotero** open the paper there. So does a double click or Enter.
  - **Your part**: give a paper a reading status or notes, or link it to an idea. Papers that are not in Zotero stay in the list, marked "Only in EnvForIO".
  - **BibTeX**: copy it for one paper, or select several with Ctrl or Shift. It uses Zotero's citation key if there is one.
  - **Files without details**: a PDF, book or saved page you dropped into Zotero is in the list too, marked "No details in Zotero yet". It cannot be cited until Zotero has its details.
  - **Without Zotero**: paste a DOI or an arXiv id or link and the details are looked up online. Anything else becomes a paper with that title. With Zotero connected this is in the **...** menu, together with **Disconnect Zotero**.
- **Map** on a paper shows the field around it: the paper in the centre and up to 36 related ones. Papers are close when they cite the same works or are cited together. A larger circle is cited more, a darker one is newer (lighter in the dark theme). A ring marks papers in your library or in Zotero, a dot on the ring the ones with notes.
  - Point at a paper to light up the ones it is tied to. Click it for its abstract, its page and its Zotero item. **Centre the map here** draws the map of that paper; the arrow at the top goes back.
  - Zoom with the wheel or a pinch, and move the map by dragging or with two fingers. The button in the corner shows all of it again.
  - The list beside the map has the same papers, by closeness, year or citations; the arrow keys move through it. **Earlier** lists works many of these build on, **Later** those that cite many of these.
  - The data comes from [OpenAlex](https://openalex.org), an open catalogue. Only the DOI, arXiv id or title of the paper is sent, and only when you open its map for the first time or update it. The map is then kept on this computer and opens without a connection. OpenAlex allows a number of free requests a day for each network, enough for more than 100 new maps.
  - A paper that cannot be found by DOI or arXiv id is looked up by its title, and you say which one it is.

## Notes

Your notes are Markdown files (`.md`) in a folder you choose, like a folder opened in VS Code. The first time, open a folder or create one; the menu under its name switches to another. An Obsidian vault opens as it is, and no file changes until you change it.

- **The tree** shows folders and notes. Click a note to open it. Right-click for a new note or folder, renaming, deleting and showing it in the file manager. Drag to move. Other files are not shown, and neither are folders named `assets`.
- **Saving** is automatic, when you pause. "Saved" shows at the top right of the note. If a file cannot be saved (its drive was pulled out, it is read-only), EnvForIO says so, keeps your text, also after closing, and tries again.
- **Other programs** can have the same files open, such as VS Code, Obsidian, Git or a cloud drive. Their changes appear after a few seconds, and the cursor stays where it is. If you write in both at once, both changes end up in the note. Only when both changed the same place does your text go on in a new note named "... (your version ...)", while the other version stays where it was.
- **Links**: type `[[` and pick a note, idea, paper or project. Click a link to go there; a link to a note that does not exist yet creates it. At the right, **Linked from** lists the notes that link to this one. Renaming or moving a note or folder updates the links to it and the paths of its images. Text that only may be a link, such as in HTML or a comment, is left as it is, and EnvForIO names the notes to look at. If EnvForIO is ended in the middle of a rename, it updates the remaining links at the next start.
- **Images**: paste or drop one. It is saved in `assets` at the top of the folder. A picture from the web loads only when you click **Load picture**, because loading it tells its site that you read the note. That then counts for pictures from the same site while the note is open.
- **Search** above the tree looks through all notes as you type, and Ctrl+K finds notes too. A note must have every word, in any order.
- **Daily note**: Ctrl+J, or **Today's note** on My Day, opens the note of today and makes it if needed, as `Daily/2026-12-27.md`. In an Obsidian vault with daily notes set up, it goes where Obsidian puts it.
- **Deleting** moves to the recycle bin. Where there is none, as on some network drives, EnvForIO does not delete.
- **Backups** in Preferences do not include notes, and restoring one does not change them. Keep the folder in Git or a cloud drive.
- Files that are not UTF-8 text are listed but not opened, and links in them are not updated.

| In the notes tree | Action                         |
| ----------------- | ------------------------------ |
| Up, Down          | Go to another note             |
| Right, Left       | Open or close a folder         |
| Enter             | Open the note                  |
| F2                | Rename                         |
| Delete            | Move to the recycle bin        |
| Ctrl+N            | New note, anywhere on the page |
| Ctrl+Shift+F      | Search, anywhere on the page   |

Formulas go between `$` signs in a line, or between `$$` on lines of their own. Plain LaTeX works as you know it; the shortcuts are extra, and Ctrl+Z takes one back. Inside a formula:

| In a formula    | Gives                                                                             |
| --------------- | --------------------------------------------------------------------------------- |
| `;a` `;b` `;G`  | α β Γ, and so on for every Greek letter; `;R` is ℝ                                |
| `a/b` with `//` | `a//` makes a fraction with a on top                                              |
| `x_ij` `10^-3`  | The braces come by themselves; a space ends the script                            |
| `xsr` `xhat`    | x squared, x with a hat; also `inv` `bar` `vec` `dot`                             |
| `sum` `int`     | Sum, integral; also `prod` `lim` `sqrt` `norm` `abs`                              |
| `oo` `part`     | ∞ ∂; also `del` `inn` `<=` `->` `~=`, and `xx` for × and `!=` for ≠ after a space |
| `pmat` `cases`  | Matrix, cases; also `bmat` and `ali` for aligned lines                            |
| Tab, Shift+Tab  | The next or previous empty place; in a list, indent or not                        |
| Ctrl+Enter      | In the text: open the link at the cursor                                          |

## Reader

Paste the address of an RSS or Atom feed, or just a site (for example `quantamagazine.org`), and press Enter. Feeds refresh when EnvForIO starts and every three hours.

- **Article list**: articles appear newest first with cover images. Show All or Unread, and mark everything read.
- **Reading an article**: opening an article shows its summary and marks it read. Buttons:
  - **Open in browser**: reads the full article.
  - **Add to todos**: creates the task "Read: …" with the link in its note.
  - **Mark as unread**: puts it back in the unread list.
- **Feed menu**: right-click a feed to mark it read or remove it.

## Monitor

The switch at the top right picks one of two views; EnvForIO remembers the last one.

- **Jobs**: whose each GPU is.
  - **My jobs**: your programs, with their machine, GPUs, running time and memory. A run on several GPUs is one row. Your programs are those of the account you sign in to the server with; only the script's name is shown, never its arguments.
  - **Alerts** (top right of My jobs) sends a Windows notification when one of your jobs ends. It is off until you tick a server there.
    - Only jobs EnvForIO has seen are followed, so open Monitor once after starting one. EnvForIO then checks the server once a minute while it is in the tray, over one SSH connection, and stops when none of your jobs is left there.
    - The notification comes one to two minutes after the end. It cannot tell a finished job from a crashed one, and runs under a minute are not reported.
    - If the connection was lost or EnvForIO was closed when a job ended, you are told at the next reading, with the times it ended between.
    - Ended jobs stay under **Ended** until you answer or clear them.
    - Clicking the notification while it is on screen opens EnvForIO at that job. Later, from the notification centre, Windows does not pass the click on.
  - **What a run showed**: under an ended job, type a sentence and press Enter. The job leaves the list and is kept in **Past runs** with your answer. On the way you can mark it **Worked**, **Failed** or **Unclear** and connect it to an idea, whose Log then shows it. The cross clears a job without an answer.
    - **What is it testing?** under a running job takes a note for later; it is there when the job ends. This needs alerts on for that server.
  - **Past runs** (top right of My jobs): every ended job, newest first, by day. Search by script, server, idea or your own words, change anything you wrote, or add a link to the run's page (on W&B, for example). Deleting an idea keeps its runs.
  - **Free now**: GPUs with no program on them, under 5 % use and under 10 % memory for the last 10 seconds.
  - **Who is using them**: GPUs and memory per person. Click one to outline their GPUs below. If a name is you as well (root in a container, a shared account), click it and choose **… is also me**.
  - **Every GPU**, coloured by whose it is: blue is yours, grey someone else's, green free. A dashed one has its memory taken but has not computed for 10 seconds.
  - This PC's programs are not listed, because Windows counts every desktop program that draws with the GPU. WSL does not tell which programs use the GPU, so those are not listed either.
- **Machines**: one tile per machine, coloured by load. Start with This PC and add machines by hand with **Add machine**: a running WSL distribution, or a host from your SSH config (`%USERPROFILE%\.ssh\config`).
  - Each tile shows the machine's status, its GPUs as coloured blocks, CPU, memory and the hottest GPU.
  - A machine that can't be reached is greyed out, with when it was last seen.
  - Right-click a tile to open it or remove it.
- **Detail** (click a machine in either view):
  - one tile per GPU: use, temperature, a minute's curve, VRAM and power, and the programs running on it (user, PID, VRAM, running time)
  - a GPU heatmap of the last minute
  - CPU threads, memory and drives
- **Colours**: green means fine, yellow from 70 %, red from 90 %. GPU temperature turns yellow at 70 °C and red at 85 °C.
- **SSH and other users' programs**:
  - SSH uses Windows' own `ssh.exe` with your keys and never asks for or stores passwords. Nothing is installed on the server.
  - On servers that hide other users' processes, their users come from the lab's gpustat cache (`/var/lib/lab-gpustat-cache`) when the server has one. Otherwise they show as **Other user**.

## Preferences

- **General**: the quick pane shortcut (if another program already uses it, this says so), the page EnvForIO opens on, launch at login, and Help:
  - **Check for updates** asks GitHub whether a newer EnvForIO is published and, if so, offers its download page. **Also check when EnvForIO starts** (off by default) does the same quietly at start-up and only speaks up when there is a new version. EnvForIO never downloads or installs anything itself: run the new installer over the old version, and your data is kept.
  - **Report a problem** opens a bug report on GitHub in your browser, with EnvForIO's version, your Windows version and where the log file is already filled in. Nothing is sent until you submit it yourself; the app has no telemetry.
  - **Open log folder** shows `%LOCALAPPDATA%\io.github.envforio\logs`. If you attach `EnvForIO.log` to a report, look through it first.
  - All three are also in the command palette (Ctrl+K).
- **Appearance**: language; Light, Dark or System theme; Todo Duo style.
- **Planning**: available time per weekday, day start, levelling, earliest deadline first.
- **Backups**: EnvForIO copies its database to `%APPDATA%\io.github.envforio\backups` once a day and keeps the last 14 copies. It also makes one before an update changes the database, and one before a restore (the last 5 of each are kept).
  - **Restore** puts all data back to how it was then: tasks, projects, ideas, papers and the other data in the database. Notes are not touched. Your current data is saved first, so a restore can be taken back. A timer that was running when the backup was made is stopped at that time.
  - If the daily backup fails, or the newest is more than two days old while EnvForIO has been running, this page says so, with the reason.
  - If the database cannot be opened when EnvForIO starts, a message says why. For a damaged file it offers to restore the newest backup that works, or to start empty when there is none. The damaged file is never deleted: it stays in `%APPDATA%\io.github.envforio` as `envio_old_<date>.db`.
  - The backups are on the same disk. For safety against a broken disk, copy the folder elsewhere now and then.
  - Theme, language, shortcuts and Todo Duo style are kept in another file and are not part of it.
