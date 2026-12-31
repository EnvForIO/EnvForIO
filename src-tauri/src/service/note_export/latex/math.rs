//! Formulas as LaTeX wants them. The formula itself stays as it is; only what
//! KaTeX accepts and LaTeX does not is put right around it:
//!
//! - `\begin{align}` is a formula of its own and may not be in another one
//! - rows without an environment around them need one

use crate::service::note_export::tex;

/// Environments that are whole formulas, and what they are inside another.
const WHOLE: &[(&str, &str)] = &[
    ("equation", ""),
    ("align", "aligned"),
    ("alignat", "alignedat"),
    ("flalign", "aligned"),
    ("eqnarray", "aligned"),
    ("gather", "gathered"),
    ("multline", "gathered"),
];

/// The environment that is all of the formula, without the star.
fn whole(tex: &str) -> Option<(&'static str, &'static str, &str)> {
    let name = tex::braced(tex.strip_prefix("\\begin")?)?;
    let plain = name.trim_end_matches('*');
    let (outer, inner) = WHOLE.iter().find(|(outer, _)| *outer == plain)?;
    let is_all = tex::raw_environment(tex) == Some(tex.len());
    let from = "\\begin{}".len() + name.len();
    let to = tex.len() - "\\end{}".len() - name.len();
    is_all.then(|| (*outer, *inner, &tex[from..to]))
}

/// A formula on lines of its own; with a number when it has a name.
pub fn block(tex: &str, label: Option<&str>) -> String {
    match label {
        Some(label) => format!(
            "\\begin{{equation}}\\label{{{label}}}\n{}\n\\end{{equation}}",
            inner(tex)
        ),
        None if whole(tex).is_some() => tex.to_string(),
        None => format!("\\[\n{}\n\\]", inner(tex)),
    }
}

/// A formula to stand in another one, or in `$...$`.
pub fn inner(tex: &str) -> String {
    if let Some((_, inside, content)) = whole(tex) {
        return match inside {
            "" => content.trim().to_string(),
            inside => format!("\\begin{{{inside}}}{content}\\end{{{inside}}}"),
        };
    }
    match rows(tex) {
        (_, true) => format!("\\begin{{aligned}}\n{tex}\n\\end{{aligned}}"),
        (true, false) => format!("\\begin{{gathered}}\n{tex}\n\\end{{gathered}}"),
        (false, false) => tex.to_string(),
    }
}

/// Whether LaTeX of the note is a formula of its own.
pub fn is_formula(tex: &str) -> bool {
    whole(tex).is_some() || tex.starts_with("\\begin{subequations}")
}

/// Commands that are only in formulas. Texts from elsewhere often have them
/// without the `$` around.
const ONLY_IN_FORMULAS: &[&str] = &[
    "frac",
    "dfrac",
    "tfrac",
    "binom",
    "sqrt",
    "hat",
    "bar",
    "vec",
    "tilde",
    "mathbb",
    "mathcal",
    "mathbf",
    "mathrm",
    "mathscr",
    "operatorname",
    "boldsymbol",
    "bm",
];

/// LaTeX of the note that is a formula and stands in a text, or in a place
/// where only a line can stand.
pub fn alone(tex: &str, is_in_line: bool) -> Option<String> {
    if tex::command(tex).is_some_and(|name| ONLY_IN_FORMULAS.contains(&name)) {
        return Some(format!("${tex}$"));
    }
    let is_one = is_in_line && whole(tex).is_some();
    is_one.then(|| {
        let tex = tex::without_comments(&tex::without_names(tex));
        format!("$\\displaystyle {}$", inner(&tex).replace('\n', " "))
    })
}

/// Whether there is a `\\`, and a `&`, outside of every bracket and
/// environment.
fn rows(tex: &str) -> (bool, bool) {
    let (mut has_rows, mut has_columns) = (false, false);
    let mut depth = 0;
    let mut at = 0;
    while let Some(c) = tex[at..].chars().next() {
        let rest = &tex[at..];
        at += c.len_utf8();
        match c {
            '{' => depth += 1,
            '}' => depth -= 1,
            '&' if depth == 0 => has_columns = true,
            '\\' => match tex::command(rest) {
                Some(name) => {
                    depth += i32::from(name == "begin") - i32::from(name == "end");
                    at += name.len();
                }
                None => {
                    has_rows |= depth == 0 && rest.starts_with("\\\\");
                    at += rest[1..].chars().next().map_or(0, char::len_utf8);
                }
            },
            _ => {}
        }
    }
    (has_rows, has_columns)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_formula_with_and_without_a_name() {
        assert_eq!(block("a", None), "\\[\na\n\\]");
        assert_eq!(
            block("a", Some("eq:x")),
            "\\begin{equation}\\label{eq:x}\na\n\\end{equation}"
        );
    }

    #[test]
    fn one_whole_formula_is_not_in_another() {
        let align = r"\begin{align*}a&=b\\c&=d\end{align*}";
        assert_eq!(block(align, None), align);
        assert_eq!(inner(align), r"\begin{aligned}a&=b\\c&=d\end{aligned}");
        assert_eq!(inner(r"\begin{equation} a \end{equation}"), "a");
        let two = r"\begin{align}a\end{align} + \begin{align}b\end{align}";
        assert_eq!(inner(two), two);
    }

    #[test]
    fn rows_get_an_environment() {
        assert_eq!(
            inner(r"a \\ b"),
            "\\begin{gathered}\na \\\\ b\n\\end{gathered}"
        );
        assert_eq!(inner(r"a &= b"), "\\begin{aligned}\na &= b\n\\end{aligned}");
        for tex in [
            r"\begin{cases}a\\b\end{cases}",
            r"\text{a \& b}",
            r"\substack{a\\b}",
        ] {
            assert_eq!(inner(tex), tex);
        }
    }
}
