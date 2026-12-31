//! Export commands. The UI asks for a file name with the system save dialog
//! and passes the chosen path here; Rust writes the file.

use std::path::PathBuf;

use percent_encoding::percent_decode;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;

use crate::config::AppState;
use crate::domain::day::now_timestamp;
use crate::errors::{AppError, AppResult};
use crate::service::export::{self, format, Export, ExportScope};
use crate::service::research::archive as research;

fn write(path: &str, bytes: &[u8]) -> AppResult<()> {
    std::fs::write(PathBuf::from(path), bytes).map_err(|e| {
        AppError::refused("error.export.write")
            .with("path", path)
            .with("why", &e)
    })
}

/// The rows of an export, for the on-screen preview (PDF and image are made from it).
#[tauri::command]
#[specta::specta]
pub fn get_export(state: State<'_, AppState>, scope: ExportScope) -> AppResult<Export> {
    export::export(&state.db(), &scope)
}

#[tauri::command]
#[specta::specta]
pub fn export_csv(state: State<'_, AppState>, scope: ExportScope, path: String) -> AppResult<()> {
    let rows = export::export(&state.db(), &scope)?.rows;
    write(&path, format::csv(&rows).as_bytes())
}

#[tauri::command]
#[specta::specta]
pub fn export_ics(state: State<'_, AppState>, scope: ExportScope, path: String) -> AppResult<()> {
    let rows = export::export(&state.db(), &scope)?.rows;
    let stamp = chrono::Utc::now().format("%Y%m%dT%H%M%SZ").to_string();
    write(&path, format::ics(&rows, &stamp).as_bytes())
}

/// Every idea, paper and submission as one JSON file.
#[tauri::command]
#[specta::specta]
pub fn export_research_json(state: State<'_, AppState>, path: String) -> AppResult<()> {
    let archive = research::archive(&state.db(), &now_timestamp())?;
    write(&path, research::to_json(&archive)?.as_bytes())
}

/// Saves a PNG the UI drew: a picture of code or the share card. It comes as
/// bare bytes, with its path percent-encoded in a header: as a list of numbers
/// it held the window up for a second. Not on the main thread for the same
/// reason.
#[tauri::command(async)]
pub fn save_image(request: Request<'_>) -> AppResult<()> {
    let path = request.headers().get("path").map(|path| path.as_bytes());
    let path = path.and_then(|path| percent_decode(path).decode_utf8().ok());
    let (Some(path), InvokeBody::Raw(bytes)) = (path, request.body()) else {
        return Err(AppError::fault("a picture is sent as bytes, with its path"));
    };
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(AppError::fault("only a PNG is saved here"));
    }
    write(&path, bytes)
}

#[cfg(test)]
mod tests {
    use tauri::ipc::{CallbackFn, InvokeBody};
    use tauri::test::{get_ipc_response, mock_builder, mock_context, noop_assets, INVOKE_KEY};
    use tauri::webview::InvokeRequest;
    use tauri::WebviewWindowBuilder;

    #[test]
    fn a_picture_arrives_byte_for_byte() {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![super::save_image])
            .build(mock_context(noop_assets()))
            .unwrap();
        let window = WebviewWindowBuilder::new(&app, "main", Default::default());
        let window = window.build().unwrap();
        let own = if cfg!(windows) {
            "http://tauri.localhost"
        } else {
            "tauri://localhost"
        };
        let send_from = |page: &str, path: &str, body| {
            let mut request = InvokeRequest {
                cmd: "save_image".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: page.parse().unwrap(),
                body,
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            };
            request.headers.insert("path", path.parse().unwrap());
            get_ipc_response(&window, request)
        };
        let send = |path: &str, body| send_from(own, path, body);
        let folder = tempfile::tempdir().unwrap();
        let file = folder.path().join("报告 100%.png");
        let shown = file.to_str().unwrap();
        let encoded =
            percent_encoding::utf8_percent_encode(shown, percent_encoding::NON_ALPHANUMERIC)
                .to_string();
        let bytes = [&b"\x89PNG\r\n\x1a\n"[..], &(0..=255).collect::<Vec<u8>>()].concat();

        send(&encoded, InvokeBody::Raw(bytes.clone())).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), bytes);

        // Neither another page nor anything but a PNG writes over it.
        for page in ["http://diagram.localhost", "https://example.com"] {
            assert!(send_from(page, &encoded, InvokeBody::Raw(bytes.clone())).is_err());
        }
        assert!(send(&encoded, InvokeBody::Raw(b"MZ no picture".to_vec())).is_err());
        assert_eq!(std::fs::read(&file).unwrap(), bytes);

        let gone = send(&format!("{encoded}%2Fa"), InvokeBody::Raw(bytes)).unwrap_err();
        assert!(gone.to_string().contains("error.export.write"), "{gone}");
        assert!(send(&encoded, InvokeBody::default()).is_err());
    }
}
