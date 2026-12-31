use super::super::differences::Differences;
use super::*;

/// What is found, in order, and what is told of it.
fn read(note: &str) -> (Vec<Thing>, Vec<(DifferenceKind, Vec<String>)>) {
    let mut differences = Differences::default();
    let source = Source::read(note, &mut differences);
    let mut things = Vec::new();
    for piece in source.pieces(&source.text) {
        if let Piece::Thing(thing) = piece {
            things.push(thing.clone());
        }
    }
    let told = differences.listed(note).into_iter();
    (things, told.map(|d| (d.kind, d.words)).collect())
}

fn formulas(note: &str) -> Vec<String> {
    let things = read(note).0.into_iter().filter_map(|thing| match thing {
        Thing::Formula { tex, .. } => Some(tex),
        _ => None,
    });
    things.collect()
}

#[test]
fn formulas_as_the_editor_knows_them() {
    assert_eq!(formulas("$a_1$, $$b$$ and $c$."), ["a_1", "b", "c"]);
    assert_eq!(
        formulas("$5 and $6, $ a$\n\\$b$ $a $"),
        Vec::<String>::new()
    );
    assert_eq!(
        formulas("`$a$` and\n\n```\n$$\nb\n$$\n```"),
        Vec::<String>::new()
    );
    assert_eq!(formulas("| $\\|x\\|$ | b |\n| - | - |"), ["|x|"]);
}

#[test]
fn blocks_of_formulas() {
    let note = "Text\n$$\na\n\n  b\n$$ {#eq:limit}\nmore\n\n- $$ c $$\n\n> $$\n> d\n> $$";
    let (things, _) = read(note);
    let block = |tex: &str, label: Option<&str>| Thing::Formula {
        tex: tex.into(),
        is_block: true,
        label: label.map(str::to_string),
    };
    assert_eq!(
        things,
        [
            block("a\nb", Some("eq:limit")),
            block("c", None),
            block("d", None)
        ]
    );
    // The second of a name has none.
    let twice = Source::read(
        "$$ a $$ {#eq:x}\n\n$$ b $$ {#eq:x}",
        &mut Differences::default(),
    );
    let names: Vec<_> = twice.equations().iter().map(|e| &e.label).collect();
    assert_eq!(names, ["eq:x"]);
}

#[test]
fn a_formula_that_is_not_complete_stays_text() {
    let (things, told) = read("a $b{$ c\n\n$$\nd");
    assert_eq!(things, []);
    assert_eq!(told[0].0, DifferenceKind::BadFormulas);
}

#[test]
fn links_become_their_words() {
    let note =
        "[[A/Plan#Two|the plan]] [[Plan]] [[run:1-2|72.4]] [[idea:1|Idea]] `[[code]]` \\[[x]]";
    let (things, told) = read(note);
    let words = |text: &str| Thing::Words(text.into());
    assert_eq!(
        things,
        [
            words("the plan"),
            words("Plan"),
            words("72.4"),
            words("Idea")
        ]
    );
    assert_eq!(told[0].0, DifferenceKind::NoteLinks);
    assert_eq!(told[2], (DifferenceKind::RunLinks, vec!["72.4".into()]));
}

#[test]
fn links_to_a_heading_name_it() {
    let (things, _) =
        read("[[Plan#Loss]] [[Plan.md#A#The $x$ part]] [[#Data]] [[#Data|C#]] ![[#Data]]");
    let words = |text: &str| Thing::Words(text.into());
    assert_eq!(
        things,
        [
            words("Plan, Loss"),
            words("Plan, A, The $x$ part"),
            words("Data"),
            words("C#"),
            words("Data"),
        ]
    );
}

#[test]
fn citations() {
    let (things, told) = read("[see @b2024,\np. 4] me@mail.org $@f$ @Eq:x @fig:y [@g](h)");
    let Thing::Cited(first) = &things[0] else {
        panic!("{things:?}")
    };
    let part = &first.parts[0];
    assert_eq!(
        (&*part.before, &*part.key, &*part.after),
        ("see", "b2024", "p. 4")
    );
    let Thing::Cited(equation) = &things[2] else {
        panic!("{things:?}")
    };
    assert_eq!(equation.parts[0].equation.as_deref(), Some("eq:x"));
    assert_eq!(things.len(), 3);
    assert_eq!(
        told,
        [(DifferenceKind::MissingEquations, vec!["Eq:x".into()])]
    );
}

#[test]
fn marks_and_what_looks_like_them() {
    let marks = |note| read(note).0.iter().filter(|t| **t == Thing::Mark).count();
    assert_eq!(marks("==a== b ==c `==` d=="), 4);
    assert_eq!(marks("a == b, x ==y\n\nz== `==c==` === $a==b==c$"), 0);
}

#[test]
fn latex_goes_through() {
    let note = "\\textsc{a_b} C:\\Users\\me \\foo{a\n\n\\begin{align}\na\n\nb\n\\end{align}\n";
    let (things, told) = read(note);
    assert_eq!(things.len(), 2);
    let Thing::Latex { tex, is_block } = &things[1] else {
        panic!()
    };
    assert!(is_block & tex.starts_with("\\begin{align}"));
    assert_eq!(told[0].0, DifferenceKind::BadLatex);
}

#[test]
fn a_line_under_a_text_makes_no_heading() {
    let text = |note| Source::read(note, &mut Differences::default()).text;
    assert_eq!(text("a\n---\nb"), "a\n***\nb");
    assert_eq!(text("a\n==="), "a\n\\===");
    assert_eq!(text("---\ntitle: x\n---\na"), "---\ntitle: x\n---\na");
}

#[test]
fn the_place_in_the_note_is_right() {
    let note = "多 $$\nx\n$$\n\n$$\ny\n$$\n\n[[é]] and [[Plan]]";
    let mut differences = Differences::default();
    Source::read(note, &mut differences);
    let place = differences.listed(note)[0].place.clone().unwrap();
    let units: Vec<u16> = note.encode_utf16().collect();
    let shown = String::from_utf16(&units[place.from as usize..place.to as usize]).unwrap();
    assert_eq!(shown, "[[é]]");
}
