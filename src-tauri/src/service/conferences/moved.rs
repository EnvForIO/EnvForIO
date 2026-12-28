//! Deadlines that a download moved, for My Day to tell. Only a change in
//! ccfddl's list counts: a project whose deadline the user set otherwise
//! has not moved. The project's page shows every difference (RoundBanner).

use std::collections::HashMap;

use chrono::DateTime;
use rusqlite::{params, Connection};
use serde::Serialize;
use specta::Type;

use super::{local_day, project_round};
use crate::errors::AppResult;
use crate::service::projects::query as project_query;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MovedDeadline {
    pub project_id: i64,
    pub conference: String,   // "MICCAI 2027"
    pub from: Option<String>, // the project's deadline, 'YYYY-MM-DD'
    pub to: String,
}

/// The paper deadline's day of a project's round, as ccfddl has it now.
fn deadline(conn: &Connection, project: i64) -> AppResult<Option<(String, String)>> {
    let Some(round) = project_round(conn, project)? else {
        return Ok(None);
    };
    let stage = round.edition.stages.get(round.stage as usize);
    let day = stage.and_then(|s| s.deadline_at).and_then(local_day);
    Ok(day.map(|day| (format!("{} {}", round.title, round.edition.year), day)))
}

fn projects(conn: &Connection, condition: &str, from: i64) -> AppResult<Vec<i64>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT project_id FROM conference_projects WHERE {condition} ORDER BY project_id"
    ))?;
    let ids = stmt.query_map([from], |r| r.get(0))?;
    Ok(ids.collect::<Result<_, _>>()?)
}

/// The deadline of every conference project, to compare after a download.
pub fn deadlines(conn: &Connection) -> AppResult<HashMap<i64, String>> {
    let mut found = HashMap::new();
    for project in projects(conn, "?1 IS NOT NULL", 0)? {
        if let Some((_, day)) = deadline(conn, project)? {
            found.insert(project, day);
        }
    }
    Ok(found)
}

/// Notes which ones are another day than `before`. `now` as in RFC 3339.
pub fn mark(conn: &Connection, before: &HashMap<i64, String>, now: &str) -> AppResult<()> {
    let at = DateTime::parse_from_rfc3339(now).map_or(0, |t| t.timestamp_millis());
    for (project, day) in deadlines(conn)? {
        if before.get(&project).is_some_and(|old| *old != day) {
            conn.execute(
                "UPDATE conference_projects SET moved_at = ?2 WHERE project_id = ?1",
                params![project, at],
            )?;
        }
    }
    Ok(())
}

/// Those moved since `from` whose projects still have another deadline.
pub fn since(conn: &Connection, from: i64) -> AppResult<Vec<MovedDeadline>> {
    let mut moved = Vec::new();
    for project_id in projects(conn, "moved_at >= ?1", from)? {
        let project = project_query::get(conn, project_id)?;
        let Some((conference, to)) = deadline(conn, project_id)? else {
            continue;
        };
        if project.is_archived || project.deadline.as_deref() == Some(&to) {
            continue;
        }
        moved.push(MovedDeadline {
            project_id,
            conference,
            from: project.deadline,
            to,
        });
    }
    Ok(moved)
}

/// The user has seen it; it is told again when it moves again.
pub fn dismiss(conn: &Connection, project: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE conference_projects SET moved_at = NULL WHERE project_id = ?1",
        [project],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::domain::conference::{parse_all, tests::SAMPLE};
    use crate::entity::conference::RoundRef;
    use crate::service::conferences::{create_project, replace_all};
    use crate::service::projects::mutation::ProjectInput;

    const HOUR: i64 = 3_600_000;

    #[test]
    fn only_what_a_download_changed_until_taken_over_or_dismissed() {
        let mut conn = open_in_memory();
        let mut list = parse_all(SAMPLE).unwrap();
        replace_all(&mut conn, &list, "2026-11-20T00:00:00Z").unwrap();
        let input = ProjectInput {
            name: "paper".into(),
            color: "#f97316".into(),
            start_date: None,
            deadline: None,
            buffer_days: 0,
            is_archived: false,
        };
        let round = RoundRef {
            key: "nips".into(),
            edition_id: "nips99".into(),
            stage: 0,
        };
        let p = create_project(&mut conn, &input, &[], &round, "2026-11-20", None).unwrap();
        let old = p.deadline.unwrap();

        // The same list again, and a project moved by hand: no news.
        replace_all(&mut conn, &list, "2026-11-21T00:00:00Z").unwrap();
        let by_hand = "UPDATE projects SET deadline = ?1";
        conn.execute(by_hand, ["2099-01-01"]).unwrap();
        assert_eq!(since(&conn, 0).unwrap(), []);
        conn.execute(by_hand, [&old]).unwrap();

        let nips = list.iter_mut().find(|c| c.key == "nips").unwrap();
        let at = nips.editions[0].stages[0].deadline_at.as_mut().unwrap();
        *at += 48 * HOUR;
        let new = local_day(*at).unwrap();
        replace_all(&mut conn, &list, "2026-11-22T00:00:00Z").unwrap();
        let moved = since(&conn, 0).unwrap();
        assert_eq!(moved[0].conference, "NeurIPS 2099");
        assert_eq!((moved[0].from.as_ref(), &moved[0].to), (Some(&old), &new));
        let later = DateTime::parse_from_rfc3339("2026-11-23T00:00:00Z").unwrap();
        assert_eq!(since(&conn, later.timestamp_millis()).unwrap(), []);

        dismiss(&conn, p.id).unwrap();
        assert_eq!(since(&conn, 0).unwrap(), []);
    }
}
