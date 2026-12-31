//! The links in a note: `[[wiki links]]`, `[Markdown links](a.md)` and
//! images, `[definitions]: a.md` and `<img src="a.png">`.
//!
//! Which text is code, a formula, a comment or HTML is decided by a Markdown
//! parser (pulldown-cmark), not here. What only looks like a link is kept
//! apart (`Found::unsure`): a rename leaves it alone and names the note.
//!
//! Only links to files in the notes folder and to EnvForIO's own things
//! (`idea:`, `paper:`, `project:`, `run:`, see `service::notes::refs`) are returned.

use std::collections::HashMap;
use std::ops::Range;
use std::sync::LazyLock;

use pulldown_cmark::{Event, LinkType, Options, Parser, Tag, TagEnd};
use regex::Regex;

use super::cites::{self, is_label, Cite};
use super::formulas::{self, macros, telling::Reading, Kind as Formula};
use super::properties;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Kind {
    Wiki,
    /// `angle`: written as `<a b.md>`, where a space needs no escape.
    Markdown {
        angle: bool,
    },
    /// The `@key` of a citation, see `cites`; `target` is the key.
    Cite,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Link {
    pub kind: Kind,
    /// Where it leads as written, without a heading, percent signs decoded.
    pub target: String,
    /// The bytes of the target in the text, to write another one there.
    /// None of them for `[[#Heading]]`, a link within its note.
    pub at: Range<usize>,
    /// The bytes behind the `#`: a heading, or a way to it, `Method#Loss`.
    pub heading: Option<Range<usize>>,
    /// The bytes of the whole link, and of the part a reader sees.
    pub whole: Range<usize>,
    pub label: Range<usize>,
}

impl Link {
    /// The bytes of the target and of the heading in it.
    pub fn goal(&self) -> Range<usize> {
        let end = self.heading.as_ref().map_or(self.at.end, |h| h.end);
        self.at.start..end
    }

    /// The heading it leads to, as a person writes it.
    pub fn section(&self, text: &str) -> Option<String> {
        let written = &text[self.heading.clone()?];
        Some(match self.kind {
            Kind::Markdown { .. } => percent_encoding::percent_decode_str(written)
                .decode_utf8_lossy()
                .into_owned(),
            _ => written.to_string(),
        })
    }
}

static WIKI: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"!?\[\[([^\[\]\n|#^]*)(?:([#^])([^\[\]\n|]*))?(?:\|([^\[\]\n]*))?\]\]").unwrap()
});
// From the `](` on: what is before it may hold brackets of its own.
static MARKDOWN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"\]\([ \t]*(<[^<>\n]*>|[^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)*)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)"#).unwrap()
});
static DEFINITION: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?m)^[ >]*\[[^\[\]\n^][^\[\]\n]*\]:[ \t]*(<[^<>\n]*>|\S+)").unwrap()
});
static IMG_TAG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"<img\s[^<>]*?src="([^"\n]+)"[^<>]*>"#).unwrap());
static SCHEME: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[A-Za-z][A-Za-z0-9+.-]*:").unwrap());

// Not known to the parser: formulas with empty lines in them, and
// Obsidian's %%comments%%. Two of these signs can also be there by chance.
static DOUBTFUL: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?s)\$\$.*?\$\$|%%.*?%%").unwrap());

#[derive(Debug, Clone, Default)]
pub struct Found {
    pub links: Vec<Link>, // in the order they are in the text
    /// May be links, or may be text that looks like one.
    pub unsure: Vec<Link>,
}

/// Without those that are only maybe links.
#[cfg(test)]
pub fn parse(text: &str) -> Vec<Link> {
    find(text).links
}

pub fn find(text: &str) -> Found {
    let (mut found, cites) = read(text);
    found.links.extend(cites.into_iter().flat_map(cited));
    found.links.sort_by_key(|link| link.at.start);
    found
}

/// The citations, whole: `find` has their keys only.
#[allow(dead_code)] // for the export
pub fn cites(text: &str) -> Vec<Cite> {
    read(text).1
}

/// Each `@key` of a citation as a link, shown as it is written.
fn cited(cite: Cite) -> impl Iterator<Item = Link> {
    let papers = cite.parts.into_iter().filter(|part| !is_label(&part.key));
    papers.map(|part| Link {
        kind: Kind::Cite,
        at: part.at.clone(),
        label: part.at.clone(),
        whole: part.at,
        target: part.key,
        heading: None,
    })
}

fn read(text: &str) -> (Found, Vec<Cite>) {
    let mut found = Found::default();
    // Most notes have few links: skip the work when there cannot be any.
    let has_any = |signs: &[&str]| signs.iter().any(|sign| text.contains(sign));
    if !has_any(&["[[", "](", "]:", "<img", "@"]) {
        return (found, Vec::new());
    }
    let areas = Areas::of(text);
    let mut add = |link: Link, is_link: bool| {
        if areas.hidden.iter().any(|area| covers(area, &link.whole)) {
            return;
        }
        // A formula or code in the heading or the words of a [[link]] is part
        // of it: whoever begins first wins, as in the editor.
        let words = match link.kind {
            Kind::Wiki => link.at.end..link.whole.end,
            _ => 0..0,
        };
        let cuts = |area: &Range<usize>| touches(area, &link.whole) && !covers(&words, area);
        match is_link && !areas.hidden.iter().any(cuts) {
            true => found.links.push(link),
            false => found.unsure.push(link),
        }
    };

    for match_ in WIKI.captures_iter(text) {
        let whole = match_.get(0).unwrap().range();
        let brackets = whole.start + usize::from(text[whole.clone()].starts_with('!'));
        if is_escaped(text, brackets) {
            continue;
        }
        let mut at = match_.get(1).unwrap().range();
        let is_heading = match_.get(2).is_some_and(|sign| sign.as_str() == "#");
        let mut heading = match_.get(3).map(|m| m.range());
        let label = match_.get(4).map(|m| m.range());
        // In a table the bar is escaped: [[Note\|label]].
        let last = heading.as_mut().unwrap_or(&mut at);
        if label.is_some() && text[last.clone()].ends_with('\\') {
            last.end -= 1;
        }
        at = trimmed(text, at);
        // `#^a1b2c3` is Obsidian's way to a paragraph.
        let heading = heading
            .map(|heading| trimmed(text, heading))
            .filter(|h| is_heading && !h.is_empty() && !text[h.clone()].starts_with('^'));
        if at.is_empty() && heading.is_none() {
            continue;
        }
        // Obsidian reads `up: "[[Note]]"` in the properties at the top.
        let in_top = areas.top.as_ref().is_some_and(|top| touches(top, &whole));
        let is_quoted = text[..whole.start].ends_with(['"', '\'']);
        let is_link = !areas.is_doubtful(&whole) && (!in_top || is_quoted);
        let link = Link {
            kind: Kind::Wiki,
            target: text[at.clone()].to_string(),
            label: label.filter(|l| !l.is_empty()).unwrap_or(at.clone()),
            at,
            heading,
            whole,
        };
        add(link, is_link);
    }
    for match_ in MARKDOWN.captures_iter(text) {
        let matched = match_.get(0).unwrap().range();
        if is_escaped(text, matched.start) {
            continue;
        }
        let start = areas.inline.get(&matched.end).copied();
        let whole = start.unwrap_or(matched.start)..matched.end;
        // Past the `[`, and the `!` of an image.
        let label = match start {
            Some(start) if text[start..].starts_with('!') => start + 2..matched.start,
            Some(start) => start + 1..matched.start,
            None => matched.start..matched.start,
        };
        if let Some(link) = path_link(text, match_.get(1).unwrap().range(), whole, label) {
            let is_link = start.is_some() && !areas.is_doubtful(&link.whole);
            add(link, is_link);
        }
    }
    for match_ in DEFINITION.captures_iter(text) {
        let at = match_.get(1).unwrap().range();
        let whole = match_.get(0).unwrap().range();
        let is_known = areas.definitions.iter().any(|span| covers(span, &at));
        if let Some(link) = path_link(text, at.clone(), whole, at) {
            add(link, is_known);
        }
    }
    for match_ in IMG_TAG.captures_iter(text) {
        let at = match_.get(1).unwrap().range();
        let whole = match_.get(0).unwrap().range();
        let is_tag = areas.html.iter().any(|area| covers(area, &whole));
        if let Some(link) = path_link(text, at.clone(), whole, at) {
            add(link, is_tag);
        }
    }
    let cites = cites::parse(text, |at| {
        let mut links = found.links.iter().chain(&found.unsure);
        areas.is_text(at) && !links.any(|link| touches(&link.whole, at))
    });
    (found, cites)
}

/// What the parser says of the parts of a text.
#[derive(Default)]
pub(super) struct Areas {
    pub code: Vec<Range<usize>>, // blocks of it
    inline_code: Vec<Range<usize>>,
    /// Code, HTML and the properties: no formula begins in these.
    pub without_formulas: Vec<Range<usize>>,
    hidden: Vec<Range<usize>>, // code, formulas, comments: no links in these
    parsed: usize,             // how many of them the parser knows
    html: Vec<Range<usize>>,   // Markdown in it is shown as written by most
    doubtful: Vec<Range<usize>>,
    top: Option<Range<usize>>,     // the properties between --- lines
    inline: HashMap<usize, usize>, // [text](path) by where it ends: its start
    pub definitions: Vec<Range<usize>>,
    addresses: Vec<Range<usize>>, // <https://a.b>, and [text](address) with its text
    pub links: Vec<Range<usize>>, // of every kind Markdown has, and images
    pub tables: Vec<Range<usize>>,
    /// Those that begin with `#`: the others are none to the editor.
    pub headings: Vec<(u8, Range<usize>)>,
}

impl Areas {
    pub fn of(text: &str) -> Self {
        let options = Options::ENABLE_TABLES
            | Options::ENABLE_FOOTNOTES
            | Options::ENABLE_STRIKETHROUGH
            | Options::ENABLE_TASKLISTS
            | Options::ENABLE_MATH;
        let parsed = properties::for_parser(text);
        let parser = Parser::new_ext(&parsed, options);
        let mut areas = Self::default();
        let definitions = parser.reference_definitions().iter();
        areas.definitions = definitions.map(|(_, def)| def.span.clone()).collect();
        let mut code: Option<usize> = None; // where a <code> began
        for (event, range) in parser.into_offset_iter() {
            if let Event::Start(Tag::Link { .. } | Tag::Image { .. }) = event {
                areas.links.push(range.clone());
            }
            match event {
                Event::Start(Tag::CodeBlock(_)) => {
                    areas.code.push(range.clone());
                    areas.without_formulas.push(range.clone());
                    areas.hidden.push(range);
                }
                Event::Code(_) => {
                    areas.inline_code.push(range.clone());
                    areas.hidden.push(range);
                }
                Event::InlineMath(_) | Event::DisplayMath(_) => areas.hidden.push(range),
                Event::Start(Tag::HtmlBlock) | Event::InlineHtml(_) => {
                    if matches!(event, Event::Start(_)) {
                        areas.without_formulas.push(range.clone());
                    }
                    let tag = text[range.clone()].trim_start().to_ascii_lowercase();
                    let is = |names: &[&str]| names.iter().any(|name| tag.starts_with(name));
                    if is(&["<code", "<kbd", "<samp"]) {
                        code.get_or_insert(range.start);
                    } else if is(&["</code", "</kbd", "</samp"]) {
                        areas
                            .hidden
                            .extend(code.take().map(|start| start..range.end));
                    }
                    let hides = ["<!--", "<pre", "<script", "<style", "<textarea"];
                    match hides.iter().any(|start| tag.starts_with(start)) {
                        true => areas.hidden.push(range),
                        false => areas.html.push(range),
                    }
                }
                // Never closed: who knows how far it goes.
                Event::End(TagEnd::Paragraph | TagEnd::Heading(_) | TagEnd::TableCell) => {
                    areas.html.extend(code.take().map(|start| start..range.end));
                }
                Event::Start(Tag::Table(_)) => areas.tables.push(range),
                Event::Start(Tag::Heading { level, .. })
                    if text[range.clone()].starts_with('#') =>
                {
                    areas.headings.push((level as u8, range));
                }
                Event::Start(
                    Tag::Link {
                        link_type: LinkType::Inline,
                        ..
                    }
                    | Tag::Image {
                        link_type: LinkType::Inline,
                        ..
                    },
                ) => {
                    areas.inline.insert(range.end, range.start);
                    areas.addresses.push(range);
                }
                Event::Start(Tag::Link {
                    link_type: LinkType::Autolink | LinkType::Email,
                    ..
                }) => areas.addresses.push(range),
                _ => {}
            }
        }
        areas.doubtful = DOUBTFUL.find_iter(text).map(|m| m.range()).collect();
        areas.top = properties::at_top(text);
        areas.without_formulas.extend(areas.top.clone());
        areas.parsed = areas.hidden.len();
        areas.add_latex(text);
        areas
    }

    /// Formulas as LaTeX writes them, which the parser does not know.
    fn add_latex(&mut self, text: &str) {
        if formulas::may_have(text) {
            for block in formulas::find(text, &self.without_formulas) {
                match (block.kind, block.is_closed) {
                    (Formula::Dollars, _) => {}
                    (_, true) => self.hidden.push(block.whole),
                    (_, false) => self.doubtful.push(block.whole),
                }
            }
        }
        for (range, reading) in formulas::within(text) {
            let is_formula = reading == Reading::Formula
                || macros::is_defined_before(text, range.start, &text[range.clone()]);
            if is_formula && !self.is_code(&range) {
                self.hidden.push(range);
            }
        }
    }

    /// In a block of code, or in `code`.
    pub(super) fn is_in_code(&self, at: usize) -> bool {
        let mut code = self.code.iter().chain(&self.inline_code);
        code.any(|area| area.contains(&at))
    }

    /// In code, or in a formula between dollars.
    pub(super) fn is_code(&self, range: &Range<usize>) -> bool {
        let mut parsed = self.hidden[..self.parsed].iter();
        parsed.any(|area| area.contains(&range.start))
    }

    /// Neither code, a formula, HTML nor an address.
    pub(super) fn is_text(&self, at: &Range<usize>) -> bool {
        let mut others = self.hidden.iter().chain(&self.addresses).chain(&self.top);
        !self.is_doubtful(at) && !others.any(|area| touches(area, at))
    }

    fn is_doubtful(&self, link: &Range<usize>) -> bool {
        let mut areas = self.doubtful.iter().chain(&self.html);
        areas.any(|area| touches(area, link))
    }
}

fn covers(area: &Range<usize>, link: &Range<usize>) -> bool {
    area.start <= link.start && link.end <= area.end
}

pub(super) fn touches(area: &Range<usize>, link: &Range<usize>) -> bool {
    area.start < link.end && link.start < area.end
}

/// Whether the sign at `at` has a backslash before it that counts.
fn is_escaped(text: &str, at: usize) -> bool {
    let before = text[..at].bytes().rev().take_while(|b| *b == b'\\');
    before.count() % 2 == 1
}

/// A link written as a relative path; None for web addresses, absolute
/// paths and headings.
fn path_link(
    text: &str,
    mut at: Range<usize>,
    whole: Range<usize>,
    label: Range<usize>,
) -> Option<Link> {
    let angle = text[at.clone()].starts_with('<');
    if angle {
        // `[a]: <b` while it is being typed: no link yet.
        if at.len() < 2 || !text[at.clone()].ends_with('>') {
            return None;
        }
        at = at.start + 1..at.end - 1;
    }
    let mut heading = None;
    if let Some(end) = text[at.clone()].find(['#', '?']) {
        let sign = at.start + end;
        heading = Some(sign + 1..at.end).filter(|h| text[sign..].starts_with('#') && !h.is_empty());
        at.end = sign;
    }
    let written = &text[at.clone()];
    if written.is_empty() || written.starts_with(['/', '\\']) || SCHEME.is_match(written) {
        return None;
    }
    let target = percent_encoding::percent_decode_str(written)
        .decode_utf8()
        .ok()?
        .into_owned();
    Some(Link {
        kind: Kind::Markdown { angle },
        target,
        at,
        heading,
        whole,
        label,
    })
}

fn trimmed(text: &str, range: Range<usize>) -> Range<usize> {
    let part = &text[range.clone()];
    let start = range.start + (part.len() - part.trim_start().len());
    start..start + part.trim().len()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn targets(text: &str) -> Vec<String> {
        parse(text).into_iter().map(|l| l.target).collect()
    }

    #[test]
    fn finds_every_way_to_write_a_link() {
        let text = "See [[Attention]], [[Reading/BERT#Method|the method]] and ![[plot.png]].\n\
                    [a](../Other%20note.md#top) ![b](assets/x.png \"title\") [c](<two words.md>)\n\
                    [![b](in.png)](out.md) (a [d](f(x).md))\n\
                    | [[Cell\\|in a table]] |\n\n\
                    [def]: assets/ref.png\n\n\
                    <img src=\"assets/w.png\" width=\"200\">";
        assert_eq!(
            targets(text),
            [
                "Attention",
                "Reading/BERT",
                "plot.png",
                "../Other note.md",
                "assets/x.png",
                "two words.md",
                "in.png",
                "out.md",
                "f(x).md",
                "Cell",
                "assets/ref.png",
                "assets/w.png",
            ]
        );
    }

    #[test]
    fn ranges_point_at_what_they_name() {
        let text = "一 [[Reading/BERT#Method|the method]] 二 ![pic](a%20b.png)";
        let links = parse(text);
        assert_eq!(&text[links[0].at.clone()], "Reading/BERT");
        assert_eq!(&text[links[0].label.clone()], "the method");
        assert_eq!(
            &text[links[0].whole.clone()],
            "[[Reading/BERT#Method|the method]]"
        );
        assert_eq!(&text[links[1].at.clone()], "a%20b.png");
        assert_eq!(&text[links[1].whole.clone()], "![pic](a%20b.png)");
        assert_eq!(&text[links[1].label.clone()], "pic");
    }

    #[test]
    fn code_the_web_and_headings_are_not_links() {
        let text = "`[[code]]` and ``a ` [[b]]`` but [[real]]\n\
                    ```md\n[[fenced]]\n[x](y.md)\n```\n\
                    ~~~\n```\n[[still]]\n~~~\n\
                    [web](https://a.b/c.md) [mail](mailto:x) [top](#top) [abs](/etc/x) [[#here]]\n\
                    $[[1,2],[3,4]]$ a[i][j](x)\n\
                    [[last]]\n```\n[[never closed]]";
        // A heading of the note itself: a link that leads to no other one.
        assert_eq!(targets(text), ["real", "", "x", "last"]);
    }

    #[test]
    fn the_heading_a_link_leads_to() {
        let text = "[[A#One]] [[#Two|x]] [[A#One#Two ]] [a](b.md#A%20b) [[A^c]] [[A#^c]] [[A#]] \
                    [[A#The $x$ and `y` of [@k]] [[A#The $x$ and `y`]] [[A|$x$]] $[[A]]$\n\n\
                    | [[A#One\\|x]] |\n| --- |\n";
        let found = find(text);
        let sections: Vec<_> = found.links.iter().map(|l| l.section(text)).collect();
        let some = |section: &str| Some(section.to_string());
        assert_eq!(
            sections,
            [
                some("One"),
                some("Two"),
                some("One#Two"),
                some("A b"),
                None,
                None,
                None,
                None, // the citation
                some("The $x$ and `y`"),
                None,
                some("One"),
            ]
        );
        assert_eq!(&text[found.links[2].goal()], "A#One#Two");
        assert_eq!(&text[found.links[1].goal()], "#Two");
        assert!(found.unsure.is_empty(), "{:?}", found.unsure);
    }

    #[test]
    fn links_between_lines_of_dashes_count() {
        assert_eq!(targets("a\n\n---\n[[one]]\n---\n\n[[two]]"), ["one", "two"]);
        assert_eq!(targets("---\nIntro words [[n1]].\n---"), ["n1"]);
        assert_eq!(
            targets("---\nup: \"[[one]]\"\nno: [[no]]\n---\n[[two]]"),
            ["one", "two"]
        );
    }

    #[test]
    fn formulas_of_a_paper_are_not_links() {
        let text = "\\begin{align}\n[[a]] @b\n\n[[c]]\n\\end{align} [[one]]\n\n\\(\\det [[1,2],[3]]\\) \\(n_1 [[d]]\\) \
                    \\(see [[two]]\\) `\\(` [[three]] `\\)`\n\n\\[1\\] [[four]]\n\n\\begin{align} is [[five]]";
        assert_eq!(targets(text), ["one", "two", "three", "four", "five"]);
    }

    #[test]
    fn a_text_between_two_rules_is_a_text() {
        for text in [
            "# T\n\n---\nSee [[Old]] today.\n---\nand [[Old]], [x](Old.md)\n",
            "---\nA day with [[Old]].\n---\n[[Old]] [x](Old.md)\n",
            "---\nup: \"[[Old]]\"\n---\n\n---\nSee [[Old]] or [x](Old.md)\n---\n",
        ] {
            let found = find(text);
            assert_eq!(found.links.len(), 3, "{text}");
            assert!(found.unsure.is_empty(), "{text}");
        }
        let text = "# T\n\n---\n## Loss\nas [@key]\n---\n";
        assert_eq!(targets(text), ["key"]);
        assert_eq!(super::super::headings::read(text).len(), 2);
    }

    #[test]
    fn an_address_half_typed_is_no_link() {
        // Cutting off a `>` that is not there once ended EnvForIO.
        for text in ["[a]: <注", "[a]: <", "[x](<注)"] {
            assert!(targets(text).is_empty(), "{text}");
        }
    }

    #[test]
    fn a_reference_is_a_link_of_its_own_kind() {
        let links = parse("[[paper:10.1038/nature14539|LeCun 2015]]");
        assert_eq!(links[0].target, "paper:10.1038/nature14539");
        assert_eq!(links[0].kind, Kind::Wiki);
    }
}
