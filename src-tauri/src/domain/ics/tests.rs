//! Files as the usual programs write them (made up by hand), and files that
//! mean harm.

use std::time::Instant;

use chrono::DateTime;

use super::dates::local_day;
use super::*;

fn ms(s: &str) -> i64 {
    DateTime::parse_from_rfc3339(s).unwrap().timestamp_millis()
}

fn read_all(bytes: &[u8]) -> Feed {
    let (from, to) = (ms("2026-01-01T00:00:00Z"), ms("2028-01-01T00:00:00Z"));
    read(&read_bytes(bytes), from, to)
}

fn event(lines: &str) -> String {
    format!("BEGIN:VCALENDAR\nBEGIN:VEVENT\n{lines}\nEND:VEVENT\nEND:VCALENDAR\n")
}

/// Title and start of each date.
fn starts(feed: &Feed) -> Vec<(&str, i64)> {
    let title = |o: &Occurrence| feed.events[o.event].title.as_str();
    feed.dates.iter().map(|o| (title(o), o.start_ms)).collect()
}

fn problems(feed: &Feed) -> Vec<(IcsProblemKind, &str)> {
    feed.problems
        .iter()
        .map(|p| (p.kind, p.title.as_str()))
        .collect()
}

const OUTLOOK: &str = "BEGIN:VCALENDAR\r
METHOD:PUBLISH\r
X-WR-CALNAME:Work\r
BEGIN:VTIMEZONE\r
TZID:China Standard Time\r
BEGIN:STANDARD\r
TZOFFSETTO:+0800\r
END:STANDARD\r
END:VTIMEZONE\r
BEGIN:VEVENT\r
UID:weekly\r
SUMMARY:Group meeting\\, room 3\r
LOCATION:B-201\r
ORGANIZER;CN=\"Li; Wei\":mailto:li@example.org\r
DTSTART;TZID=China Standard Time:20261102T100000\r
DTEND;TZID=China Standard Time:20261102T113000\r
RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261201T000000Z\r
EXDATE;TZID=China Standard Time:20261109T100000\r
X-MICROSOFT-CDO-BUSYSTATUS:BUSY\r
BEGIN:VALARM\r
TRIGGER:-PT15M\r
DESCRIPTION:Reminder\r
DURATION:PT5M\r
END:VALARM\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:weekly\r
RECURRENCE-ID;TZID=China Standard Time:20261116T100000\r
SUMMARY:Group meeting (moved)\r
DTSTART;TZID=China Standard Time:20261117T140000\r
DTEND;TZID=China Standard Time:20261117T153000\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:weekly\r
RECURRENCE-ID;TZID=China Standard Time:20261123T100000\r
STATUS:CANCELLED\r
SUMMARY:Cancelled: Group meeting\r
DTSTART;TZID=China Standard Time:20261123T100000\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:holiday\r
SUMMARY:Holiday\r
DTSTART;TZID=China Standard Time:20261120T000000\r
DTEND;TZID=China Standard Time:20261123T000000\r
X-MICROSOFT-CDO-ALLDAYEVENT:TRUE\r
X-MICROSOFT-CDO-BUSYSTATUS:FREE\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:gone\r
SUMMARY:Cancelled talk\r
STATUS:CANCELLED\r
DTSTART:20261118T060000Z\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:long-summ\r
SUMMARY:Seminar on very long\r
  titles\r
DTSTART:20261119T080000Z\r
DURATION:PT1H\r
END:VEVENT\r
END:VCALENDAR\r
";

#[test]
fn outlook() {
    let feed = read_all(OUTLOOK.as_bytes());
    assert_eq!(feed.name, "Work");
    assert!(feed.problems.is_empty());
    let timed: Vec<_> = starts(&feed)
        .into_iter()
        .filter(|(title, _)| *title != "Holiday")
        .collect();
    // Mondays 10:00 China time (02:00 UTC): the 9th is skipped, the 16th was
    // moved to Tuesday, the 23rd cancelled.
    assert_eq!(
        timed,
        [
            ("Group meeting, room 3", ms("2026-11-02T02:00:00Z")),
            ("Group meeting (moved)", ms("2026-11-17T06:00:00Z")),
            ("Seminar on very long titles", ms("2026-11-19T08:00:00Z")),
            ("Group meeting, room 3", ms("2026-11-30T02:00:00Z")),
        ]
    );
    let first = &feed.dates[0];
    assert_eq!(first.end_ms - first.start_ms, 90 * 60_000); // not the alarm's
    let meeting = &feed.events[first.event];
    assert_eq!(
        (meeting.location.as_str(), meeting.organizer.as_str()),
        ("B-201", "Li; Wei")
    );
    assert_eq!(meeting.zone.as_deref(), Some("Asia/Shanghai"));
    assert_eq!(meeting.description, "");

    let holiday = feed.events.iter().find(|e| e.title == "Holiday").unwrap();
    assert!(holiday.all_day && holiday.is_free);
    let days = feed.dates.iter().find(|o| o.key == "holiday").unwrap();
    assert_eq!(days.end_ms - days.start_ms, 3 * 86_400_000);
}

#[test]
fn google_with_a_description_in_html() {
    let feed = read_all(
        event(
            "UID:g@google.com\nSUMMARY:Sync\nDTSTART;TZID=Europe/London:20261020T090000\n\
             DTEND;TZID=Europe/London:20261020T100000\nRRULE:FREQ=WEEKLY;COUNT=3\n\
             DESCRIPTION:<p>Notes: <a href=\"https://docs.example.org/x?a=1&amp;b=2\">the plan</a></p>\
             <br>Join: https://meet.google.com/abc-defg-hij.",
        )
        .as_bytes(),
    );
    // 09:00 BST is 08:00 UTC; after 25 October, 09:00 GMT is 09:00 UTC.
    let times: Vec<i64> = feed.dates.iter().map(|o| o.start_ms).collect();
    assert_eq!(
        times,
        [
            ms("2026-10-20T08:00:00Z"),
            ms("2026-10-27T09:00:00Z"),
            ms("2026-11-03T09:00:00Z")
        ]
    );
    let event = &feed.events[0];
    assert!(event
        .description
        .starts_with("Notes: the plan https://docs.example.org/x?a=1&b=2"));
    assert_eq!(
        event.meeting.as_deref(),
        Some("https://meet.google.com/abc-defg-hij")
    );
    assert!(!feed.is_endless);
}

#[test]
fn apple_birthday_without_a_year() {
    let feed = read_all(
        event("UID:b\nSUMMARY:Ada\nDTSTART;VALUE=DATE:16041210\nRRULE:FREQ=YEARLY").as_bytes(),
    );
    assert_eq!(feed.dates.len(), 2);
    assert!(feed.is_endless && feed.events[0].all_day);
}

#[test]
fn a_course_timetable() {
    // Tuesdays and Thursdays to the last day of term, written without a
    // time; a holiday skipped by its date alone; one more lesson (RDATE).
    let feed = read_all(
        event(
            "UID:c1\nSUMMARY:Optics\nDTSTART;TZID=Asia/Shanghai:20260901T080000\n\
             DTEND;TZID=Asia/Shanghai:20260901T093500\n\
             RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20260915;\n\
             EXDATE;VALUE=DATE:20260908\nRDATE;TZID=Asia/Shanghai:20260920T080000",
        )
        .as_bytes(),
    );
    let days: Vec<i64> = feed.dates.iter().map(|o| o.start_ms).collect();
    let mut expected: Vec<i64> = ["01", "03", "08", "10", "15", "20"]
        .iter()
        .map(|day| ms(&format!("2026-09-{day}T08:00:00+08:00")))
        .collect();
    // The skipped day is a day of this computer's zone.
    expected.retain(|ms| local_day(*ms).to_string() != "2026-09-08");
    assert_eq!(days, expected);
}

#[test]
fn a_conference_site() {
    // Lines ended by LF, no DTEND, no UID, times with punctuation, the same
    // session in two versions.
    let feed = read_all(
        b"BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Keynote
DTSTART:2026-12-07T09:00:00Z
URL:https://conf.example.org/keynote
END:VEVENT
BEGIN:VEVENT
UID:s1
SEQUENCE:1
SUMMARY:Session, old room
DTSTART:20261207T100000Z
END:VEVENT
BEGIN:VEVENT
UID:s1
SEQUENCE:2
SUMMARY:Session, new room
DTSTART:20261207T110000Z
END:VEVENT
END:VCALENDAR",
    );
    assert_eq!(
        starts(&feed),
        [
            ("Keynote", ms("2026-12-07T09:00:00Z")),
            ("Session, new room", ms("2026-12-07T11:00:00Z"))
        ]
    );
    assert_eq!(feed.dates[0].end_ms, feed.dates[0].start_ms);
    assert_eq!(
        feed.events[0].page.as_deref(),
        Some("https://conf.example.org/keynote")
    );
}

#[test]
fn zones_only_the_file_knows() {
    // Outlook's "customized" zone: Central European time by another name.
    let own = "BEGIN:VCALENDAR
BEGIN:VTIMEZONE
TZID:Customized Time Zone
BEGIN:STANDARD
DTSTART:16010101T030000
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:16010101T020000
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:1
SUMMARY:Summer
DTSTART;TZID=Customized Time Zone:20260701T090000
END:VEVENT
BEGIN:VEVENT
UID:2
SUMMARY:Winter
DTSTART;TZID=\"Customized Time Zone\":20261201T090000
END:VEVENT
BEGIN:VEVENT
UID:3
SUMMARY:Prefixed
DTSTART;TZID=/mozilla.org/20050126_1/Asia/Tokyo:20261202T090000
END:VEVENT
BEGIN:VEVENT
UID:4
SUMMARY:Offset
DTSTART;TZID=(UTC+08:00) Beijing:20261203T090000
END:VEVENT
BEGIN:VEVENT
UID:5
SUMMARY:Nowhere
DTSTART;TZID=Middle Earth:20261204T090000
END:VEVENT
END:VCALENDAR";
    let feed = read_all(own.as_bytes());
    assert_eq!(
        starts(&feed)[..4],
        [
            ("Summer", ms("2026-07-01T07:00:00Z")),
            ("Winter", ms("2026-12-01T08:00:00Z")),
            ("Prefixed", ms("2026-12-02T00:00:00Z")),
            ("Offset", ms("2026-12-03T01:00:00Z")),
        ]
    );
    assert_eq!(feed.events[3].zone.as_deref(), Some("+08:00"));
    // The last one is taken as local time, and says so once.
    assert_eq!(feed.dates.len(), 5);
    assert_eq!(problems(&feed), [(IcsProblemKind::UnknownZone, "")]);
    assert_eq!(feed.problems[0].detail, "Middle Earth");
}

#[test]
fn encodings() {
    let text = event("UID:u\nSUMMARY:高等数学 讲座\nDTSTART:20261201T010000Z");
    let title = |bytes: &[u8]| read_all(bytes).events[0].title.clone();
    let utf16 = |unit: fn(u16) -> [u8; 2]| text.encode_utf16().flat_map(unit).collect::<Vec<u8>>();
    assert_eq!(title(text.as_bytes()), "高等数学 讲座");
    let bom = [b"\xEF\xBB\xBF", text.as_bytes()].concat();
    assert_eq!(title(&bom), "高等数学 讲座");
    assert_eq!(title(&utf16(u16::to_le_bytes)), "高等数学 讲座");
    let bom = [b"\xFE\xFF".to_vec(), utf16(u16::to_be_bytes)].concat();
    assert_eq!(title(&bom), "高等数学 讲座");
    let (gbk, _, _) = encoding_rs::GBK.encode(&text);
    assert_eq!(title(&gbk), "高等数学 讲座");
    let western = event("SUMMARY:Übung Café\nDTSTART:20261201T010000Z");
    let (western, _, _) = encoding_rs::WINDOWS_1252.encode(&western);
    assert_eq!(title(&western), "Übung Café");
    // A line folded in the middle of a character.
    let at = text.find('学').unwrap() + 1;
    let folded = [&text.as_bytes()[..at], b"\r\n ", &text.as_bytes()[at..]].concat();
    assert_eq!(title(&folded), "高等数学 讲座");
}

#[test]
fn a_broken_event_among_good_ones() {
    let feed = read_all(
        b"BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:No date
END:VEVENT
BEGIN:VEVENT
SUMMARY:Bad date
DTSTART:31.12.2026
END:VEVENT
BEGIN:VEVENT
SUMMARY:Bad repeat
DTSTART:20261201T010000Z
RRULE:FREQ=FORTNIGHTLY
END:VEVENT
BEGIN:VEVENT
SUMMARY:Good
DTSTART:20261202T010000Z
END:VEVENT
BEGIN:VEVENT
SUMMARY:Cut off",
    );
    assert_eq!(
        problems(&feed),
        [
            (IcsProblemKind::NoDate, "No date"),
            (IcsProblemKind::BadDate, "Bad date"),
            (IcsProblemKind::BadRepeat, "Bad repeat"),
            (IcsProblemKind::CutOff, "Cut off"),
        ]
    );
    let titles: Vec<_> = starts(&feed).iter().map(|(title, _)| *title).collect();
    assert_eq!(titles, ["Bad repeat", "Good"]); // its first date at least
    assert!(!read_all(b"<html>Sign in</html>").is_calendar);
}

#[test]
fn to_dos() {
    let feed = read_all(
        b"BEGIN:VCALENDAR
BEGIN:VTODO
UID:t1
SUMMARY:Hand in the report
DTSTART;VALUE=DATE:20261201
DUE:20261205T160000Z
END:VTODO
BEGIN:VTODO
UID:t2
SUMMARY:Done already
STATUS:COMPLETED
END:VTODO
END:VCALENDAR",
    );
    assert!(feed.dates.is_empty());
    let [todo] = &feed.todos[..] else {
        panic!("one to-do")
    };
    assert_eq!(todo.title, "Hand in the report");
    assert_eq!(todo.due_ms, Some(ms("2026-12-05T16:00:00Z")));
    assert!(!todo.has_time);
}

#[test]
fn a_date_keeps_its_key_when_it_moves() {
    let feed = read_all(OUTLOOK.as_bytes());
    let key = |title: &str| {
        let at = starts(&feed).iter().position(|(t, _)| *t == title).unwrap();
        feed.dates[at].key.clone()
    };
    let planned = ms("2026-11-16T02:00:00Z");
    assert_eq!(key("Group meeting (moved)"), format!("weekly@{planned}"));
    assert_eq!(key("Seminar on very long titles"), "long-summ");
}

#[test]
fn what_is_kept_reads_the_same() {
    let kept = to_keep(&read_bytes(OUTLOOK.as_bytes()));
    assert!(!kept.contains("VALARM") && !kept.contains("Reminder"));
    let (before, after) = (read_all(OUTLOOK.as_bytes()), read_all(kept.as_bytes()));
    assert_eq!(before.dates, after.dates);
    assert_eq!(before.events, after.events);
}

// ---------------------------------------------------------------------------
// Large and hostile

#[test]
fn five_thousand_events() {
    let one = |i: usize| {
        let (day, hour) = (i % 28 + 1, i % 9 + 8);
        format!(
            "BEGIN:VEVENT\nUID:{i}\nSUMMARY:Lesson {i}\n\
             DTSTART;TZID=Asia/Shanghai:202609{day:02}T{hour:02}0000\n\
             DTEND;TZID=Asia/Shanghai:202609{day:02}T{hour:02}4500\nEND:VEVENT\n"
        )
    };
    let body: String = (0..5000).map(one).collect();
    let began = Instant::now();
    let feed = read_all(format!("BEGIN:VCALENDAR\n{body}END:VCALENDAR").as_bytes());
    assert_eq!(feed.dates.len(), 5000);
    assert!(began.elapsed().as_secs() < 5, "{:?}", began.elapsed());
}

#[test]
fn repeats_without_measure() {
    let rules = [
        "FREQ=SECONDLY",
        "FREQ=DAILY;BYHOUR=0,1,2,3,4,5,6,7,8,9,10,11;BYMINUTE=0,1,2,3",
        "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30",
        "FREQ=DAILY;INTERVAL=99999999999",
        "FREQ=HOURLY",
    ];
    let hostile = |i: usize| {
        let rule = rules[i % rules.len()];
        format!("BEGIN:VEVENT\nUID:{i}\nSUMMARY:{i}\nDTSTART:19700101T000000Z\nRRULE:{rule}\nEND:VEVENT\n")
    };
    let body: String = (0..2000).map(hostile).collect();
    let began = Instant::now();
    let feed = read_all(format!("BEGIN:VCALENDAR\n{body}END:VCALENDAR").as_bytes());
    assert!(began.elapsed().as_secs() < 30, "{:?}", began.elapsed());
    let kinds: HashSet<String> = feed
        .problems
        .iter()
        .map(|p| format!("{:?}", p.kind))
        .collect();
    assert!(kinds.contains("TooOften") && kinds.contains("OutOfTime"));
    assert!(feed.dates.len() <= MOST_DATES);
}

/// A panic would end the app: damaged files, at every place.
#[test]
fn no_file_is_too_odd() {
    let whole = OUTLOOK.as_bytes();
    for at in 0..whole.len() {
        let mut bytes = whole.to_vec();
        bytes[at] = [b'9', b'"', b';', b'\\', 0xE9, b'\n'][at % 6];
        read_all(&bytes);
        if at % 5 == 0 {
            read_all(&whole[..at]);
        }
    }
    for odd in [
        "DTSTART:22001231T235959\nRRULE:FREQ=DAILY;COUNT=5",
        "DTSTART:16000101T000000Z\nDURATION:P4294967295W",
        "DTSTART:20260101T0\nDTEND:2026",
        "DTSTART:2026010é",
        "DTSTART;TZID=:20260101T090000\nRRULE:",
        "DTSTART:20260101T090000Z\nRRULE:FREQ=YEARLY;BYMONTH=13;BYDAY=99MO;UNTIL=x",
        "DTSTART;VALUE=DATE:20260101\nRRULE:FREQ=DAILY;COUNT=4294967295;INTERVAL=65535",
        "DTSTART:20260101T090000Z\nRDATE:,,/,20260102T090000Z/PT1H\nEXDATE:",
        "\\\\\nSUMMARY:\\",
    ] {
        read_all(event(odd).as_bytes());
        to_keep(&read_bytes(event(odd).as_bytes()));
    }
    read_all(&[0xFF, 0xFE, 0x00]);

    // Rules of made-up parts, always the same ones.
    let names = [
        "BYDAY",
        "BYMONTH",
        "BYMONTHDAY",
        "BYSETPOS",
        "BYWEEKNO",
        "BYYEARDAY",
        "BYHOUR",
        "BYMINUTE",
        "INTERVAL",
        "COUNT",
        "UNTIL",
        "WKST",
        "BYEASTER",
    ];
    let values = [
        "MO", "-1SU", "5TU", "0", "1", "-1", "31", "29", "53", "366", "-366", "24", "60", "", "É",
        "20260301", "99999", "MO,WE", "1,2,3", "+", "-", "XX", "2",
    ];
    let mut seed = 7u64;
    let mut pick = |from: &[&'static str]| {
        seed = seed
            .wrapping_mul(6_364_136_223_846_793_005)
            .wrapping_add(1_442_695_040_888_963_407);
        from[(seed >> 33) as usize % from.len()]
    };
    for start in ["20260131T090000Z", "20240229", "22001231T235959"] {
        for _ in 0..1500 {
            let freq = pick(&["YEARLY", "MONTHLY", "WEEKLY", "DAILY", "HOURLY"]);
            let parts = [0; 3].map(|_| format!("{}={}", pick(&names), pick(&values)));
            let rule = format!("DTSTART:{start}\nRRULE:FREQ={freq};{}", parts.join(";"));
            read(
                &event(&rule),
                ms("2026-01-01T00:00:00Z"),
                ms("2026-06-01T00:00:00Z"),
            );
        }
    }
}

#[test]
fn small_parts() {
    use time::duration;
    let minutes = |v: &str| duration(v).map(|d| d.num_minutes());
    assert_eq!(minutes("PT1H30M"), Some(90));
    assert_eq!(minutes("P1D"), Some(24 * 60));
    assert_eq!(minutes("PT99999999999H"), None);
    assert_eq!(
        feed_url("webcal://outlook.office365.com/owa/x.ics").as_deref(),
        Some("https://outlook.office365.com/owa/x.ics")
    );
    assert_eq!(feed_url("ftp://x"), None);
    let teams = "https://teams.microsoft.com/l/meetup-join/19%3ameeting";
    assert_eq!(
        links::meeting(&["", &format!("Join <{teams}>")]).as_deref(),
        Some(teams)
    );
    for other in [
        "https://evilzoom.us/j/1",
        "https://zoom.us/pricing",
        "http://zoom.us/j/1",
    ] {
        assert_eq!(links::meeting(&[other]), None);
    }
}
