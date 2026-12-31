//! Research ideas (Seedbank): status pipeline, priority, tags, target venue,
//! the research checklist and links. Reads in `query`, idea and tag writes
//! in `mutation`, steps and links in `parts`.

pub mod mutation;
pub mod notes;
pub mod parts;
pub mod query;

#[cfg(test)]
mod tests {
    use super::mutation::{self, IdeaUpdate};
    use super::{parts, query};
    use crate::db::open_in_memory;
    use crate::entity::idea::IdeaStatus;
    use crate::service::ideas::query::IdeaFilter;
    use rusqlite::Connection;

    fn edit(title: &str, status: IdeaStatus, tags: Vec<i64>) -> IdeaUpdate {
        IdeaUpdate {
            title: title.into(),
            description: String::new(),
            status,
            priority: 2,
            is_pinned: false,
            venue: "MICCAI".into(),
            deadline: Some("2027-03-01".into()),
            tag_ids: tags,
        }
    }

    #[test]
    fn the_current_step_follows_the_last_ticked_one() {
        let mut conn = open_in_memory();
        let id = mutation::create(&mut conn, "leaf stomata and heat")
            .unwrap()
            .id;
        let at = |conn: &Connection| {
            let idea = query::get(conn, id).unwrap();
            (idea.steps_done, idea.step_at, idea.current_step)
        };
        assert!(query::steps(&conn, id).unwrap().is_empty()); // offered, not given

        let steps = parts::add_usual_steps(&mut conn, id, &parts::USUAL_STEPS).unwrap();
        assert_eq!(steps.len(), 8);
        assert_eq!(at(&conn), (0, None, None)); // nobody has said where it is

        let tick = |conn: &Connection, step: usize, done| {
            parts::set_step_done(conn, steps[step].id, done, "2026-11-20").unwrap()
        };
        let now = tick(&conn, 4, true); // the four before it were passed over
        assert_eq!(now[4].done_on.as_deref(), Some("2026-11-20"));
        assert_eq!(at(&conn), (1, Some(6), Some("Writing".into())));
        tick(&conn, 7, true);
        assert_eq!(at(&conn), (2, None, None));
        parts::add_step(&conn, id, "Talk").unwrap();
        assert_eq!(at(&conn), (2, Some(9), Some("Talk".into())));
    }

    #[test]
    fn filters_counts_and_tags() {
        let mut conn = open_in_memory();
        let ml = mutation::create_tag(&conn, "ML", "#3b82f6").unwrap();
        assert_eq!(
            mutation::create_tag(&conn, "ML", "#000000").unwrap().id,
            ml.id
        ); // same name, same tag
        let a = mutation::create(&mut conn, "a").unwrap();
        let b = mutation::create(&mut conn, "b").unwrap();
        mutation::update(
            &mut conn,
            a.id,
            &edit("a", IdeaStatus::Writing, vec![ml.id]),
        )
        .unwrap();
        mutation::update(&mut conn, b.id, &edit("b", IdeaStatus::Done, vec![])).unwrap();

        let writing = IdeaFilter {
            status: Some(IdeaStatus::Writing),
            ..IdeaFilter::default()
        };
        assert_eq!(query::list(&conn, &writing).unwrap().len(), 1);
        let open = IdeaFilter {
            unfinished: true,
            ..IdeaFilter::default()
        };
        assert_eq!(query::list(&conn, &open).unwrap()[0].title, "a");
        let tagged = IdeaFilter {
            tag_id: Some(ml.id),
            ..IdeaFilter::default()
        };
        assert_eq!(query::list(&conn, &tagged).unwrap()[0].tags[0].name, "ML");

        let counts = query::counts(&conn).unwrap();
        assert_eq!((counts.all, counts.unfinished, counts.pinned), (2, 1, 0));
        assert_eq!(counts.by_tag, vec![(ml.id, 1)]);
        assert!(counts.by_status.contains(&(IdeaStatus::Done, 1)));

        let mut bad = edit("a", IdeaStatus::Spark, vec![]);
        bad.priority = 9;
        assert!(mutation::update(&mut conn, a.id, &bad).is_err());
        mutation::delete(&conn, a.id).unwrap();
        assert!(query::get(&conn, a.id).is_err());
    }

    #[test]
    fn a_new_idea_comes_first_unless_a_pin_or_priority_says_otherwise() {
        let mut conn = open_in_memory();
        let flagged = mutation::create(&mut conn, "flagged").unwrap();
        let high = edit("flagged", IdeaStatus::Spark, vec![]);
        mutation::update(&mut conn, flagged.id, &high).unwrap();
        mutation::create(&mut conn, "first").unwrap();
        mutation::create(&mut conn, "second").unwrap();
        let ideas = query::list(&conn, &IdeaFilter::default()).unwrap();
        let titles: Vec<_> = ideas.iter().map(|i| i.title.as_str()).collect();
        assert_eq!(titles, ["flagged", "second", "first"]);
    }

    #[test]
    fn links_must_be_web_addresses() {
        let mut conn = open_in_memory();
        let idea = mutation::create(&mut conn, "x").unwrap();
        let link =
            parts::add_link(&conn, idea.id, "", "https://www.overleaf.com/project/1").unwrap();
        assert_eq!(link.label, "https://www.overleaf.com/project/1");
        assert!(parts::add_link(&conn, idea.id, "x", "file:///etc/passwd").is_err());
        assert_eq!(query::links(&conn, idea.id).unwrap().len(), 1);
    }
}
