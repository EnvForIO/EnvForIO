//! Pure computation: no database, no Tauri. Every rule here has tests.

/// The project's GitHub repository, "owner/name", as a literal for `concat!`
/// (bug reports and the update check both point at it).
macro_rules! github_repo {
    () => {
        "EnvForIO/EnvForIO"
    };
}

pub mod busy;
pub mod card_place;
pub mod clock;
pub mod conference;
pub mod day;
pub mod duration;
pub mod feed;
pub mod feedback;
pub mod find;
pub mod free_cards;
pub mod han;
pub mod ics;
pub mod job_end;
pub mod library_map;
pub mod linux_monitor;
pub mod menu_position;
pub mod monitor;
pub mod notes;
pub mod paper_ref;
pub mod safety_line;
pub mod saved_preferences;
pub mod ssh_config;
pub mod submission;
pub mod time_parse;
pub mod today_hours;
pub mod updates;
pub mod use_times;
pub mod usual_run;
pub mod windows_zones;
pub mod zotero;
