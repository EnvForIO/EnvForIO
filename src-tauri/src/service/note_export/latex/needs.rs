//! What the LaTeX of a note needs to be made into a page: packages, commands
//! that KaTeX knows and LaTeX does not, and fonts for its signs.
//!
//! A text in Latin letters works with every LaTeX. Chinese, Japanese and
//! Korean, and signs with no command, need XeLaTeX, which uses the fonts of
//! the computer: `ctex` finds one for Chinese on Windows, macOS and Linux;
//! the Japanese ones come with TeX Live and MiKTeX.

use std::collections::BTreeSet;

use super::acting::acting;
use crate::service::note_export::tex;

/// In the order they have to be loaded.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Package {
    Amsmath,
    Mathtools,
    Amssymb,
    Stmaryrd,
    Mathrsfs,
    Bm,
    Bbm,
    Dsfont,
    Cancel,
    Mhchem,
    Xcolor,
    Graphicx,
    Array,
    Booktabs,
    Ulem,
    Hyperref,
}

impl Package {
    fn line(self) -> &'static str {
        match self {
            Self::Amsmath => r"\usepackage{amsmath}",
            Self::Mathtools => r"\usepackage{mathtools}",
            Self::Amssymb => r"\usepackage{amssymb}",
            Self::Stmaryrd => r"\usepackage{stmaryrd}",
            Self::Mathrsfs => r"\usepackage{mathrsfs}",
            Self::Bm => r"\usepackage{bm}",
            Self::Bbm => r"\usepackage{bbm}",
            Self::Dsfont => r"\usepackage{dsfont}",
            Self::Cancel => r"\usepackage{cancel}",
            Self::Mhchem => r"\usepackage[version=4]{mhchem}",
            Self::Xcolor => r"\usepackage{xcolor}",
            Self::Graphicx => r"\usepackage{graphicx}",
            Self::Array => r"\usepackage{array}",
            Self::Booktabs => r"\usepackage{booktabs}",
            Self::Ulem => r"\usepackage[normalem]{ulem}",
            Self::Hyperref => r"\usepackage[hidelinks]{hyperref}",
        }
    }
}

/// Commands and the package they are in.
const COMMANDS: &[(&str, Package)] = &[
    ("bm", Package::Bm),
    ("mathbbm", Package::Bbm),
    ("mathds", Package::Dsfont),
    ("mathscr", Package::Mathrsfs),
    ("cancel", Package::Cancel),
    ("bcancel", Package::Cancel),
    ("xcancel", Package::Cancel),
    ("ce", Package::Mhchem),
    ("pu", Package::Mhchem),
    ("color", Package::Xcolor),
    ("textcolor", Package::Xcolor),
    ("colorbox", Package::Xcolor),
    ("fcolorbox", Package::Xcolor),
    ("sout", Package::Ulem),
    ("uline", Package::Ulem),
    ("llbracket", Package::Stmaryrd),
    ("rrbracket", Package::Stmaryrd),
    ("coloneqq", Package::Mathtools),
    ("eqqcolon", Package::Mathtools),
    ("prescript", Package::Mathtools),
    ("xleftrightarrow", Package::Mathtools),
    ("mathclap", Package::Mathtools),
    ("mathllap", Package::Mathtools),
    ("mathrlap", Package::Mathtools),
    ("includegraphics", Package::Graphicx),
    ("url", Package::Hyperref),
    ("href", Package::Hyperref),
    ("toprule", Package::Booktabs),
];

/// Signs that LaTeX of the note is from amsmath.
const AMSMATH: &[&str] = &[
    "\\eqref",
    "\\begin{align",
    "\\begin{flalign",
    "\\begin{gather",
    "\\begin{multline",
    "\\begin{split",
    "\\begin{subequations",
    "\\begin{alignat",
    "\\operatorname",
    "\\tag",
    "\\begin{equation*",
    "\\begin{cases",
    "matrix}",
];

/// What KaTeX has and LaTeX has not.
const KATEX: &[(&str, &str)] = &[
    ("R", r"\mathbb{R}"),
    ("N", r"\mathbb{N}"),
    ("Z", r"\mathbb{Z}"),
    ("Reals", r"\mathbb{R}"),
    ("reals", r"\mathbb{R}"),
    ("natnums", r"\mathbb{N}"),
    ("cnums", r"\mathbb{C}"),
    ("Complex", r"\mathbb{C}"),
    ("lt", "<"),
    ("gt", ">"),
    ("argmin", r"\operatorname*{arg\,min}"),
    ("argmax", r"\operatorname*{arg\,max}"),
    ("plim", r"\operatorname*{plim}"),
    ("degree", r"^{\circ}"),
    ("infin", r"\infty"),
    ("empty", r"\emptyset"),
    ("isin", r"\in"),
    ("exist", r"\exists"),
    ("sub", r"\subset"),
    ("sube", r"\subseteq"),
    ("plusmn", r"\pm"),
    ("sdot", r"\cdot"),
    ("larr", r"\leftarrow"),
    ("rarr", r"\rightarrow"),
    ("lArr", r"\Leftarrow"),
    ("rArr", r"\Rightarrow"),
    ("harr", r"\leftrightarrow"),
    ("hArr", r"\Leftrightarrow"),
    ("Alpha", r"\mathrm{A}"),
    ("Beta", r"\mathrm{B}"),
    ("Epsilon", r"\mathrm{E}"),
    ("Eta", r"\mathrm{H}"),
    ("Tau", r"\mathrm{T}"),
    ("Rho", r"\mathrm{P}"),
    ("bold", r"\mathbf"),
    ("bra", r"\langle #1|"),
    ("ket", r"|#1\rangle"),
    ("braket", r"\langle #1\rangle"),
];

pub fn is_of_katex(command: &str) -> bool {
    KATEX.iter().any(|(name, _)| *name == command)
}

#[derive(Debug, Default)]
pub struct Needs {
    packages: BTreeSet<Package>,
    commands: BTreeSet<(&'static str, &'static str)>,
    han: usize,
    kana: usize,
    hangul: usize,
    /// Commands that read or write files, each once, see `acting`.
    pub acting: Vec<String>,
    /// Signs no font is known for, each once.
    pub odd: Vec<char>,
}

impl Needs {
    pub fn package(&mut self, package: Package) {
        self.packages.insert(package);
    }

    /// Looks through a formula, or LaTeX of the note.
    pub fn formula(&mut self, tex: &str) {
        self.package(Package::Amsmath);
        self.package(Package::Amssymb);
        self.latex(tex);
    }

    pub fn latex(&mut self, tex: &str) {
        for command in acting(tex) {
            if !self.acting.contains(&command) {
                self.acting.push(command);
            }
        }
        for (at, _) in tex.match_indices('\\') {
            let Some(name) = tex::command(&tex[at..]) else {
                continue;
            };
            let packages = COMMANDS.iter().filter(|(command, _)| *command == name);
            self.packages.extend(packages.map(|(_, package)| *package));
            let known = KATEX.iter().filter(|(command, _)| *command == name);
            self.commands.extend(known);
        }
        if AMSMATH.iter().any(|name| tex.contains(name)) {
            self.package(Package::Amsmath);
        }
        if ["dcases", "rcases", "bmatrix*", "pmatrix*"]
            .iter()
            .any(|name| tex.contains(&format!("{{{name}}}")))
        {
            self.package(Package::Mathtools);
        }
    }

    /// A sign that not every LaTeX can print.
    pub fn sign(&mut self, c: char) {
        match c as u32 {
            0x3040..=0x30ff | 0x31f0..=0x31ff | 0xff66..=0xff9f => self.kana += 1,
            0x1100..=0x11ff | 0x3130..=0x318f | 0xac00..=0xd7af => self.hangul += 1,
            0x2e80..=0x312f | 0x3190..=0x31ef | 0x3400..=0x9fff | 0xf900..=0xfaff => self.han += 1,
            0xfe30..=0xfe4f | 0xff00..=0xffef | 0x20000..=0x2fa1f => self.han += 1,
            _ if !self.odd.contains(&c) => self.odd.push(c),
            _ => {}
        }
    }

    pub fn xelatex(&self) -> bool {
        self.han + self.kana + self.hangul > 0 || !self.odd.is_empty()
    }

    /// The lines before `\begin{document}` that ask for all of it.
    pub fn lines(&self) -> Vec<String> {
        let mut lines: Vec<String> = self.fonts().iter().map(|line| line.to_string()).collect();
        let packages = self.packages.iter().filter(|package| {
            // In mathtools already.
            **package != Package::Amsmath || !self.packages.contains(&Package::Mathtools)
        });
        lines.extend(packages.map(|package| match package {
            // That of ulem never breaks a line of Chinese or Japanese.
            Package::Ulem if self.han + self.kana > 0 => {
                "\\usepackage{xeCJKfntef}\n\\let\\sout\\CJKsout".to_string()
            }
            package => package.line().to_string(),
        }));
        for (name, tex) in &self.commands {
            let argument = if tex.contains("#1") { "[1]" } else { "" };
            lines.push(format!("\\providecommand{{\\{name}}}{argument}{{{tex}}}"));
        }
        lines
    }

    fn fonts(&self) -> &'static [&'static str] {
        if self.hangul > (self.han + self.kana) / 2 {
            &[r"\usepackage{kotex}"]
        } else if self.kana * 10 > self.han {
            &[
                r"\usepackage{xeCJK}",
                r"\setCJKmainfont[BoldFont=HaranoAjiGothic-Medium.otf]{HaranoAjiMincho-Regular.otf}",
                r"\setCJKsansfont{HaranoAjiGothic-Medium.otf}",
                r"\setCJKmonofont{HaranoAjiGothic-Medium.otf}",
            ]
        } else if self.han > 0 {
            &[r"\usepackage[scheme=plain]{ctex}"]
        } else if self.xelatex() {
            &[]
        } else {
            &[r"\usepackage[T1]{fontenc}", r"\usepackage{lmodern}"]
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn lines(text: &str, formula: &str) -> String {
        let mut needs = Needs::default();
        text.chars().for_each(|c| needs.sign(c));
        needs.formula(formula);
        needs.lines().join("\n")
    }

    #[test]
    fn fonts_by_the_language() {
        assert!(lines("多智能体学习", "").contains("ctex"));
        assert!(lines("学習率を下げる", "").contains("HaranoAji"));
        assert!(lines("학습", "").contains("kotex"));
        assert!(!lines("", "").contains("CJK"));
        // A Chinese note that names one Japanese word stays Chinese.
        assert!(lines("我们比较了十二种方法在不同规模上的结果以及の", "").contains("ctex"));
    }

    #[test]
    fn packages_by_the_commands() {
        let lines = lines("", r"\bm{x} \in \R, a \coloneqq \argmax");
        assert!(lines.contains("{bm}") && lines.contains("{mathtools}"));
        assert!(!lines.contains("{amsmath}"));
        assert!(lines.contains(r"\providecommand{\R}{\mathbb{R}}"));
        assert!(!lines.contains("cancel"));
    }
}
