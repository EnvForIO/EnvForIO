//! Made-up reviews in the layouts venues use.

use super::*;

/// Reviewer, score, out of, confidence.
type Told = (String, Option<f64>, Option<f64>, Option<f64>);

fn told(text: &str) -> Vec<Told> {
    read(text)
        .into_iter()
        .map(|d| (d.reviewer, d.score, d.score_max, d.confidence))
        .collect()
}

fn names(text: &str) -> Vec<String> {
    read(text).into_iter().map(|d| d.reviewer).collect()
}

fn row(who: &str, score: Option<f64>, confidence: Option<f64>) -> Told {
    (who.into(), score, None, confidence)
}

#[test]
fn a_page_of_openreview() {
    let text = "Learning small things\nKeywords: agents\nAbstract: We learn.\n\n\
        Official Review of Submission4182 by Reviewer aB3d\n\
        Official Reviewby Reviewer aB3d01 Nov 2026, 12:00 (modified: 24 Nov 2026)Everyone\n\
        Summary:\nThey learn.\n\nSoundness: 3: good\nPresentation: 2: fair\n\
        Weaknesses:\n1. Reviewer 2 of last year said the same.\n2. Too small.\n\
        Rating: 6: marginally above the acceptance threshold\n\
        Confidence: 4: You are confident in your assessment\n\n\
        Rebuttal by Authors\nWe thank you.\nRating: 9\n\n\
        Official Comment by Reviewer aB3d\nThank you, I keep my score.\n\n\
        Official Review of Submission4182 by Reviewer Zz9q\n\
        Summary: Fine.\nRating:\n4\nConfidence:\n3\n";
    assert_eq!(
        told(text),
        [
            row("Reviewer aB3d", Some(6.0), Some(4.0)),
            row("Reviewer Zz9q", Some(4.0), Some(3.0)),
        ]
    );
    let first = &read(text)[0];
    assert!(first.text.starts_with("Summary:\nThey learn."));
    assert!(first.text.contains("We thank you.")); // nothing is lost
    assert!(!first.text.contains("Keywords"));
}

#[test]
fn the_overview_of_openreview() {
    let text = "2 Official Reviews Submitted\n\
        Reviewer aB3d: Rating: 6 / Confidence: 4\nRead Official Review\n\
        Reviewer 9xYz: Rating: 3 / Confidence: 5\nRead Official Review\n\
        Average Rating: 4.5 (Min: 3, Max: 6)";
    assert_eq!(
        told(text),
        [
            row("Reviewer aB3d", Some(6.0), Some(4.0)),
            row("Reviewer 9xYz", Some(3.0), Some(5.0)),
        ]
    );
}

#[test]
fn a_meta_review_stands_apart() {
    let text = "Meta Review of Submission12 by Area Chair 1aBc\nRecommendation: 3\nGood.\n\
        Official Review of Submission12 by Reviewer aB3d\nOverall Assessment: 3.5 = ok\n\
        Confidence: 4 = Quite sure";
    assert_eq!(names(text), ["Area chair", "Reviewer aB3d"]);
    assert_eq!(read(text)[1].score, Some(3.5));
}

#[test]
fn a_letter_with_number_signs() {
    let text = "Dear Dr. Example,\n\nThe reviewers ask for a major revision. Reviewer 2 is \
        critical.\nReviewer 1 and Reviewer 2 both ask for data.\n\nReviewers' comments:\n\n\
        Reviewer #1: The paper is sound.\n1. More baselines.\n2. Fix Table 2.\n\n\
        Reviewer #2: I have doubts. Reviewer #1 may see it otherwise.\n\n\
        Reviewer #3 did not answer.\n";
    let drafts = read(text);
    assert_eq!(names(text), [LETTER, "Reviewer 1", "Reviewer 2"]);
    assert!(drafts[0].text.contains("Reviewer 1 and Reviewer 2 both"));
    assert_eq!(
        drafts[1].text,
        "The paper is sound.\n1. More baselines.\n2. Fix Table 2."
    );
    assert!(drafts[2].text.ends_with("Reviewer #3 did not answer."));
    assert_eq!(drafts[1].score, None);
}

#[test]
fn headings_of_many_kinds() {
    let cases = [
        "Reviewer 1:\ngood\nReviewer 2:\nbad",
        "Reviewer: 1\n\nRecommendation: Major\n\nReviewer: 2\n\nComments:\nbad",
        "**Reviewer 1**\ngood\n\n**Reviewer 2**\nbad",
        "## Reviewer #1\ngood\n## Reviewer #2\nbad",
        "REVIEWER 1\ngood\nREVIEWER 2\nbad",
        "Reviewer 1 (Comments to the Author):\ngood\nReviewer 2 (Comments to the Author):\nbad",
        "Referee: 1\ngood\nReferee: 2\nbad",
        "Report of Referee 1\ngood\nReport of Referee 2\nbad",
        "Comments from Reviewer 1\ngood\nComments from Reviewer 2\nbad",
        "Reviewer No. 1:\ngood\nReviewer No. 2:\nbad",
        "Reviewers' comments:\nReviewer 1 - good\nReviewer 2 - bad",
        "----------------------- REVIEW 1 ---------------------\ngood\n\
         ----------------------- REVIEW 2 ---------------------\nbad",
        "Reviewer 1\r\ngood\r\nReviewer 2\r\nbad",
        "Reviewer\u{a0}1:\u{a0}good\nReviewer\u{a0}2: bad",
        "Reviewer(s)' Comments to Author:\n\nReviewer: 1\nComments to the Author\ngood\n\
         Reviewer: 2\nComments to the Author\nbad",
    ];
    for text in cases {
        assert_eq!(names(text), ["Reviewer 1", "Reviewer 2"], "{text}");
        let drafts = read(text);
        assert!(!drafts[0].text.contains("bad"), "{text}");
        assert!(
            drafts[1].text.contains("bad") || text.contains("Major"),
            "{text}"
        );
    }
    assert_eq!(
        names("Reviewer A:\ngood\nReviewer B:\nbad"),
        ["Reviewer A", "Reviewer B"]
    );
}

#[test]
fn easychair_with_negative_scores() {
    let text = "SUBMISSION: 12\nTITLE: Small things\n\n\
        ----------------------- REVIEW 1 ---------------------\nSUBMISSION: 12\n\n\
        ----------- Overall evaluation -----------\nSCORE: -1 (weak reject)\n\
        ----- TEXT:\nNot enough.\n----------- Reviewer's confidence -----------\n\
        SCORE: 4 (high)\n\n\
        ----------------------- REVIEW 2 ---------------------\n\
        Overall evaluation: 2: (accept)\nReviewer's confidence: 3: (medium)\nGood.";
    let drafts = read(text);
    assert_eq!(
        (drafts[1].score, drafts[1].confidence),
        (Some(-1.0), Some(4.0))
    );
    assert_eq!(
        (drafts[2].score, drafts[2].confidence),
        (Some(2.0), Some(3.0))
    );
    assert_eq!(drafts.len(), 3);
}

#[test]
fn editors_have_their_own_part() {
    let text = "Associate Editor: 1\nComments to the Author:\nPlease shorten.\n\n\
        Reviewer: 1\nFine.\n\nEditor's comments:\nHurry.";
    assert_eq!(names(text), ["Associate editor", "Reviewer 1", "Editor"]);
}

#[test]
fn a_form_with_the_answers_side_by_side() {
    let text = "1. Is the method sound?\n\nReviewer #1: Yes.\n\nReviewer #2: Partly.\n\n\
        2. Are the data available?\n\nReviewer #1: No.\n\nReviewer #2: Yes, on request.\n";
    let drafts = read(text);
    assert_eq!(names(text), ["Reviewer 1", "Reviewer 2"]);
    assert_eq!(
        drafts[0].text,
        "1. Is the method sound?\nYes.\n\n\n2. Are the data available?\nNo."
    );
    assert!(drafts[1]
        .text
        .contains("Are the data available?\nYes, on request."));
    // The same names again without such questions: whose is what is not known.
    let text = "Reviewer 1:\nfirst\nReviewer 2:\nsecond\nReviewer 1:\nthird";
    assert_eq!(names(text), [""]);
}

#[test]
fn what_is_not_recognised_is_one_draft_with_all() {
    let text = "Reviewer 1 and Reviewer 2 agree.\n\nThe paper is fine.\nRating: 6";
    let drafts = read(text);
    assert_eq!(drafts.len(), 1);
    assert_eq!(
        (drafts[0].reviewer.as_str(), drafts[0].text.as_str()),
        ("", text)
    );
    assert_eq!(drafts[0].score, Some(6.0));
    // Two reviews run together: their numbers are nobody's.
    let twice = "Good.\nRating: 6\nConfidence: 4\n\nBad.\nRating: 6\nConfidence: 2";
    assert_eq!(told(twice), [row("", None, None)]);
    assert_eq!(read(" \n\t"), []);
    assert_eq!(names("Reviewer 1:\n\nReviewer 2:\n"), [""]);
}

#[test]
fn prose_is_no_heading() {
    for line in [
        "Reviewer 2 says that the figures are small.",
        "Reviewer 1's comment on Table 2",
        "Review 3 papers on this topic.",
        "Review: 5",
        "Reviewer said",
        "Reviewer ONLY",
        "Editor of the journal wrote",
        "The editor: one of the best",
        "Reviewer 1 comments that the method is new. It is not.",
    ] {
        assert_eq!(heading(line), None, "{line}");
    }
}

#[test]
fn scales_come_from_the_text_alone() {
    let text = "Reviewer 1:\nOverall score (1-10): 7\nConfidence: 3/5\n\
        Reviewer 2:\nOverall score (1-10): 4\nConfidence: 5/5";
    let drafts = read(text);
    assert_eq!(drafts[0].score_max, Some(10.0));
    assert_eq!(drafts[1].confidence_max, Some(5.0));
}

#[test]
fn a_long_text_is_read_at_once() {
    let review =
        "Reviewer 1:\n".to_string() + &"A sentence about things: 3 of them.\n".repeat(20_000);
    let start = std::time::Instant::now();
    assert_eq!(read(&review).len(), 1);
    assert!(start.elapsed().as_secs() < 5);
}
