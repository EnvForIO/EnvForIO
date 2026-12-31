//! Citing papers in notes: which key a paper has, which paper a key means,
//! what to offer after `@`, and the BibTeX of what is cited.
//!
//! The key of a paper is the one it has in Zotero (its own or Better
//! BibTeX's). A paper without one gets one from EnvForIO, for ever.
//!
//! Which paper a key means, in this order:
//! 1. the one EnvForIO gave the key to, or the person chose for it
//! 2. the one that has it in Zotero now: My Library first, then the groups in
//!    their order, then what was added first
//! 3. the one that had it in Zotero before
//!
//! Where 2 and 3 give more than one paper it is always the first, and the
//! others are told, so that the person can choose. Copies of a paper in
//! several libraries are one paper (`zotero_items.work`).
//!
//! `library.rs` reads all that and answers, `keep.rs` is the only one that
//! writes (`citation_keys`): at a sync, and when a key is first put into a
//! note or copied. Showing, searching and exporting write nothing.

mod bibliography;
mod keep;
mod library;
mod suggest;

#[allow(unused_imports)] // for the export
pub use bibliography::bibliography;
pub use bibliography::meta;
pub use keep::{keep, keep_given, remember};
pub use library::{Cache, Library};

#[cfg(test)]
mod tests;
