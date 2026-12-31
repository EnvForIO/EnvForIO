use super::*;
use crate::service::note_export::source;

fn asked<'a>(is_whole: bool, picture: &'a dyn Fn(&str) -> Picture) -> Asked<'a> {
    static NONE: std::sync::LazyLock<Papers> = std::sync::LazyLock::new(Papers::default);
    Asked {
        papers: &NONE,
        name: "My note",
        is_whole,
        bib: Some("My-note"),
        picture,
        diagram: &|source| match source.contains("bad") {
            true => None,
            false => Some(Diagram {
                file: "My-note-diagram-1.png".into(),
                width: match source {
                    s if s.contains("huge") => 90_000,
                    s if s.contains("wide") => 2000,
                    _ => 300,
                },
                height: 200,
            }),
        },
    }
}

fn found(path: &str) -> Picture {
    match path {
        path if path.starts_with("http") => Picture::Web,
        "gone.png" => Picture::Missing,
        path => Picture::At(format!("../{path}")),
    }
}

/// The text alone, without the comments before it.
fn text(note: &str) -> String {
    let tex = latex(note, &asked(false, &found)).tex;
    let lines = tex
        .lines()
        .skip_while(|l| l.starts_with('%') || l.is_empty());
    lines.collect::<Vec<_>>().join("\n")
}

fn kinds(note: &str) -> Vec<(DifferenceKind, u32)> {
    let made = latex(note, &asked(true, &found));
    made.differences.iter().map(|d| (d.kind, d.count)).collect()
}

#[test]
fn what_is_between_two_rules_is_text() {
    let note = "---\ntitle: A\n---\n\nOne\n\n---\nSee **two** and $x$.\n---\n\nThree\n";
    let tex = text(note);
    assert!(tex.contains(r"See \textbf{two} and"), "{tex}");
    assert!(tex.contains("Three") && !tex.contains("title: A"), "{tex}");
}

#[test]
fn paragraphs_and_what_is_in_them() {
    assert_eq!(
        text("A *b* **c _d_** ~~e~~ `f_g` H~2~O\nsame, 5 %  \nnew\n\nnext"),
        "A \\emph{b} \\textbf{c \\emph{d}} \\sout{e} \\texttt{f\\_g} \
         H\\textasciitilde{}2\\textasciitilde{}O\nsame, 5 \\%\\\\\nnew\n\nnext"
    );
    assert_eq!(text("==Marked== and ==*both*=="), "Marked and \\emph{both}");
}

#[test]
fn headings_begin_at_the_top() {
    assert_eq!(
        text("# Title\n\n## One\n\n### Two[^1]\n\n[^1]: Note"),
        "\\section{One}\n\n\\subsection[{Two}]{Two\\footnote{Note}}"
    );
    // Two of the first level: none of them is the title.
    assert_eq!(text("# One\n\n# Two"), "\\section{One}\n\n\\section{Two}");
}

#[test]
fn lists() {
    assert_eq!(
        text("- a\n- [ ] b\n- [x] c\n  1. d\n- [e] f"),
        "\\begin{itemize}\n\\item a\n\\item[$\\square$] b\n\\item[$\\boxtimes$] c\n\n\
         \\begin{enumerate}\n\\item d\n\\end{enumerate}\n\\item {}[e] f\n\\end{itemize}"
    );
    assert!(text("3. a\n4. b").contains("\\setcounter{enumi}{2}\n\\item a"));
    // LaTeX has four of a kind and no more.
    let deep: String = (0..9)
        .map(|n| format!("{}- {n}\n", "  ".repeat(n)))
        .collect();
    let deep = text(&deep);
    assert_eq!(deep.matches("\\begin{itemize}").count(), 4);
    assert!((0..9).all(|n| deep.contains(&n.to_string())));
}

#[test]
fn quotes_code_and_lines() {
    assert_eq!(text("> a\n> b"), "\\begin{quote}\na\nb\n\\end{quote}");
    assert_eq!(
        text("```python\ndef f(x):\n\treturn {x} % 2\n```"),
        "\\begin{verbatim}\ndef f(x):\n    return {x} % 2\n\\end{verbatim}"
    );
    let odd = text("```\na\n  \\end{verbatim}\n```");
    assert!(!odd.contains("\\begin{verbatim}"), "{odd}");
    assert!(text("a\n\n---\n\nb").contains("\\rule"));
}

#[test]
fn tables() {
    let table = text("| A | B |\n| :-- | --: |\n| x & y | 5 % |\n| [z] | |");
    assert_eq!(
        table,
        "\\begin{center}\n\\begin{tabular}{lr}\n\\toprule\nA & B \\\\\n\\midrule\n\
         x \\& y & 5 \\% \\\\\n{}[z] &  \\\\\n\\bottomrule\n\\end{tabular}\n\\end{center}"
    );
    let long = "word ".repeat(30);
    let wide = text(&format!(
        "| A | B |\n| - | :-: |\n| {long} | b |\n| a<br>c | |"
    ));
    assert!(wide.contains("p{0."), "{wide}");
    assert!(wide.contains("a\\newline c"));
    let noted = text("| A |\n| - |\n| a[^1] b[^2] |\n\n[^1]: One\n[^2]: Two");
    assert!(
        noted.contains("a\\footnotemark{} b\\footnotemark{}"),
        "{noted}"
    );
    assert!(noted.contains(
        "\\addtocounter{footnote}{-2}\\stepcounter{footnote}\\footnotetext{One}\
         \\stepcounter{footnote}\\footnotetext{Two}"
    ));
}

#[test]
fn a_row_with_more_cells_than_the_head_loses_none() {
    let table = text("| A | B |\n| - | -: |\n| x | `code|\\|z` |\n| 1 | 2 | 3 | 4 |\n| y |");
    assert!(table.contains("{lrll}"), "{table}");
    assert!(table.contains("1 & 2 & 3 & 4"), "{table}");
    assert!(table.contains("code & \\textbar{}z"), "{table}");
    // In a quote, and without bars at the ends.
    let quoted = text("> A | B\n> - | -\n> 1 | 2 | *3*");
    assert!(quoted.contains("1 & 2 & \\emph{3}"), "{quoted}");
}

#[test]
fn commands_that_reach_out_of_the_document_are_named() {
    let name = DifferenceKind::FileCommands;
    for (note, command) in [
        ("a \\input{/etc/passwd}", "\\input"),
        ("$a \\include{x}$", "\\include"),
        (
            "\\begin{center}\n\\immediate\\write18{dir}\n\\end{center}",
            "\\write",
        ),
        (
            "\\begin{filecontents}{a.bat}\nx\n\\end{filecontents}",
            "filecontents",
        ),
        ("\\href{run:calc.exe}{b}", "run:"),
        ("```{=latex}\n\\openin5=x\n```", "\\openin"),
        ("---\ntitle: \\input{x}\n---\na", "\\input"),
        (
            "| a |\n| - |\n| \\lstinputlisting{x} |",
            "\\lstinputlisting",
        ),
    ] {
        let made = latex(note, &asked(true, &found));
        let told = made.differences.iter().find(|d| d.kind == name);
        let told = told.unwrap_or_else(|| panic!("{note}"));
        assert!(told.words.iter().any(|word| word == command), "{told:?}");
        let place = told.place.clone().unwrap();
        assert!(
            note[place.from as usize..].starts_with(command),
            "{note}: {place:?}"
        );
    }
    // Only named in the text, or in code: nothing happens.
    for note in [
        "`\\input{x}`",
        "```\n\\input{x}\n```",
        "\\inputs",
        "\\textsc{run: it}",
    ] {
        assert!(kinds(note).iter().all(|(kind, _)| *kind != name), "{note}");
    }
    // A command in disguise stays text.
    assert!(text("\\begin{center}\\^^69nput{x}\\end{center}").contains("textasciicircum"));
}

#[test]
fn signs_that_will_be_missing_are_told_wherever_they_are() {
    for note in [
        "a 😀 b",
        "`😀`",
        "```\n😀\n```",
        "# 😀",
        "| 😀 |\n| - |",
        "a[^1]\n\n[^1]: 😀",
    ] {
        let made = latex(note, &asked(true, &found));
        let told = made
            .differences
            .iter()
            .find(|d| d.kind == DifferenceKind::OddSigns);
        let told = told.unwrap_or_else(|| panic!("{note}"));
        assert_eq!(told.words, ["😀"]);
        let place = told.place.clone().unwrap();
        assert_eq!(place.to - place.from, 2, "{note}"); // to be seen by "Show"
    }
}

#[test]
fn formulas_and_their_numbers() {
    assert_eq!(
        text("Let\n$$\na\n$$ {#eq:one}\nIn @eq:one and [@eq:one], $b_1$; @eq:two."),
        "Let\n\\begin{equation}\\label{eq:one}\na\n\\end{equation}\n\
         In Equation~\\eqref{eq:one} and \\eqref{eq:one}, $b_1$; Equation~(?)."
    );
    assert_eq!(text("a\n\n$$b$$\n\nc"), "a\n\\[\nb\n\\]\n\nc");
    assert_eq!(
        text("Half: \\frac{1}{2}\n\n$$\n\n$$\n\n# \\begin{align}a&b\\end{align}"),
        "Half: $\\frac{1}{2}$\n\n\\section{$\\displaystyle \\begin{aligned}a&b\\end{aligned}$}"
    );
    assert_eq!(kinds("a @eq:two"), [(DifferenceKind::MissingEquations, 1)]);
}

#[test]
fn formulas_of_a_paper_go_out_as_they_are() {
    let align =
        "\\begin{align}\na &= b % why\n\\label{one} \\\\[2pt]\nc &= d \\nonumber\n\\end{align}";
    assert_eq!(text(align), align);
    // Empty lines, which LaTeX does not allow, and the marks of a quote.
    let quoted = "> \\begin{gather}\n> a\n>\n> \\end{gather} so\n\n\\eqref{one}";
    assert_eq!(
        text(quoted),
        "\\begin{quote}\n\\begin{gather}\na\n\\end{gather}\nso\n\\end{quote}\n\n\\eqref{one}"
    );
    assert_eq!(
        text("    \\begin{equation}\n    a\n    \\end{equation}\n\n    code"),
        "\\begin{equation}\n    a\n    \\end{equation}\n\n\\begin{verbatim}\ncode\n\\end{verbatim}"
    );
    assert_eq!(text("\\[\na\n\\]\n\nso \\(b\\)"), "\\[\na\n\\]\n\nso $b$");
    // The second of a name would be the one that LaTeX refers to.
    assert_eq!(
        text("\\begin{equation}\na \\label{x}\n\\end{equation}\n\n\\begin{equation}\nb \\label{x}\n\\end{equation}"),
        "\\begin{equation}\na \\label{x}\n\\end{equation}\n\\begin{equation}\nb\n\\end{equation}"
    );
}

#[test]
fn in_dollars_only_what_has_a_name_has_a_number() {
    assert_eq!(
        text("$$\\begin{align} a \\\\ b \\end{align}$$"),
        "\\begin{align*} a \\\\ b \\end{align*}"
    );
    assert_eq!(
        text("$$\\begin{align} a \\\\ b \\label{b} \\end{align}$$"),
        "\\begin{align} a \\nonumber \\\\ b \\label{b} \\end{align}"
    );
    assert_eq!(
        text("$$ a \\label{eq:a} $$\n\n\\[ b \\tag{B} \\]"),
        "\\begin{equation}\\label{eq:a}\na\n\\end{equation}\n\\[\nb \\tag{B}\n\\]"
    );
    assert_eq!(
        text("$$\\begin{align} a \\label{x} \\\\ b \\end{align}$$ {#eq:能}\n\n\\eqref{eq:能} \\eqref{x}"),
        "\\begin{equation}\\label{eq:no-1}\n\\begin{aligned} a   \\\\ b \\end{aligned}\n\\end{equation}\n\n\\eqref{eq:no-1} \\eqref{x}"
    );
    assert_eq!(
        kinds("\\eqref{x} \\ref{fig:a}"),
        [(DifferenceKind::MissingEquations, 1)]
    );
}

#[test]
fn definitions_hold_for_all_that_follows() {
    assert_eq!(
        text("a\n\n- $\\newcommand{\\x}[1]{#1}\\x{b}$\n\n\\DeclareMathOperator*{\\y}{y}"),
        "a\n\n\\newcommand{\\x}[1]{#1}\n\n\\begin{itemize}\n\\item $\\x{b}$\n\\end{itemize}\n\n\
         \\providecommand{\\y}{}\\renewcommand{\\y}{\\operatorname*{y}}"
    );
    // Twice, or one that LaTeX has already.
    assert_eq!(
        text("\\newcommand{\\x}{1}\n\\newcommand{\\x}{2}\n\\newcommand{\\P}{3}\n\\def\\z{4}"),
        "\\newcommand{\\x}{1}\n\\def\\z{4}\n\n\\providecommand{\\x}{}\\renewcommand{\\x}{2}\n\
         \\providecommand{\\P}{}\\renewcommand{\\P}{3}"
    );
    assert_eq!(
        kinds("\\def\\x{\\input{a}}"),
        [(DifferenceKind::FileCommands, 1)]
    );
}

#[test]
fn brackets_around_words_stay() {
    assert_eq!(
        text("\\[n = 20\\] people, \\[--name=VALUE\\], Tel \\(030\\) 1, a\\(\\d+\\)"),
        "[n = 20] people, [--name=VALUE], Tel (030) 1, a(\\textbackslash{}d+)"
    );
    assert_eq!(
        text("\\[\\sum x\\] so \\(a\\)"),
        "$\\displaystyle \\sum x$ so $a$"
    );
    assert_eq!(
        text("\\newcommand{\\own}{x}\n\n\\(\\own\\) \\(\\other\\)"),
        "\\newcommand{\\own}{x}\n\n$\\own$ (\\textbackslash{}other)"
    );
    assert_eq!(text("| \\(\\|x\\|\\) |\n| - |").matches("$|x|$").count(), 1);
}

#[test]
fn a_command_means_what_it_does_in_the_editor() {
    assert_eq!(
        text("$\\newcommand{\\x}{A}\\x$ and $\\renewcommand{\\x}{B}\\x$ end.\n\n$\\x$"),
        "\\newcommand{\\x}{A}\n\n$\\x$ and \
         $\\providecommand{\\x}{}\\renewcommand{\\x}{B} \\x$ end.\n\n\
         \\providecommand{\\x}{}\\renewcommand{\\x}{B}\n\n$\\x$"
    );
    assert_eq!(
        text("\\def\\x{A}\n\n- $\\x$\n- b\n\n  \\def\\x{B}\n\n  \\begin{align}\n  \\x\n  \\end{align}"),
        "\\def\\x{A}\n\n\\begin{itemize}\n\\item $\\x$\n\\item b\n\n\
         {\\def\\x{B}\n\\begin{align}\n\\x\n\\end{align}}\n\\end{itemize}\n\n\\def\\x{B}"
    );
}

#[test]
fn an_environment_that_is_text_in_the_editor_is_text() {
    let one = "The loss \\begin{equation} L \\label{m} \\end{equation} is here.";
    assert_eq!(
        text(one),
        "The loss\n\\begin{equation} L \\label{m} \\end{equation}\nis here."
    );
    let named = text("\\begin{align} and \\end{align} name it");
    assert!(named.starts_with("\\textbackslash{}begin"), "{named}");
    let open = text("\\begin{align}\na\n\n# Rest\n\nb");
    assert!(
        open.contains("\\section{Rest}") && open.ends_with('b'),
        "{open}"
    );
}

#[test]
fn names_for_begin_and_end_go_through() {
    let note = "\\def\\be{\\begin{equation}}\n\\def\\ee{\\end{equation}}\n\n\\be a_1 = b \\ee so";
    assert_eq!(text(note), note.replace("\\ee so", "\\ee{} so"));
    assert_eq!(kinds(note), [(DifferenceKind::HiddenNumbers, 2)]);
    assert_eq!(kinds("\\def\\m#1{\\begin{pmatrix}#1\\end{pmatrix}}"), []);
    assert!(text("\\def\\be{\\begin{equation}}\n\n\\be a").contains("textbackslash{}be a"));
}

#[test]
fn properties_that_are_left_out_are_told() {
    let told = [(DifferenceKind::Properties, 3)];
    assert_eq!(kinds("---\ntitle: x\n---\nText"), told);
    for is_whole in [true, false] {
        let made = latex("---\ntitle: x\n---\nText", &asked(is_whole, &found));
        assert_eq!(made.differences[0].count, 3);
    }
    let told = [(DifferenceKind::Properties, 4)];
    assert_eq!(kinds("---\n# Heading\nNote: x\n---"), told);
    assert_eq!(kinds("---\nWords\n---"), []);
}

#[test]
fn text_between_lines_of_dashes_is_not_lost() {
    let made = text("Up\n\n---\nkept *words*\n---\n\ndown");
    assert!(made.contains("kept \\emph{words}"), "{made}");
    assert_eq!(made.matches("\\rule").count(), 2);
    assert_eq!(
        text("---\ntitle: x\n---\n\n---\na: b\n---\nc")
            .matches("a: b")
            .count(),
        1
    );
    // At the very top too, when it does not read as properties.
    for note in [
        "---\nIntro words [[n1]].\n---",
        "---\nNote to self: call Ann\nBuy milk\n---\n",
    ] {
        let made = text(note);
        assert!(
            made.contains("words n1") || made.contains("Buy milk"),
            "{made}"
        );
        assert_eq!(made.matches("\\rule").count(), 2, "{made}");
    }
    let made = latex("--- \n\ntitle: A title\n...\nText", &asked(true, &found)).tex;
    assert!(
        made.contains("\\title{A title}") && !made.contains("title: "),
        "{made}"
    );
}

#[test]
fn citations() {
    assert_eq!(
        text("A [@a; @b] and [see @c, pp. 4-6; @d]. @e [p. 1] too."),
        "A \\cite{a,b} and see~\\cite[pp.~4–6]{c}, \\cite{d}. \\cite[p.~1]{e} too."
    );
    assert_eq!(
        text("正如@chen2023指出，见@fig:a。"),
        "正如\\cite{chen2023}指出，见@fig:a。"
    );
    // The key alone needs the fonts for it: it shows while its paper is missing.
    assert!(latex("[@陈2023]", &asked(true, &found)).needs_xelatex);
    // An old and a new key of one paper.
    let mut papers = Papers::default();
    papers.renamed.insert("old".into(), "new".into());
    let mut asked = asked(true, &found);
    asked.papers = &papers;
    let tex = latex("[@old; @new] [@old, p. 1]", &asked).tex;
    assert!(tex.contains("\\cite{new} \\cite[p.~1]{new}"), "{tex}");
    assert!(tex.contains("\\bibliography{My-note}"));
    asked.bib = None;
    assert!(!latex("[@a]", &asked).tex.contains("bibliography"));
}

#[test]
fn footnotes() {
    assert_eq!(
        text("A[^x] b.\n\n[^x]: Say *it*."),
        "A\\footnote{Say \\emph{it}.} b."
    );
    let twice = text("A[^1] b[^1].\n\n[^1]: Once.");
    assert_eq!(
        twice,
        "A\\footnote{\\label{fn:1}Once.} b\\textsuperscript{\\ref{fn:1}}."
    );
    // One that names itself ends all the same.
    assert!(text("A[^1]\n\n[^1]: see [^1]").contains("\\ref{fn:1}"));
    assert_eq!(
        kinds("a\n\n[^1]: Nobody"),
        [(DifferenceKind::LostFootnotes, 1)]
    );
    let code = text("A[^1]\n\n[^1]: b\n\n    ```\n    c d\n    ```");
    assert!(!code.contains("verbatim"), "{code}");
}

#[test]
fn links_and_pictures() {
    assert_eq!(
        text("[a](https://b.org/c%20d#e_f) <https://g.org> [h](other.md) www.i.org/j_k."),
        "\\href{https://b.org/c\\%20d\\#e_f}{a} \\url{https://g.org} h \
         \\href{https://www.i.org/j_k}{www.i.org/j\\_k}."
    );
    let figure = text("![A plot](a b.png)\n\n![A plot](<a b.png>)");
    assert!(
        figure.contains("{../a b.png}\n\\caption{A plot}"),
        "{figure}"
    );
    assert!(text("![](a.png)").starts_with("\\begin{center}"));
    let note = "![w](https://a.org/b.png)\n\n![](gone.png) ![s](c.svg)\n\n![[d.png]]";
    assert_eq!(
        kinds(note),
        [
            (DifferenceKind::WebImages, 1),
            (DifferenceKind::MissingImages, 1),
            (DifferenceKind::OddImages, 1),
            (DifferenceKind::ImagesStay, 1),
        ]
    );
    assert!(text(note).contains("w: \\url{https://a.org/b.png}"));
}

#[test]
fn diagrams_are_pictures_with_their_source_beside_them() {
    let tex = text("a\n\n```mermaid\nflowchart LR\n\n  A{x} --> 甲 %\n```\n\nb");
    assert_eq!(
        tex,
        "a\n\n% Drawn from this source, in Mermaid:\n%| flowchart LR\n%|\n%|   A{x} --> 甲 %\n\
         \\begin{center}\n\\includegraphics[width=\\ifdim 225pt<\\linewidth 225pt\\else\\linewidth\\fi,\
         height=0.8\\textheight,keepaspectratio]{My-note-diagram-1.png}\n\\end{center}\n\nb"
    );
    // What is only in the comment needs no other LaTeX.
    let made = latex("```Mermaid {x}\n甲\n```", &asked(true, &found));
    assert!(!made.needs_xelatex && made.tex.contains("{graphicx}"));
    assert_eq!(kinds("```mermaid\na\n```"), []);
    assert_eq!(
        kinds("```mermaid\nwide\n```\n\n```mermaid\nbad\n```"),
        [
            (DifferenceKind::Diagrams, 1),
            (DifferenceKind::SmallDiagrams, 1)
        ]
    );
    // More would be too much for LaTeX to compare.
    assert!(text("```mermaid\nhuge\n```").contains("\\ifdim 10000pt<"));
    assert!(text("```mermaid\nbad\n```").starts_with("\\begin{verbatim}\nbad"));
    assert!(text("```mermaids\na\n```").starts_with("\\begin{verbatim}"));
}

#[test]
fn the_diagrams_of_a_note_each_once_and_only_those_that_show() {
    let note = "- a\n\n  ```mermaid\n  A-->B\n    C\n  ```\n\n> ~~~mermaid\n> D\n> ~~~\n\n\
                ```mermaid\nD\n```\n\nx[^1]\n\n[^1]: y\n\n    ```mermaid\n    E\n    ```\n\n\
                [^2]: z\n\n    ```mermaid\n    F\n    ```\n\n```\nmermaid\n```\n";
    assert_eq!(diagrams(note), ["A-->B\n  C", "D", "E"]);
    assert_eq!(diagrams(&note.replace('\n', "\r\n")), diagrams(note));
}

#[test]
fn a_diagram_in_a_footnote_of_a_heading_takes_nothing_with_it() {
    let tex = text(
        "# T\n\n## One[^1] more\n\n[^1]: Words\n\n    ```mermaid\n    a\n    ```\n\n    100 %",
    );
    assert!(!tex.contains("Drawn from"), "{tex}");
    assert!(
        tex.contains("diagram-1.png") && tex.contains("100 \\%}"),
        "{tex}"
    );
    assert_eq!(is_balanced(&tex), Ok(()));
}

#[test]
fn html_does_not_go_through() {
    let note = "a <b>c</b> d\n\n<div>\nx\n</div>\n\n<!-- e -->\n\nf<br>g";
    assert_eq!(text(note), "a c d\n\nf\\\\\ng");
    assert_eq!(kinds(note), [(DifferenceKind::Html, 2)]);
}

#[test]
fn a_document_of_its_own() {
    let note = "---\ntitle: The *limit*\nauthor: [Ada, Bo]\ntags: x\n---\n## A\n\n多智能体";
    let made = latex(note, &asked(true, &found));
    assert!(made.needs_xelatex);
    let expected = "% !TeX program = xelatex\n\\documentclass{article}\n\
                    \\usepackage[scheme=plain]{ctex}\n\n\\title{The \\emph{limit}}\n\
                    \\author{Ada \\and Bo}\n\\date{}\n\n\\begin{document}\n\\maketitle\n\n\
                    \\section{A}\n\n多智能体\n\n\\bibliographystyle{plain}\n\\bibliography{My-note}\n\n\\end{document}\n";
    assert_eq!(made.tex, expected);
    let plain = latex("a_b", &asked(true, &|_| Picture::Missing));
    assert!(plain.tex.contains("\\title{My note}") && !plain.needs_xelatex);
}

// ---------------------------------------------------------------------------
// Whatever is in a note, all brackets and environments are closed

/// Reads the result on its own, not with the functions that wrote it.
fn is_balanced(tex: &str) -> Result<(), String> {
    let mut open: Vec<String> = Vec::new();
    let mut in_math = false;
    let mut rest = tex;
    while !rest.is_empty() {
        let begins = |name: &str| rest.starts_with(name);
        if begins("\\begin{verbatim}") {
            let end = rest.find("\\end{verbatim}").ok_or("verbatim")?;
            rest = &rest[end + "\\end{verbatim}".len()..];
        } else if begins("\\begin{") || begins("\\end{") {
            let end = rest.find('}').ok_or("no name")?;
            let name = rest[rest.find('{').unwrap() + 1..end].to_string();
            if begins("\\begin{") {
                open.push(name);
            } else if open.pop().as_ref() != Some(&name) {
                return Err(format!("{name} was not open"));
            }
            rest = &rest[end + 1..];
        } else if let Some(after) = rest.strip_prefix('\\') {
            let sign = after.chars().next().ok_or("ends with \\")?;
            match sign {
                '[' => open.push("[".into()),
                ']' if open.pop().as_deref() != Some("[") => return Err("\\]".into()),
                _ => {}
            }
            rest = &after[sign.len_utf8()..];
        } else {
            let sign = rest.chars().next().unwrap();
            match sign {
                '{' => open.push("{".into()),
                '}' if open.pop().as_deref() != Some("{") => {
                    return Err(format!(
                        "}} before {}",
                        rest.chars().take(30).collect::<String>()
                    ))
                }
                '$' => in_math = !in_math,
                '%' => rest = &rest[rest.find('\n').ok_or("ends in a comment")?..],
                _ => {}
            }
            rest = rest.strip_prefix(sign).unwrap_or(rest);
        }
    }
    match open.is_empty() && !in_math {
        true => Ok(()),
        false => Err(format!("open: {open:?}, formula: {in_math}")),
    }
}

/// xorshift: the same notes each time, so what fails can be tried again.
struct Dice(u64);

impl Dice {
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }
}

pub const PARTS: &[&str] = &[
    "a",
    "word",
    " ",
    " ",
    " ",
    "\n",
    "\n",
    "\n\n",
    "\n\n",
    "  \n",
    "多",
    "の",
    "é",
    "α",
    "≤",
    "😀",
    "{",
    "}",
    "[",
    "]",
    "(",
    ")",
    "<",
    ">",
    "|",
    "\\",
    "\\\\",
    "$",
    "$$",
    "$$\n",
    "\n$$\n",
    "`",
    "```\n",
    "\n```\n",
    "~~~\n",
    "*",
    "**",
    "_",
    "~~",
    "~",
    "==",
    "=",
    "#",
    "\n# ",
    "\n## ",
    "\n- ",
    "\n  - ",
    "\n    - ",
    "\n1. ",
    "\n- [ ] ",
    "\n- [x] ",
    "\n> ",
    "\n> > ",
    "%",
    "&",
    "^",
    "@",
    "@key",
    "[@a]",
    "[@a; -@b, p. 4]",
    "@a [p. 1]",
    "@eq:x",
    "{#eq:x}",
    "$$ a $$ {#eq:x}\n",
    "$a_1$",
    "$\\frac{a}{b}$",
    "$a{$",
    "$x % y$",
    "[[",
    "]]",
    "[[N|w]]",
    "![[p.png]]",
    "![[N]]",
    "[^1]",
    "[^2]",
    "\n\n[^1]: ",
    "\n\n[^2]: note [^1] ",
    "[l](u.md)",
    "[l](https://a.b/c%d_e)",
    "![i](p.png)",
    "![i](https://a.b/c.png)",
    "\n\n![cap_t](p.png)\n\n",
    "https://a.b/c_d(e)",
    "<https://a.b>",
    "<br>",
    "<b>",
    "</b>",
    "<!--",
    "-->",
    "\n<div>\n",
    "\n</div>\n",
    "\\textsc{x}",
    "\\foo{",
    "\\begin{align}",
    "\\end{align}",
    "\\begin{align}a&b\\\\c\\end{align}",
    "\n\\begin{align}\n",
    "\\label{eq:a}",
    "\\eqref{eq:a}",
    "\\nonumber",
    "\\tag{b}",
    "\n\\begin{subequations}\n",
    "\n\\end{subequations}\n",
    "\n\\newcommand{\\x}{y}\n",
    "\\newcommand{\\x}{",
    "$\\def\\x{y}\\x$",
    "\n\\begin{table}\nx\n\\end{table}\n",
    "\\end{document}",
    "\\begin{verbatim}",
    "\\end{verbatim}",
    "\\item",
    "\\[",
    "\\]",
    "\\(",
    "\\{",
    "\\}",
    "\\$",
    "\\%",
    "\n| a | b |\n| - | :-: |\n| ",
    " | ",
    " |\n| ",
    "\n---\n",
    "\n===\n",
    "\n    code\n",
    "\t",
    "\"",
    "'",
    "---\ntitle: [\n---\n",
    "```{=latex}\n\\textsc{a}\n```\n",
    "```mermaid\nA-->B{%\n```\n",
    "```mermaid\nbad\n```\n",
    "\\verb|x|",
    "\\iffalse{}",
    "\u{a0}",
    "\u{200b}",
    "\u{e000}0\u{e001}",
    "0",
    "1",
    "*[",
    "\\\\[",
    "\\\\*",
];

pub fn random_note(seed: u64) -> String {
    let mut dice = Dice(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
    let length = 1 + dice.roll(60);
    let parts = (0..length).map(|_| PARTS[dice.roll(PARTS.len())]);
    parts.collect()
}

#[test]
fn no_note_leaves_a_bracket_open() {
    for seed in 1..20_000 {
        let note = random_note(seed);
        for is_whole in [true, false] {
            let made = latex(&note, &asked(is_whole, &found));
            if let Err(why) = is_balanced(&made.tex) {
                panic!(
                    "seed {seed}: {why}\n--- note\n{note}\n--- LaTeX\n{}",
                    made.tex
                );
            }
            // What the dialog shows is really in the note.
            let units = note.encode_utf16().count() as u32;
            let places = made.differences.iter().filter_map(|d| d.place.as_ref());
            assert!(
                places.into_iter().all(|p| p.from <= p.to && p.to <= units),
                "{note}"
            );
        }
    }
}

#[test]
fn a_very_long_note_takes_no_time() {
    let part = "Some *words* with $x_1$ and [[a link]] or [@key; @other, p. 3].[^1]\n\n\
                | a | b |\n| - | - |\n| $c$ | d |\n\n- one\n- two\n\n$$\na\n$$ {#eq:a}\n\n";
    let note = part.repeat(1500) + "[^1]: Note"; // 30,000 words
    let start = std::time::Instant::now();
    let made = latex(&note, &asked(true, &found));
    assert!(made.tex.len() > note.len());
    // About 0.1 s; a machine that builds at the same time is slower.
    assert!(start.elapsed().as_secs() < 10, "{:?}", start.elapsed());
}

/// Notes for a real LaTeX: `scripts/try-latex-export.sh` compiles them.
#[test]
#[ignore = "writes files for scripts/try-latex-export.sh"]
fn write_examples() {
    let to = std::env::var("ENVFORIO_LATEX_EXAMPLES").expect("the folder to write to");
    let from = std::env::var("ENVFORIO_LATEX_NOTES").expect("the folder with the notes");
    let to = std::path::Path::new(&to);
    let at = |name: &str| match name {
        name if name.starts_with("http") => Picture::Web,
        "u.md" | "gone.png" => Picture::Missing,
        name => Picture::At(name.to_string()),
    };
    for file in std::fs::read_dir(from).unwrap() {
        let file = file.unwrap().path();
        if file.extension().is_none_or(|e| e != "md") {
            continue;
        }
        let name = file.file_stem().unwrap().to_string_lossy().into_owned();
        let note = std::fs::read_to_string(&file).unwrap();
        let asked = Asked {
            name: &name,
            is_whole: true,
            bib: Some("papers"),
            papers: &Papers::default(),
            picture: &at,
            diagram: &|source| {
                (!source.contains("bad")).then(|| Diagram {
                    file: "plot.png".into(),
                    width: 1200,
                    height: 600,
                })
            },
        };
        std::fs::write(to.join(format!("{name}.tex")), latex(&note, &asked).tex).unwrap();
    }
    let random: usize = std::env::var("ENVFORIO_LATEX_RANDOM").map_or(0, |n| n.parse().unwrap());
    for seed in 1..=random as u64 {
        let made = latex(&random_note(seed), &asked(true, &at));
        std::fs::write(to.join(format!("random-{seed}.md")), random_note(seed)).unwrap();
        std::fs::write(to.join(format!("random-{seed}.tex")), made.tex).unwrap();
    }
    let _ = source::options();
}
