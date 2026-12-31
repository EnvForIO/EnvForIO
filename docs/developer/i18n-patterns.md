# Internationalization (i18n)

The interface is made for English, Simplified Chinese (`zh-Hans`), Traditional Chinese (`zh-Hant`, as in Taiwan) and Japanese (`ja`). Only the interface is translated. What the user wrote, notes and files EnvForIO writes, exports, the user guide, release notes and the log stay as they are.

A language is offered once its entry in `locales/languages.json` says `"ready": true`. That file is the only switch: Settings, the system's language and Rust all read it.

## Files

| File                                | Role                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `locales/en.json`                   | Every text, flat dotted keys. English is the source and the fallback             |
| `locales/<tag>.json`                | The other languages. A key that is missing shows in English                      |
| `locales/languages.json`            | The languages, each with its own name, and whether it is offered                 |
| `src/i18n/start.ts`                 | Loads the window's language before it shows anything, and follows a change of it |
| `src/i18n/words.ts`                 | Lists (`inRow`), first letters (`startSmall`, `startBig`), numbers (`counted`)   |
| `src/i18n/LanguageRoot.tsx`         | Draws a window anew when the language changes                                    |
| `src/i18n/pseudo.ts`                | A made-up language that shows what is not translated                             |
| `src-tauri/src/language.rs`         | Which language it is, and the texts Rust shows itself                            |
| `src/lib/day-label.ts`              | Days, times, months and weekdays in the language                                 |
| `src/lib/duration.ts`               | Durations                                                                        |
| `src/lib/read-day/`                 | Reads typed days: `english.ts`, `han.ts` (Chinese and Japanese)                  |
| `src/pages/tasks/read-han-title.ts` | The strict rule for a day in a Chinese or Japanese title                         |

Every window asks Rust with `get_language`: the choice in Settings, else the system's language (`zh-CN` and `zh-SG` are Simplified; `zh-TW`, `zh-HK` and `zh-MO` Traditional; a script in the tag counts first), else English. So an update can change the language by itself: the choice is the first thing in Settings, with the word "Language" beside the translated one (`LanguageChoice.tsx`). Saved preferences send `preferences-changed`, and every window asks again.

## Writing a Text

```typescript
const { t } = useTranslation()
t('menu.about', { appName: 'EnvForIO' }) // a value
t('plans.streak', { count }) // plans.streak_one, plans.streak_other
```

Outside React use `i18n.t(...)` from `@/i18n/config`, when the text is needed and never in a constant of the module: that one would keep the first language.

- **One text is one whole sentence**, with placeholders. No `' and '`, no `+ 's'`, no half sentence before a button. For a button or a link in the middle use `<Trans>` with a tag, as `plans.moveRest` does.
- **Facts beside each other** may be a list: `inRow(project, day)`. It takes the language's comma. Never build a sentence with it. Whole sentences after each other: `inSentences` for those without their last point, `together` for those that have it, and `gap()` between a sentence and the button behind it. Chinese and Japanese have no space there.
- **A name and what it stands for**, "Worked: 78%": `named(name, what)`, with the language's colon.
- **No `toLowerCase()` for looks.** `startSmall(text)` changes the first letter only in English, so `GPU 2` stays whole elsewhere.
- **Plurals** always go through `count`. Chinese and Japanese have only `_other`, and `_zero` where English has it.
- **Days, times, durations and numbers** come from the files above. ast-grep refuses `toLocaleDateString`, `Intl.DateTimeFormat` and `Intl.NumberFormat` elsewhere.
- **No fixed widths** that fit the English word.

## What Leaves EnvForIO Is English

A text that goes to other people or into a file is not in the interface's language, as its readers may not know it. It stands in the code, without a key:

- copied replies to reviewers: their headings and "Please see the reply to …" (`submissions/paper/replies.ts`)
- a copied citation of a found sentence (`command-palette/sentence.ts`, which takes its words from `getFixedT('en')`)
- exports, week notes and templates (Rust)

What is drawn inside a note does not go by the language either: a link to a heading reads "Plan › Method" everywhere (`sectionPath`).

What the user takes over as their own is the other way round: the usual steps of an idea are offered in the language and then saved as they are, also when the language changes. Code that compares such saved words has to know the English ones too (`isStep`), or those of all languages (`submissions/event-names.ts`: "海报" and "ポスター" are on their day, not due by it).

## Errors and Other Texts from Rust

An error has the key of a text and the values in it; the window words it (`errorText`), the log gets the English.

```rust
AppError::refused("error.paper.noDoi").with("doi", &doi)
AppError::refused("error.file.open").with("path", path).with_words("why", "error.why.gone")
AppError::fault("weekday is 0-6") // cannot happen through the interface
```

- Write the key out in full, so that the test finds it.
- A column that keeps why something failed gets `to_column()`, and `AppError::from_column` reads it.
- A value can be a text of its own (`with_words`, also with values in it) or a day (`with_day`).
- `Invalid` is only for English sentences that an older version kept in a column. Nothing makes it any more.
- Windows notifications of submissions are worded in Rust (`reminder.*`, `service/submissions/reminders.rs`) and never name a paper. Those about runs and GPUs are worded by the main window.
- Rust shows a few texts itself: the dialog when the database does not open (`rescue.*`), window titles (`desktop/titles.rs`) and Linux's tray menu.
- The name of a change that can be undone (`"Delete task"`) is worded with `undo.what.<name>`.
- The page of the start guard in `index.html` is English: it is for when no file loads.

## Typed Days, Times and Durations

All forms work in every language, so English ones can be typed in a Chinese interface. Full-width digits and signs count as their usual ones.

| What                           | Examples                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| Days                           | 明天, 后天, 周五, 下周三, 3天后, 月底, 1月15日, 後天, 下週三, 明後日, 来週水曜, 3日後, 月末 |
| Until when                     | 周五前, 截止周五, 金曜まで, 〆切 金曜                                                       |
| Times (at the start of a task) | 下午3点, 下午3点到5点半, 15点30分, 午後3時                                                  |
| Durations                      | 2小时, 1个半小时, 半小时, 45分钟, 2時間, 1時間半                                            |

`1/15` is a date only in Chinese and Japanese, where the month is always first. `3点` without 上午 or 下午 is not read: it could be either, or three points.

**In a title** a Chinese or Japanese day counts only when a space or `，` sets it apart, at the end or at the start, and nothing beside it belongs to it. So `交报告 周五前` and `明天 开会` are read; `整理周五组会记录`, `明天开会`, `每 周五` and `明日香の論文を読む` are not. A new form needs titles that only look like it in `read-han-title.test.ts`.

Rust and the frontend read durations and times each for themselves. `domain/duration_cases.json` and `domain/clock_cases.json` are tested on both sides.

## Input Methods

While an input method composes a word, Enter, Escape and the arrows belong to it. `quietWhileComposing` (`src/lib/keys.ts`) keeps them from every handler in every window, those of libraries too; only CodeMirror sees them, inside the editor. A handler needs no check of its own, unless it listens on the window in the capture phase and is for the editor too (`use-row-keys.ts`). A test of such keys calls `quietWhileComposing()` first.

## Fonts

In Chinese “ and ” are as wide as a sign, but Segoe UI has narrow ones and stands first. `--marks` puts those of YaHei or JhengHei before it, by a font face for these two signs only. The text of notes has `--note-sans` without it, as it may be in any language. `text-autospace` leaves a little room between Chinese or Japanese and Latin words, and `text-wrap-style: pretty` leaves no sign alone on a last line, both outside editors.

`lang` on the document picks the shape of a sign, and `--han` in `theme-variables.css` the font for it: YaHei, JhengHei or Yu Gothic behind Segoe UI. A new font list ends with `var(--han)`.

## Checks

```bash
npx vitest run src/i18n      # keys, placeholders and plurals of all languages; keys that Rust names
VITE_ALL_LANGUAGES=1 npm run build   # offers all languages and the made-up one in Settings
```

Set the variable for a Tauri build too: Rust reads it when it is compiled. In the made-up language `Ƥşḗŭḓǿ` every text has accents, is a third longer and stands in `⟦ ⟧`. What is plain is the user's own, a date, or not translated.

## Adding the Translation

1. Fill `locales/<tag>.json`. Keep the placeholders and tags; leave `_one` out in Chinese and Japanese.
2. Localize, do not translate word by word. Examples of typed dates (`date.example`, `field.badMinutes`) get forms of the language.
3. Set `"ready": true`. From then on the test wants every key.

Some texts stand before or after a number that is drawn larger (`stats.sum.*`, `research.sum.*`, `submissions.list.figure.*`, `duo.gpus.figure.*`) or before a field (`projects.plannedOf`): the number comes first.

What the English does not say:

| Key                                  | Meaning                                                                                  |
| ------------------------------------ | ---------------------------------------------------------------------------------------- |
| `calendar.previous`, `calendar.next` | The week, weeks, month or period before and after; one text for all                      |
| `duration.bar.*`                     | Over a bar about 24 px wide: two signs behind the number at most                         |
| `conferences.left`                   | A countdown: `{{time}}` is "12d 4h" or "<1m"                                             |
| `submissions.paper.sent.*`           | Something that has been: a line of the history, and a suggestion for a date that is over |
| `undone.without`                     | A paper is back, but its `{{what}}` (DOI, arXiv id, Zotero link) is not                  |
| `ideas.step.*`                       | Steps an idea is offered; they are saved as the user's own words                         |

## Terms That Stay English

In every language, also inside a sentence:

- **Papers**: rebuttal, camera-ready, DOI, arXiv, BibTeX, PDF, AoE, R1, R2, names of conferences, journals and publishers, decisions in the words of a venue (Weak accept, Major revision)
- **Code and machines**: commit, branch, Git, GPU, CPU, VRAM, PID, SSH, WSL, VPN, script names, units (GB, W, GHz, °C)
- **Notes**: Markdown, LaTeX, UTF-8
- **Files and links**: ICS, CSV, JSON, URL schemes
- **Names**: EnvForIO, Zotero, Obsidian, GitHub, ccfddl, Outlook, Windows
- **Keys**: Ctrl, Shift, Alt, Enter, Esc, Tab, Space
