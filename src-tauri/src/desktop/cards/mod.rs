//! Cards of their own: each of mini mode's four (Tasks, Month, Submissions,
//! GPUs) can be taken out of it into a small window on the desktop, and put
//! back. They are apart from the Todo Duo pair (`duo.rs`): neither the main
//! window nor mini mode hides them.
//!
//! A window is made when its card is taken out and destroyed when it is put
//! back, so a user who takes none out has none. Closing one in any way puts
//! it back. Every change of what is out or pinned goes to all windows as
//! `cards-changed`; what is remembered is in `kept.rs`, where a card may
//! stand in `domain/card_place.rs`.

mod kept;

use std::path::PathBuf;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};

use chrono::NaiveDate;
use serde::Serialize;
use specta::Type;
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Runtime, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

pub use kept::DeskCard;

use self::kept::Kept;
use super::{duo, monitor::Monitor, titles};
use crate::domain::card_place::{hides, stand, Place, Screen};
use crate::domain::menu_position::Rect;

const FILE: &str = "cards.json";
const CHANGED: &str = "cards-changed";
/// A dragged window reports every step: written once it rests.
const REST: Duration = Duration::from_millis(500);
/// A closed card is forgotten only after this. Whoever ends EnvForIO from
/// outside (Task Manager, `taskkill`) first asks its windows to close, which
/// looks as if the user closed the cards; they have to come back then.
const SURE: Duration = Duration::from_secs(10);
const LEAST: (f64, f64) = (240.0, 160.0); // logical

/// What the pages know of a card.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CardState {
    pub card: DeskCard,
    pub is_out: bool,
    pub is_pinned: bool,
}

struct Cards {
    file: PathBuf,
    kept: Mutex<Vec<Kept>>,
    /// Where each was put by us. As long as it stands there the user has not
    /// moved it, and the place it was left at is not lost to a screen that is
    /// away for a day.
    given: Mutex<Vec<(DeskCard, Place)>>,
    closed: Mutex<Vec<(DeskCard, Instant)>>,
    moved: Sender<()>,
}

fn lock<T>(what: &Mutex<T>) -> MutexGuard<'_, T> {
    what.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl Cards {
    fn one(&self, card: DeskCard) -> Option<Kept> {
        lock(&self.kept).iter().find(|k| k.card == card).cloned()
    }

    fn change(&self, card: DeskCard, change: impl FnOnce(&mut Kept)) {
        if let Some(kept) = lock(&self.kept).iter_mut().find(|k| k.card == card) {
            change(kept);
        }
        let _ = self.moved.send(());
    }

    fn list(&self) -> Vec<CardState> {
        lock(&self.kept)
            .iter()
            .map(|k| CardState {
                card: k.card,
                is_out: k.is_out,
                is_pinned: k.is_pinned,
            })
            .collect()
    }

    fn save(&self, is_end: bool) {
        let kept = lock(&self.kept); // held: two writers would share one file
        let mut cards = kept.clone();
        if !is_end {
            still_out(&mut cards, &lock(&self.closed), Instant::now());
        }
        if let Err(e) = kept::write(&self.file, &cards) {
            log::warn!("where the cards stand was not saved: {e}");
        }
    }

    fn save_at_rest(&self, moved: &Receiver<()>) {
        while moved.recv().is_ok() {
            while moved.recv_timeout(REST).is_ok() {}
            self.save(false);
        }
    }
}

/// What to write while it is not sure that the user closed them.
fn still_out(cards: &mut [Kept], closed: &[(DeskCard, Instant)], now: Instant) {
    for (card, at) in closed {
        if now.duration_since(*at) < SURE {
            if let Some(kept) = cards.iter_mut().find(|k| k.card == *card) {
                kept.is_out = true;
            }
        }
    }
}

/// At the end of EnvForIO, for a move that has not rested yet.
pub fn save_before_exit<R: Runtime>(app: &AppHandle<R>) {
    if let Some(cards) = app.try_state::<Arc<Cards>>() {
        cards.save(true);
    }
}

// ---------------------------------------------------------------------------
// Where they stand

fn place_of<R: Runtime>(window: &WebviewWindow<R>) -> Option<Place> {
    let at = window.outer_position().ok()?;
    let scale = window.scale_factor().ok()?;
    let size = window.inner_size().ok()?.to_logical::<f64>(scale);
    Some(Place {
        x: at.x,
        y: at.y,
        width: size.width,
        height: size.height,
    })
}

/// The same but for the rounding of a scaled screen.
fn is_near(a: Place, b: Place) -> bool {
    (a.x - b.x).abs() <= 1
        && (a.y - b.y).abs() <= 1
        && (a.width - b.width).abs() <= 1.0
        && (a.height - b.height).abs() <= 1.0
}

fn rect_of<R: Runtime>(window: &WebviewWindow<R>) -> Option<Rect> {
    let (at, size) = (window.outer_position().ok()?, window.outer_size().ok()?);
    Some(Rect {
        x: at.x,
        y: at.y,
        width: size.width as i32,
        height: size.height as i32,
    })
}

fn is_seen<R: Runtime>(window: &WebviewWindow<R>) -> bool {
    window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(true)
}

/// The screens, the main one first.
pub(super) fn screens<R: Runtime>(app: &AppHandle<R>) -> Vec<Screen> {
    let first = app.primary_monitor().ok().flatten();
    let all = app.available_monitors().unwrap_or_default();
    let mut screens: Vec<Screen> = Vec::new();
    for monitor in first.iter().chain(&all) {
        let area = monitor.work_area();
        let screen = Screen {
            area: Rect {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width as i32,
                height: area.size.height as i32,
            },
            scale: monitor.scale_factor(),
        };
        if !screens.contains(&screen) {
            screens.push(screen);
        }
    }
    screens
}

/// Mini mode's two windows as one, while they are on the screen.
fn mini_mode<R: Runtime>(app: &AppHandle<R>) -> Option<Rect> {
    let rect = |label| {
        let window = app.get_webview_window(label)?;
        is_seen(&window).then(|| rect_of(&window))?
    };
    let (capsule, card) = (rect(duo::CAPSULE)?, rect(duo::CARD)?);
    let right = (capsule.x + capsule.width).max(card.x + card.width);
    Some(Rect {
        x: capsule.x,
        y: capsule.y,
        width: right - capsule.x,
        height: card.y + card.height - capsule.y,
    })
}

/// Puts the window where the card was left, as far as the screens allow; the
/// first time, or where it would hide another card, beside mini mode.
fn put<R: Runtime>(app: &AppHandle<R>, window: &WebviewWindow<R>, card: DeskCard) {
    let cards = app.state::<Arc<Cards>>();
    let mini = mini_mode(app);
    let left = cards.one(card).and_then(|k| k.place);
    let (width, height) = card.size();
    let place = left.unwrap_or(Place {
        x: mini.map_or(0, |m| m.x),
        y: mini.map_or(0, |m| m.y),
        width,
        height,
    });
    let others = DeskCard::ALL.into_iter().filter(|c| *c != card);
    let taken: Vec<Rect> = others
        .filter_map(|c| app.get_webview_window(c.label()))
        .filter_map(|w| rect_of(&w))
        .chain(mini)
        .collect();
    let is_new = left.is_none() || hides(place, &taken);
    let Some((rect, scale)) = stand(place, is_new, &screens(app), &taken) else {
        return; // no screen at all
    };
    let given = Place {
        x: rect.x,
        y: rect.y,
        width: f64::from(rect.width) / scale,
        height: f64::from(rect.height) / scale,
    };
    let at = PhysicalPosition::new(rect.x, rect.y);
    let _ = window.set_position(at);
    let _ = window.set_size(LogicalSize::new(given.width, given.height));
    // Once more: on a screen with another scale Windows resizes it on the way.
    let _ = window.set_position(at);
    let mut all = lock(&cards.given);
    all.retain(|(c, _)| *c != card);
    all.push((card, given));
    drop(all);
    if is_new {
        cards.change(card, |kept| kept.place = Some(given));
    }
}

/// The window was moved or resized, by the user or by us.
fn note_place<R: Runtime>(window: &WebviewWindow<R>, card: DeskCard) {
    if !is_seen(window) {
        return; // a minimized one is at -32000
    }
    let Some(now) = place_of(window) else {
        return;
    };
    let cards = window.state::<Arc<Cards>>();
    let is_ours = lock(&cards.given)
        .iter()
        .any(|(c, given)| *c == card && is_near(*given, now));
    if !is_ours {
        cards.change(card, |kept| kept.place = Some(now));
    }
}

// ---------------------------------------------------------------------------
// In and out

/// Opens those that were out, behind the main window if that is shown.
pub fn start<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let file = app.path().app_data_dir()?.join(FILE);
    let (moved, rests) = channel();
    let cards = Arc::new(Cards {
        kept: Mutex::new(kept::read(&file)),
        given: Mutex::default(),
        closed: Mutex::default(),
        file,
        moved,
    });
    app.manage(cards.clone());
    let out: Vec<_> = cards.list().into_iter().filter(|c| c.is_out).collect();
    for CardState { card, .. } in &out {
        if let Err(e) = open(app, *card, None, false) {
            log::error!("a card did not open: {e}");
        }
    }
    if let Some(main) = app.get_webview_window("main").filter(is_seen) {
        if !out.is_empty() {
            raise(&main, false);
            let _ = main.set_focus();
        }
    }
    thread::spawn(move || cards.save_at_rest(&rests));
    Ok(())
}

/// `day`: the one picked in mini mode, for Tasks and Month.
///
/// NOTE: not from a command that runs on the main thread. On Windows making a
/// window there waits for itself.
fn open<R: Runtime>(
    app: &AppHandle<R>,
    card: DeskCard,
    day: Option<NaiveDate>,
    focused: bool,
) -> tauri::Result<()> {
    let label = card.label();
    let day = day.map_or(String::new(), |day| format!("&day={day}"));
    let (width, height) = card.size();
    let is_pinned = app
        .state::<Arc<Cards>>()
        .one(card)
        .is_some_and(|k| k.is_pinned);
    let builder = WebviewWindowBuilder::new(
        app,
        label,
        WebviewUrl::App(format!("index.html?window={label}{day}").into()),
    )
    .title(titles::of_card(app, card))
    .inner_size(width, height)
    .min_inner_size(LEAST.0, LEAST.1)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .skip_taskbar(true)
    // A double-click on its head would else make it as large as the screen.
    .maximizable(false)
    .minimizable(false)
    .always_on_top(is_pinned)
    .focused(focused)
    .visible(false);
    // Else the app's own menu goes to this window too. It is not drawn, but
    // Windows counts its height in at every change of the size.
    #[cfg(windows)]
    let builder = builder.menu(tauri::menu::Menu::new(app)?);
    let window = builder.build()?;
    #[cfg(windows)]
    window.hide_menu()?;

    put(app, &window, card);
    let watched = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => note_place(&watched, card),
        WindowEvent::CloseRequested { .. } => {
            log::info!("closing the window of {label}");
            let app = watched.app_handle();
            let cards = app.state::<Arc<Cards>>();
            lock(&cards.closed).push((card, Instant::now()));
            cards.change(card, |kept| kept.is_out = false);
            let moved = cards.moved.clone();
            thread::spawn(move || {
                thread::sleep(SURE);
                let _ = moved.send(());
            });
            tell(app);
        }
        // Its page is gone without a word: nobody reads the servers for it.
        WindowEvent::Destroyed => {
            if let Some(monitor) = watched.try_state::<Arc<Monitor>>() {
                monitor.watch(card.label(), None);
            }
        }
        _ => {}
    });
    window.show()
}

fn tell<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit(CHANGED, ());
}

pub fn list<R: Runtime>(app: &AppHandle<R>) -> Vec<CardState> {
    app.try_state::<Arc<Cards>>()
        .map(|cards| cards.list())
        .unwrap_or_default()
}

pub fn take_out<R: Runtime>(
    app: &AppHandle<R>,
    card: DeskCard,
    day: Option<NaiveDate>,
) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(card.label()) {
        return window.set_focus();
    }
    open(app, card, day, true)?;
    let cards = app.state::<Arc<Cards>>();
    lock(&cards.closed).retain(|(c, _)| *c != card);
    cards.change(card, |kept| kept.is_out = true);
    tell(app);
    Ok(())
}

pub fn put_back<R: Runtime>(app: &AppHandle<R>, card: DeskCard) -> tauri::Result<()> {
    log::info!("{} is put back by its cross or by mini mode", card.label());
    match app.get_webview_window(card.label()) {
        Some(window) => window.close(), // says so on its way, see `open`
        None => Ok(()),
    }
}

pub fn set_pinned<R: Runtime>(
    app: &AppHandle<R>,
    card: DeskCard,
    is_pinned: bool,
) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(card.label()) {
        window.set_always_on_top(is_pinned)?;
    }
    app.state::<Arc<Cards>>()
        .change(card, |kept| kept.is_pinned = is_pinned);
    tell(app);
    Ok(())
}

/// On top of all, then back to its own rank: that brings a window out from
/// under the others without taking the focus.
fn raise<R: Runtime>(window: &WebviewWindow<R>, is_pinned: bool) {
    let _ = window.set_always_on_top(true);
    let _ = window.set_always_on_top(is_pinned);
}

/// Brings the cards out from under other windows, and onto the screen should
/// Windows have left one where a screen was. (The tray menu's Show cards.)
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    let cards = app.state::<Arc<Cards>>();
    let screens = screens(app);
    for card in DeskCard::ALL {
        let Some(window) = app.get_webview_window(card.label()) else {
            continue;
        };
        let _ = window.unminimize();
        let _ = window.show();
        let is_off = place_of(&window)
            .and_then(|now| Some((now, stand(now, false, &screens, &[])?.0)))
            .is_some_and(|(now, seen)| (now.x, now.y) != (seen.x, seen.y));
        if is_off {
            put(app, &window, card);
        }
        raise(&window, cards.one(card).is_some_and(|k| k.is_pinned));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_card_closed_from_outside_comes_back_if_the_app_is_ended_with_it() {
        let dir = tempfile::tempdir().unwrap();
        let mut cards = kept::read(&dir.path().join("cards.json")); // none is out
        let closed_at = Instant::now();
        let closed = [(DeskCard::Gpus, closed_at)];
        still_out(&mut cards, &closed, closed_at + SURE);
        assert!(cards.iter().all(|k| !k.is_out));
        still_out(&mut cards, &closed, closed_at + SURE / 2);
        let out: Vec<_> = cards.iter().filter(|k| k.is_out).map(|k| k.card).collect();
        assert_eq!(out, [DeskCard::Gpus]);
    }
}
