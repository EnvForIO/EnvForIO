//! Commands that the note defines for its formulas. In LaTeX a definition
//! holds only in the list, quote or formula it stands in, so all of them go
//! in front of the block that has them (`writer.rs`). One that gives another
//! meaning to a command goes into each formula after it, and behind the block.
//!
//! `\newcommand{\R}{…}` goes out as it is. But LaTeX stops where a command is
//! defined that there is already, and where one is defined anew that there is
//! not; the editor takes both.

use super::writer::Writer;
use super::{needs, signs};
use crate::domain::notes::formulas::macros::{definition_at, How};
use crate::domain::notes::formulas::telling::commands;

/// Of LaTeX itself, and likely to be the name of something else in a paper.
const KNOWN: &[&str] = &[
    "AA", "H", "Im", "L", "O", "P", "Pr", "Re", "S", "a", "aa", "ae", "arg", "b", "bar", "bf",
    "bot", "c", "cos", "cot", "d", "deg", "det", "dim", "div", "dot", "epsilon", "exp", "hat", "i",
    "inf", "it", "j", "k", "ker", "l", "lim", "ln", "log", "max", "min", "not", "o", "phi", "r",
    "sec", "sin", "ss", "star", "sup", "t", "tan", "top", "u", "v", "vec",
];

impl Writer<'_> {
    pub fn define(&mut self, tex: &str) {
        let Some(definition) = definition_at(tex, 0) else {
            return;
        };
        self.needs.formula(tex);
        signs::see(tex, self.needs);
        let is_known = self.defined.iter().any(|name| name == definition.name)
            || KNOWN.contains(&definition.name)
            || needs::is_of_katex(definition.name);
        let (name, arguments) = (definition.name, definition.arguments);
        if definition.how == How::Provide && is_known {
            return;
        }
        let anew = |body: &str| {
            let first = format!("\\providecommand{{\\{name}}}{{}}");
            format!("{first}\\renewcommand{{\\{name}}}{arguments}{{{body}}}")
        };
        let written = match definition.how {
            How::Def | How::Provide => tex.to_string(),
            How::New if !is_known => tex.to_string(),
            How::New | How::Renew => anew(definition.body),
            // LaTeX has this one only before `\begin{document}`.
            How::Operator { has_star } => {
                let star = if has_star { "*" } else { "" };
                anew(&format!("\\operatorname{star}{{{}}}", definition.body))
            }
        };
        self.defined.push(name.to_string());
        self.bodies += definition.body;
        self.bodies.push(' ');
        if is_known {
            self.changed.retain(|(known, _)| known != name);
            self.changed.push((name.to_string(), written));
        } else {
            self.definitions.push(written);
        }
    }

    /// A formula with what its commands mean here. Another meaning that one
    /// has got in this list or paragraph cannot go in front of all of it.
    pub fn as_defined_here(&self, formula: &str, is_block: bool) -> String {
        let is_used = |name: &str| {
            let is_in = |tex: &str| commands(tex).contains(&name);
            is_in(formula) || is_in(&self.bodies)
        };
        let changed = self.changed.iter().filter(|(name, _)| is_used(name));
        let changed: Vec<_> = changed.map(|(_, tex)| tex.as_str()).collect();
        match (changed.is_empty(), is_block) {
            (true, _) => formula.to_string(),
            (_, true) => format!("{{{}\n{formula}}}", changed.join("\n")),
            (_, false) => format!("{} {formula}", changed.join("")),
        }
    }
}
