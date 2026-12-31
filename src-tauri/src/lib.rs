//! Tauri application library entry point.
//!
//! This module serves as the main entry point for the Tauri application.
//! Command implementations are organized in the `commands` module,
//! and shared types are in the `types` module.

mod api;
mod bindings;
mod commands;
mod config;
mod db;
#[cfg(desktop)]
mod desktop;
mod domain;
mod entity;
mod errors;
mod language;
mod providers;
mod service;
mod types;

use tauri::{AppHandle, Manager, RunEvent, WebviewWindowBuilder, WindowEvent};

// Re-export only what's needed externally
pub use types::DEFAULT_QUICK_PANE_SHORTCUT;

/// Everything after the database has opened. On the main thread.
fn start(app: &AppHandle, state: config::AppState) -> tauri::Result<()> {
    let machines = service::machines::list(&state.db()).unwrap_or_default();
    app.manage(state);
    // The overview's machines are read only once a window watches them.
    desktop::monitor::start(app, machines);
    desktop::notices::listen(app);
    desktop::refresh::start(app);
    desktop::submissions::start(app);
    desktop::notes::start(app)?;
    desktop::note_history::start(app);
    desktop::style::start(app)?;
    // Its commands need all that is managed above.
    let windows = app.config().app.windows.clone();
    for window in windows.iter().filter(|w| w.label == "main") {
        WebviewWindowBuilder::from_config(app, window)?.build()?;
    }

    // From here on nothing may stop the start: without the tray, the
    // widgets or a shortcut the user still reaches their data.
    #[cfg(desktop)]
    {
        // The tray keeps EnvForIO reachable after its window is closed.
        let tray = desktop::tray::create(app);
        if let Err(e) = &tray {
            log::error!("Failed to create the tray icon: {e}");
        }
        if let Err(e) = desktop::duo::create(app) {
            log::error!("Failed to create the Todo Duo widgets: {e}");
        }
        // Started by "Launch at login": stay in the tray instead of opening the window.
        // Not when it was started again without the user's CSS: then the page is wanted.
        let is_back = app.state::<service::style::OwnStyle>().is_without();
        let is_login = std::env::args().any(|arg| arg == desktop::tray::AUTOSTART_ARG);
        if tray.is_ok() && is_login && !is_back {
            if let Some(window) = app.get_webview_window("main") {
                if let Err(e) = window.hide() {
                    log::warn!("Failed to start hidden: {e}");
                }
            }
        }
        if let Err(e) = desktop::cards::start(app) {
            log::error!("Failed to open the cards on the desktop: {e}");
        }
    }
    log::debug!(
        "App handle initialized for package: {}",
        app.package_info().name
    );

    // Set up global shortcut plugin (without any shortcuts - we register them separately)
    #[cfg(desktop)]
    {
        use tauri_plugin_global_shortcut::Builder;

        if let Err(e) = app.plugin(Builder::new().build()) {
            log::error!("Failed to start global shortcuts: {e}");
        }
    }

    // Load saved preferences and register the quick pane shortcut
    #[cfg(desktop)]
    {
        let saved_shortcut =
            commands::preferences::read(app).and_then(|saved| saved.quick_pane_shortcut);
        let shortcut_to_register = saved_shortcut
            .as_deref()
            .unwrap_or(DEFAULT_QUICK_PANE_SHORTCUT);

        log::info!("Registering quick pane shortcut: {shortcut_to_register}");
        // Often another program holds it. That is logged there, and shown in
        // Preferences > General.
        let _ = commands::quick_pane::register_quick_pane_shortcut(app, shortcut_to_register);
    }

    // Create the quick pane window (hidden) - must be done on main thread
    if let Err(e) = commands::quick_pane::init_quick_pane(app) {
        log::error!("Failed to create quick pane: {e}");
        // Non-fatal: app can still run without quick pane
    }

    // NOTE: Application menu is built from JavaScript for i18n support
    // See src/lib/menu.ts for the menu implementation

    Ok(())
}

/// Application entry point. Sets up all plugins and initializes the app.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = bindings::generate_bindings();

    // Export TypeScript bindings in debug builds
    #[cfg(debug_assertions)]
    bindings::export_ts_bindings();

    // A panic ends EnvForIO at once (panic = "abort"): leave a trace of it.
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log::error!("{info}");
        log::logger().flush();
        default_hook(info);
    }));

    // Build with common plugins
    let mut app_builder = tauri::Builder::default();

    // Single instance plugin must be registered FIRST
    // Starting EnvForIO again brings the running one's window back, from the tray too
    #[cfg(desktop)]
    {
        app_builder = app_builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            desktop::duo::leave_mini_mode(app);
        }));
    }

    // Autostart: the "Launch at login" switch in Preferences > General
    #[cfg(desktop)]
    {
        app_builder = app_builder.plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![desktop::tray::AUTOSTART_ARG]),
        ));
    }

    // Window state plugin - saves/restores window position and size
    // Note: quick-pane is denylisted because it's an NSPanel and calling is_maximized() on it crashes
    // See: https://github.com/tauri-apps/plugins-workspace/issues/1546
    #[cfg(desktop)]
    {
        app_builder = app_builder.plugin(
            tauri_plugin_window_state::Builder::new()
                // Not VISIBLE: EnvForIO always starts with its main window (or in the tray at login).
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::all()
                        - tauri_plugin_window_state::StateFlags::VISIBLE,
                )
                // The cards keep their own places (desktop/cards).
                .with_denylist(&[
                    "quick-pane",
                    "duo-capsule",
                    "duo-card",
                    "tray-menu",
                    "card-todo",
                    "card-month",
                    "card-papers",
                    "card-gpus",
                ])
                .build(),
        );
    }

    app_builder = app_builder
        .plugin(tauri_plugin_notification::init())
        .plugin({
            let mut targets = vec![
                // A local log file (%LOCALAPPDATA%\io.github.envforio\logs on
                // Windows) that a bug report can point to. It never leaves the
                // machine unless the user attaches it.
                tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                    file_name: Some(domain::feedback::LOG_FILE_NAME.into()),
                }),
            ];
            // Not in a release: when the program that started EnvForIO has closed
            // its output, a line that cannot be written there ends EnvForIO.
            if cfg!(debug_assertions) {
                targets.push(tauri_plugin_log::Target::new(
                    tauri_plugin_log::TargetKind::Stdout,
                ));
            }
            tauri_plugin_log::Builder::new()
                // Use Debug level in development, Info in production
                .level(if cfg!(debug_assertions) {
                    log::LevelFilter::Debug
                } else {
                    log::LevelFilter::Info
                })
                .targets(targets)
                // Keep the file small: one previous file is kept when it fills.
                .max_file_size(1_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepOne)
                .build()
        });

    // macOS: Add NSPanel plugin for native panel behavior
    #[cfg(target_os = "macos")]
    {
        app_builder = app_builder.plugin(tauri_nspanel::init());
    }

    app_builder
        .register_asynchronous_uri_scheme_protocol(
            desktop::notes::IMAGE_SCHEME,
            desktop::notes::image,
        )
        .register_uri_scheme_protocol(
            desktop::diagram_frame::SCHEME,
            desktop::diagram_frame::answer,
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_os::init())
        .setup(|app| {
            log::info!("Application starting up");

            // No window yet ("create": false in tauri.conf.json): each calls
            // commands that need the database, and it may take a dialog to open.
            let app = app.handle().clone();
            match config::AppState::open(&app) {
                Ok(state) => start(&app, state)?,
                Err(trouble) => {
                    std::thread::spawn(move || match desktop::rescue::run(&app, trouble) {
                        Some(state) => {
                            let handle = app.clone();
                            let _ = app.run_on_main_thread(move || {
                                if let Err(e) = start(&handle, state) {
                                    log::error!("could not start: {e}");
                                    handle.exit(1);
                                }
                            });
                        }
                        None => app.exit(0),
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(bindings::answer(builder.invoke_handler()))
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| match &event {
            // Closing the main window hides it to the tray instead of quitting, so the
            // tray, autostart and the quick-pane shortcut keep working. Quit from the tray.
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::CloseRequested { api, .. },
                ..
            } if label == "main" => {
                #[cfg(desktop)]
                {
                    // Without a tray icon a hidden window could not be brought back.
                    if app_handle.tray_by_id("main").is_none() {
                        log::info!("Main window closed and there is no tray: quitting");
                        app_handle.exit(0);
                        return;
                    }
                    api.prevent_close();

                    // Save window state before hiding
                    use tauri_plugin_window_state::{AppHandleExt, StateFlags};
                    if let Err(e) = app_handle.save_window_state(StateFlags::all()) {
                        log::warn!("Failed to save window state: {e}");
                    }

                    // Hide the window, not the app. app_handle.hide() calls NSApplication.hide()
                    // which sets system-level hidden state — showing an NSPanel while hidden
                    // causes macOS to unhide the entire app, including the main window.
                    if let Some(window) = app_handle.get_webview_window("main") {
                        let _ = window.hide();
                        log::info!("Main window hidden");
                    }
                }
            }

            // Maybe back from another editor: show what it changed at once.
            RunEvent::WindowEvent {
                label,
                event: WindowEvent::Focused(true),
                ..
            } if label == "main" => {
                if let Some(notes) = app_handle.try_state::<service::notes::Notes>() {
                    notes.look_soon();
                }
            }

            // macOS: Dock icon clicked — reopen the main window if it was hidden
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => {
                if let Some(window) = app_handle.get_webview_window("main") {
                    if !window.is_visible().unwrap_or(true) {
                        let _ = window.show();

                        // The window-state plugin only auto-restores on app startup, not after
                        // a hide/show cycle. Without this the window can appear at stale coords.
                        use tauri_plugin_window_state::{StateFlags, WindowExt};
                        let _ = window.restore_state(StateFlags::all());

                        let _ = window.set_focus();
                        log::info!("Main window reopened from dock");
                    }
                }
            }

            // Cleanup on actual exit (Cmd+Q, menu Quit, or window close on non-macOS).
            // RunEvent::Exit fires reliably before the process exits, unlike ExitRequested
            // which doesn't fire for Cmd+Q on macOS (tauri-apps/tauri#9198).
            RunEvent::Exit => {
                log::info!("Application exiting — performing cleanup");

                desktop::notes::save_before_exit(app_handle);
                desktop::cards::save_before_exit(app_handle);
                desktop::style::save_before_exit(app_handle);

                // Hide the quick-pane panel to prevent crashes during teardown
                #[cfg(target_os = "macos")]
                {
                    use tauri_nspanel::ManagerExt;
                    if let Ok(panel) = app_handle.get_webview_panel("quick-pane") {
                        panel.hide();
                    }
                }

                // Unregister global shortcuts
                #[cfg(desktop)]
                {
                    use tauri_plugin_global_shortcut::GlobalShortcut;
                    if let Some(plugin) = app_handle.try_state::<GlobalShortcut<tauri::Wry>>() {
                        if let Err(e) = plugin.unregister_all() {
                            log::warn!("Failed to unregister global shortcuts: {e}");
                        }
                    }
                }

                log::info!("Cleanup complete");
            }

            _ => {}
        });
}
