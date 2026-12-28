//! Is a run much shorter than its script usually takes? The machine never
//! says whether a program finished or crashed, so this does not either: it
//! only sets one length beside the others.
//!
//! Notable rules:
//! - at least 3 earlier runs: two can differ for any reason
//! - under a quarter of their median: runs with other settings often take
//!   half or twice as long, a run that broke early a small fraction. The
//!   median, because an earlier run that broke must not move the measure
//! - of the last 10 runs at most: a script made faster has a new usual
//!   length after a few runs, and one that breaks again and again is still
//!   marked the first five times

use crate::entity::job::ShortRun;

const FEWEST: usize = 3;
/// How many earlier runs to compare with.
pub const LAST: usize = 10;
const FRACTION: i64 = 4;

/// `earlier`: how long the last runs of the script took, in any order.
pub fn short(ran_ms: i64, earlier: &[i64]) -> Option<ShortRun> {
    if earlier.len() < FEWEST {
        return None;
    }
    let mut sorted = earlier.to_vec();
    sorted.sort_unstable();
    // Of an even number the lower one of the two in the middle: the claim is
    // that this run is short, so the doubt goes to the run.
    let usual_ms = sorted[(sorted.len() - 1) / 2];
    (ran_ms.saturating_mul(FRACTION) < usual_ms).then(|| ShortRun {
        runs: u32::try_from(earlier.len()).unwrap_or(u32::MAX),
        usual_ms,
    })
}

/// Does the name say what ran? Code typed after `python -c`, a notebook's
/// kernel or a program with no name but its number can be anything, so two
/// of them have nothing to do with each other.
pub fn names_a_script(name: &str) -> bool {
    let python_alone = name.starts_with("python") && !name.contains(".py");
    !python_alone && !name.starts_with("ipykernel") && !name.contains(", PID ")
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: i64 = 60_000;
    const HOUR: i64 = 60 * MIN;

    #[test]
    fn a_run_far_below_the_usual_is_short() {
        let earlier = [7 * HOUR, 6 * HOUR, 8 * HOUR, 7 * HOUR];
        let said = short(3 * MIN, &earlier).unwrap();
        assert_eq!((said.runs, said.usual_ms), (4, 7 * HOUR));
        assert_eq!(short(2 * HOUR, &earlier), None); // fewer epochs, say
        assert_eq!(short(20 * HOUR, &earlier), None);
    }

    #[test]
    fn a_quarter_itself_is_not_short() {
        let earlier = [HOUR; 3];
        assert_eq!(short(15 * MIN, &earlier), None);
        assert!(short(15 * MIN - 1, &earlier).is_some());
    }

    #[test]
    fn two_runs_say_nothing_yet() {
        assert_eq!(short(MIN, &[]), None);
        assert_eq!(short(MIN, &[7 * HOUR, 7 * HOUR]), None);
    }

    #[test]
    fn one_that_broke_early_does_not_move_the_usual_but_many_do() {
        let usual = [3 * MIN, 7 * HOUR, 7 * HOUR, 3 * MIN, 7 * HOUR];
        assert_eq!(short(3 * MIN, &usual).unwrap().usual_ms, 7 * HOUR);
        let mostly_short = [3 * MIN, 3 * MIN, 3 * MIN, 7 * HOUR];
        assert_eq!(short(2 * MIN, &mostly_short), None);
    }

    #[test]
    fn only_a_name_that_says_what_ran_is_compared() {
        for name in ["train.py", "gmx", "python_train.py", "my.package.train"] {
            assert!(names_a_script(name), "{name}");
        }
        for name in ["python", "python3.11", "ipykernel_launcher", "root, PID 7"] {
            assert!(!names_a_script(name), "{name}");
        }
    }
}
