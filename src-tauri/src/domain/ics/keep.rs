//! A file as it is kept in the database. A property that `component` reads
//! must be in the list here as well.

use super::component::LONGEST_NOTE;
use super::text::Line;

/// The lines something is read from: no attachments, alarms and guest lists,
/// and not Outlook's second copy of each description as a web page.
pub fn only_what_is_read(lines: &[Line]) -> String {
    const PARTS: [&str; 6] = [
        "VCALENDAR",
        "VTIMEZONE",
        "STANDARD",
        "DAYLIGHT",
        "VEVENT",
        "VTODO",
    ];
    const LINES: [&str; 32] = [
        "BEGIN",
        "END",
        "METHOD",
        "X-WR-CALNAME",
        "NAME",
        "TZID",
        "X-LIC-LOCATION",
        "TZOFFSETTO",
        "UID",
        "SEQUENCE",
        "SUMMARY",
        "LOCATION",
        "DESCRIPTION",
        "URL",
        "ORGANIZER",
        "X-MICROSOFT-SKYPETEAMSMEETINGURL",
        "X-MICROSOFT-ONLINEMEETINGEXTERNALLINK",
        "X-GOOGLE-CONFERENCE",
        "CONFERENCE",
        "DTSTART",
        "DTEND",
        "DUE",
        "DURATION",
        "RRULE",
        "RDATE",
        "EXDATE",
        "RECURRENCE-ID",
        "STATUS",
        "TRANSP",
        "X-MICROSOFT-CDO-BUSYSTATUS",
        "X-MICROSOFT-CDO-ALLDAYEVENT",
        "COMPLETED",
    ];
    let mut out = String::new();
    let mut skipped: Option<&str> = None;
    for line in lines {
        let is_skipped = skipped.is_some();
        match line.name.as_str() {
            "BEGIN" if skipped.is_none() && !PARTS.contains(&line.value) => {
                skipped = Some(line.value);
                continue;
            }
            "END" if skipped == Some(line.value) => skipped = None,
            _ => {}
        }
        if !is_skipped && LINES.contains(&line.name.as_str()) {
            // A backslash cut from its character would escape the line's end.
            let end = line.raw.char_indices().nth(2 * LONGEST_NOTE);
            let raw = end.map_or(line.raw, |(i, _)| &line.raw[..i]);
            out.push_str(raw.trim_end_matches('\\'));
            out.push('\n');
        }
    }
    out
}
