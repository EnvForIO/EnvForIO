//! What can be done with several papers of the Library at once: give them a
//! reading status, and "Read today", a task in My Day for each with a link
//! back to it in the task's note.

use rusqlite::{params, Connection, Transaction};

use crate::domain::day::now_timestamp;
use crate::entity::paper::ReadingStatus;
use crate::errors::AppResult;
use crate::service::notes::refs;
use crate::service::tasks::mutation as tasks;
use crate::service::zotero;

/// Gives Zotero items (which become papers) and papers a status, or none.
pub fn set_status(
    conn: &mut Connection,
    keys: &[String],
    paper_ids: &[i64],
    status: Option<ReadingStatus>,
) -> AppResult<()> {
    let mut ids = paper_ids.to_vec();
    if status.is_some() {
        for key in keys {
            ids.push(zotero::mutation::keep(conn, key)?.id);
        }
    }
    let tx = conn.transaction()?;
    let now = now_timestamp();
    for id in ids {
        tx.execute(
            "UPDATE papers SET status = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, status, now],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Plans to read these Zotero items and papers on `today`. One that is
/// planned for today already is left out. Returns how many were added.
pub fn read_today(
    conn: &mut Connection,
    keys: &[String],
    paper_ids: &[i64],
    today: &str,
) -> AppResult<u32> {
    let tx = conn.transaction()?;
    let mut added = 0;
    // The last one added is on top, so the list has them in their order here.
    for link in refs::links_to(&tx, keys, paper_ids)?.iter().rev() {
        if is_planned(&tx, &link.insert, today)? {
            continue;
        }
        let title = format!("Read: {}", link.title);
        let task = tasks::create_on_day(&tx, &title, today)?;
        tx.execute(
            "UPDATE tasks SET note = ?2 WHERE id = ?1",
            params![task.id, format!("[[{}]]", link.insert)],
        )?;
        added += 1;
    }
    tx.commit()?;
    Ok(added)
}

/// Whether an open task of `today` has a link to the same paper. The label
/// after `|` does not count: the title may have changed since.
fn is_planned(tx: &Transaction, insert: &str, today: &str) -> AppResult<bool> {
    let reference = insert.split('|').next().unwrap_or(insert);
    let sql = "SELECT count(*) > 0 FROM tasks
                WHERE scheduled_date = ?1 AND done_at IS NULL AND instr(note, ?2) > 0";
    let start = format!("[[{reference}|");
    Ok(tx.query_row(sql, params![today, start], |r| r.get(0))?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::entity::note::LinkTarget;
    use crate::service::papers::query::{self, PaperFilter};

    #[test]
    fn a_status_makes_papers_of_items_and_none_does_not() {
        let mut conn = open_in_memory();
        conn.execute_batch(
            "INSERT INTO papers (id, title, status, created_at, updated_at)
                 VALUES (1, 'By hand', 'Read', 'c', 'u');
             INSERT INTO zotero_items (key, title, authors, venue, kind, url, summary, added_at)
                 VALUES ('ABCD2345', 'In Zotero', '', '', 'misc', '', '', 'a');",
        )
        .unwrap();
        let keys = ["ABCD2345".to_string()];
        let statuses = |conn: &Connection| -> Vec<Option<ReadingStatus>> {
            let papers = query::list(conn, &PaperFilter::default()).unwrap();
            papers.iter().map(|p| p.status).collect()
        };
        set_status(&mut conn, &keys, &[1], None).unwrap();
        assert_eq!(statuses(&conn), [None]);
        let reading = Some(ReadingStatus::Reading);
        set_status(&mut conn, &keys, &[1], reading).unwrap();
        assert_eq!(statuses(&conn), [reading, reading]);
    }

    #[test]
    fn a_paper_becomes_one_task_that_leads_back() {
        let mut conn = open_in_memory();
        conn.execute_batch(
            "INSERT INTO papers (id, title, authors, year, doi, created_at, updated_at) VALUES
                 (1, 'Deep learning', 'Yann LeCun', 2015, '10.1038/nature14539', '2026-12-01T00:00:00Z', 'u'),
                 (2, 'By hand', '', NULL, NULL, '2026-12-02T00:00:00Z', 'u');",
        )
        .unwrap();
        let day = "2026-12-28";
        assert_eq!(read_today(&mut conn, &[], &[1, 2], day).unwrap(), 2);
        assert_eq!(read_today(&mut conn, &[], &[1], day).unwrap(), 0);

        let (title, note): (String, String) = conn
            .query_row(
                "SELECT title, note FROM tasks WHERE title LIKE '%Deep%' AND scheduled_date = ?1",
                [day],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(title, "Read: Deep learning");
        let target = note.trim_start_matches("[[").trim_end_matches("]]");
        let leads = refs::follow(&conn, target).unwrap();
        assert_eq!(leads, Some(LinkTarget::Paper { id: 1 }));

        // Read once, it can be planned again.
        conn.execute("UPDATE tasks SET done_at = 'd'", []).unwrap();
        assert_eq!(read_today(&mut conn, &[], &[1], day).unwrap(), 1);
    }
}
