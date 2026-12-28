//! The one number for today: how long everything planned for today takes.
//!
//! It is the safety line's share of each project, plus every task in My Day
//! that the line does not know: those outside its projects, and meetings of
//! its projects that have a time but no estimate. Finished tasks stay in it,
//! as in the line, so finishing something does not make the day longer or
//! shorter.
//!
//! When that is more than the time there is, `leave_out` finds what could
//! wait: it keeps the tasks at the top of the user's list.

use std::collections::HashSet;

/// A task of My Day.
#[derive(Debug, Clone, Default)]
pub struct Listed {
    pub id: i64,
    pub parent: Option<i64>,
    pub project: Option<i64>,
    pub estimate: Option<i64>, // minutes
    pub slot: i64,             // minutes from its start to its end time; 0 without
    pub has_budget: bool,      // its phase has one, so the line counts a share of it
    pub done: bool,
}

/// A task beside the safety line, with its subtasks as one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Beside {
    pub id: i64,
    pub minutes: i64,
}

/// The tasks that count beside the line, and the open ones nobody said the
/// length of. `in_line`: the projects with a share today.
pub fn beside_line(listed: &[Listed], in_line: &HashSet<i64>) -> (Vec<Beside>, Vec<i64>) {
    let ids: HashSet<i64> = listed.iter().map(|t| t.id).collect();
    let mut beside = Vec::new();
    let mut unestimated = Vec::new();
    for task in listed {
        if task.parent.is_some_and(|parent| ids.contains(&parent)) {
            continue; // counted with its parent
        }
        // The parent is a budget for its subtasks, or their sum if they need more.
        let subtasks = listed.iter().filter(|s| s.parent == Some(task.id));
        let of_subtasks: i64 = subtasks.filter_map(|s| s.estimate).sum();
        let estimate = task.estimate.unwrap_or(0).max(of_subtasks);
        let minutes = if estimate > 0 { estimate } else { task.slot };
        if minutes == 0 && !task.done {
            unestimated.push(task.id);
        }
        let is_known = task.project.is_some_and(|p| in_line.contains(&p))
            && (estimate > 0 || task.has_budget || task.parent.is_some());
        if minutes > 0 && !is_known {
            beside.push(Beside {
                id: task.id,
                minutes,
            });
        }
    }
    (beside, unestimated)
}

/// Which of `movable`, in the order of the list, to do another day so that
/// the rest fits in `capacity`: from the end of the list up, and none that
/// need not move. When it does not fit without all of them either, those that
/// make it shorter; none when none does.
/// `minutes_without` says how long the day is without some of them. That is
/// not a subtraction: the safety line fills room with other work.
pub fn leave_out<E>(
    movable: &[i64],
    capacity: i64,
    mut minutes_without: impl FnMut(&[i64]) -> Result<i64, E>,
) -> Result<Vec<i64>, E> {
    let mut out = Vec::new();
    let mut goal = capacity;
    for id in movable.iter().rev() {
        out.insert(0, *id);
        goal = minutes_without(&out)?.max(capacity);
        if goal == capacity {
            break;
        }
    }
    // The last one taken out may have made room for smaller ones below it,
    // and the line may have filled the room of another with other work.
    for id in out.clone() {
        let others: Vec<i64> = out.iter().copied().filter(|o| *o != id).collect();
        if minutes_without(&others)? <= goal {
            out = others;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task(id: i64, estimate: i64) -> Listed {
        Listed {
            id,
            estimate: (estimate > 0).then_some(estimate),
            ..Listed::default()
        }
    }

    #[test]
    fn counts_every_task_once_and_not_those_of_the_line() {
        let listed = [
            task(1, 60),
            Listed {
                project: Some(1),
                ..task(2, 90) // in project 1's share
            },
            Listed {
                project: Some(9),
                ..task(3, 30) // a project without a line today
            },
            Listed {
                slot: 90,
                ..task(4, 0)
            },
            task(5, 0),
            Listed {
                done: true,
                ..task(6, 0)
            },
            task(7, 45),
            Listed {
                parent: Some(7),
                ..task(8, 20) // within 7's 45
            },
            Listed {
                project: Some(1),
                slot: 60,
                ..task(9, 0) // a meeting the line cannot know
            },
            Listed {
                project: Some(1),
                slot: 60,
                has_budget: true,
                ..task(10, 0) // the line has its share of the phase's budget
            },
        ];
        let (beside, unestimated) = beside_line(&listed, &HashSet::from([1]));
        let found: Vec<_> = beside.iter().map(|b| (b.id, b.minutes)).collect();
        assert_eq!(found, [(1, 60), (3, 30), (4, 90), (7, 45), (9, 60)]);
        assert_eq!(unestimated, [5]);
    }

    /// Tasks 1, 2, 3, ... of these minutes beside `fixed` ones.
    fn left_out(minutes: &[i64], fixed: i64, capacity: i64) -> Vec<i64> {
        let ids: Vec<i64> = (1..=minutes.len() as i64).collect();
        let without = |out: &[i64]| {
            let gone: i64 = out.iter().map(|id| minutes[*id as usize - 1]).sum();
            Ok::<_, ()>(fixed + minutes.iter().sum::<i64>() - gone)
        };
        leave_out(&ids, capacity, without).unwrap()
    }

    #[test]
    fn what_is_lowest_in_the_list_waits() {
        assert_eq!(left_out(&[60, 60, 60], 0, 120), [3]);
        assert_eq!(left_out(&[60, 60, 60], 0, 60), [2, 3]);
    }

    #[test]
    fn a_small_task_below_a_large_one_can_stay() {
        assert_eq!(left_out(&[60, 240, 15], 0, 120), [2]);
    }

    #[test]
    fn moves_what_helps_when_not_all_can_fit() {
        assert_eq!(left_out(&[60, 0, 30], 300, 240), [1, 3]);
        assert!(left_out(&[0], 300, 240).is_empty());
        assert!(left_out(&[], 300, 240).is_empty());
    }
}
