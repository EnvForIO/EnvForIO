//! Ten made-up letters and pages in the shapes that the usual venues send:
//! who is read out of each, with the score.

use super::*;

/// The drafts' names; one that is no reviewer in brackets. With the score.
fn told(text: &str) -> Vec<String> {
    read(text)
        .into_iter()
        .map(|d| {
            let score = d.score.map_or(String::new(), |s| format!(" {s}"));
            match d.is_meta {
                true => format!("({}){score}", d.reviewer),
                false => format!("{}{score}", d.reviewer),
            }
        })
        .collect()
}

const IEEE: &str = "28-Dec-2026

Dear Dr. Example:

Your manuscript TH-2026-01-0001 entitled \"Small things\" has been reviewed. The Associate \
Editor recommends a major revision.

Sincerely,
Jane Doe
Associate Editor
IEEE Transactions on Things

Reviewer(s)' Comments to Author:

Reviewer: 1

Recommendation: Author Should Prepare A Major Revision

Comments:
The method is sound. Reviewer 2 may disagree.

Additional Questions:
1. Is the topic appropriate?: Yes

Reviewer: 2

Comments:
Not enough subjects.

Reviewer: 3

Comments:
Fine.";

#[test]
fn ieee_scholarone() {
    assert_eq!(
        told(IEEE),
        [
            "(Decision letter)",
            "Reviewer 1",
            "Reviewer 2",
            "Reviewer 3"
        ]
    );
    let drafts = read(IEEE);
    assert!(drafts[0].text.ends_with("Reviewer(s)' Comments to Author:"));
    assert!(drafts[0].text.contains("Jane Doe\nAssociate Editor"));
    assert!(drafts[3].text.ends_with("Fine."));
}

#[test]
fn ieee_with_an_editors_comments() {
    let text = "Dear Dr. Example,\nPlease revise.\n\nEditor's Comments:\n\nAssociate Editor\n\
        Comments to the Author:\nBoth reviewers ask for data.\n\nReviewers' Comments:\n\n\
        Reviewer: 1\nComments to the Author\nGood.\n\nReviewer: 2\nComments to the Author\nBad.\n\n\
        Best regards,\nJohn Roe\nEditor-in-Chief\nIEEE Letters";
    assert_eq!(
        told(text),
        ["(Decision letter)", "(Editor)", "Reviewer 1", "Reviewer 2"]
    );
    let drafts = read(text);
    assert!(drafts[1].text.contains("Both reviewers ask for data."));
    assert!(!drafts[3].text.contains("John Roe") && drafts[0].text.contains("John Roe"));
}

#[test]
fn ieee_papercept() {
    let text = "Decision: Revise and resubmit\n\nEditor's Comment\n\nAssociate Editor's Comments\n\
        The reviewers agree.\n\n----------------------------------------\n\
        Comments on Submission to the letters\n\nReviewer 1 of RA-L submission 26-0001\n\n\
        Comments to the author\n======================\n\nThe idea is nice.\n\n\
        Reviewer 3 of RA-L submission 26-0001\n\nComments to the author\n======================\n\n\
        The proof is short.";
    let names = told(text);
    assert_eq!(
        names,
        [
            "(Decision letter)",
            "(Associate editor)",
            "Reviewer 1",
            "Reviewer 3"
        ]
    );
}

#[test]
fn elsevier_editorial_manager() {
    let text = "Ref.: Ms. No. THINGS-D-26-00001\nSmall things\nA Journal\n\nDear Dr. Example,\n\n\
        Reviewers have now commented on your paper.\n\nYours sincerely,\n\nJane Doe\n\
        Associate Editor\nA Journal\n\nEditor and Reviewer comments:\n\n\
        Reviewer #1: The paper is clear.\n\n1. Add a baseline.\n\nReviewer #2: See below.\n\n\
        More information and support\nFAQ: How do I revise my submission?";
    assert_eq!(
        told(text),
        ["(Decision letter)", "Reviewer 1", "Reviewer 2"]
    );
}

#[test]
fn elsevier_with_a_handling_editor() {
    let text = "Dear Dr. Example,\nPlease revise.\nKind regards,\nJohn Roe\nHandling Editor: John \
        Roe\n\nHandling Editor:\nPlease shorten it.\n\nReviewer #1: Good.\nReviewer #2: Bad.";
    let names = told(text);
    assert_eq!(
        names,
        [
            "(Decision letter)",
            "(Handling editor)",
            "Reviewer 1",
            "Reviewer 2"
        ]
    );
    assert_eq!(read(text)[1].text, "Please shorten it.");
}

#[test]
fn springer_nature() {
    let text =
        "Dear Dr Example,\n\nYour manuscript was assessed by our reviewers.\n\nKind regards,\n\n\
        Jane Doe\nEditorial Board Member\nReports of Things\n\nReviewer Comments:\n\nReviewer 1\n\n\
        The authors study things.\n\nReviewer 2\n\nThe statistics are weak.\n\n\
        ** Visit our author services for help. **";
    assert_eq!(
        told(text),
        ["(Decision letter)", "Reviewer 1", "Reviewer 2"]
    );
    let nature = "Dear Dr Example,\n\nReviewer #1 (Remarks to the Author):\n\nNovel.\n\n\
        Reviewer #2 (Remarks to the Author):\n\nNot novel.";
    assert_eq!(told(nature)[1..], ["Reviewer 1", "Reviewer 2"]);
}

#[test]
fn acm() {
    let text =
        "Dear Dr. Example,\n\nWe are sorry to reject your paper.\n\nAssociate Editor: Jane Doe\n\n\
        Referee(s)' Comments to Author:\n\nReferee: 1\nRecommendation: Reject\nNot for us.\n\n\
        Referee: 2\nRecommendation: Major Revision\nInteresting.\n\nRegards,\nThe Editors";
    assert_eq!(
        told(text),
        ["(Decision letter)", "Reviewer 1", "Reviewer 2"]
    );
    let pcs =
        "----------------------- REVIEW 1 ---------------------\nOverall rating: 3.5\nGood.\n\n\
        ----------------------- REVIEW 2 ---------------------\nOverall rating: 2\nBad.";
    assert_eq!(told(pcs), ["Reviewer 1 3.5", "Reviewer 2 2"]);
}

#[test]
fn wiley() {
    let text = "Dear Dr. Example,\n\nSincerely,\nJohn Roe\nAcademic Editor, Advanced Things\n\n\
        Reviewer(s)' Comments to Author:\nReviewer: 1\n\nComments to the Author\nNice figures.\n\n\
        Reviewer: 2\n\nComments to the Author\nToo long.\n\nEditor Comments:\nCheck the style.";
    let names = told(text);
    assert_eq!(
        names,
        ["(Decision letter)", "Reviewer 1", "Reviewer 2", "(Editor)"]
    );
}

#[test]
fn openreview_with_a_decision() {
    let text =
        "Small things\n\nPaper Decision\nDecision by Program Chairs 22 Jan 2027, 12:00 Everyone\n\
        Decision: Reject\n\nMeta Review of Submission12 by Area Chair 1aBc\nMetareview: Weak.\n\
        Recommendation: 4\n\nOfficial Review of Submission12 by Reviewer aB3d\nRating: 6: good\n\
        Confidence: 4\n\nOfficial Review of Submission12 by Reviewer Zz9q\nRating: 3: reject";
    let names = told(text);
    assert_eq!(
        names,
        ["(Area chair) 4", "Reviewer aB3d 6", "Reviewer Zz9q 3"]
    );
    assert!(read(text)[0].text.contains("Decision: Reject"));
    // It comes weeks after the reviews: alone.
    let alone = "Meta Review of Submission12 by Area Chair 1aBc\nWeak.\nRecommendation: 4";
    assert_eq!(told(alone), ["(Area chair) 4"]);
}

#[test]
fn arr() {
    let text = "Meta Review of Submission7 by Area Chair kX2p\nMetareview:\nSolid work.\n\
        Overall Assessment: 3.5\n\nOfficial Review of Submission7 by Reviewer aB3d\n\
        Paper Summary:\nThings.\nConfidence: 4 = Quite sure\nSoundness: 3 = Acceptable\n\
        Overall Assessment: 2 = Resubmit next cycle\n\n\
        Official Review of Submission7 by Reviewer Zz9q\nOverall Assessment: 3 = Findings";
    let names = told(text);
    assert_eq!(
        names,
        ["(Area chair) 3.5", "Reviewer aB3d 2", "Reviewer Zz9q 3"]
    );
}
