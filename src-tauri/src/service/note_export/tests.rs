use std::fs;

use super::*;
use crate::entity::citation::Bibliography;
use crate::service::notes::tests::Bench;

fn some_papers() -> Papers {
    Papers {
        list: Bibliography {
            bibtex: "@misc{a1}".into(),
            found: vec!["a1".into()],
            missing: vec!["b1".into()],
            ..Bibliography::default()
        },
        ..Papers::default()
    }
}

fn choices(folder: &Path, name: &str, format: ExportFormat) -> ExportChoices {
    ExportChoices {
        format,
        is_whole: true,
        to: folder.join(name).to_string_lossy().into_owned(),
    }
}

fn drawing(source: &str) -> DrawnDiagram {
    let png = drawings::tests::to_base64(&drawings::tests::some_png());
    DrawnDiagram {
        source: source.into(),
        width: 300,
        height: 200,
        png: Some(png),
    }
}

/// What is in a folder, the names and bytes.
fn inside(folder: &Path) -> Vec<(String, Vec<u8>)> {
    let entries = fs::read_dir(folder).unwrap().map(|e| e.unwrap().path());
    let mut all: Vec<_> = entries
        .map(|path| (name_of(&path), fs::read(&path).unwrap()))
        .collect();
    all.sort();
    all
}

#[test]
fn diagrams_become_pictures_beside_the_file() {
    let bench = Bench::new(&[("A.md", "")]);
    let out = tempfile::tempdir().unwrap();
    let at = |name: &str| out.path().join(name);
    let chosen = choices(out.path(), "多 a", ExportFormat::Latex);
    let block = |source: &str| format!("```mermaid\n{source}\n```\n\n");
    // One twice, and one that could not be drawn.
    let text = [block("X"), block("Y"), block("X"), block("bad")].concat();
    assert_eq!(diagrams(&text), ["X", "Y", "bad"]);
    let drawn = [drawing("Y"), drawing("X"), drawing("not in it")];
    // Somebody else's picture has the first name.
    fs::write(at("多-a-diagram-1.png"), "theirs").unwrap();

    let papers = some_papers();
    let look = || preview(&bench.notes, "A.md", &text, &chosen, &papers, &drawn).unwrap();
    let shown = look();
    let names = ["多-a-diagram-2.png", "多-a-diagram-3.png"];
    assert_eq!(shown.pictures, names);
    assert_eq!(shown.files.len(), 2);
    let kinds: Vec<_> = shown
        .differences
        .iter()
        .map(|d| (d.kind, d.count))
        .collect();
    assert!(kinds.contains(&(DifferenceKind::Diagrams, 1)), "{kinds:?}");
    assert_eq!(inside(out.path()).len(), 1); // looking writes nothing

    let run = || export(&bench.notes, "A.md", &text, &chosen, &papers, &drawn);
    let written = run().unwrap();
    let ends = ["多 a.tex", "多-a.bib", names[0], names[1]];
    assert!(written
        .iter()
        .zip(ends)
        .all(|(path, end)| path.ends_with(end)));
    let tex = fs::read_to_string(&written[0]).unwrap();
    let order: Vec<_> = tex
        .match_indices("]{多-a-diagram-")
        .map(|(i, name)| tex[i + name.len()..].chars().next().unwrap())
        .collect();
    assert_eq!(order, ['2', '3', '2']);
    assert!(tex.contains("\\begin{verbatim}\nbad"));
    assert_eq!(fs::read(at("多-a-diagram-1.png")).unwrap(), b"theirs");

    // Again: ours are replaced, and nothing more comes to be.
    let before = inside(out.path());
    assert_eq!(look().pictures, names);
    run().unwrap();
    assert_eq!(inside(out.path()), before);

    // One was painted on, so it is the user's now.
    let mut painted = fs::read(at(names[0])).unwrap();
    let last = painted.len() - 1;
    painted[last] ^= 1;
    fs::write(at(names[0]), &painted).unwrap();
    assert_eq!(
        look().pictures,
        ["多-a-diagram-3.png", "多-a-diagram-4.png"]
    );
    run().unwrap();
    assert_eq!(fs::read(at(names[0])).unwrap(), painted);

    // The LaTeX cannot take its place: no picture does either.
    let away = tempfile::tempdir().unwrap();
    fs::create_dir_all(away.path().join("b.tex/x")).unwrap();
    let to = choices(away.path(), "b", ExportFormat::Latex);
    export(&bench.notes, "A.md", &text, &to, &papers, &drawn).unwrap_err();
    assert_eq!(fs::read_dir(away.path()).unwrap().count(), 1);

    // Markdown keeps them as they are, with no picture.
    let chosen = choices(out.path(), "m", ExportFormat::Markdown);
    let shown = preview(&bench.notes, "A.md", &text, &chosen, &papers, &drawn).unwrap();
    assert!(shown.pictures.is_empty());
}

#[test]
fn a_note_with_its_picture_and_papers() {
    let bench = Bench::new(&[("Drafts/My note.md", ""), ("assets/p.png", "png")]);
    let out = tempfile::tempdir().unwrap();
    let text = "Text [@a1; @b1]\n\n![](../assets/p.png)";
    let chosen = choices(out.path(), "My note", ExportFormat::Latex);
    let before = bench.files();
    let path = "Drafts/My note.md";

    let shown = preview(&bench.notes, path, text, &chosen, &some_papers(), &[]).unwrap();
    let names: Vec<_> = shown.files.iter().map(|f| (&*f.name, f.replaces)).collect();
    assert_eq!(names, [("My note.tex", false), ("My-note.bib", false)]);
    assert_eq!(shown.differences[0].kind, DifferenceKind::MissingPapers);
    assert_eq!(shown.differences[0].words, ["b1"]);
    assert_eq!(fs::read_dir(out.path()).unwrap().count(), 0); // looking writes nothing

    let written = export(&bench.notes, path, text, &chosen, &some_papers(), &[]).unwrap();
    assert!(written[0].ends_with("My note.tex") && written.len() == 2);
    let tex = fs::read_to_string(&written[0]).unwrap();
    let picture = tex.split("keepaspectratio]{").nth(1).unwrap();
    let picture = picture.split('}').next().unwrap();
    let there = out.path().canonicalize().unwrap().join(picture);
    assert!(there.is_file() || Path::new(picture).is_file(), "{picture}");
    assert_eq!(fs::read_to_string(&written[1]).unwrap(), "@misc{a1}");
    assert_eq!(bench.files(), before); // nor does exporting change a note

    let again = preview(&bench.notes, path, text, &chosen, &some_papers(), &[]).unwrap();
    assert!(again.files.iter().all(|f| f.replaces));
}

#[test]
fn never_over_a_note() {
    let bench = Bench::new(&[("A.md", "mine"), ("B.md", "other")]);
    let chosen = choices(bench.root(), "B", ExportFormat::Markdown);
    let e = export(&bench.notes, "A.md", "text", &chosen, &some_papers(), &[]).unwrap_err();
    assert!(e.message().contains("B.md"), "{e}");
    assert_eq!(bench.read("B.md"), "other");
}

/// Two papers in EnvForIO, one of them under two keys.
#[test]
fn a_paper_with_an_old_and_a_new_key_is_one() {
    use crate::service::citations::{keep, Library};

    let conn = crate::db::open_in_memory();
    let add = "INSERT INTO papers (title, authors, year, doi, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)";
    let row = |title: &str, by: &str, doi: &str, at: &str| {
        conn.execute(add, (title, by, 2024, doi, at)).unwrap();
    };
    row(
        "On silence",
        "Ada Rivera",
        "10.1/a",
        "2026-01-01 10:00:00.000",
    );
    row("On talk", "Bo Lind", "10.1/b", "2026-01-02 10:00:00.000");
    let library = Library::load(&conn).unwrap();
    let key = |i: usize| {
        let found = library.with_key(&library.papers[i].target());
        found.unwrap().1.to_string()
    };
    let (first, second) = (key(0), key(1));
    keep(&conn, &library, std::slice::from_ref(&first)).unwrap();
    conn.execute(
        "INSERT INTO citation_keys (key, is_made, doi) VALUES ('older', 1, '10.1/a')",
        [],
    )
    .unwrap();
    let library = Library::load(&conn).unwrap();
    let note = format!("[@older; @{second}] and @{first}, @nobody, @eq:x");
    let keys = papers::keys(&note);
    assert_eq!(keys, ["older", &second, &first, "nobody"]);
    let all = papers::papers(&conn, &library, &keys).unwrap();
    assert_eq!(all.renamed.len(), 1, "{:?}", all.renamed);
    assert_eq!(all.key("older"), all.key(&first));
    assert_eq!(all.list.found.len(), 2);
    assert_eq!(all.list.missing, ["nobody"]);
    assert_eq!(all.list.bibtex.matches("On silence").count(), 1);
}

/// BibTeX takes "Li2020" and "li2020" for one key and stops at the second.
#[test]
fn keys_that_differ_in_case_only_are_two_for_bibtex() {
    use crate::service::citations::{remember, Library};

    let conn = crate::db::open_in_memory();
    conn.execute_batch(
        "INSERT INTO zotero_items (key, title, authors, year, venue, kind, url, summary,
                                   citation_key, added_at, work) VALUES
             ('AAAA1111', 'On silence', 'Bo Li', 2020, '', 'misc', '', '', 'Li2020', 'a', 'AAAA1111'),
             ('BBBB1111', 'On talk', 'Bo Li', 2020, '', 'misc', '', '', 'li2020', 'b', 'BBBB1111'),
             ('CCCC1111', 'On noise', 'Bo Li', 2020, '', 'misc', '', '', 'li2020-2', 'c', 'CCCC1111');",
    )
    .unwrap();
    remember(&conn).unwrap();
    let library = Library::load(&conn).unwrap();
    let keys = papers::keys("[@Li2020; @li2020; @li2020-2]");
    let all = papers::papers(&conn, &library, &keys).unwrap();
    // The one that comes first keeps its key, and none takes another's.
    assert_eq!(all.key("Li2020"), "Li2020");
    assert_eq!(all.key("li2020"), "li2020-3");
    assert_eq!(all.key("li2020-2"), "li2020-2");
    let entry = all.list.bibtex.split("\n\n").nth(1).unwrap();
    assert!(entry.starts_with("@misc{li2020-3,") && entry.contains("On talk"));
    assert_eq!(all.list.found, ["Li2020", "li2020", "li2020-2"]);

    // Also when an older key of the paper leads there.
    conn.execute(
        "INSERT INTO citation_keys (key, is_made, zotero_key) VALUES ('older', 1, 'BBBB1111')",
        [],
    )
    .unwrap();
    let library = Library::load(&conn).unwrap();
    let keys = papers::keys("[@Li2020; @older; @li2020]");
    let all = papers::papers(&conn, &library, &keys).unwrap();
    assert_eq!(
        (all.key("older"), all.key("li2020")),
        ("li2020-2", "li2020-2")
    );
}
