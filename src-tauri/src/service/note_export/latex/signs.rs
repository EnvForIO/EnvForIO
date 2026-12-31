//! Text as LaTeX: every sign that means something to LaTeX is written so that
//! it prints, and signs its fonts do not have become commands (α, →, ≤).

use icu_normalizer::ComposingNormalizerBorrowed;

use super::needs::{Needs, Package};
use crate::service::note_export::tex;

/// Signs by their command in formulas. The usual fonts of a text have none of
/// them but those of `is_easy`.
const SIGNS: &[(char, &str)] = &[
    ('α', r"\alpha"),
    ('β', r"\beta"),
    ('γ', r"\gamma"),
    ('δ', r"\delta"),
    ('ε', r"\varepsilon"),
    ('ϵ', r"\epsilon"),
    ('ζ', r"\zeta"),
    ('η', r"\eta"),
    ('θ', r"\theta"),
    ('ϑ', r"\vartheta"),
    ('ι', r"\iota"),
    ('κ', r"\kappa"),
    ('λ', r"\lambda"),
    ('μ', r"\mu"),
    ('µ', r"\mu"),
    ('ν', r"\nu"),
    ('ξ', r"\xi"),
    ('ο', "o"),
    ('π', r"\pi"),
    ('ρ', r"\rho"),
    ('σ', r"\sigma"),
    ('ς', r"\varsigma"),
    ('τ', r"\tau"),
    ('υ', r"\upsilon"),
    ('φ', r"\varphi"),
    ('ϕ', r"\phi"),
    ('χ', r"\chi"),
    ('ψ', r"\psi"),
    ('ω', r"\omega"),
    ('Γ', r"\Gamma"),
    ('Δ', r"\Delta"),
    ('Θ', r"\Theta"),
    ('Λ', r"\Lambda"),
    ('Ξ', r"\Xi"),
    ('Π', r"\Pi"),
    ('Σ', r"\Sigma"),
    ('Υ', r"\Upsilon"),
    ('Φ', r"\Phi"),
    ('Ψ', r"\Psi"),
    ('Ω', r"\Omega"),
    ('×', r"\times"),
    ('÷', r"\div"),
    ('±', r"\pm"),
    ('∓', r"\mp"),
    ('·', r"\cdot"),
    ('⋅', r"\cdot"),
    ('∘', r"\circ"),
    ('°', r"^{\circ}"),
    ('¬', r"\neg"),
    ('−', "-"),
    ('…', r"\ldots"),
    ('⋯', r"\cdots"),
    ('≤', r"\leq"),
    ('≥', r"\geq"),
    ('⩽', r"\leqslant"),
    ('⩾', r"\geqslant"),
    ('≠', r"\neq"),
    ('≈', r"\approx"),
    ('≃', r"\simeq"),
    ('≅', r"\cong"),
    ('≡', r"\equiv"),
    ('∼', r"\sim"),
    ('∝', r"\propto"),
    ('≪', r"\ll"),
    ('≫', r"\gg"),
    ('≲', r"\lesssim"),
    ('≳', r"\gtrsim"),
    ('→', r"\rightarrow"),
    ('←', r"\leftarrow"),
    ('↔', r"\leftrightarrow"),
    ('↑', r"\uparrow"),
    ('↓', r"\downarrow"),
    ('⇒', r"\Rightarrow"),
    ('⇐', r"\Leftarrow"),
    ('⇔', r"\Leftrightarrow"),
    ('↦', r"\mapsto"),
    ('∞', r"\infty"),
    ('∂', r"\partial"),
    ('∇', r"\nabla"),
    ('∑', r"\sum"),
    ('∏', r"\prod"),
    ('∫', r"\int"),
    ('√', r"\surd"),
    ('∈', r"\in"),
    ('∉', r"\notin"),
    ('∋', r"\ni"),
    ('⊂', r"\subset"),
    ('⊆', r"\subseteq"),
    ('⊃', r"\supset"),
    ('⊇', r"\supseteq"),
    ('∪', r"\cup"),
    ('∩', r"\cap"),
    ('∖', r"\setminus"),
    ('∅', r"\emptyset"),
    ('∀', r"\forall"),
    ('∃', r"\exists"),
    ('∧', r"\wedge"),
    ('∨', r"\vee"),
    ('⊕', r"\oplus"),
    ('⊗', r"\otimes"),
    ('⊙', r"\odot"),
    ('⊤', r"\top"),
    ('⊥', r"\bot"),
    ('∣', r"\mid"),
    ('∥', r"\parallel"),
    ('⟨', r"\langle"),
    ('⟩', r"\rangle"),
    ('⌈', r"\lceil"),
    ('⌉', r"\rceil"),
    ('⌊', r"\lfloor"),
    ('⌋', r"\rfloor"),
    ('′', r"\prime"),
    ('″', r"\prime\prime"),
    ('ℓ', r"\ell"),
    ('ℏ', r"\hbar"),
    ('ℝ', r"\mathbb{R}"),
    ('ℕ', r"\mathbb{N}"),
    ('ℤ', r"\mathbb{Z}"),
    ('ℚ', r"\mathbb{Q}"),
    ('ℂ', r"\mathbb{C}"),
    ('𝔼', r"\mathbb{E}"),
    ('ℙ', r"\mathbb{P}"),
    ('✓', r"\checkmark"),
    ('✔', r"\checkmark"),
    ('✗', r"\times"),
    ('✘', r"\times"),
    ('□', r"\square"),
    ('■', r"\blacksquare"),
    ('★', r"\bigstar"),
    ('▲', r"\blacktriangle"),
    ('▼', r"\blacktriangledown"),
];

const RAISED: &str = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const LOWERED: &str = "₀₁₂₃₄₅₆₇₈₉";

/// A small digit: whether it is raised, and the digit.
fn small_digit(c: char) -> Option<(bool, usize)> {
    let raised = RAISED.chars().position(|r| r == c).map(|n| (true, n));
    raised.or_else(|| Some((false, LOWERED.chars().position(|l| l == c)?)))
}

fn command(c: char) -> Option<&'static str> {
    SIGNS
        .iter()
        .find(|(sign, _)| *sign == c)
        .map(|(_, tex)| *tex)
}

/// Whether every LaTeX prints it from the usual fonts of a text.
fn is_easy(c: char) -> bool {
    matches!(c, '\u{20}'..='\u{7e}' | '\u{a0}'..='\u{17f}' | '\n')
        || "–—‘’‚“”„†‡•…‰‹›€™".contains(c)
}

/// Signs without a shape of their own: joiners, marks of the byte order and
/// of the direction, the choice of a picture for a sign.
fn is_unseen(c: char) -> bool {
    c.is_control() && c != '\n' && c != '\t'
        || matches!(c, '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2064}')
        || matches!(c, '\u{feff}' | '\u{fe00}'..='\u{fe0f}' | '\u{fff9}'..='\u{fffd}')
}

/// How quotation marks stand in a paragraph.
#[derive(Debug, Default)]
pub struct Quotes {
    is_open: bool,
}

/// `text` to stand after `out`.
pub fn push_text(out: &mut String, text: &str, quotes: &mut Quotes, needs: &mut Needs) {
    let text = ComposingNormalizerBorrowed::new_nfc().normalize(text);
    let mut signs = text.chars().peekable();
    let mut last = out.chars().next_back().unwrap_or(' ');
    while let Some(c) = signs.next() {
        match c {
            '"' => {
                let is_after_word = last.is_ascii_alphanumeric() || last == '}';
                let is_before_word = signs.peek().is_some_and(|next| !next.is_whitespace());
                quotes.is_open = !quotes.is_open && !is_after_word && is_before_word;
                out.push_str(if quotes.is_open { "``" } else { "''" });
            }
            '\u{a0}' => out.push('~'),
            '\u{ad}' => out.push_str("\\-"),
            '\u{2009}' | '\u{202f}' => out.push_str("\\,"),
            '\u{2000}'..='\u{200a}' | '\t' => out.push(' '),
            '\u{2011}' => out.push('-'),
            c => push_sign(out, c, needs),
        }
        last = c;
    }
}

/// `code`, a part of a line.
pub fn push_code(out: &mut String, code: &str, needs: &mut Needs) {
    let mut last = ' ';
    for c in code.chars() {
        match c {
            '-' if last == '-' => out.push_str("{}-"),
            '\'' => out.push_str("\\textquotesingle{}"),
            '\u{a0}' | '\t' | '\n' => out.push(' '),
            c => push_sign(out, c, needs),
        }
        last = c;
    }
}

fn push_sign(out: &mut String, c: char, needs: &mut Needs) {
    match c {
        '\\' => out.push_str("\\textbackslash{}"),
        '{' | '}' | '$' | '&' | '#' | '%' | '_' => {
            out.push('\\');
            out.push(c);
        }
        '^' => out.push_str("\\textasciicircum{}"),
        '~' => out.push_str("\\textasciitilde{}"),
        '`' => out.push_str("\\textasciigrave{}"),
        '<' => out.push_str("\\textless{}"),
        '>' => out.push_str("\\textgreater{}"),
        '|' => out.push_str("\\textbar{}"),
        // Else they would be an argument of what is before them.
        '[' | '*' if takes_argument(out) => {
            out.push('{');
            out.push(c);
            out.push('}');
        }
        c if is_easy(c) => out.push(c),
        c if is_unseen(c) => {}
        c => {
            if let Some((is_raised, digit)) = small_digit(c) {
                let name = if is_raised { "super" } else { "sub" };
                out.push_str(&format!("\\text{name}script{{{digit}}}"));
            } else if let Some(tex) = command(c) {
                needs.formula(tex);
                out.push_str(&format!("\\ensuremath{{{tex}}}"));
            } else {
                needs.sign(c);
                out.push(c);
            }
        }
    }
}

/// Whether `[` or `*` right after `out` belongs to a command in it.
pub fn takes_argument(out: &str) -> bool {
    let out = out.trim_end();
    ["\\\\", "\\item", "\\toprule", "\\midrule"]
        .iter()
        .any(|end| out.ends_with(end))
        && !out.ends_with("\\textbackslash")
}

/// Takes note of the signs in LaTeX that goes through as it is.
pub fn see(tex: &str, needs: &mut Needs) {
    let odd = tex.chars().filter(|c| !is_easy(*c) && !is_unseen(*c));
    odd.for_each(|c| needs.sign(c));
}

/// Code as it is: only what LaTeX cannot print at all is gone.
pub fn verbatim(code: &str, needs: &mut Needs) -> String {
    let mut out = String::with_capacity(code.len());
    for c in code.chars() {
        match c {
            '\t' => out.push_str("    "),
            c if is_unseen(c) => {}
            c => {
                if !is_easy(c) {
                    needs.sign(c);
                }
                out.push(c);
            }
        }
    }
    out
}

/// A formula with commands for the signs that LaTeX does not know in one.
pub fn formula(tex: &str, needs: &mut Needs) -> String {
    needs.formula(tex);
    if tex.is_ascii() {
        return tex.to_string();
    }
    let mut out = String::with_capacity(tex.len());
    let mut words: Vec<bool> = Vec::new(); // for each open {: of \text{...}?
    let mut last = "";
    let mut at = 0;
    while let Some(c) = tex[at..].chars().next() {
        let rest = &tex[at..];
        if let Some(name) = tex::command(rest) {
            last = name;
            out.push_str(&rest[..=name.len()]);
            at += name.len() + 1;
            continue;
        }
        at += c.len_utf8();
        if c == '\\' {
            let sign = rest[1..].chars().next();
            out.push(c);
            out.extend(sign);
            at += sign.map_or(0, char::len_utf8);
            last = "";
            continue;
        }
        let in_words = words.last().copied().unwrap_or(false);
        match c {
            '{' => {
                words.push(in_words || last.starts_with("text") || last == "mbox");
                out.push(c);
            }
            '}' => {
                words.pop();
                out.push(c);
            }
            c if c.is_ascii() => out.push(c),
            c if is_unseen(c) => {}
            c => {
                let known = match small_digit(c) {
                    Some((true, digit)) => Some(format!("^{{{digit}}}")),
                    Some((false, digit)) => Some(format!("_{{{digit}}}")),
                    None => command(c).map(str::to_string),
                };
                match known {
                    Some(_) if in_words && is_easy(c) => out.push(c),
                    Some(known) if in_words => {
                        needs.formula(&known);
                        out.push_str(&format!("\\ensuremath{{{known}}}"));
                    }
                    Some(known) => {
                        needs.formula(&known);
                        let is_script = out.trim_end().ends_with(['_', '^']);
                        let known = if is_script {
                            format!("{{{known}}}")
                        } else {
                            known
                        };
                        out.push_str(&known);
                        let is_word = known.ends_with(|c: char| c.is_ascii_alphabetic());
                        if is_word && tex[at..].starts_with(|c: char| c.is_ascii_alphabetic()) {
                            out.push(' ');
                        }
                    }
                    None => {
                        if !is_easy(c) {
                            needs.sign(c);
                        }
                        out.push(c);
                    }
                }
            }
        }
        last = "";
    }
    out
}

/// An address for `\href`, where a few signs would still mean something.
pub fn address(url: &str, needs: &mut Needs) -> String {
    needs.package(Package::Hyperref);
    let mut out = String::with_capacity(url.len());
    for c in url.chars() {
        match c {
            '%' | '#' | '&' => {
                out.push('\\');
                out.push(c);
            }
            '\\' | '{' | '}' | '^' | '`' | '"' | ' ' | '<' | '>' | '~' => {
                out.push_str(&format!("\\%{:02X}", c as u32));
            }
            c if c.is_control() => {}
            c if c.is_ascii() => out.push(c),
            c => {
                let mut bytes = [0; 4];
                for byte in c.encode_utf8(&mut bytes).bytes() {
                    out.push_str(&format!("\\%{byte:02X}"));
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(text: &str) -> String {
        let mut out = String::new();
        push_text(
            &mut out,
            text,
            &mut Quotes::default(),
            &mut Needs::default(),
        );
        out
    }

    #[test]
    fn signs_that_mean_something_to_latex() {
        assert_eq!(
            text(r"5 % of $a_b & {c} #1"),
            r"5 \% of \$a\_b \& \{c\} \#1"
        );
        assert_eq!(
            text(r"\ ^ ~ < > |"),
            r"\textbackslash{} \textasciicircum{} \textasciitilde{} \textless{} \textgreater{} \textbar{}"
        );
    }

    #[test]
    fn quotation_marks_open_and_close() {
        assert_eq!(
            text(r#"a "b c" (“d”) "e", 5""#),
            r#"a ``b c'' (“d”) ``e'', 5''"#
        );
        assert_eq!(text(r#"他说"你好"。"#), "他说``你好''。");
    }

    #[test]
    fn signs_with_a_command() {
        assert_eq!(
            text("α → x₂"),
            r"\ensuremath{\alpha} \ensuremath{\rightarrow} x\textsubscript{2}"
        );
        assert_eq!(text("Cafe\u{301}, 3\u{a0}m, ±5"), "Café, 3~m, ±5");
    }

    #[test]
    fn signs_in_formulas() {
        let formula = |tex| formula(tex, &mut Needs::default());
        assert_eq!(formula(r"x_α ≤ βx"), r"x_{\alpha} \leq \beta x");
        assert_eq!(
            formula(r"\text{α ± 1} × 2²"),
            r"\text{\ensuremath{\alpha} ± 1} \times 2^{2}"
        );
    }

    #[test]
    fn a_bracket_is_no_argument() {
        let mut out = "a\\\\\n".to_string();
        let (quotes, needs) = (&mut Quotes::default(), &mut Needs::default());
        push_text(&mut out, "[b] [c]", quotes, needs);
        assert_eq!(out, "a\\\\\n{[}b] [c]");
    }
}
