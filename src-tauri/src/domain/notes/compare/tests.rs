use super::*;

/// What the page would say, with [-old-] and {+new+}.
fn shown(pieces: &[Piece]) -> String {
    let show = |piece: &Piece| match piece.how {
        How::Same => piece.text.clone(),
        How::Removed => format!("[-{}-]", piece.text),
        How::Added => format!("{{+{}+}}", piece.text),
    };
    pieces.iter().map(show).collect()
}

fn page(old: &str, new: &str) -> String {
    let part = |part: &PagePart| match part {
        PagePart::Text { pieces } => shown(pieces),
        PagePart::Block { how, text } => format!("<{how:?}\n{text}\n>"),
        PagePart::Table { rows, .. } => {
            let row = |row: &Vec<Vec<Piece>>| {
                let cells: Vec<String> = row.iter().map(|cell| shown(cell)).collect();
                cells.join(" | ")
            };
            rows.iter().map(row).collect::<Vec<_>>().join("\n")
        }
    };
    let parts = compare(old, new).page;
    parts.iter().map(part).collect::<Vec<_>>().join("\n")
}

fn lines(old: &str, new: &str) -> Vec<String> {
    let sign = |how| match how {
        How::Same => ' ',
        How::Removed => '-',
        How::Added => '+',
    };
    let rows = compare(old, new).lines;
    let show = |row: &LineRow| format!("{} {}", sign(row.how), shown(&row.pieces));
    rows.iter().map(show).collect()
}

#[test]
fn an_edited_line_shows_its_words() {
    let old = "# Limits\n\nTeams rarely have to say all they see.\n";
    let new = "# Limits\n\nTeams rarely need to say everything they see.\n";
    assert_eq!(
        page(old, new),
        "# Limits\n\nTeams rarely [-have-]{+need+} to say [-all-]{+everything+} they see.\n"
    );
    assert_eq!(
        lines(old, new),
        [
            "  # Limits",
            "- Teams rarely [-have-] to say [-all-] they see.",
            "+ Teams rarely {+need+} to say {+everything+} they see.",
        ]
    );
    let summary = summary(old, new);
    assert_eq!((summary.words_added, summary.words_removed), (2, 2));
}

#[test]
fn marks_stay_whole_so_the_page_is_still_markdown() {
    assert_eq!(
        page(
            "It is **very good** at $n = 4$ [[a|here]].",
            "It is **quite good** at $n = 6$ [[b|here]]."
        ),
        "It is [-**very good**-]{+**quite good**+} at [-$n = 4$ [[a|here]]-]{+$n = 6$ [[b|here]]+}."
    );
    // Another kind of line is another line.
    assert_eq!(
        page("- a point here", "## a point here"),
        "- [-a point here-]\n## {+a point here+}"
    );
}

#[test]
fn footnotes_stay_whole_and_their_labels_are_no_words() {
    assert_eq!(
        page(
            "As shown[^1] and ^[said here].",
            "As shown[^2] and ^[seen here]."
        ),
        "As shown[-[^1]-]{+[^2]+} and [-^[said here]-]{+^[seen here]+}."
    );
    assert_eq!(page("[^1]: One.", "[^x]: One."), "[-[^1]:-]{+[^x]:+} One.");
    let change = summary("As shown.", "As shown[^1].\n\n[^1]: Two words.");
    assert_eq!(change.words_added, 2);
}

#[test]
fn paragraphs_come_and_go() {
    let old = "One two.\n\nThree four.\n\nFive.";
    assert_eq!(
        page(old, "One two.\n\nFive."),
        "One two.\n\n[-Three four.-]\n\nFive."
    );
    assert_eq!(
        page("One two.\n\nFive.", old),
        "One two.\n\n{+Three four.+}\n\nFive."
    );
    assert_eq!(summary(old, "One two.\n\nFive.").words_removed, 2);
}

#[test]
fn chinese_is_counted_by_character() {
    let summary = summary("我们用预算。", "我们用新的预算。");
    assert_eq!((summary.words_added, summary.words_removed), (2, 0));
    assert_eq!(summary_of_new("Loss 0.42, 中文 e.g. $a+b$"), 6);
}

fn summary_of_new(text: &str) -> u32 {
    summary("", text).words_added
}

#[test]
fn a_reader_does_not_see_addresses() {
    assert_eq!(summary_of_new("- [ ] see [the page](https://a.b/c-d)"), 3);
    assert_eq!(summary_of_new("[[idea:20261227-101502-123|Budget]]"), 1);
}

const TABLE: &str = "| Way | Score |\n| --- | ---: |\n| All | 71.9 |\n| Ours | 69.7 |";

#[test]
fn cells_rows_and_columns_of_a_table() {
    let new = TABLE.replace("69.7", "70.8");
    assert_eq!(
        page(TABLE, &new),
        "Way | Score\nAll | 71.9\nOurs | [-69.7-]{+70.8+}"
    );
    assert_eq!(summary(TABLE, &new).cells, 1);
    assert_eq!(summary(TABLE, &new).words_added, 0);

    let new = format!("{TABLE}\n| None | 40 |");
    assert_eq!(
        page(TABLE, &new),
        "Way | Score\nAll | 71.9\nOurs | 69.7\n{+None+} | {+40+}"
    );
    assert_eq!(summary(TABLE, &new).rows, 1);

    let new = "| Way | Bytes | Score |\n|---|---|---:|\n| All | 8 | 71.9 |\n| Ours | 5 | 69.7 |";
    let change = compare(TABLE, new);
    assert_eq!(change.summary.columns_added, 1);
    assert_eq!(change.summary.cells, 0);
    let PagePart::Table { align, .. } = &change.page[0] else {
        panic!("{:?}", change.page);
    };
    assert_eq!(align[..], [Align::Start, Align::Start, Align::End]);
    // A renamed row is still that row.
    assert_eq!(
        page(TABLE, &TABLE.replace("Ours", "Mine")),
        "Way | Score\nAll | 71.9\n[-Ours-]{+Mine+} | 69.7"
    );
}

#[test]
fn formulas_and_code_are_shown_whole() {
    let old = "A\n\n$$\nx = 1\n$$\n\n```py\na = 1\n\nb = 2\n```\nB";
    let new = old.replace("x = 1", "x = 2").replace("b = 2", "b = 3");
    let change = compare(old, &new);
    assert_eq!((change.summary.formulas, change.summary.code), (1, 1));
    assert_eq!(change.summary.words_added, 0);
    let blocks = change.page.iter();
    let blocks = blocks.filter(|part| matches!(part, PagePart::Block { .. }));
    assert_eq!(blocks.count(), 4);
    assert_eq!(summary("A", &format!("A\n\n{TABLE}")).tables_added, 1);
    assert_eq!(summary(&format!("A\n\n{TABLE}"), "A").tables_removed, 1);
}

#[test]
fn a_formula_of_a_paper_is_one_piece() {
    let old = "A\n\n\\begin{align}\na\n\nb % \\end{align}\n\\end{align}\n\n\\[\nc\n\\]\n\\begin{align} is one";
    let change = compare(old, &old.replace("\nb", "\nx").replace("\nc", "\ny"));
    assert_eq!(change.summary.formulas, 2);
    assert_eq!(change.summary.words_added, 0);
}

#[test]
fn nothing_changed() {
    let change = compare(TABLE, TABLE);
    assert_eq!(change.summary, Summary::default());
    assert!(change.lines.iter().all(|row| row.how == How::Same));
    assert_eq!(page("a\n\n\n\nb\n", "a\n\n\n\nb\n"), "a\n\n\n\nb\n");
}

/// The new text is what is left without the old words, whatever they are.
#[test]
fn no_word_is_lost_or_made_up() {
    let some = [
        "# A",
        "",
        "- one two",
        "- [x] one two",
        "| a | b |",
        "|---|---|",
        "| 1 | 2 |",
        "$$",
        "x^2",
        "```",
        "code | x",
        "中文 字",
        "> quote *a*",
        "a[^1] ^[b]",
        "[^1]: c",
        "$$ y $$",
        "\u{200d}é",
        "~~~",
        "**",
        "|",
    ];
    let mut seed = 11u32;
    let mut roll = |sides: usize| {
        seed = seed.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        (seed >> 16) as usize % sides
    };
    for _ in 0..4000 {
        let mut text = || -> String {
            let lines: Vec<&str> = (0..roll(9)).map(|_| some[roll(some.len())]).collect();
            lines.join("\n")
        };
        let (old, new) = (text(), text());
        let change = compare(&old, &new);
        for (how, text) in [(How::Removed, &old), (How::Added, &new)] {
            let rows = change.lines.iter();
            let rows = rows.filter(|row| row.how == How::Same || row.how == how);
            let shown: Vec<String> = rows
                .map(|row| row.pieces.iter().map(|piece| piece.text.as_str()).collect())
                .collect();
            let filled = text.split('\n').filter(|line| !line.trim().is_empty());
            assert_eq!(shown, filled.collect::<Vec<_>>());
        }
    }
}
