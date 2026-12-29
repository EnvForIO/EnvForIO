//! What kind of venue a name stands for: as the user had it before, else
//! what the name tells (`domain::submission::venue`).

use rusqlite::Connection;

use crate::domain::submission::venue;
use crate::entity::submission::{VenueGuess, VenueKind};
use crate::errors::AppResult;

struct Used {
    series: String,
    kind: VenueKind,
    publisher: String,
    site: String,
}

pub fn guess(conn: &Connection, name: &str) -> AppResult<VenueGuess> {
    let mut stmt = conn
        .prepare_cached("SELECT venue, kind, publisher, site FROM submissions ORDER BY id DESC")?;
    let used = stmt.query_map([], |r| {
        Ok(Used {
            series: venue::series(&r.get::<_, String>(0)?),
            kind: r.get(1)?,
            publisher: r.get(2)?,
            site: r.get(3)?,
        })
    })?;
    let used = used.collect::<Result<Vec<_>, _>>()?; // the last one first
    let mut guess = venue::guess(name);
    let series = venue::series(name);
    let same = |u: &&Used| u.series == series && !series.is_empty();
    if let Some(last) = used.iter().find(same) {
        guess.kind = Some(last.kind);
    }
    // An empty one says nothing: the user may just have left it.
    let publisher = used.iter().filter(same).find(|u| !u.publisher.is_empty());
    if let Some(last) = publisher {
        if last.publisher != guess.publisher {
            guess.site.clear(); // it was the other one's
        }
        guess.publisher.clone_from(&last.publisher);
    }
    let of_publisher = |u: &&Used| !guess.publisher.is_empty() && u.publisher == guess.publisher;
    let with_site = |u: &&Used| !u.site.is_empty();
    let site = used
        .iter()
        .filter(same)
        .find(with_site)
        .or_else(|| used.iter().filter(of_publisher).find(with_site));
    if let Some(site) = site.map(|u| u.site.clone()) {
        guess.site = site;
    }
    Ok(guess)
}
