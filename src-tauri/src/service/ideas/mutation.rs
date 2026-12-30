//! Creating, editing and deleting ideas and tags.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use specta::Type;

use super::query;
use crate::db::together;
use crate::domain::day::now_timestamp;
use crate::entity::idea::{Idea, IdeaStatus, Tag};
use crate::errors::{AppError, AppResult};
use crate::service::submissions;
use crate::service::validate::{check_date, clean_name};

/// Everything the idea detail can edit, sent whole on every save.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct IdeaUpdate {
    pub title: String,
    pub description: String,
    pub status: IdeaStatus,
    pub priority: i64,
    pub is_pinned: bool,
    pub venue: String,
    pub deadline: Option<String>,
    pub tag_ids: Vec<i64>,
}

/// A new idea at the top of the list. It has no steps: they are offered.
pub fn create(conn: &mut Connection, title: &str) -> AppResult<Idea> {
    let title = clean_name(title)?;
    let now = now_timestamp();
    let top: f64 = conn.query_row(
        "SELECT coalesce(min(sort_order), 0) - 1 FROM ideas",
        [],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO ideas (title, sort_order, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)",
        params![title, top, now],
    )?;
    query::get(conn, conn.last_insert_rowid())
}

/// Links an idea to a project, or unlinks it with `None`. Its todos move
/// with it: into the project (outside any module), or back to the task pool.
/// The user says so, which ends what plans of its papers said.
pub fn set_project(conn: &Connection, id: i64, project_id: Option<i64>) -> AppResult<Idea> {
    if submissions::plan::project_of(conn, id)? == project_id {
        return query::get(conn, id); // it is there: no move
    }
    together(conn, || {
        submissions::plan::release(conn, id)?;
        move_to(conn, id, project_id)
    })
}

/// Moves the idea and its to-dos.
pub fn move_to(conn: &Connection, id: i64, project_id: Option<i64>) -> AppResult<Idea> {
    if let Some(project) = project_id {
        crate::service::projects::query::get(conn, project)?;
    }
    together(conn, || {
        let changed = conn.execute(
            "UPDATE ideas SET project_id = ?2, updated_at = ?3 WHERE id = ?1",
            params![id, project_id, now_timestamp()],
        )?;
        if changed == 0 {
            return Err(AppError::not_found("idea", id));
        }
        take_todos_along(conn, id)?;
        query::get(conn, id)
    })
}

/// The idea's to-dos and their steps go to the project it is in.
pub fn take_todos_along(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE tasks SET project_id = i.project_id, module_id = NULL
           FROM (SELECT project_id FROM ideas WHERE id = ?1) i
          WHERE (idea_id = ?1 OR parent_id IN (SELECT id FROM tasks WHERE idea_id = ?1))
            AND tasks.project_id IS NOT i.project_id",
        [id],
    )?;
    Ok(())
}

pub fn update(conn: &mut Connection, id: i64, update: &IdeaUpdate) -> AppResult<Idea> {
    let title = clean_name(&update.title)?;
    check_date(&update.deadline)?;
    if !(0..=3).contains(&update.priority) {
        return Err(AppError::fault("priority is 0-3"));
    }
    let tx = conn.transaction()?;
    let changed = tx.execute(
        "UPDATE ideas SET title = ?2, description = ?3, status = ?4, priority = ?5,
             is_pinned = ?6, venue = ?7, deadline = ?8, updated_at = ?9
         WHERE id = ?1",
        params![
            id,
            title,
            update.description,
            update.status,
            update.priority,
            update.is_pinned,
            update.venue.trim(),
            update.deadline,
            now_timestamp()
        ],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("idea", id));
    }
    tx.execute("DELETE FROM idea_tags WHERE idea_id = ?1", params![id])?;
    for tag in &update.tag_ids {
        tx.execute(
            "INSERT OR IGNORE INTO idea_tags (idea_id, tag_id) VALUES (?1, ?2)",
            params![id, tag],
        )?;
    }
    tx.commit()?;
    query::get(conn, id)
}

pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    // Steps, links and tag links go with it (ON DELETE CASCADE).
    if conn.execute("DELETE FROM ideas WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::not_found("idea", id));
    }
    Ok(())
}

pub fn create_tag(conn: &Connection, name: &str, color: &str) -> AppResult<Tag> {
    let name = clean_name(name)?;
    conn.execute(
        "INSERT INTO tags (name, color) VALUES (?1, ?2) ON CONFLICT (name) DO NOTHING",
        params![name, color],
    )?;
    let tag = conn.query_row(
        "SELECT id, name, color FROM tags WHERE name = ?1",
        params![name],
        |r| {
            Ok(Tag {
                id: r.get(0)?,
                name: r.get(1)?,
                color: r.get(2)?,
            })
        },
    )?;
    Ok(tag)
}

pub fn delete_tag(conn: &Connection, id: i64) -> AppResult<()> {
    if conn.execute("DELETE FROM tags WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::not_found("tag", id));
    }
    Ok(())
}
