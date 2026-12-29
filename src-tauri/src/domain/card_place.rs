//! Where a card stands on the desktop: always whole on a screen that is there
//! now, and beside the other cards when it is new.
//!
//! Notable rules:
//! - a card whose screen is still there stays where the user put it, moved in
//!   only as far as it hangs over an edge
//! - one whose screen is gone (unplugged, or not awake yet) comes to the first
//!   screen, beside what already stands there
//! - positions are physical pixels, as Windows counts them across screens; the
//!   size is in logical ones, so a card looks the same on a screen with
//!   another scale

use serde::{Deserialize, Serialize};

use super::menu_position::Rect;

const GAP: f64 = 8.0; // logical, as between the capsule and its card
const STEP: f64 = 32.0; // logical, to one that lies over another

/// Where a card was left.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Place {
    pub x: i32,
    pub y: i32,
    pub width: f64,
    pub height: f64,
}

/// The part of a screen windows may use, without the taskbar.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Screen {
    pub area: Rect,
    pub scale: f64,
}

fn overlap(a: Rect, b: Rect) -> i64 {
    // In i64: a damaged file can hold any number.
    let common = |a: i32, a_long: i32, b: i32, b_long: i32| {
        let [a, a_long, b, b_long] = [a, a_long, b, b_long].map(i64::from);
        ((a + a_long).min(b + b_long) - a.max(b)).max(0)
    };
    common(a.x, a.width, b.x, b.width) * common(a.y, a.height, b.y, b.height)
}

/// `rect` inside `area`; a larger one is cut to it.
fn inside(rect: Rect, area: Rect) -> Rect {
    let width = rect.width.min(area.width);
    let height = rect.height.min(area.height);
    Rect {
        x: rect.x.clamp(area.x, area.x + area.width - width),
        y: rect.y.clamp(area.y, area.y + area.height - height),
        width,
        height,
    }
}

/// `rect` where it is if nothing is there, else in the nearest free spot
/// beside one of `taken`. With no room left it lies a step down and right.
fn free_spot(rect: Rect, taken: &[Rect], screen: Screen) -> Rect {
    let is_free = |r: &Rect| taken.iter().all(|t| overlap(*r, *t) == 0);
    if is_free(&rect) {
        return rect;
    }
    let gap = (GAP * screen.scale).round() as i32;
    let beside = |t: &Rect| {
        [
            (t.x - gap - rect.width, t.y),
            (t.x + t.width + gap, t.y),
            (t.x, t.y + t.height + gap),
            (t.x, t.y - gap - rect.height),
        ]
    };
    let away = |r: &Rect| {
        let (x, y) = (i64::from(r.x - rect.x), i64::from(r.y - rect.y));
        x * x + y * y
    };
    let spot = taken
        .iter()
        .flat_map(beside)
        .map(|(x, y)| Rect { x, y, ..rect })
        .filter(|r| inside(*r, screen.area) == *r && is_free(r))
        .min_by_key(away);
    spot.unwrap_or_else(|| {
        let step = (STEP * screen.scale).round() as i32;
        let mut r = rect;
        for _ in 0..taken.len() {
            if taken.iter().any(|t| (t.x, t.y) == (r.x, r.y)) {
                (r.x, r.y) = (r.x + step, r.y + step);
            }
        }
        inside(r, screen.area)
    })
}

/// Would a card here lie exactly over another? Two cards that were out one
/// after the other can both have been given the same place.
pub fn hides(place: Place, taken: &[Rect]) -> bool {
    taken
        .iter()
        .any(|r| r.x.abs_diff(place.x) <= 8 && r.y.abs_diff(place.y) <= 8)
}

/// The window a card gets, in physical pixels, and the scale it is meant for.
/// `screens`: the first is where a card goes whose own is gone. `taken`: what
/// stands on the desktop already; a card `is_new` keeps clear of it.
pub fn stand(
    place: Place,
    is_new: bool,
    screens: &[Screen],
    taken: &[Rect],
) -> Option<(Rect, f64)> {
    let on = |screen: &Screen| Rect {
        x: place.x,
        y: place.y,
        width: (place.width * screen.scale).round() as i32,
        height: (place.height * screen.scale).round() as i32,
    };
    let own = screens
        .iter()
        .map(|s| (s, overlap(on(s), s.area)))
        .filter(|(_, seen)| *seen > 0)
        .max_by_key(|(_, seen)| *seen);
    let screen = own.map_or(screens.first(), |(s, _)| Some(s))?;
    let rect = inside(on(screen), screen.area);
    let rect = if is_new || own.is_none() {
        free_spot(rect, taken, *screen)
    } else {
        rect
    };
    Some((rect, screen.scale))
}

#[cfg(test)]
mod tests {
    use super::*;

    const fn rect(x: i32, y: i32, width: i32, height: i32) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }
    const HOME: Screen = Screen {
        area: rect(0, 0, 2560, 1392),
        scale: 1.25,
    };
    const RIGHT: Screen = Screen {
        area: rect(2560, -300, 1080, 1872),
        scale: 1.0,
    };

    fn at(x: i32, y: i32) -> Place {
        Place {
            x,
            y,
            width: 320.0,
            height: 400.0,
        }
    }

    fn put(place: Place, screens: &[Screen]) -> Rect {
        stand(place, false, screens, &[]).unwrap().0
    }

    #[test]
    fn a_card_stays_where_it_was_left() {
        assert_eq!(put(at(100, 50), &[HOME, RIGHT]), rect(100, 50, 400, 500));
        // On the other screen, above the first one's top, with its scale.
        assert_eq!(
            put(at(2600, -200), &[HOME, RIGHT]),
            rect(2600, -200, 320, 400)
        );
    }

    #[test]
    fn a_card_of_an_unplugged_screen_comes_to_the_first() {
        let all = [HOME];
        assert_eq!(put(at(2600, -200), &all), rect(2160, 0, 400, 500));
        assert_eq!(put(at(-32000, -32000), &all), rect(0, 0, 400, 500));
        assert_eq!(put(at(i32::MAX, 0), &all), rect(2160, 0, 400, 500));
    }

    #[test]
    fn mini_mode_of_a_maximized_or_minimized_window_is_on_the_screen() {
        // A maximized window begins 13 px outside; -32000 is a minimized one.
        for (x, y) in [(2173, -13), (-32326, -32000), (99_999, 40)] {
            let r = put(at(x, y), &[HOME, RIGHT]);
            assert!([HOME.area, RIGHT.area].iter().any(|a| inside(r, *a) == r));
        }
    }

    #[test]
    fn two_of_an_unplugged_screen_do_not_lie_on_each_other() {
        let first = put(at(2600, -200), &[HOME]);
        let (second, _) = stand(at(2700, 100), false, &[HOME], &[first]).unwrap();
        assert_eq!(overlap(first, second), 0);
        assert_eq!(inside(second, HOME.area), second);
    }

    #[test]
    fn a_card_over_an_edge_comes_in_and_a_huge_one_is_cut() {
        assert_eq!(put(at(2400, 1300), &[HOME]), rect(2160, 892, 400, 500));
        let huge = Place {
            width: 9000.0,
            height: 9000.0,
            ..at(0, 0)
        };
        assert_eq!(put(huge, &[HOME]), HOME.area);
    }

    #[test]
    fn a_new_card_stands_beside_mini_mode() {
        let mini = rect(2100, 40, 400, 630);
        let new = |taken: &[Rect]| stand(at(2100, 40), true, &[HOME], taken).unwrap().0;
        let first = new(&[mini]);
        assert_eq!(first, rect(1690, 40, 400, 500));
        let second = new(&[mini, first]);
        let third = new(&[mini, first, second]);
        let fourth = new(&[mini, first, second, third]);
        let all = [mini, first, second, third, fourth];
        for (i, a) in all.iter().enumerate() {
            assert_eq!(inside(*a, HOME.area), *a);
            assert!(all[i + 1..].iter().all(|b| overlap(*a, *b) == 0));
        }
    }

    #[test]
    fn with_no_room_left_cards_do_not_hide_each_other_whole() {
        let small = Screen {
            area: rect(0, 0, 500, 600),
            scale: 1.0,
        };
        let mini = rect(20, 20, 320, 504);
        let put = |taken: &[Rect]| stand(at(20, 20), true, &[small], taken).unwrap().0;
        let first = put(&[mini]);
        assert_eq!((first.x, first.y), (52, 52));
        let second = put(&[mini, first]);
        assert_eq!((second.x, second.y), (84, 84));
    }

    #[test]
    fn only_a_card_right_on_another_hides_it() {
        let other = [rect(1690, 40, 400, 500)];
        assert!(hides(at(1690, 41), &other));
        assert!(!hides(at(1710, 60), &other)); // the user's own overlap
        assert!(!hides(at(i32::MAX, i32::MIN), &other));
        let (r, _) = stand(at(1690, 40), true, &[HOME], &other).unwrap();
        assert_eq!(overlap(r, other[0]), 0);
    }

    #[test]
    fn the_users_own_overlap_is_kept() {
        let (r, _) = stand(at(100, 100), false, &[HOME], &[rect(120, 120, 400, 500)]).unwrap();
        assert_eq!((r.x, r.y), (100, 100));
    }
}
