use super::*;

/// 0 and 1 are about tigers, 2 to 4 about antennas, 5 about neither.
fn likeness() -> Likeness {
    Likeness::new([
        (
            "Counting tigers with camera traps",
            "Tigers walk past camera traps.",
        ),
        ("Camera traps for tigers in the snow", "Snow hides tigers."),
        (
            "Movable antenna arrays",
            "Antenna arrays that move gain capacity.",
        ),
        (
            "Capacity of movable antenna arrays",
            "Movable arrays, more capacity.",
        ),
        ("Beamforming for antenna arrays", "Beams of antenna arrays."),
        ("On sourdough", "Bread."),
    ])
}

#[test]
fn papers_about_the_same_thing_are_alike() {
    let likeness = likeness();
    assert_eq!(likeness.nearest(0, |_| true)[0].0, 1);
    assert_eq!(likeness.nearest(2, |_| true)[0].0, 3);
    assert_eq!(likeness.nearest(5, |_| true), []);
    assert_eq!(likeness.between(0, 2), 0.0);
    let (a, b) = (likeness.between(2, 3), likeness.between(3, 2));
    assert!((a - b).abs() < 1e-9 && a > 0.1 && a < 1.0, "{a}");
}

#[test]
fn a_map_has_every_citation_and_a_few_lines_to_papers_alike() {
    let likeness = likeness();
    let library = Library {
        likeness: &likeness,
        cites: &[(0, 5), (3, 2), (2, 3)],
    };
    let ties = library.ties(&[0, 1, 2, 3, 5]);
    let found: Vec<_> = ties.iter().map(|t| (t.a, t.b, t.cites)).collect();
    // Two that cite each other have one line, and none leads off the map.
    assert_eq!(found, [(0, 1, false), (0, 5, true), (3, 2, true)]);
}

#[test]
fn around_a_paper_come_its_citations_first_then_those_alike() {
    let likeness = likeness();
    let library = Library {
        likeness: &likeness,
        cites: &[(4, 5)],
    };
    let around = library.around(4);
    assert_eq!(around[0], (5, 1.0));
    let rest: Vec<usize> = around[1..].iter().map(|(p, _)| *p).collect();
    assert_eq!(rest, [2, 3]);
    assert_eq!(library.around(5), [(4, 1.0)]);
}

#[test]
fn what_is_around_a_paper_is_always_tied_to_something() {
    let likeness = likeness();
    let library = Library {
        likeness: &likeness,
        cites: &[],
    };
    let ties = library.ties_around(&[4, 5]);
    assert_eq!((ties[0].a, ties[0].b, ties[0].cites), (4, 5, false));
}

#[test]
fn a_title_is_found_however_the_pdf_breaks_it() {
    let finder = Finder::new([
        ("Efficient ﬁne-tuning of large models", None),
        ("Deep learning", None), // too short to tell
        ("Schrödinger's kittens and other pets", Some("1706.03762")),
        ("量子計算における誤り訂正符号の研究動向について", None),
    ]);
    let cited = |text: &str| finder.cited_in(text).into_iter().collect::<Vec<_>>();
    assert_eq!(
        cited("[3] A. Lee. Efﬁcient Fine-\ntuning of Large\nModels, 2020."),
        [0]
    );
    assert!(cited("deep learning is everywhere").is_empty());
    assert_eq!(cited("arXiv preprint arXiv:1706.03762, 2017"), [2]);
    assert!(cited("Schrodinger's 1706.03762").is_empty()); // a number alone is no id
    assert_eq!(cited("SCHRÖDINGER’S KITTENS AND OTHER PETS"), [2]);
    assert_eq!(
        cited("量子計算における誤り訂正\n符号の研究動向について"),
        [3]
    );
}
