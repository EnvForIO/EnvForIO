# EnvForIO User Guide

EnvForIO is a desktop app for researchers. It covers tasks, planning back from deadlines, research ideas and papers, your submissions to conferences and journals, conference deadlines, calendars, a feed reader, and monitoring of your machines and GPU servers. It runs on Windows. Everything is stored locally in `%APPDATA%\io.github.envforio\envio.db`, except your notes, which are files in a folder you choose.

## Getting around

The left sidebar has the task lists (My Day, Important, Tasks) and Calendar; Research (with its Overview, Ideas, Submissions and Library tabs), Notes and Reader; then Monitor and Stats. Your projects are listed below them, and Settings is at the foot. The magnifier at its top opens the search.

**Back and forward**: the two arrows at the top left of a page, Alt+Left and Alt+Right, or the side buttons of your mouse go through the pages, projects, ideas, submissions, papers, maps, notes, the graph and calendar months you had open, as in a browser. What was selected there is selected again. Things you deleted meanwhile are skipped, and so is what you only passed quickly in a list.

**Nothing is lost by looking elsewhere**: while EnvForIO runs, Research opens the tab you left; Library keeps its folder, search, selection and scroll position; Ideas its idea, filter and scroll position; and each note its scroll position and cursor.

**Ctrl+K finds everything** by its name: pages, projects, papers (all of Zotero and your own), ideas, submissions (by title, venue, number or publisher), tasks, past runs (by title, result, script, machine or idea), notes and commands; and below them sentences by their words, see the next part. Before you type, it lists the last five things you opened, then the commands. Type any words, in any order: the author and a word of the title will do. The kind with the best match is on top; Enter opens the first row in its place, and Up and Down go to another. The right side shows what is chosen: a paper's abstract, how a note begins, the passage around a sentence. The last two rows add what you typed as a task for today or as an idea; Ctrl+Enter adds the task at once, whatever was found. Commands include starting and stopping the timer and changing the theme.

**Find the sentence**: "Who said the threshold hurts small organs?" Press Ctrl+K and type the words you remember. You see the sentences themselves:

- **You highlighted**: your highlights in Zotero, with the page as printed and your comment.
- **You wrote**: notes, reading notes, ideas, comments in Zotero, and what your runs showed. What you write is found as soon as it is saved.
- **In your papers**: the texts of the PDFs in your Zotero library, as of the last sync (the date is at the foot).

Enter opens the place: the PDF in Zotero at its page, or the note at the words. Ctrl+C copies the sentence with its citation. Alt+Up and Alt+Down go from group to group.

- All words must be in one sentence, in any order; close together and in your order comes first. Endings do not matter ("threshold" finds "thresholds", "remove" finds "removing"), and small words such as "who" or "the" do not count. Put words in quotation marks to find them exactly so. When no sentence has all of the words, you see those that have all but one, and it says so.
- "PDF page 4" is the fourth page of the file. A journal prints another number on it: only your highlights know that one, and then it says "page 1203".
- "Cited in" is a line in a paper's list of references, not something that paper says.
- Sentences are cut from the text of a PDF. One that goes on over the end of a page is shown in two parts, and in tables, formulas and scans the text can be broken. Look at the page before you quote.
- It searches for words, on this computer; no AI, and nothing is sent anywhere. The first **Sync** after the update reads all texts from Zotero, which takes up to a minute for several hundred papers; later ones read only what is new. They are kept in a file beside your data (about 100 MB for 800 papers), which is not part of the backups: a sync makes it again. **Disconnect Zotero** deletes it.

The button at the top of the sidebar folds it to a row of icons. Drag the gap beside the sidebar, or between two columns in Ideas, Library and Notes, to make them wider or narrower; a double click there brings the first width back. EnvForIO remembers the widths on this PC.

Settings → Appearance has the theme, the **Text size** (Small, Default or Large, for all windows), the **Colors**, the text of notes and your own CSS, see [Settings](#settings).

Clicking a task opens its details on the right: beside the list in a window about 1200 px wide or wider (on My Day in the place of Today's hours), over the page in a smaller one. Closing the window hides EnvForIO to the tray; to quit, use the tray menu's **Quit EnvForIO**. Right-click the tray icon for the tray menu: the running timer with a stop button, **My Day** with its open tasks, **Quick add**, **Show EnvForIO**, **Mini mode**, **Show cards** (if a card of mini mode has its own window) and **Quit EnvForIO**. Settings → General → **Start at sign-in** starts EnvForIO hidden in the tray when you sign in to your computer, and **Start page** picks the page it opens with (My Day unless you change it).

| Shortcut     | Action                                                                       |
| ------------ | ---------------------------------------------------------------------------- |
| Ctrl+K       | Search: find anything or a sentence, add a task or an idea, or run a command |
| Alt+Left     | Back; also the mouse's back button                                           |
| Alt+Right    | Forward; also the mouse's forward button                                     |
| Ctrl+,       | Settings                                                                     |
| Ctrl+1       | Fold the left sidebar to icons, or open it                                   |
| Ctrl+2       | Show or hide the task details, on pages with tasks                           |
| Ctrl+J       | Today's note                                                                 |
| Ctrl+Z       | Undo the last task change or deletion (outside text boxes)                   |
| Alt+T        | Go to the messages at the bottom; Tab to a button, Escape dismisses one      |
| Ctrl+Shift+. | Quick add: write a task or an idea from anywhere (changeable in Settings)    |

Settings → Keyboard shortcuts lists these and the keys of the single pages.

**Tips**: rest the pointer on a button, or go to it with Tab, to see what it does and its key. Rest it on a text that is cut off to read all of it.

**Messages** with a button such as Undo, or about something that ended, wait while EnvForIO is not the window in front or the pointer is on them. After you come back there are at least three seconds left.

**Fields** say under themselves what they cannot read, such as `2 hrs maybe` as an estimate, and keep your text. Escape brings back what was saved.

Right-clicking empty space does nothing. In text boxes, or on selected text, right-click still gives cut, copy and paste.

## Tasks

- **My Day**: what you are doing today. It holds the tasks planned for today, the tasks due today, overdue tasks that are still open, and what you finished today (under **Done**). The sidebar, the tray menu, mini mode and today on the calendar show this same list with the same number; a subtask counts with its task. At the top is a line of note for the day. The calendar shows that line on the day too, and if you use Notes, a new **Today's note** starts with it. At the bottom are the open tasks with no day to do them on, soonest due first, each with **Today** and **Tomorrow**: **Planned earlier, not done** (with **Move all to today**) and, folded, **To plan**.
- **From notes**, below the tasks of My Day: the to-dos of your notes, lines such as `- [ ] rerun seed 3`, that have a day at their end when that day has come. See [Notes](#notes) for how to write one. Those with `due` stay until they are done, late ones in red; others from an earlier day are folded under **Earlier, not done**. Five show at first.
  - Tick the square and the line in the note is ticked. **Tomorrow** changes its day in the note. **Make it a task** adds a task to My Day with a link to the note, and the line stays there without its day. Click the row to open the note at that line. Ctrl+Z undoes each.
  - If another program changed the line meanwhile, EnvForIO shows what it says now and asks first. If the line is gone, nothing is changed.
  - They have no estimate, so they are not in **Today** or **Today's hours**, and the number in the sidebar and mini mode do not have them.
- **Since Friday 18:20**, above the tasks: what happened since you last worked in EnvForIO. It shows runs that ended and wait for an answer, each on one line that opens to be answered when you click it, and conference deadlines that moved, with **Use the new deadline**. The last time you worked is your last click, key or scroll in the main window before a break of at least four hours that went into another day; a break on the same day changes nothing, and nothing older than a week is shown. Of more than two runs the others are behind **3 more**. **Clear** takes all of it off My Day; the runs still wait for their answer in Monitor. Beside it is a line about your servers, if you added any (runs to answer, runs in progress, GPUs free, GPUs you wait for, and when that was last read); click it to open Monitor. With nothing new, only that line is there.
- **Where you stopped**: the note and the paper's reading notes you last wrote in before today, with the last words. A click opens them there. Notes changed by another program, Obsidian for example, count too and open at their end. It is gone once you opened them today, wrote in another one, or a week has passed.
- **Today**: one number for the day, for example **4h 35m of 6h**. It counts each project's share of the safety line and every other task in My Day with an estimate or a time, finished ones too. When it is more than your available time, it says by how much and offers to move what can wait to your next work day, for example **Move 2 tasks (5h) to tomorrow**, starting from the end of the list. Which tasks these are shows when you point at it, and under **Why?**. It never offers an important task, one that is due by that day or one with a time of day, and nothing moves until you click; **Undo** brings it back.
- **Today's events**: the events of your calendars today, above the tasks. What is over is behind **2 over**, and of many the next three are shown. Click one for its details. An event you made a task is only in the list.
- **Today's hours**, beside My Day in a wide window: the day's time from top to bottom with a block for each project's share and each other task in the list that has an estimate or a time, overdue ones too. Tasks too short to carry a name are one block; click it to list them. Below, it says how many tasks have no estimate; click to open the first.
- **Two dates per task**: **Do on** is the day you plan to work on it, **Due** is its deadline. A task shows on both days everywhere: My Day, mini mode, the calendar and the heatmap. "Add to My Day" sets **Do on** to today. A task you planned for a day and did not finish is under **Planned earlier, not done** the next day; it does not move to today by itself.
- **Important**: tasks marked with the star.
- **Tasks**: every task that is not in a project. Filters at the top narrow it down:
  - **All** (the default), **With due date** (open tasks with a due date, soonest first) or **Done** (most recent first).
  - The project picker: **Not in a project** (the default), **All projects**, or one project.
- **Order**: drag a task up or down to reorder My Day, Important, Tasks (under **All**) or a phase of a project. **With due date** and **Done** are sorted by date. Ctrl+Z undoes it.
- **Dates in lists** read Today, Tomorrow, Yesterday, a weekday within the next week, then `Jan 12`; the year is there only when a day is more than about half a year away. Hover for the full date. Every date button opens a field to type a day, with **Today**, **Tomorrow**, **Next Monday** and **Clear** and a calendar under it.
- **Typing a date**: `fri`, `tomorrow`, `next week`, `+3`, `2w`, `15`, `jan 15` or `jan 15 2027`. On the button, just start typing. The line below says how it is read; Enter sets it, Escape leaves the date as it was. `1/2` is not read, as it could be either month. Down goes into the calendar. Chinese and Japanese work too: `明天`, `周五`, `下周三`, `3天后`, `月底`, `1月15日`; `後天`, `下週三`; `明後日`, `来週水曜`, `3日後`, `月末`.
- **Typing a task**: start a title with a time and it becomes the task's time slot. Examples: `14:00-15:00 group meeting`, `9:30 call`, `下午3点到5点 组会`, `午後3時 ゼミ`.
  - A day at the end plans the task: `call Ann tomorrow`, `plot figures fri`, `book room jan 15`. With `due` or `by` before it, it is the deadline: `send draft due fri`. An estimate at the end works too: `write intro 1h30m`.
  - What was read shows as chips while you type. Click a chip to keep its words in the title. `slides for tomorrow` or `every fri` are left alone.
  - In Chinese and Japanese, put a space between the day and the rest, at the end or at the start: `交报告 周五前`, `明天 开会`, `画图 2小时`, `明日 論文を読む`. Without a space, as in `整理周五组会记录`, the title stays as it is.
- **Keyboard**: Tab goes to a list once, to the row used last. Up and Down move, Left and Right fold and unfold subtasks, Enter opens the task, Space ticks it, T plans it for today, S stars it, Delete deletes it and goes on to the next. In the estimate, Up and Down change it by 15 minutes, with Shift by an hour. Escape in the details closes them and goes back to the row.
- **Several tasks**: Ctrl+click adds a task to those picked, Shift+click all up to it; Shift+Up and Shift+Down, and Ctrl+A for all on the page, do it by key. The bar at the bottom then plans them for today, tomorrow or another day, moves them to a project, ticks or deletes them. T, S, Space, Delete and the right-click menu are for all of them, too. One Undo takes it back. Escape picks none.
- **Quick add**: Ctrl+Shift+. opens a small box over any app. Type a task and press Enter to add it to My Day. Press Tab, while typing or before, to save an idea instead; it goes to Research, Ideas. The box starts on Task, unless text you have not saved is still in it. If saving fails, it stays open and says why.
- **Details pane**: three icons for My Day, important and pin, the title (click to edit it), its project, the Do on and Due dates, estimate (`45m`, `1h30m`, `1.5h`), note, subtasks and timer. The note can have formulas and `[[` links. Pick another project to move the task there with its subtasks; a subtask stays with its task, and a task of an idea with the idea's project. A task that came from an idea shows **Task of idea …**; click it to open the idea at its tasks.
- **Subtasks**: break a task into smaller ones under **Subtasks** in the details pane, with an optional estimate. A subtask is a full task: click it to give it its own Do on and Due dates, estimate or timer, and **Subtask of …** takes you back to the parent. Subtasks go one level deep, and have no pin: they keep their place under the parent.
  - In lists they sit under their parent, indented; the chevron folds them. A subtask that is in a list without its parent (planned for today, say, in My Day) shows the parent's name.
  - Finishing the parent finishes its open subtasks. Deleting it deletes them.
  - **Time**: the parent's estimate is a budget, like a phase's. Subtasks with an estimate count their own; those without share what is left of the parent's. A subtask with no dates of its own follows the parent's, and is not listed in **To plan** (its parent is). A parent with no estimate counts its subtasks' total.
- **Timer**: the play button on a task row starts it (starting another stops the first). Stopping adds the time to the task. **Finish part of it** finishes the part you did and moves the rest to the next work day.
- **Task menu**: right-click a task (in a list, a project or its board) to open it, plan it for today, tomorrow or next week (Monday), mark it as important, pin or finish it, or delete it (with its subtasks).
- **Undo**: Ctrl+Z undoes the last change. Finishing a task shows a short message with an Undo button too. The Undo button that appears after deleting something brings back that very thing: a task, an idea, a step, link, task, problem or log entry of an idea, a paper, a project with its tasks or a phase of one. An idea comes back with its steps, notes, log, tasks and papers. The button stays for ten seconds. The message names what was undone, as it may be on another page, and has a **Redo** button. While a menu or a dialog is open Ctrl+Z does nothing. A project's saved changes can be undone, too, a moved deadline together with its phases. Undo keeps the last 50 changes until EnvForIO closes.
  - Undo never removes work done after the change: subtasks, recorded time and later edits stay. If a new task has been used since, undo leaves it; delete it instead.
  - If a change cannot be undone, EnvForIO says why, and the next Ctrl+Z goes on with the change before it.
  - A deleted paper that you have added again comes back without the DOI or arXiv id the new one has; the message says so.
  - A deleted task whose timer was running comes back with the timer stopped and its time up to the deletion recorded.

## Mini mode

The float button at the top right (or **Mini mode** in the tray menu) shrinks EnvForIO into a small window: a capsule with today's progress and a pin, and a card under it. Drag either one to move both. The capsule's expand button, or a click on the tray icon, brings the window back.

The card has four tabs. In a narrow card they are signs instead of words; point at one for its name.

- **Tasks**: the day's tasks (today's are those of My Day), with an add box that plans the new task for that day, and above them its events from your calendars; those that are over are behind **2 over**. Click an event to open the day in the main window.
- **Month**: the month calendar.
  - **Shading**: how full each day is, comparing the time of the tasks planned for it with the time you have that day. Blue-green means room left, yellow nearly full, red over (or work planned on a rest day).
  - **Dots**: deadlines that day (projects and tasks due, so a conference project's deadline and abstract too).
  - **Click** a day to list it below and to set the Tasks tab to it.
  - **Double-click** a day to open the main calendar there.
- **Submissions**: how many papers you have, how many are in review and accepted, and up to five of them with what is next: the day something is due, "Finish Wed" before a deadline at night, or how long you have waited. Point at a paper for all of it, also your role, which the dots show; click it to open its page in the main window.
  - **Which papers**: by itself the card shows what needs you first, then what has the next date. **Choose papers** lets you tick up to five and put them in your order (the arrows, or Alt+Up and Alt+Down); **Automatic** goes back. A paper you sent on to another venue stays, with the new one. If a paper that is not on the card needs you, the card says "1 more needs you".
  - **What others may see**: the card never says what a venue decided, and no scores unless you tick **Show scores**. **Hide titles** shows the venue and the number instead.
- **GPUs**: how many GPUs of your machines are free, busy and yours, a line for each machine with a block per GPU (dark blue-green is yours, pale blue-green someone else's, green free), and your runs with how long they have taken. Point at a machine for the numbers of its free GPUs; click it, or a run, to open it in Monitor.
  - While you see this card, EnvForIO reads your machines every 30 seconds, over one SSH connection each. With Monitor open it is every second, as always. When neither is on the screen, they are read only for alerts and for a request for free GPUs.
  - Your first three runs stand above the machines, however many there are.
  - A machine that has not been read for a minute and a half shows its last reading in gray with its time ("as of 14:05"), and one that does not answer says so; neither is counted. **Try again** knocks at once.

### Cards in their own windows

The button at the end of the card's top line, an arrow out of a square, gives the open tab a window of its own: Tasks, Month, Submissions and GPUs can each stand anywhere on your desktop. Drag a card by its top line and its edges.

- The cards stay when you go back to the main window, and they are there again when EnvForIO starts, in the same place and size. If their screen is gone, they come to your main screen.
- The **pin** keeps a card on top of other windows. **Show cards** in the tray menu brings all of them out from under other windows; it is there while a card has its own window.
- The **cross** puts a card back into mini mode. The next time it opens where it stood. A task you have half typed goes along.
- A day you click in Month is the day of Tasks, wherever the two are. A card in its own window shows today again the next morning.
- Others may see your desktop: the GPUs card shows the names of your servers and the titles of your runs.

Settings → Appearance sets the background, font and text size of mini mode and of all cards; their text also follows the text size of the whole app.

## Projects and the safety line

- **Project menu**: right-click a project in the sidebar to open, edit or delete it. Deleting asks first and removes the project's tasks too.
- **New project** (the + next to Projects): template, name, color (a new one starts with a color no open project has), start date, deadline, **Finish early** days, and the project's phases.
  - **Conference paper**: type the conference's name and pick one of its open rounds. The list comes from ccfddl's open list of computer-science conference deadlines (CCF ranks included); it is downloaded the first time and again when it is a week old. Picking a round sets the name and the deadline (the paper deadline, in your local time), and the abstract deadline becomes a task. A conference that is not on the list: leave it out and set the deadline yourself.
  - **Journal paper**: the same phases; the deadline is optional.
  - **Proposal (开题)**: literature review until −30 days, proposal until −7, presentation until the deadline.
  - **Grant** and **Thesis**: start with their phases, without dates.
  - **Blank**: starts empty.
- **Phases**: a project's tasks are grouped in phases, which can have an end date and a budget. A paper's phases are experiments until 21 days before the deadline, writing until 7 days before, and revise and submit until the deadline. The dialog shows them with their dates; change, add or remove them before creating. On the project page, each phase has one line such as **14h 45m of 40h, ends Jan 6**: the time planned in it, its budget and its end. Click the budget or the end to change it. Ones not set, and the row to add a task, show when you point at the phase; an empty phase always has that row. When you change the project's deadline, the dialog offers to move the phases that are not over by the same days and shows where each would go; without that tick they stay. A phase that ends after the deadline says so.
  - The safety line plans a phase's tasks between the end of the phase before it and its own end, so experiments are not spread over the writing weeks.
  - A **budget** (e.g. `40h`) is the time you expect the phase to take. Its tasks without an estimate share what the estimated ones leave of it, and a phase with no tasks yet counts its whole budget until it ends. So you can plan before every task is estimated.
- **Project page**: under the name, one line with how it is doing, the deadline with the days left, and how many tasks are done. **Details** opens the work left, what that needs a day and the day to finish by; point at one to see what it is based on. The pencil edits the project; **Export** and **Delete** are in the **...** menu. A project linked to an idea has a line that leads back to it. For a conference project, **Details** also shows its round: a countdown to the paper deadline, the abstract and paper deadlines in your local time (the conference's own time zone on hover) and the website. If ccfddl later moves the deadline, the page says so; **Use the new deadline** updates the project (it never changes by itself), and offers to move its phases. The switch at the top right toggles between two views:
  - **Health**: the worst phase decides it; which one, **Needed** in Details says when you point at it. **On track**, **Tight** (needs over 80% of your available time), **Behind** (needs more than your available time or more than 24 hours a day, or a phase ended with work left), **Overdue** (past the deadline), **Done**, **No estimates** (no tasks, or open tasks without estimates or budgets), or **Available time not set** (EnvForIO cannot judge until you set it; **Set available time** opens it).
  - **List**: tasks grouped by phase, each with an add row that takes a title and an estimate. **Add a phase** is at the bottom.
  - **Board**: To do / Doing / Done. Drag cards between the columns. Starting a task's timer moves it to Doing. Moving a card to Done completes it, and moving a card back to To do stops its timer.
- **Available time**: set per weekday in Settings → Planning, like `6h` or `7h 30m` (0 = rest day). On the calendar, right-click a day to change it for that date only.
- **Safety line**: each morning EnvForIO works out how much of each project's estimated work to do today, so that each phase finishes by its end and the rest by the plan date (the deadline minus the finish-early days). It spreads the work over your work days.
  - A task's own dates come first: a task with **Do on** today or later is asked for on that day, and a task **Due** before its phase or project ends is planned up to its due date. A **Do on** day that passed with the task unfinished no longer counts.
  - It is part of the number for **Today** on My Day. **Why?** opens the tasks that can wait, the projects that are behind (**Next tasks** lists what to do next in one, each with **Today**), yesterday's shortfall and your streak, and how full the next 14 days are. What a project needs a day, and until when, is under **Details** on its page.
  - Phases that end on the same day share their days.
  - Estimates are adjusted by how long tasks really take once you have timed a few.
  - Settings → Planning sets the day start, **Even out the days** and **Earliest deadline first**. A new day starts at midnight; if you often work past midnight, set the day start later (04:00, say) and that late work counts for the day before.

## Calendar

- **Views**: **5 weeks** (this week and the four after it; the arrows move week by week), **Month** or **Week**. EnvForIO remembers the last one. A week with more in it is taller. **To plan** is on the right, the same tasks as at the bottom of My Day; in a small window it is folded to a strip, click it to open it.
- **Planning**: drag a task onto a day to plan it for that day, or back onto **To plan** to take its day away. A task also shows on its due day, with a due mark: red when it is overdue, amber when it is due within two days. Overdue tasks are on today as well. Hover over a task for its full title and estimate.
- **Busy days** show what has room, what is done last. **+3 more** opens the whole day; its tasks can be dragged from there too.
- **Day dialog**: double-click or right-click a day to add a task, write the day's note, or set its available time.
- **Export**: lists the tasks of the weeks or month on screen, to save as a spreadsheet (CSV, for Excel) or a calendar file (ICS). Tasks without a day are not in the calendar file. Project pages export the same way.
- **Week** shows the hours of each day, 8 to 20 at first; scroll for the rest. What has no time is on top of the day, and a line shows the present time. Drag a task to another time or day, drag one in from **To plan**, or drag it to the top to take its time away. With a task picked by keyboard, Shift and the arrow keys move it by 15 minutes or a day. Things at the same time stand side by side.
- **Submissions**: the dates of your papers are on the calendar after a paper plane: until when to reply, revise or send the final version, the dates you added yourself until they are done, when reviews come out and when decisions do. They are not tasks; a click opens the paper. When the reply is a task on the day to finish, the task stands there, and the paper plane with the hour is on the day the deadline ends. A deadline at night stands on the day before, which is when to finish: "Rebuttal due Tue 04:00" is on Monday. The switch beside **Submissions** behind the **Calendars** button hides them.
- **Calendars**: read-only calendars from outside, from a link or a file. The button above the calendar lists them. The switch shows or hides one; its **...** menu has the rest. **Remove**, or **Delete** for one from a file, can be undone.
  - **Links**: paste an ICS link (https:// or webcal://), give it a name and click **Subscribe**. Subscriptions are downloaded when EnvForIO starts and every hour, or with **Refresh now**. In Outlook, go to Settings, Calendar, Shared calendars, **Publish a calendar**, then copy the ICS link. The links stay on your computer.
  - **Files**: click **Import file...**, drop one or more .ics files on the calendar, or paste a file's path or its text into the field. You see first what is in it: how many events, from when to when, the next few, and what could not be read and why. Nothing is kept until you click **Import**.
  - **As a calendar** keeps all events as a calendar of its own. The file is not needed after that. When you import a newer version of it, EnvForIO finds the calendar and replaces its events, so nothing doubles. **Import again...** in its menu does the same with any file.
  - **As tasks** makes tasks of the events you pick, planned for their day with their time and length. To-dos in the file become tasks with their due date. One **Undo** takes all of them back. An event that is a task already says so; pick it again to move the task to the event's new time.
  - Files from Outlook, Google, Apple, course timetables and conference sites work, in UTF-8, UTF-16 or GBK, up to 30 MB. Times are shown in your time zone.
- **Events**: click one for its time (also in its own time zone when that differs), place, description and calendar. Links open in your browser when you click them. **Open meeting link** is there for Teams, Zoom, Google Meet, Webex and Tencent Meeting. **Make a task** plans a task at the event's time; its note says where it comes from. The calendar then shows the task instead of the event, unless you move the task to another day.
- **Counts as busy time**: in a calendar's **...** menu, and asked when you import a file. What its events take between 08:00 and 20:00 is taken off the day's available time, for the safety line, the number for **Today**, the forecast and the health of projects. My Day then says, for example, **after 2h of meetings**. Meetings at the same time count once. All-day events, events marked as free, hidden calendars, and events that you made a task do not count. It does nothing on days without an available time.
- **Going to a day**: type it in Ctrl+K, for example `jan 15` or `next week`. Ctrl+K also finds coming events by title and place.

## Stats

A period in which nothing was done says so; days to come are left empty.

- **Stats**: week, month or year, covering:
  - tasks done, time tracked, the share of the work planned for days that are over that you finished, and active days
  - a trend chart
  - time per project
  - tasks done by weekday
  - the share of tasks done each day over the last 12 months, and project progress

  In Week view, **Draft week note** writes a note for the group meeting (see Notes).

  In Year view, **Year in review** saves a share card as an image.

## Research

One sidebar entry with four tabs: **Overview**, **Ideas**, **Submissions** (see the next section) and **Library**.

- **Overview**: these sections:
  - how many unfinished ideas, open tasks in ideas, open problems and papers to read there are; what there is none of is left out
  - how many ideas have which status; a click lists them. Below, the active ideas (Researching, In progress or Writing), each with its step once you ticked one, else with its deadline and last run
  - upcoming deadlines of ideas, projects and ideas' target conferences (the next open round; once that edition has a project, the project's deadline stands for it), and what is due for your submissions, also the dates you added yourself; a rebuttal, revision or final version without a date comes first, with **Set date**. At the end of each stands the deadline itself, with its hour; for one at night the day to finish on is under it. Once a paper is sent, the deadline it was sent for is no longer listed as late. The next eight show; **Show all** lists the rest
  - open tasks in ideas, with their due dates, and open problems, when there are any. Other tasks are in Tasks and My Day
  - without any idea yet, a button to write down the first one

  **Export JSON**, in the **...** menu at the top right, saves all ideas and papers to one file.

- **Ideas**: each idea has a status (Spark → Researching → In progress → Writing → Submitted → Done, or On hold or Dropped), a priority, a pin, tags, a target venue and a deadline.
  - **Filters**: the two menus above the list, **All** (every idea, pinned, unfinished or one status) and **Tag**. They work together; the cross beside a tag shows all tags again. New tags are made there or on an idea. The field between them finds ideas by words from the title, description, venue and tags. A new idea comes first, after pinned ones and those with a higher priority.
  - **Tags on an idea**: **Add tag** finds a tag while you type; Enter or a comma adds it, or makes a new one when there is none with that name. The list stays open for the next. The cross on a tag takes it off.
  - **The list** says one thing under each title: the deadline, then a run that is going or has just ended, or the number of open questions; without any of these, when the idea was touched last. Once a paper of it was submitted, it says where that is: "AAMAS 2027, reviews out".
  - **An idea is one page**: the title, one line of facts, the idea in a few sentences, then its parts. In a wide window papers, linked notes and links stand beside the text, in a narrow one below it. A part with nothing in it is only a word with a plus (**+ Task**, **+ Open question**, **+ Result**, **+ Paper**, **+ Link**); click it and type. A part that has something has a plus beside its heading. Enter adds, and the line stays for the next one. What you typed and did not add yet is still there when you come back to the idea.
    - **Facts**: status, priority, venue and deadline, project, tags. Click one to change it; **+ Detail** adds what is not set, also a submission; where the paper is stands there then, and a click opens its page. Once a paper is sent the page offers the status **Submitted**, after it is accepted and its final version sent **Done**, and after it is turned down **Writing**. EnvForIO never changes it by itself. **Pin to the top** and **Delete idea** are in the **...** menu.
    - **Steps**: a checklist, if you want one: **+ Detail**, **Steps** offers the usual eight, from Literature review to Wrap-up, or type your own. Once one is ticked, the facts say where the idea is: the first open step after the last ticked one, so you can pass over what does not apply. Click it to open the list. When you tick **Writing**, EnvForIO offers to set the status to Submitted. It then asks once whether to note where you submitted it.
    - **Results**: the runs that belong to the idea, with what they showed, whether they worked and how long they ran, and your own dated entries among them. Runs still going come first; one whose script last ran for this idea is there too, and **Add** makes it the idea's. Click a run to answer "What did it show?", give it a title, or add a link to its page; a click elsewhere closes it. The plus takes a sentence, or a run that belongs to no idea yet.
    - **Open questions**: what you do not know yet. **Answer** opens a field for it; **Answered** (Ctrl+Enter) or the icon in front closes the question.
    - **Tasks**: type a day and an estimate with them ("plot the weights fri 2h"). They are real tasks, so they show in My Day, Tasks (with due date, all projects), the calendar and the heatmap. Click one to see all of it.
    - **Notes**: written as on the Notes page, with formulas and `[[` links, but without pictures. They are saved while you write. Escape goes back to the list.
    - **Papers**: each with how it relates to the idea (click that to change it), how far you read it, and the first words of your reading notes. Point at one and click **Say why** to note why it matters here. The title opens the paper in the Library.
    - **Linked from**: the notes that link to this idea. A paper in the Library has the same list at its end.
    - **Links**: paste an address, with a name if you like ("https://... camera ready").
    - A long list shows the latest few; the rest is one click away ("12 older", "5 done").
  - **Project link**: link an idea to a project and its tasks belong to that project too, so they count toward its safety line once estimated.
  - **Target conference**: if the idea's venue is a conference on ccfddl's list (for example MICCAI), the idea shows its next deadline. **Plan submission** opens the new-project dialog for that round; the project it makes is linked to the idea. This is also how to keep an eye on a conference you have not committed to yet.
- **Library**: your Zotero library, once you click **Connect**. EnvForIO only reads; nothing in Zotero changes.
  - **Before connecting**: Zotero 10 or newer must be open, with **Settings > Advanced > Miscellaneous > Allow other applications on this computer to communicate with Zotero** ticked. If something is missing, the page says what to do.
  - **Sync**: EnvForIO reads My Library and all your group libraries, and only when you click **Connect** or **Sync** (or pick "Sync with Zotero" in Ctrl+K), never by itself. The time of the last sync is beside the button, and afterwards what changed. In between you see the last copy, also when Zotero is closed.
  - **Finding papers**: on the left My Library and each of your group libraries, with their collections and the same numbers as in Zotero (the button beside the search hides that column; in a narrow window it is folded, and the button opens it over the list). To include the collections inside a collection, turn on **Show items from subcollections** in the **...** menu. A paper in several libraries is once in **All papers**, with one status and one set of notes. There is a search over title, authors, venue and year, and beside the number of papers a menu to sort them by date added, year, author or title.
  - **A paper's page**: title, authors and where it was published, the buttons, then your reading status and notes. Below them are the abstract, the ideas and notes that use the paper, and its links. What comes from Zotero is changed there, then synced.
  - **Reading**: **Open PDF** opens the paper in Zotero, as does a double click or Enter. The **...** menu beside it has **Show in Zotero**, **Add to idea** and **Copy BibTeX**.
  - **Your part**: give a paper a reading status or notes, or add it to an idea, also a new one made from the paper. Notes are written as on the Notes page (formulas, `[[` links, no images) and saved while you write. The first notes on a paper without a status set it to Reading; adding it to an idea sets no status. Papers that are not in Zotero stay in the list, marked "Only in EnvForIO".
  - **Read today**: adds the task "Read: ..." to My Day, with a link back to the paper in its note.
  - **Several papers**: select them with Ctrl or Shift to set their status, read them today, add them to an idea or copy their BibTeX.
  - **Keys in the list** (with Zotero connected): **N** writes notes (Escape goes back), **S** sets the next status, **I** adds to an idea, **B** copies BibTeX.
  - **DOI and arXiv**: click to open the paper's page; the button beside it copies the address.
  - **BibTeX**: copy it for one paper, or select several with Ctrl or Shift. It uses the key your notes cite the paper by: Zotero's if there is one.
  - **Files without details**: a PDF, book or saved page you dropped into Zotero is in the list too, marked "No details in Zotero yet". It cannot be cited until Zotero has its details.
  - **Without Zotero**: paste a DOI or an arXiv id or link and the details are looked up online. Anything else becomes a paper with that title. With Zotero connected this is in the **...** menu, together with **Disconnect Zotero**.
- **Maps** show how your own papers belong together. They are made on this computer, without a connection.
  - Pick a folder, a library or **All papers**, and the right side shows its papers as a map. A line joins two papers when one cites the other, a fainter one when they are about the same thing. A larger circle is cited by more of your papers, a darker one is newer (lighter in the dark theme). A ring marks papers with reading notes. Papers tied to nothing stand in rows below, small and pale. Of more than 600 papers the map shows those with the most ties.
  - Click a paper to pick it, in the list too, and to see shortly what it is; **Details** opens its page. From a paper's page, **Map of ...** leads back, as Alt+Left does. Click beside the papers to pick none.
  - **Map** on a paper, or **Center the map here**, shows the papers of your whole library closest to it, with lists of those it cites and those that cite it. Until a sync has read the citations, it says so instead.
  - Point at a paper, or pick it, to light up the ones it is tied to; the others fade but stay readable. Drag a paper to move it. Zoom with the wheel or a pinch, and move the map by dragging or with two fingers. The button in the corner shows all of it again.
  - Who cites whom is found in the texts Zotero keeps of your PDFs, at each sync that brings something new. A paper without a PDF can be cited by others but cites none itself. Titles shorter than about three words are not recognized.

## Submissions

A tab of Research for the papers you sent to conferences and journals: where each one is, what you have to do next, and the replies to its reviews.

**EnvForIO reads no submission site.** It does not sign in anywhere, asks for no password and fetches nothing from OpenReview, IEEE, Elsevier or any other site. What you see is what you noted, with the day you noted it. **Open site** opens the address in your own browser, where you sign in as always; back in EnvForIO you note what it says.

- **Add a submission**: the button on the page, Ctrl+K, **+ Detail** on an idea, or My Day. It needs a title, where you sent it and the day you sent it. If you know it, also until when the rebuttal or the response letter is due, when the conference decides, or the **Version the journal has** (or the venue: "R2, second revision"). The rest can come later.
- **A paper that is under way**: with a later version, or a date for the response letter, the form asks **Where is it now?** With **With me, to revise** it is under **Needs you** at once, with its date; choose the other answer when the venue has it.
- **Note the status**: click a paper's status in the list, press N, or use **Note the status** on its page. Choose what the site says; nothing is kept until **Save**. **No change** is chosen at first, so for that it is one click. **Major revision** and **Minor revision** ask until when: type "mar 3" and press Enter. If something changed on another day, say since when; a day before the last step is refused, with the step to correct first; **Show the dates** leads to it, and what you typed stays. **Look again** is when My Day asks next: tomorrow if the venue's own day has come, the venue's next day if it named one, else in two weeks, unless you pick another. A paper turned down and sent on to another venue counts once.
- **Dates**: the paper's page has them in order, for every round. What can still come is there with **Set date**: for a conference the reviews, the rebuttal, the decision and the camera-ready version; for a journal the decision, the response letter with the revision, and the final files. Set one as soon as you know it, for example from the call for papers. When you note that the venue asks for it, the date is taken over.
- **Your own dates**: **Add a date** takes any name (Copyright form, Registration, a second response letter), a day and, if you know it, the hour. Add as many as you have rounds, also past ones, with **Already done**. Click one to change it. A form with a button is kept only by that button or Enter; a click beside it closes it and keeps what you typed for the next time, Escape drops it.
- **Ticks**: what you have to do (the rebuttal, the response letter, the final files, your own dates) has a ring in front. Ticking it is the same as **Mark response letter as sent** or **Done**. The days of the venue, reviews and decision, have a small dot.
- **Several rounds**: note the decision, and mark the response letter (for a conference the revision) as sent each time; every round keeps its dates and its decision. R1 is the first version you sent again, R2 the second; it stands beside the status until you send the next. **Mark response letter as sent** is there whenever its date is open, also if you never noted that the venue asked. The version can be corrected on the paper's page.
- **Noted by mistake**: click a line in **History** to correct its day, the venue's words or the due date. Every step but **Submitted** can also be deleted, the last one or an earlier one, also months later. Click its day among the dates and choose **Delete**, or use the cross at its line in **History**. The paper is then as if you had never noted it: its status, its round and what is due follow the steps that are left. Your reviews, scores, points, replies and own dates stay. Without its "Planned for" step the paper asks **Choose where next** again, unless a plan before it still holds. The project always stays, with its tasks. The idea goes back, with its own to-dos, to where its other plans or, without one, you yourself had put it. It stays where it is if you had put it there before the plan, if a paper of it was sent there, or if the plan is from version 0.3.1 or earlier, which did not note where the idea was. Move it on the idea's page then, if you want. The message has **Undo**, and Ctrl+Z works until EnvForIO closes.
- **Decision and scores**: write the decision in the venue's words ("Major revision"), for conferences and journals. Without words of its own the outcome stands there. A reviewer can have a score, a recommendation ("Weak accept") or both, also without the words of the review. When you paste the reviews later, each is offered to the reviewer it seems to belong to; **New reviewer** is the other choice.
- **Turned down**: **Submit elsewhere** asks whether you sent it on already or plan to. **Plan for a conference** makes a project with the conference's deadline. **Plan for a journal** needs only the journal's name, and takes a target date of your own if you want one. If the conference or journal has a project already, the paper is added to that one; if the journal's target date has gone by, you can set a new one there, and a conference's project whose round is over takes the deadline of the round you pick. Its task for the abstract moves to the new day, if that round has one; a task that you changed stays, with a new one beside it. The paper then says "Planned for" that venue; one **Undo** takes back the project and all that came with it, unless you have worked in it since. A deleted conference project cannot come back once that conference has another project, for it can have only one; the message says which. If you delete or archive the project, the paper asks **Choose where next** again. Once you have sent it, **Submit elsewhere** has the venue filled in, and the project says where the paper is.
- **Night deadlines**: when a deadline is early in the morning, you see both: "Rebuttal due Tue 04:00, finish Mon". Times are in your time zone, also those noted before you traveled to another one.
- **Leave it to a coauthor** takes a paper off what waits for you. Its date stays on the calendar.

**On My Day** you see, only when there is something to say:

- what is yours to do within a week, or late, with the dates you added yourself. **Done** ticks one of those; what you send to the venue is noted on the paper's page. What is to finish today or tomorrow comes first, then what is late, then what has no date yet ("rebuttal due, set the date"). Each has its hour when it is known. It names two things, and **1 more** opens the list
- how many submissions to look at: the day you asked for has come, or the venue's own. A click opens the first. The line stays until each is answered
- "Did you submit it?" after the paper deadline of a conference project, or after the target date you set for a journal. A journal without a target date is never asked about. Nor does it ask about a deadline or date that had passed before you planned the paper there, a plan that you deleted, or a paper that you sent on to another venue meanwhile. **Yes** opens the form filled in, **Not yet** asks again tomorrow, **Don't ask again** ends it for this project

| In the list of submissions | Action                        |
| -------------------------- | ----------------------------- |
| Up, Down                   | Go to another submission      |
| Right, Left                | Open or fold a group          |
| Enter                      | Open the page of the paper    |
| N                          | Note what the site says       |
| O                          | Open the site in your browser |
| Delete                     | Delete the submission         |

| On the page of a paper  | Action                             |
| ----------------------- | ---------------------------------- |
| P                       | Make a point of the selected words |
| Enter, on a point       | Open or close it                   |
| Alt+Up, Alt+Down, on it | Move it                            |
| Delete, on it           | Delete it, with Undo               |

**In other places**: the page of an idea or a project says where its paper is, Overview has the deadlines, each with its hour and, for one at night, the day to finish on under it, and the calendar all dates. Windows notifications name the venue and the date, never the title. As with runs, a click on one that is already in the notification center does nothing, so what is to do is also on My Day.

**Reviews are confidential**, so they are kept apart:

- Their words come from you: copy them from the site or an email and paste them on the paper's page.
- They are in a file of their own beside your data, `%APPDATA%\io.github.envforio\reviews.db`, and **not in the backups**. After a restore, or on another computer, reviews may be without their words; paste them again if you need them.
- Scores, your points and your replies are in the database, so they are in the backups.
- You can delete the words of one paper's reviews; scores, points and replies stay.

## Notes

Your notes are Markdown files (`.md`) in a folder you choose, like a folder opened in VS Code. The first time, open a folder or create one; the menu under its name switches to another. An Obsidian vault opens as it is, and no file changes until you change it.

- **The tree** shows folders and notes. Click a note to open it. Right-click for a new note or folder, renaming, deleting and showing it in the file manager. Drag to move. Other files are not shown, and neither are folders named `assets`.
- **Saving** is automatic, when you pause. "Saved" shows at the top right of the note. If a file cannot be saved (its drive was pulled out, it is read-only), EnvForIO says so, keeps your text, also after closing, and tries again.
- **Templates**: the arrow beside **New note** (Ctrl+Shift+N) makes a note from a template. EnvForIO brings four along: Experiment, Paper, Idea and Group meeting. They are put into the folder `Templates` when you make the first note from one, or with **Change the templates**.
  - A template is a note like any other in that folder, so change it as you like, or add your own. An Obsidian vault with a folder for templates keeps that one.
  - Two lines at the top, `Name: {{date}} Group meeting` and `Folder: Meetings/{{year}}`, say what a new note is called and where it goes. They are not copied into it. Without them it has the title you type and goes beside the note you have open.
  - **Fields** such as `{{title}}`, `{{date}}`, `{{run result}}` or `{{citation key}}` are filled in. Type `{{` in a template to see them all, or click **Add a field**. A field with a wrong name is underlined and stays as text. The names are English in every language. `{{date:DD.MM.YYYY}}` and `{{time:HH:mm}}` work as in Obsidian.
  - A to-do that ends in "tomorrow" or "Friday" gets that day when the note is made.
  - Links, to-dos and tags in templates count nowhere: not in **Linked from**, not in the graph.
- **Write a note** on a past run, on a paper in the Library and on an idea fills in the note and opens it beside the run, the paper or the idea, with the cursor in the first empty part. It uses the template Experiment, Paper or Idea. The message that says so has **Undo**.
  - Afterwards the button says **Open its note**. EnvForIO knows the note by the link near its top, as in `- Run: [[run:...]]`: the first one that stands alone behind a word and a colon, above the second heading. You can rename and move the note. Without that line it is no longer the run's note.
  - A note that is there is opened as it is. If you changed what the run showed since, a message offers to **Add it at the end**.
- **Other programs** can have the same files open, such as VS Code, Obsidian, Git or a cloud drive. Their changes appear after a few seconds, and the cursor stays where it is. If you write in both at once, both changes end up in the note. Only when both changed the same place does your text go on in a new note named "... (your version ...)", while the other version stays where it was. A message above the notes names both, until you dismiss it.
- **Side by side**: a click on a link opens its note at the right of the one you read. The link you clicked stays at its height and is tinted, so the row reads as the path you took. Every open note can be typed in and saves by itself.
  - When there is no room for all, the others become strips with their title at the edges; a click on one brings it back. A strip with **+2** stands for two more. A window with room for one shows that one, and the bar at the top has the path.
  - A link in an earlier note replaces what is right of it. A link to a note that is open already goes to it and tints it for a moment; no note is open twice.
  - **Ctrl+click**, Ctrl+Enter with the cursor in the link, or **Open in place** in its right-click menu opens it in place of the note.
  - A run, a paper or an idea opens beside the text as well, with what one wants to know of it while writing: what the run showed, its commit, branch and how many files had changed. A button leads to its page. A project opens on its own page.
  - The cross closes one; what you opened from it stays. Escape closes the last one, if no menu, suggestion or input method needs the key. A click in the tree starts a new row.
  - Back and Forward bring a row back, each note where you were in it. After a restart the notes are open again; runs, papers and ideas are not.
- **The list** of folders and notes folds with the button at the left of the bar. In a window under 1150 px it is folded, and the button opens it over the notes.
- **Links**: type `[[` and pick a note, idea, paper, project or past run. Click a link to open it beside the note (see **Side by side**); a link to a note that does not exist yet creates it. Rest the pointer on a link, or press Ctrl+Shift+Space with the cursor in it, to see the beginning of the note, or what the paper, idea, project or run is, without leaving the text; this creates nothing. A note that begins with its name as a heading shows it once. Click the name in the bar at the top, choose **Rename** in the note's **...** menu, or press F2 to rename it. **Look of the text** in the same menu changes the font, size, line height and line width of all notes while you look at this one. Beside the text, below the outline, **Linked from** lists the notes that link to this one. Renaming or moving a note or folder updates the links to it in other notes (not those in the notes of an idea, paper or task) and the paths of its images. Text that only may be a link, such as in HTML or a comment, is left as it is, and EnvForIO names the notes to look at. If EnvForIO is ended in the middle of a rename, it updates the remaining links at the next start.
  - **To a section**: type `#` after the name, `[[Plan#`, and pick one of the note's headings; `[[#` offers those of the note you are in. A click opens the note at that heading and lights it up for a moment, and the card shows that section. In the text the link reads "Plan › Method"; write `[[Plan#Method|words]]` for words of your own. Of two headings with the same words, the second is offered with the one above it, `[[Plan#Data#Loss]]`. Signs that a link cannot hold, such as `|` or `#`, are left out of it.
  - **When you change the words of a heading** that links lead to, a message says how many there are once you leave the line. **Update them** makes them lead there again; nothing is changed without it. If you change a heading in another program, its links open the note and say that the section is not there any more.
  - **Unlinked mentions**, below **Linked from**, are sentences in other notes that say this note's name without a link. **Link** beside one makes those words a link, and **Undo** in the message takes that back. Names of less than four letters (two Chinese characters), dates, and notes in the Templates folder are left out, as are code, formulas and web addresses.
- **Cite a paper**: type `@` and words of its title, an author, the year or its key. Papers of your Zotero library (as last synced) and those only in EnvForIO are offered.
  - Enter cites it, `;` adds another paper, `,` adds a page, and Shift+Enter makes it a part of the sentence. In the text it reads "(Rivera et al., 2025, p. 4)" or "Rivera et al. (2025)"; the file has Pandoc's `[@rivera2025silence, p. 4]`. Names in Chinese characters read "陈晓明等 (2023)" and "陈晓明和李华 (2023)", Japanese ones have と and ほか. Click it to change it: `[-@key]` leaves the names out, `[see @key]` adds words. Enter goes on behind the brackets.
  - Rest the pointer on a citation to see the paper and to open it beside the note; Ctrl+click opens it in place.
  - **References** at the end of a note list what it cites. The list is not in the file. Click an entry to see where it is cited.
  - In Chinese and Japanese text EnvForIO writes `正如 @{chen2023}指出`, with a space before and braces around the key, so that Pandoc reads it too. Typed without them it still works here; the card on it offers **Set it apart**.
  - **Keys**: a paper has the key it has in Zotero (or Better BibTeX). One without a key gets one from EnvForIO, as in `rivera2025silence`, and keeps it for good. If a key changes in Zotero, sync, and notes with the old one still find the paper.
  - A dotted line below a citation means that no paper has this key, or that several have it. **Choose the paper** puts it right in the whole note.
  - A note that cites a paper is under **Linked from** on the paper's page, and joined to it in the graph.
- **Numbered equations**: put `{#eq:name}` after the `$$` that ends a formula, and it gets a number. `@eq:name` refers to it; type `@eq` to pick one. **Add a numbered equation** is in the note's **...** menu.
- **LaTeX from your paper**: paste `\begin{align} … \end{align}` as it is, without `$$` around it. `equation`, `align`, `gather`, `alignat`, `flalign`, `multline`, `eqnarray`, those with a star, `subequations`, `\[ … \]` and `\( … \)` are drawn, with the numbers LaTeX gives them: `\nonumber`, `\notag`, `\tag{…}` and `\\[2pt]` work, and `%` begins a comment.
  - One count goes through the whole note, also over formulas with `{#eq:name}`. In `$$` and `\[ \]` only what has a name has a number.
  - `\label{eq:loss}` gives a name. `\eqref{eq:loss}`, `\ref{eq:loss}` and `@eq:loss` all refer to it, and to `{#eq:loss}` too.
  - `\newcommand`, `\renewcommand`, `\DeclareMathOperator` and `\def`, on lines of their own or in a formula, hold for the formulas after them in that note.
  - `multline` is drawn with its lines in the middle, `flalign` like `align`. What cannot be drawn shows its source and says why.
  - Type `\begin{align}` at the start of a line, and its `\end` comes along. All else is yours to write: Enter is a new line, and rows end with the `\\` you type. If you type the `\end` too, there is still only one. Between `$$`, Enter goes on with the next row as before.
  - A `\begin{align}` without its `\end` takes only the lines up to the next empty one.
  - Words in brackets stay words. `\[ … \]` with other words on its line is a formula only with a LaTeX command in it, such as `\sum`; so is `\( … \)` unless it has just letters and signs such as `x` or `n = 20`. If a formula stays text, write it between `$`.
  - A command that stands for `\begin` or `\end`, as in `\def\be{\begin{equation}}`, is not known in the note: what you write with it stays text there. The LaTeX file has it as you wrote it, so LaTeX draws and numbers it, and the numbers after it differ from those in the note. The export says so.
  - In a PDF LaTeX counts a formula in a footnote where the footnote's number is, not where its text stands in the note. Put formulas with numbers into the text.
- **Export** (the note's **...** menu, or Ctrl+Shift+E) writes a note as a file for others. EnvForIO makes it itself; nothing has to be installed. The note is not changed.
  - **LaTeX**: "The whole document" is an article that is ready to compile; "Only the text" is for pasting into a paper, with the packages it needs in comments at the top. Citations become `\cite`, numbered equations `equation` with `\label` and `\eqref`, formulas you wrote as LaTeX stay as they are and keep their numbers, and the title comes from `title:` in the properties at the top, else from the first heading, else from the note's name. LaTeX that you write in a note goes through as it is. If it has commands that read or write files or start a program when the PDF is made, such as `\\input` or `\\write18`, the dialog names them first: look at them before you make a PDF of someone else's note.
  - **Diagrams** become pictures beside the file, such as `My-note-diagram-1.png`: on white and in light colors, however EnvForIO looks, and sharp in print. A Gantt chart has no line for today there. They are never wider than the text, and their source stands before them as a comment. A diagram that cannot be drawn stays as its code, and the dialog says so. It also says when a diagram is so large that its words will be small on a page. When you export again, the pictures of last time are replaced. One that you changed yourself, or any other file with that name, stays, and the new picture gets the next number.
  - A note with Chinese, Japanese or Korean needs XeLaTeX (in Overleaf: Menu, Compiler). The dialog says so, and so does the first line of the file.
  - **Markdown and .bib**: the note as it is, only the paths of its pictures lead back to where they are. Other programs such as Pandoc read its citations and equations.
  - The papers a note cites go into a **.bib** file beside it. Its name has "-" for spaces, which BibTeX does not allow.
  - **What will be different** is counted in the note before anything is written, such as links that become plain text, or a paper that is not in your library. **Show** goes to the place. Pictures from the web are never loaded, and HTML is left out. Emoji are missing in a PDF made by LaTeX.
  - EnvForIO remembers for each note where it went. If a file is open in another program, or the disk is full, nothing is written and the old file stays.
- **A number that leads to its run**: type `[[` and the beginning of a number, such as `[[72`, and the runs with it in their result are offered; the link shows the number. Words from a run's title, result, script or idea find it too, and then the link shows its title. The text after the `|` in a link is yours to change; the link stays with its run. A click shows the run beside the note. This works in reading notes and in the notes on ideas and tasks as well.
- **Marked text**: `==like this==` is shown as if marked with a pen.
- **Tables**: click into a cell, or go there with the arrows, and type. The note stays plain Markdown, and only the cell you type in changes.
  - Tab and Shift+Tab go to the next cell and back, Enter to the one below. Tab in the last cell adds a row. Enter in an empty last row takes the row away and leaves the table, as in a list; Escape leaves it, too. Shift+Enter begins a new line in the cell.
  - The bar at the table aligns the column and has menus to add, move and delete rows and columns. Point at a row or column for its grip: drag it, or click it for the same menu. By keyboard, Alt+Up and Alt+Down move the row, Alt+Shift+Left and Alt+Shift+Right the column.
  - **From and to a spreadsheet**: cells copied in Excel, Google Sheets or a web page go into the table from the cell you are in, and it grows if needed. Outside a table two or more rows become a new one. Cells that had something are written over, as in a spreadsheet; the message says so and has **Undo**. Ordinary text with line breaks, such as a sentence from a PDF, stays in the one cell. Drag over several cells and copy to take them along; **Copy for a spreadsheet** in the bar's last menu takes the whole table.
  - To make one, right-click and choose **Add a table**, or type its head, such as `| a | b |`, the line `|---|---|` below it, and Enter.
  - **Edit as Markdown** in the bar's last menu shows the table as it is written, until you press Escape or **Back to the table**.
  - If another program changes the table while a menu of it is open or a row is being dragged, nothing is done and a message says so.
  - If you line up the bars in another editor, a bar stays in line as long as the spaces in its cell allow. Nothing else is lined up for you. A cell beyond the columns of the head is shown pale, as most other programs leave it out.
- **Bold and italic**: Ctrl+B and Ctrl+I, for what is selected or the word at the cursor, and again to take it back. When you select text with the mouse, a small bar offers these, a marker, a link to a note, a citation and a formula. It goes with the next key you press. Turn it off in Settings → Appearance, **Tools at selected text**.
- **Code** between ` ``` ` lines has **Save as picture** and **Copy** at its top right. Name the language after the first ` ``` ` for its colors: `python`, `matlab` (or `m`), `octave`, `bash`, `cpp`, `json` or `latex`.
  - **Save as picture**, also in the right-click menu, is for slides and chats. It shows the picture as it will be, to copy or to save as PNG. Choose the background, light or dark, and line numbers; they are remembered for the next one. A title, such as the name of the file, is only in the picture, not in the note.
  - To take only some lines, select them first.
  - A line longer than 100 columns goes on below. One picture has room for 350 lines.
- **Footnotes**: type `[^` and pick **New footnote**, or one the note has. For a new one, type what it says in the field that opens; it goes to the end of the note as you type, and Enter or Escape closes the field. Shift+Enter starts a new line there. Ctrl+Z in the note takes the footnote back. What another program changes in it meanwhile shows in the field.
  - The text shows the label as it is in the file, `[^1]` or `[^name]`. Rest the pointer on it to read what it says. A click goes there, and **Back to the text** after its words leads back; with the cursor in it, Ctrl+Enter does both and Ctrl+Shift+Space shows the card.
  - A label with a dotted line is not finished: it has no words yet (click it to write them), or nothing in the text leads to it.
  - When you delete the last mark of a footnote, its words stay, and a message offers to delete them too.
  - `^[like this]` is a footnote said on the spot. It shows as a star; click it to edit.
  - Further paragraphs of a footnote are indented by four spaces in the file. Pandoc, GitHub and Obsidian read footnotes the same way.
- **Diagrams**: a block of code that starts with ` ```mermaid ` is shown as its drawing. Click it for its source, with the drawing below it as you write. EnvForIO draws what [Mermaid](https://mermaid.js.org) 13 knows: flowcharts, sequence, class, state and entity diagrams, Gantt and pie charts, mind maps, timelines, quadrants, xy charts, Git graphs, Sankey diagrams and more.
  - A mistake is named with its line, and the last good drawing stays, paler. **Details** has Mermaid's own words, in English.
  - Names in Chinese or other letters need quotes in some kinds, as in `branch "阈值"`. Sankey diagrams take English letters only.
  - Charts, such as Gantt and xy charts and timelines, are drawn for the width of the text, and again when that changes. A `timeline` that does not fit goes down the page; `timeline LR` keeps it across.
  - The colors and the font are EnvForIO's, light or dark; a theme set in the diagram is ignored. Colors given to single boxes with `style` or `classDef` are kept.
  - Point at a drawing for **Larger**, **Copy as picture** and **Copy as SVG**. One too wide for the text scrolls.
  - A drawing loads nothing from the web, and links in it lead nowhere. One that takes longer than 5 seconds is given up.
- **Images**: paste or drop one. It is saved in `assets` at the top of the folder. An image from the web loads only when you click **Load image**, because loading it tells its site that you read the note. That then counts for images from the same site while the note is open.
- **Graph** shows how your notes hang together: each note is a dot, each `[[link]]` a line, and the ideas, papers, projects and past runs you link to are dots of other colors. Open it with the button above the tree, with **Graph of your notes** in Ctrl+K, or right-click a note and choose **Show in graph**. The same folder always gives the same picture, and nothing of it is stored.
  - **All notes** shows the whole folder; notes without links stand in rows below. With some hundreds of notes, those that link to each other most stand together in groups. **Around one** shows what is one or two steps from a note: the one you picked, else the one open on the Notes page.
  - A larger dot has more links. A hollow one is a note you link to that is not written yet; **Create note** makes it.
  - Click a dot to see shortly what it is, with **Open note** (or idea, paper, project, run) and **Center here**. Point at a dot to light up what it is linked to. Drag, zoom and move as on a paper map.
  - The words below the graph say what the colors mean. Click one to hide or show that kind, or the notes without links.
  - The list on the left has the same things, with their number of links, and around a note what it links to and what links to it. The search looks in names and fades the rest of the picture; Enter picks the first one found, Down goes on in the list. Of notes with the same name the folder is shown too.
- **Outline**: a note with two or more headings has them beside the text, above **Linked from**. The one you are at is marked, while you scroll and while you type; a click goes there. The number beside a heading counts its open to-dos. Point at a heading for **Copy a link to this section**. A first line `# Title` names the note and is not in the list. In a narrow note, or with several side by side, the button in the bar or Ctrl+Shift+O opens both as a panel; in a wide one it hides them.
- **Folding**: point at a heading and click the arrow before it, or press Ctrl+Shift+[ with the cursor in the section, and Ctrl+Shift+] to open it. The button above the outline folds or opens all. Folding changes nothing in the file, and a note keeps its folds until EnvForIO closes. A fold opens by itself when a search, a link, the outline, Ctrl+Z or a change from another program goes into it, and before something hidden in it would be deleted: then the first press only shows it. A selection with words both before the folded heading and behind the fold, or of the whole note, is deleted at once. Copying a folded part copies all of it. Footnotes at the end of the note stay in sight.
- **Find and replace**: Ctrl+F looks in the note, Ctrl+H replaces, too. Enter or F3 goes to the next match, Shift+Enter or Shift+F3 to the one before; F3 also works with the field closed. **Aa** tells capitals apart, **ab** finds whole words. Chinese and Japanese have no spaces between words, so there **ab** makes no difference. It also finds what is not seen at first, such as the source of a formula, the address of a link, a citation key or something in a fold, and shows it when you come to it. It does not look in the list of references, or in the names a citation is shown with, as neither is in the file.
  - **Replace all** is one step for Ctrl+Z. It leaves the names of linked notes, addresses, citation keys, tags, fields of a template, and labels of footnotes and equations as they are, so that no link breaks, and in formulas the names of commands and environments, and says how many. To replace a command, search for it with its backslash: `\alpha`. **Replace** changes them one by one.
  - It works in the notes on ideas and papers as well.
- **Tags**: write `#method` anywhere in a note, or `tags:` in its properties. They are Obsidian's: letters of any language, digits, emoji and symbols such as `°`, `_`, `-` and `/`, not digits alone, so `#12` stays the number of an issue. A tag stands at the start of a line or behind a space. In code, formulas, links and addresses there are none. As in Obsidian, a color such as `#fff000` counts as one.
  - Type `#` in a line and the tags in use are offered, the most used first, with the number of their notes. At the start of a line, where a heading begins, they come with the first letter.
  - **Click a tag** to see the notes that have it, in the list at the left. `#method` finds `#method/loss` too. Ctrl+Enter does the same with the cursor in a tag; a tag you are writing in is clicked with Ctrl.
  - The search above the tree takes tags, too, also together with words: `#method teacher`. A `#` alone lists all tags.
  - Capitals make no difference. Tags in templates count nowhere, but a note made from the template has them.
- **Properties** are what stands between two lines of `---` at the top of a note, as in Obsidian: `status: draft`, `tags: [method, loss]`. They show as rows of a name and a value. Every line there has to read as one of them, belong to the one above it, or be a comment: a few words between two such lines are a text of the note, here and in what you export.
  - **Add one** with **Add property** in the note's **...** menu, or type `---` in the first line. Names and values that other notes have are offered. If you wanted a rule there, press Escape and go on writing.
  - A value is a text, a number, a date (click it for the calendar), a check box or a list, and it is what it looks like: `2026-12-31` is a date. Click the name to choose another kind, to rename the property or to remove it.
  - `[[` in a value offers notes to link to. A link opens on a click; the pencil beside it changes it. In a list or in the tags, Enter ends a value, for a tag also a comma or a space; Backspace takes the last one out.
  - With the keyboard, Up from the first line of the text leads into the rows, Up and Down go through them, and Escape brings back the value and leads to the text. What other notes have is offered as you type, or with Alt+Down in an empty field; choose with Down and Enter. Enter or Tab without choosing keep what you typed. Ctrl+Z works in the rows as in the text.
  - If another program changes a value while you write in it, you go on in the new value. If your words are gone from it, a message has them, with **Use it** to put them back. Ctrl+Z never takes back what it wrote; where it has changed the same value, your own step may stay.
  - Changing one property changes only its own lines in the file. Comments, the order, quotes and everything else stay as they are.
  - A value that is more than that, such as a list of lists, shows as it is written; click it to change it as text. If a part cannot be read for sure, all of it shows as text. **Edit properties as text** in the same menu, or below the rows, always shows the text.
  - While the rows show, typing, Delete and Ctrl+A in the note reach only the text below them.
- **Words**: the bar says how many words the note has, or the part you selected. Chinese and Japanese are counted in characters, with their full-width signs, as Word does. Blocks of code, formulas, citations, addresses and the properties at the top do not count.
- **Search** above the tree looks through all notes as you type and shows the notes; click one to see the words marked in it. Ctrl+K shows the sentences. A note must have every word, in any order. A link counts as the text you see, not the address behind it. `#method` finds the notes with this tag.
- **Daily note**: Ctrl+J, or **Today's note** on My Day, opens the note of today and makes it if needed, as `Daily/2026-12-27.md`. A new or empty one starts with your line for today from My Day; one that has a text is never changed, and the line stays on My Day. In an Obsidian vault with daily notes set up, it goes where Obsidian puts it.
- **To-dos with a day**: `- [ ] rerun seed 3 2027-01-02` comes into My Day on that day, and `- [ ] send the form due 2027-01-02` stays there until it is done. The sign that Obsidian's Tasks writes before a day, as in `pay rent 📅 2027-01-02`, stays in the file and is not shown; the day counts like one without it. A to-do without a day stays in its note only, also in a daily note.
  - Type the day in words at the end, for example `fri`, `due jan 15`, `明天` or `周五前`. A chip shows which day was read, and when you leave the line it is written out, as "fri" would be another day next week. The cross in the chip keeps your words. Ctrl+Z also brings them back.
  - A day in words that comes from another program, or was pasted, is only underlined. Click it to write it out.
  - Point at a to-do and click its day, or **Add a day**, to choose another one.
  - To-dos in code, in comments and in the folder `Templates` do not count.
- **The week's note**: **Draft this week's note** or **Draft last week's note** in Ctrl+K, or **Draft week note** on Stats for the week shown there, writes a note for the group meeting as `Weekly/2026-W53.md` (Monday to Sunday, by ISO week). It has the week's runs with what they showed by idea, those not answered yet, finished tasks by project or idea, papers you marked as read or took notes on, open questions, and what is due in the two weeks after. Tasks that belong to no project or idea stay out. Parts with nothing in them are left out, and days start when yours do. It is a plain note to edit. If there is one already it is opened as it is; when something is new since, a message offers to add it at the end.
- **Version history** has the earlier texts of a note. Open it from the note's menu.
  - **When a version is made**: when you have not typed for a minute, and when another program, such as VS Code, Git or a cloud drive, changed the file. How the note was before its first change is kept too. When you and another program write in turns, there is one version a minute at most, marked **Changed by you and another program**, unless a text has words or values that are nowhere else. A text that waits for its minute is in no version if EnvForIO is ended by force just then and the other program takes its words out before the next start. All versions of the last 30 days stay, then the last one of each day for a year. All together take 200 MB at most; when they would take more, the note that takes the most loses its oldest version first.
  - **The list** says what changed each time: words added and taken out, table cells, and **Changed by another program**. Pick one to see **What changed then** or **What restoring changes**, as **Lines** with the unchanged ones folded away, or on the **Page**. **Now** shows the text the note has now; **Go on writing**, the cross or Escape goes back to your notes, which are as you left them. In a narrow window the list and the version take turns.
  - **Restore** puts that text into the note as if you had typed it: it is saved the same way, and what another program writes meanwhile stays. The text you had becomes a version first. **Undo** in the message or Ctrl+Z takes it back.
  - The history goes along when a note is renamed or moved, also by another program.
  - A **deleted note** keeps its versions until they are too old. **Settings → Backups** lists deleted notes, with **Bring back**. (Your recycle bin has the file as well.)
  - **Your texts are then in a second place**: `%APPDATA%\io.github.envforio\note-history.db`, on this computer only, not in the notes folder and in no backup. Text you take out of a note stays there. **Settings → Backups** says how much it takes, and **Delete all versions** deletes it for good; from then on new versions are made again.
  - **Turning it off**: **Settings → Backups → Keep versions**. From then on no text is kept, so what you change or delete cannot be brought back here. The versions you have stay, whatever their age, until you delete them. Your notes are saved as safely as before: what you type is kept until it is in the file, and when you and another program change the same place, both texts stay. When you restore a version, the text it replaces is still kept. Turned on again, it goes on with the text your notes have then, and versions that have become too old meanwhile are deleted; the setting says how many.
  - Notes that are not UTF-8 text or larger than 5 MB have no versions. When versions cannot be stored, for instance because the disk is full, EnvForIO says so once and your notes are saved all the same.
- **Deleting** moves to the recycle bin. Where there is none, as on some network drives, EnvForIO does not delete.
- **Backups** in Settings do not include notes, and restoring one does not change them. Keep the folder in Git or a cloud drive.
- Files that are not UTF-8 text are listed but not opened, and links in them are not updated.

| In the notes tree | Action                         |
| ----------------- | ------------------------------ |
| Up, Down          | Go to another note             |
| Right, Left       | Open or close a folder         |
| Enter             | Open the note                  |
| F2                | Rename                         |
| Delete            | Move to the recycle bin        |
| Ctrl+N            | New note, anywhere on the page |
| Ctrl+Shift+N      | New note from a template       |
| Ctrl+Shift+F      | Search, anywhere on the page   |
| Ctrl+Shift+E      | Export the note in use         |

| In a note                   | Action                                 |
| --------------------------- | -------------------------------------- |
| Ctrl+F                      | Find                                   |
| Ctrl+H                      | Find and replace                       |
| F3, Shift+F3                | Next match, or the one before          |
| Ctrl+Shift+O                | Outline and links; again: back to text |
| Ctrl+Shift+[ , Ctrl+Shift+] | Fold or open the section               |
| Ctrl+Enter                  | In a tag: show the notes that have it  |

| With notes side by side | Action                               |
| ----------------------- | ------------------------------------ |
| Ctrl+Alt+Left, Right    | Go to the note before, or after      |
| Escape                  | Close the last one                   |
| Ctrl+Enter              | Open the link at the cursor in place |
| Alt+Left, Alt+Right     | Back, forward                        |

| In the graph's list | Action                       |
| ------------------- | ---------------------------- |
| Up, Down            | Pick another one             |
| Enter               | Open it                      |
| Escape              | Pick none                    |
| Ctrl+Shift+F        | Search, anywhere on the page |

Formulas go between `$` signs in a line, or between `$$` on lines of their own, or are written as in a paper (`\begin{align}`). Plain LaTeX works as you know it; the shortcuts are extra, and Ctrl+Z takes one back. Inside a formula:

| In a formula     | Gives                                                                             |
| ---------------- | --------------------------------------------------------------------------------- |
| `;a` `;b` `;G`   | α β Γ, and so on for every Greek letter; `;R` is ℝ                                |
| `a/b` with `//`  | `a//` makes a fraction with a on top                                              |
| `x_ij` `10^-3`   | The braces come by themselves; a space ends the script                            |
| `xsr` `xhat`     | x squared, x with a hat; also `inv` `bar` `vec` `dot`                             |
| `sum` `int`      | Sum, integral; also `prod` `lim` `sqrt` `norm` `abs`                              |
| `oo` `part`      | ∞ ∂; also `del` `inn` `<=` `->` `~=`, and `xx` for × and `!=` for ≠ after a space |
| `pmat` `cases`   | Matrix, cases; also `bmat` and `ali` for aligned lines                            |
| Tab, Shift+Tab   | The next or previous empty place; in a list, indent or not                        |
| Ctrl+Enter       | In the text: open the link at the cursor                                          |
| Ctrl+Shift+Space | In the text: show what is behind the link at the cursor                           |

## Reader

Paste the address of an RSS or Atom feed, or just a site (for example `quantamagazine.org`), and press Enter. Feeds refresh when EnvForIO starts and every three hours.

- **Article list**: articles appear newest first with cover images. Show All or Unread, and mark everything read.
- **Reading an article**: opening an article shows its summary and marks it read. Buttons:
  - **Open in browser**: reads the full article.
  - **Add to tasks**: creates the task "Read: …" with the link in its note.
  - **Mark as unread**: puts it back in the unread list.
- **In a narrow window** the feeds are folded away; the button at the top left of the articles shows or hides them, at any width.
- **Feed menu**: right-click a feed to mark it read or remove it.

## Monitor

The switch at the top right picks one of two views; EnvForIO remembers the last one. The line under the title counts only the machines that have answered and says how many have not. Until a machine answers, its last reading is shown dimmed, with its time, and its GPUs are not counted as free.

- **Runs**: whose each GPU is, and how your runs are doing. A run is one start of a script of yours.
  - **My runs**: your programs, with what each is testing, their machine, GPUs, running time and memory. A run on several GPUs is one row. Your programs are those of the account you sign in to the server with; only the script's name is shown, never its arguments.
  - **Alerts** (top right of My runs) sends a Windows notification when one of your runs ends. It is off until you tick a server there. While you have runs on a server without alerts, one line below them offers to turn them on; **Not now** ends that for good.
    - Only runs EnvForIO has seen are followed, so open Monitor once after starting one. EnvForIO then checks the server once a minute while it is in the tray, over one SSH connection, and stops when none of your runs is left there.
    - The notification comes one to two minutes after the end. It cannot tell a finished run from a crashed one, but says when a run was unusually short. Runs under a minute without a title are not reported.
    - If the connection was lost or EnvForIO was closed when a run ended, you are told at the next reading, with the times it ended between.
    - Ended runs stay under **Ended** until you answer or clear them.
    - Clicking the notification while it is on screen opens EnvForIO at that run. Later, from the notification center, Windows does not pass the click on.
  - **Add a title**, beside a run's name when you point at it, opens a field below it for what the run is testing: write "Per-class threshold, seed 3" and it is called that everywhere, with its script in small print. This works on every server, with alerts or without, while it goes on or after it ended; the pencil beside a title changes it. Without a title a run is called by its script and when it started; EnvForIO never keeps a command's arguments, as they can hold keys.
    - Without alerts, a run with a title is followed only while Monitor is open. When it is found to have ended, it is listed under **Ended**, but there is no notification.
  - **What a run showed**: under an ended run, type a sentence and press Enter or **Save**. The run leaves the list and is kept in **Past runs** with your answer. On the way you can mark it **Worked**, **Failed** or **Unclear** and add it to an idea, whose Results then show it. The cross clears a run without an answer.
    - **Suggested idea**: a run is offered the idea of its script's last run on the same server. Saving the answer adds the run to it, **Add** does so at once, **Pick another** chooses another idea, and the cross takes the suggestion away. Nothing is added before that. Two scripts of the same name on a server count as one, whatever folder they run in.
    - **Unusually short**: a run that took less than a quarter of what its script usually takes is marked, with the usual time, once there are at least three earlier runs to compare with (the last ten count). It may have finished or not: that is not known.
  - **The code it ran**: for a run on a server or in WSL that was started in a Git repository, small print beside its place says the commit, the branch and how many files had changes that were not committed: "9f3c2ab on main, 3 files changed". Click it for the full commit, with a button to copy it, the folder, and when this was read. The same is on a run in Past runs, in an idea's Results and on the card of a link to it.
    - It is what EnvForIO found when it first saw the run, which can be later than its start. From five minutes on the line says so, "as of 15:07", and the code may have changed in between. Once kept it never changes. For a run without Git, or whose folder could not be read, nothing is shown.
    - New files Git does not know are not counted. **Changes not known** means that Git did not answer in time or could not tell. EnvForIO only reads: it asks Git once for each of your own programs, and no file names, commit messages or remote addresses leave the server. Filters of a repository could write into it, so EnvForIO switches them off: Git LFS always, others (nbstripout, for example) if the server has Git 2.41 or newer. In such a repository the number of changed files can be too high.
  - **Past runs** (top right of My runs): every ended run, newest first, by day, each with its title and what it showed, and **Commit changed to …** when the script's run before it, from the same folder, had another commit. Click one to change anything you wrote, or to add a link to its page (on W&B, for example). **Copy link** gives a link to paste into any note, and **Linked from** lists the notes that have one. Show only those **Not answered**, those that **Worked**, **Failed** or are **Unclear**, or those of one idea; search by title, result, script, server, idea, link, branch or the first six or more characters of a commit. Deleting an idea keeps its runs.
  - **Free now**: GPUs with no program on them, under 5 % use and under 10 % memory for the last 10 seconds. The line under the page's title counts every GPU once, on both views: **in use** (yours, or computing for someone), **held but idle** (its memory is taken but it has not computed for 10 seconds, so it is not free) and **free**.
    - **Tell me when GPUs are free**: say how many you need, if you like how much memory each, and on which servers. EnvForIO then looks at those servers once a minute, also from the tray, and sends one Windows notification when one server has them all free. Clicking it while it is on screen opens Monitor with those GPUs outlined; the line above the free GPUs says which they are for a day, or until you put it away.
    - GPUs have to stay free for two minutes to count, so that the short pause between two runs of somebody else does not call you. If they are free already, the form says so and there is nothing to wait for.
    - Nothing is reserved: somebody else can still take them first.
    - There is one request at a time. It shows what it waits for and which servers do not answer, with **Change** and **Cancel**, and My Day's line about your servers mentions it. It survives a restart, and ends after 24 hours without a notification; Monitor then says so. While EnvForIO is closed or the PC sleeps, nothing is looked at.
    - A card counts with the size it is sold with: 24 GB finds a card that reports 22.5 GB.
  - **Who is using them**: GPUs and memory per person. Click one to outline their GPUs below. If a name is you as well (root in a container, a shared account), click it and choose **… is also me**.
  - **Every GPU**, colored by whose it is: dark blue-green is yours, pale blue-green someone else's, green free. An amber one has its memory taken but has not computed for 10 seconds. Point at one to see its use, memory, temperature and power, and who runs programs on it, with how much memory and for how long. Only your own programs show their name. By keyboard, Tab goes to a machine's GPUs, Left and Right through them, and Enter opens the machine. The blocks of the Machines view say the same.
  - This PC's programs are not listed, because Windows counts every desktop program that draws with the GPU. WSL does not tell which programs use the GPU, so those are not listed either.
- **Machines**: one tile per machine, colored by load. Start with This PC and add machines by hand with **Add machine**: a running WSL distribution, or a host from your SSH config (`%USERPROFILE%\.ssh\config`).
  - Each tile shows the machine's status, its GPUs as colored blocks, CPU, memory and the hottest GPU.
  - **Busy** is no warning: a GPU at full load does what it is there for. **Needs attention** is for trouble only, and the tile says which: a GPU at 85 °C or more, memory 95 % full, or a drive 95 % full with less than 100 GB left.
  - A machine that can't be reached is grayed out, with the reason, what to do about it, and when it was last seen. EnvForIO tries again every 10 seconds; **Try again** (also on Runs) does it now.
  - Right-click a tile to open it or remove it.
- **Detail** (click a machine in either view):
  - one tile per GPU: use, temperature, a minute's curve, VRAM and power, and the programs running on it: whose each is (**You** with your script for your own), its VRAM and running time. Point at a name for its process ID (PID), click it to copy that
  - a GPU heatmap of the last minute
  - CPU threads, memory and drives
- **Colors** of the blocks, curves and bars show the load: green is low, yellow from 70 %, red from 90 %. A figure is red only for what **Needs attention**: temperature, memory or a drive, whose bar turns red with it.
- **SSH and other users' programs**:
  - SSH uses Windows' own `ssh.exe` with your keys and never asks for or stores passwords. Nothing is installed on the server.
  - On servers that hide other users' processes, their users come from the lab's gpustat cache (`/var/lib/lab-gpustat-cache`) when the server has one. Otherwise they show as **Other user**.

## Settings

- **Keyboard shortcuts**: all of them in one list, and the shortcut of Quick add, which you can change. If another program already uses it, this says so.
- **General**: the language (English, 简体中文, 繁體中文 or 日本語; that of your system until you choose one), the page EnvForIO opens on, whether EnvForIO starts at sign-in, and Help:
  - **Check for updates** asks GitHub whether a newer EnvForIO is published and, if so, offers its download page. **Also check when EnvForIO starts** (off by default) does the same quietly at start-up and only speaks up when there is a new version. EnvForIO never downloads or installs anything itself: run the new installer over the old version, and your data is kept.
  - **Report a problem** opens a bug report on GitHub in your browser, with EnvForIO's version, your Windows version and where the log file is already filled in. Nothing is sent until you submit it yourself; the app has no telemetry.
  - **Open the log folder** shows `%LOCALAPPDATA%\io.github.envforio\logs`. If you attach `EnvForIO.log` to a report, look through it first.
  - All three are also in the search (Ctrl+K).
- **Appearance**: Light, Dark or System theme; text size; colors; the text of notes; the tools at selected text; the look of mini mode; your own CSS.
  - If the settings file is damaged, EnvForIO says so and starts with the standard settings. When you change one, it keeps the damaged file as `preferences_old_<date>.json` in `%APPDATA%\io.github.envforio`.
  - **Colors**: one for light and one for dark. The row in use now comes first. Petrol, Cobalt, Linen, Plum, Cocoa and Graphite are for both, **Atom One Dark** is for dark only. They are for everything: all windows, notes, code, diagrams and charts. Red for late, amber for due soon, the green, yellow and red of Monitor and the colors you gave to projects and calendars stay the same in all of them.
  - **Text of notes**: the font (only those on this computer are offered), the size, the line height and the line width. The sample below shows it, and so does the note itself with **Look of the text** in its **...** menu. **Back to normal** undoes all of it.
  - Code is in Hack (also as Hack Nerd Font) if it is installed on this computer, otherwise in Cascadia Code or Consolas.
  - **Your own CSS**: see below.
    EnvForIO follows what your system asks for, in every window and at once: on Windows a contrast theme, **Transparency effects** off and **Animation effects** off (Settings → Accessibility); on a Mac **Increase contrast** and **Reduce motion**. With a contrast theme, light or dark is the system's choice.
- **Planning**: available time per weekday, day start, even out the days, earliest deadline first.
- **Backups**: EnvForIO copies its database to `%APPDATA%\io.github.envforio\backups` once a day and keeps the last 14 copies. It also makes one before an update changes the database, and one before a restore (the last 5 of each are kept).
  - **Restore** puts all data back to how it was then: tasks, projects, ideas, papers, submissions and the other data in the database. Notes are not touched. Your current data is saved first, so a restore can be taken back. A timer that was running when the backup was made is stopped at that time.
  - If the daily backup fails, or the newest is more than two days old while EnvForIO has been running, this page says so, with the reason.
  - If the database cannot be opened when EnvForIO starts, a message says why. For a damaged file it offers to restore the newest backup that works, or to start empty when there is none. The damaged file is never deleted: it stays in `%APPDATA%\io.github.envforio` as `envio_old_<date>.db`.
  - The backups are on the same disk. For safety against a broken disk, copy the folder elsewhere now and then.
  - Theme, language, shortcuts, the look of mini mode and the places of its cards are kept in other files and are not part of it.
  - The words of the reviews you pasted are not part of it either (see Submissions).
  - **Versions of your notes**: whether versions are kept, how much the version history takes, **Delete all versions**, and the deleted notes you can bring back (see Notes).

### Your own CSS

For what Settings does not offer, EnvForIO can add a style sheet of yours to its look. In Settings → Appearance → **Your own CSS**, **Open folder** shows the folder with `style.css`; the first time it is made, with a few examples in it. Turn on **Use style.css**, and every time you save the file the change shows at once, in all windows but the tray menu; if Settings is open, as soon as you close it.

- **A mistake** in the file, such as a missing `}`, turns your CSS off, and a message says what is wrong and in which line. Save the file again and it is tried again. A property or value that does not exist does nothing, and is not a mistake.
- **Nothing is loaded** from the web or from other files. An address in `url()`, `@import` or `@font-face` is left out, and Settings says in which line; pictures written into the file (`data:`) and fonts of this computer (`local()`) work.
- **If something is hidden**: EnvForIO looks a moment after a change, when you open another page, and every few seconds. When it finds that your CSS hides the sidebar, the way to Settings, the bar at the top, the page or all the text of a note, it turns your CSS off and says so. It does the same when it does not get to a page at all. It cannot notice everything, such as a single button that is gone, or a page behind a picture that is written into the file. You can always go back by yourself:
  - Press Ctrl+, to open Settings and turn it off there. That works even when the whole window is blank. While Settings is open your CSS is not used at all, so nothing in the file can change or hide it. The page behind it shows EnvForIO's own look for as long.
  - Right-click EnvForIO in the tray and choose **Start without your CSS**. It starts again without it, once.
  - On Windows, hold Shift while EnvForIO starts.

These names stay from version to version. Others may change.

| Name                                                                                    | What it is                                                                   |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `--frame` `--background`                                                                | The window behind the blocks; a block                                        |
| `--foreground` `--muted-foreground`                                                     | Text; quiet text                                                             |
| `--muted` `--border`                                                                    | A pale fill, as behind code; a line                                          |
| `--primary` `--link`                                                                    | The accent; links                                                            |
| `--selected` `--selected-text`                                                          | What is chosen, and the text on it                                           |
| `--code-keyword` `--code-string` `--code-number` `--code-function`                      | Code in notes                                                                |
| `--code-property` `--code-type` `--code-operator` `--code-comment`                      | In code: names of parts, types, signs, comments                              |
| `--note-ink`                                                                            | The text of notes and of code                                                |
| `--note-font` `--note-size` `--note-line-height` `--note-measure`                       | The text of notes: font, size, height and longest length of a line           |
| `--note-marker`                                                                         | The color of `==marked==` text                                               |
| `.app-sidebar` `.app-bar` `.app-page`                                                   | The sidebar, the bar at the top, the page                                    |
| `.pane` `.nav-item`                                                                     | A block; a row of the sidebar                                                |
| `.note-pane` `.note-editor` `.cm-line`                                                  | A note with its title, its text, a paragraph of it                           |
| `.note-heading` `.note-h1` `.note-h2` `.note-h3`                                        | Headings, all or of one level                                                |
| `.note-strong` `.note-em` `.note-marked` `.note-link` `.note-cited`                     | Bold, italic, marked, a link, a citation                                     |
| `.note-quote` `.note-code` `.note-code-line` `.note-cells` `.note-foot` `.note-diagram` | A quote, code in a line, a line of code, a table, a footnote sign, a diagram |

Put colors for light in `:root` and those for dark in `.dark`:

```css
:root {
  --primary: #7a2e65;
}
.dark {
  --primary: #e9b5d7;
}
.note-editor .note-heading {
  color: var(--link);
}
```
