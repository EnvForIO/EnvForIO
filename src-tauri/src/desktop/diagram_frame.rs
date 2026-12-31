//! The `diagram` address: the frame that draws the diagrams of a note
//! (`src/components/note-editor/diagrams/engine.ts`), and nothing else.
//!
//! An address of its own is what gives the frame a process of its own, so that
//! a drawing that never ends holds nothing up. A sandboxed frame at the
//! window's own address mostly runs in the window's process.
//!
//! NOTE: Tauri takes the address of a registered scheme for one of the app's.
//! The frame's policy is what keeps it from the commands: it may load the one
//! script and connect to nothing.

use tauri::http::{header, Request, Response, StatusCode};
use tauri::{UriSchemeContext, Wry};

pub const SCHEME: &str = "diagram";

const POLICY: &str = "default-src 'none'; script-src 'self' diagram:; style-src 'unsafe-inline'";

/// The name of the script as the build gives it, such as `frame-Coh03ehL.js`.
fn is_script(name: &str) -> bool {
    let middle = name
        .strip_prefix("frame-")
        .and_then(|rest| rest.strip_suffix(".js"));
    middle.is_some_and(|middle| {
        let is_plain = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
        !middle.is_empty() && middle.chars().all(is_plain)
    })
}

fn page(script: &str) -> String {
    format!(
        "<!doctype html><meta charset=\"utf-8\"><body><script src=\"/{script}\"></script></body>"
    )
}

/// Whatever host is asked for: after a drawing that hung, the window takes
/// another one, and with it another process.
///
/// `diagram://localhost/frame?script=<name>` is the page of the frame, and
/// `diagram://localhost/<name>` that script.
pub fn answer(ctx: UriSchemeContext<'_, Wry>, request: Request<Vec<u8>>) -> Response<Vec<u8>> {
    let uri = request.uri();
    let name = uri.path().trim_start_matches('/');
    let wanted = uri.query().and_then(|query| query.strip_prefix("script="));
    let found = match wanted {
        Some(script) if name == "frame" && is_script(script) => {
            Some(("text/html", page(script).into_bytes()))
        }
        None if is_script(name) => ctx
            .app_handle()
            .asset_resolver()
            .get(format!("assets/{name}"))
            .map(|asset| ("text/javascript", asset.bytes)),
        _ => None,
    };
    let response = match found {
        Some((mime, body)) => Response::builder()
            .header(header::CONTENT_TYPE, mime)
            .header(header::CONTENT_SECURITY_POLICY, POLICY)
            .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
            .body(body),
        None => Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Vec::new()),
    };
    response.expect("a valid response")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_script_of_the_frame_is_given_out() {
        assert!(is_script("frame-Coh03ehL.js"));
        assert!(is_script("frame-a_b-9.js"));
        for name in [
            "index.html",
            "frame-.js",
            "frame-a/../index.js",
            "frame-a\"><script>.js",
            "frame-a.js.map",
            "index-DNAt4m3-.js",
        ] {
            assert!(!is_script(name), "{name}");
        }
    }
}
