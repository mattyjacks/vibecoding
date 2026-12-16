//! ValleyNet Pet — Tauri backend (replaces Electron `main.js`).
//!
//! Transparent always-on-top overlay + tray + click-through + GiveGigs
//! sign-in / Valley Commander (approval-gated) + mail polling.
//!
//! The API token never leaves this process: it lives in the OS credential
//! store (see `givegigs.rs`) and the renderer only ever sees profiles,
//! replies, and pending-action cards through Tauri commands/events.

mod givegigs;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use givegigs::GiveGigsState;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

struct AppFlags {
    hidden: Mutex<bool>,
    click_through: Mutex<bool>,
}

// ---------- status helpers ----------

fn current_status(state: &tauri::State<'_, Mutex<GiveGigsState>>) -> serde_json::Value {
    state.lock().unwrap().status()
}

fn gg_status_label(state: &tauri::State<'_, Mutex<GiveGigsState>>) -> String {
    let s = state.lock().unwrap();
    if s.connected && givegigs::is_signed_in() {
        "GiveGigs: connected ●".to_string()
    } else {
        "GiveGigs: signed out ○".to_string()
    }
}

// ---------- Tauri commands (renderer bridge) ----------

#[tauri::command]
fn gg_get_status(state: State<'_, Mutex<GiveGigsState>>) -> serde_json::Value {
    current_status(&state)
}

#[tauri::command]
async fn gg_open_browser_signin(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url(givegigs::URL_SIGNIN, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn gg_save_token(
    app: AppHandle,
    state: State<'_, Mutex<GiveGigsState>>,
    token: String,
) -> Result<serde_json::Value, String> {
    // Explicit sign-in: the key is verified against GiveGigs FIRST and only
    // persisted to the OS credential store when it checks out. A bad key
    // never lands in the keychain and never disturbs an existing session.
    match givegigs::verify_token(&token).await {
        Ok(profile) => {
            givegigs::set_token(&token)?;
            mark_signed_in(&app, &state, &profile);
            Ok(serde_json::json!({
                "ok": true,
                "profile": { "email": profile.email, "verifiedAt": profile.verified_at }
            }))
        }
        Err(_) => Ok(serde_json::json!({ "ok": false })),
    }
}

#[tauri::command]
async fn gg_verify(
    app: AppHandle,
    state: State<'_, Mutex<GiveGigsState>>,
) -> Result<serde_json::Value, String> {
    match verify_inner(&app, &state).await {
        Ok(_) => Ok(serde_json::json!({ "ok": true })),
        Err(e) => {
            let _ = app.emit("gg:notice", format!("GiveGigs: {}", e));
            Ok(serde_json::json!({ "ok": false }))
        }
    }
}

async fn verify_inner(
    app: &AppHandle,
    state: &State<'_, Mutex<GiveGigsState>>,
) -> Result<givegigs::Profile, givegigs::ApiError> {
    // Network first (token comes from the OS keychain, not from state),
    // then update state under short locks — never hold the guard across await
    // (async Tauri commands must stay Send, and a 25 s network stall must
    // not block other commands touching the same state).
    let profile = givegigs::fetch_profile().await?;
    mark_signed_in(app, state, &profile);
    Ok(profile)
}

fn mark_signed_in(
    app: &AppHandle,
    state: &State<'_, Mutex<GiveGigsState>>,
    profile: &givegigs::Profile,
) {
    {
        let mut s = state.lock().unwrap();
        s.profile_email = Some(profile.email.clone());
        s.connected = true;
    }
    let status = current_status(state);
    let _ = app.emit("gg:status", status);
    {
        let s = state.lock().unwrap();
        if let Some(email) = &s.profile_email {
            let _ = app.emit(
                "gg:notice",
                format!("Signed in as {} — Valley Commander ready.", email),
            );
        }
    }
    start_mail_poll(app.clone());
}

#[tauri::command]
async fn gg_commander(
    state: State<'_, Mutex<GiveGigsState>>,
    prompt: String,
) -> Result<serde_json::Value, String> {
    // Network first with no lock held, then stage the reply's proposed
    // actions under a short lock. Holding a std MutexGuard across await
    // would make this future !Send and stall every other state reader.
    let data = match givegigs::fetch_commander(&prompt).await {
        Ok(data) => data,
        Err(e) => return Err(format!("{} (code {})", e, e.code())),
    };
    let reply = {
        let mut s = state.lock().unwrap();
        givegigs::stage_commander_reply(&mut s, data)
    };
    Ok(serde_json::json!({
        "reply": reply.reply,
        "pendingActions": reply.pending_actions,
    }))
}

#[tauri::command]
async fn gg_approve(
    state: State<'_, Mutex<GiveGigsState>>,
    id: u64,
) -> Result<serde_json::Value, String> {
    // Take the pending action under a short lock, post it with no lock held.
    let action = {
        let mut s = state.lock().unwrap();
        match givegigs::take_pending_action(&mut s, id) {
            Ok(action) => action,
            Err(e) => return Err(format!("{} (code {})", e, e.code())),
        }
    };
    match givegigs::post_approval(&action).await {
        Ok(v) => Ok(v),
        Err(e) => Err(format!("{} (code {})", e, e.code())),
    }
}

#[tauri::command]
fn gg_deny(state: State<'_, Mutex<GiveGigsState>>, id: u64) -> serde_json::Value {
    let mut s = state.lock().unwrap();
    serde_json::json!({ "denied": givegigs::deny_action(&mut s, id) })
}

#[tauri::command]
fn gg_sign_out(
    app: AppHandle,
    state: State<'_, Mutex<GiveGigsState>>,
) -> serde_json::Value {
    givegigs::sign_out();
    {
        let mut s = state.lock().unwrap();
        s.connected = false;
        s.profile_email = None;
        s.pending.clear();
        s.seen_mail_ids.clear();
        s.mail_seeded = false;
    }
    let status = current_status(&state);
    let _ = app.emit("gg:status", status);
    let _ = app.emit(
        "gg:notice",
        format!("Signed out. Token wiped from {}.", givegigs::storage_backend()),
    );
    let _ = rebuild_tray(&app);
    serde_json::json!({ "ok": true })
}

#[tauri::command]
async fn gg_open_mail(app: AppHandle) -> Result<(), String> {
    app.opener()
        .open_url(givegigs::URL_MAIL_PAGE, None::<&str>)
        .map_err(|e| e.to_string())
}

// Window nudges for wander/drag (renderer asks, backend moves the window).
#[tauri::command]
fn pet_drag(app: AppHandle, dx: f64, dy: f64) {
    if let Some(win) = app.get_webview_window("main") {
        if click_through_flag(&app) {
            return;
        }
        if let Ok(pos) = win.outer_position() {
            let _ = win.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
                x: pos.x + dx as i32,
                y: pos.y + dy as i32,
            }));
        }
    }
}

#[tauri::command]
fn pet_wander(app: AppHandle, dx: f64) {
    if let Some(win) = app.get_webview_window("main") {
        let Ok(pos) = win.outer_position() else {
            return;
        };
        let Ok(Some(monitor)) = win.current_monitor() else {
            return;
        };
        let size = monitor.size();
        let win_size = win.outer_size().unwrap_or(tauri::PhysicalSize {
            width: 300,
            height: 460,
        });
        let max_x = size.width.saturating_sub(win_size.width) as i32;
        let nx = (pos.x + dx as i32).clamp(0, max_x.max(0));
        let _ = win.set_position(tauri::Position::Physical(tauri::PhysicalPosition {
            x: nx,
            y: pos.y,
        }));
    }
}

#[tauri::command]
fn pet_set_click_through(app: AppHandle, on: bool) {
    set_click_through(&app, on);
}

fn click_through_flag(app: &AppHandle) -> bool {
    app.state::<AppFlags>()
        .click_through
        .lock()
        .map(|v| *v)
        .unwrap_or(false)
}

fn set_click_through(app: &AppHandle, on: bool) {
    if let Some(flags) = app.try_state::<AppFlags>() {
        if let Ok(mut v) = flags.click_through.lock() {
            *v = on;
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        // forward: keep hover events flowing to the page when re-enabled.
        let _ = win.set_ignore_cursor_events(on);
    }
    let _ = app.emit("pet:click-through", on);
    let _ = rebuild_tray(app);
}

// ---------- mail polling (60 s, baseline seeded silently) ----------

static MAIL_TASK_STARTED: AtomicBool = AtomicBool::new(false);

fn start_mail_poll(app: AppHandle) {
    // One shared loop per session; verify() re-arms the baseline flag.
    if MAIL_TASK_STARTED.swap(true, Ordering::SeqCst) {
        if let Some(state) = app.try_state::<Mutex<GiveGigsState>>() {
            if let Ok(mut s) = state.lock() {
                s.mail_seeded = false;
            }
        }
        return;
    }
    tauri::async_runtime::spawn(async move {
        // Quick baseline shortly after sign-in (mirrors Electron's 5 s delay).
        tokio::time::sleep(Duration::from_secs(5)).await;
        poll_mail_once(&app).await;
        loop {
            tokio::time::sleep(Duration::from_secs(60)).await;
            // Stop quietly when signed out.
            let signed_in = app
                .try_state::<Mutex<GiveGigsState>>()
                .map(|st| {
                    let s = st.lock().unwrap();
                    s.connected && givegigs::is_signed_in()
                })
                .unwrap_or(false);
            if !signed_in {
                continue;
            }
            poll_mail_once(&app).await;
        }
    });
}

async fn poll_mail_once(app: &AppHandle) {
    let items = match givegigs::unread_mail().await {
        Ok(items) => items,
        Err(e) => {
            if matches!(e, givegigs::ApiError::BadToken(_) | givegigs::ApiError::NotSignedIn) {
                if let Some(state) = app.try_state::<Mutex<GiveGigsState>>() {
                    if let Ok(mut s) = state.lock() {
                        s.connected = false;
                    }
                    let status = state.lock().unwrap().status();
                    let _ = app.emit("gg:status", status);
                }
                let _ = app.emit("gg:notice", "GiveGigs session expired — sign in again.");
                let _ = rebuild_tray(app);
            }
            return;
        }
    };
    let fresh: Vec<givegigs::MailItem> = {
        let Some(state) = app.try_state::<Mutex<GiveGigsState>>() else {
            return;
        };
        let mut s = state.lock().unwrap();
        let mut fresh = Vec::new();
        for m in items {
            if !s.seen_mail_ids.contains(&m.id) {
                s.seen_mail_ids.insert(m.id.clone());
                fresh.push(m);
            }
        }
        let seeded = s.mail_seeded;
        s.mail_seeded = true;
        if !seeded {
            return; // first poll seeds the baseline silently
        }
        fresh
    };
    if !fresh.is_empty() {
        let _ = app.emit("gg:mail", fresh);
    }
}

// ---------- window placement: bottom-right, above the taskbar ----------

fn place_bottom_right(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let scale = win.scale_factor().unwrap_or(1.0);
    // Prefer the current monitor, fall back to the first available one.
    let monitor = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.available_monitors().ok().and_then(|v| v.into_iter().next()));
    if let Some(monitor) = monitor {
        let size = monitor.size().to_logical::<f64>(monitor.scale_factor());
        // 24 px from the right, 48 px from the bottom (taskbar clearance).
        let x = (size.width - 300.0 - 24.0).max(0.0);
        let y = (size.height - 460.0 - 48.0).max(0.0);
        let phys = tauri::PhysicalPosition {
            x: (x * scale) as i32,
            y: (y * scale) as i32,
        };
        let _ = win.set_position(tauri::Position::Physical(phys));
    }
    let _ = win.set_always_on_top(true);
    #[cfg(target_os = "macos")]
    {
        // Visible across Spaces / above fullscreen windows (mirrors Electron's
        // setVisibleOnAllWorkspaces(visibleOnFullScreen)).
        let _ = win.set_visible_on_all_workspaces(true);
    }
}

// ---------- tray ----------

fn rebuild_tray(app: &AppHandle) -> Result<(), String> {
    // Rebuild the menu text (status line + sign-in/out entry) in place.
    // The tray icon itself is created once at startup; this only refreshes
    // the menu so the status never goes stale.
    if let Some(tray) = app.tray_by_id("main") {
        let menu = build_tray_menu(app).map_err(|e| e.to_string())?;
        let _ = tray.set_menu(Some(menu));
        let tip = if let Some(state) = app.try_state::<Mutex<GiveGigsState>>() {
            let s = state.lock().unwrap();
            if s.connected && givegigs::is_signed_in() {
                "ValleyNet Pet — GiveGigs connected"
            } else {
                "ValleyNet Pet — GiveGigs signed out"
            }
        } else {
            "ValleyNet Pet"
        };
        let _ = tray.set_tooltip(Some(tip));
    }
    Ok(())
}

fn build_tray_menu(
    app: &AppHandle,
) -> Result<tauri::menu::Menu<tauri::Wry>, tauri::Error> {
    use tauri::menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder};

    let hidden = app
        .try_state::<AppFlags>()
        .and_then(|f| f.hidden.lock().ok().map(|v| *v))
        .unwrap_or(false);
    let ghost = click_through_flag(app);
    let (connected, signed_in) = app
        .try_state::<Mutex<GiveGigsState>>()
        .map(|st| {
            let s = st.lock().unwrap();
            (s.connected, givegigs::is_signed_in())
        })
        .unwrap_or((false, false));
    let on = connected && signed_in;

    let show_hide =
        MenuItemBuilder::with_id(if hidden { "show" } else { "hide" }, if hidden {
            "Show Valley"
        } else {
            "Hide Valley"
        })
        .build(app)?;
    let ghost_item = CheckMenuItemBuilder::with_id(
        "ghost",
        "Click-through (pet ignores mouse)",
    )
    .checked(ghost)
    .build(app)?;
    let status =
        MenuItemBuilder::with_id("status", gg_status_label_text(app))
            .enabled(false)
            .build(app)?;
    let sign = MenuItemBuilder::with_id(
        if on { "verify" } else { "signin" },
        if on {
            "Verify GiveGigs session"
        } else {
            "Sign in to GiveGigs…"
        },
    )
    .build(app)?;
    let sign2 = MenuItemBuilder::with_id(
        if on { "signout" } else { "openmail" },
        if on {
            "Sign out of GiveGigs"
        } else {
            "Open givegigs.com/mail"
        },
    )
    .build(app)?;
    let hi = MenuItemBuilder::with_id("hi", "Say hi").build(app)?;
    let sleep = MenuItemBuilder::with_id("sleep", "Send to sleep / wake").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "Quit ValleyNet Pet").build(app)?;

    MenuBuilder::new(app)
        .items(&[
            &show_hide,
            &ghost_item,
            &status,
            &sign,
            &sign2,
            &hi,
            &sleep,
            &quit,
        ])
        .build()
}

fn gg_status_label_text(app: &AppHandle) -> String {
    app.try_state::<Mutex<GiveGigsState>>()
        .map(|st| gg_status_label(&st))
        .unwrap_or_else(|| "GiveGigs: signed out ○".to_string())
}

fn build_tray(app: &AppHandle) -> Result<(), String> {
    use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};

    let menu = build_tray_menu(app).map_err(|e| e.to_string())?;
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("No default window icon (run `npm run tauri:icon` first).")?;

    let _tray = TrayIconBuilder::with_id("main")
        .icon(icon)
        .tooltip("ValleyNet Pet")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" | "hide" => toggle_show(app),
            "ghost" => {
                let cur = click_through_flag(app);
                set_click_through(app, !cur);
            }
            "signin" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.set_focus();
                    let _ = win.emit("gg:open-signin", ());
                }
            }
            "verify" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let state = handle.state::<Mutex<GiveGigsState>>();
                    let _ = verify_inner(&handle, &state).await;
                    let _ = rebuild_tray(&handle);
                });
            }
            "signout" => {
                if let Some(state) = app.try_state::<Mutex<GiveGigsState>>() {
                    givegigs::sign_out();
                    if let Ok(mut s) = state.lock() {
                        s.connected = false;
                        s.profile_email = None;
                        s.pending.clear();
                    }
                    let status = state.lock().unwrap().status();
                    let _ = app.emit("gg:status", status);
                    let _ = rebuild_tray(app);
                }
            }
            "openmail" => {
                let _ = app.opener().open_url(givegigs::URL_MAIL_PAGE, None::<&str>);
            }
            "hi" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.emit("pet:cheer", ());
                }
            }
            "sleep" => {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.emit("pet:toggle-sleep", ());
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                ..
            } = event
            {
                toggle_show(tray.app_handle());
            }
        })
        .build(app)
        .map_err(|e| e.to_string())?;
    let _ = rebuild_tray(app);
    Ok(())
}

fn toggle_show(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let hidden = app
        .try_state::<AppFlags>()
        .and_then(|f| f.hidden.lock().ok().map(|v| *v))
        .unwrap_or(false);
    if hidden {
        let _ = win.show();
        let _ = win.set_focus();
        if let Some(f) = app.try_state::<AppFlags>() {
            if let Ok(mut v) = f.hidden.lock() {
                *v = false;
            }
        }
    } else {
        let _ = win.hide();
        if let Some(f) = app.try_state::<AppFlags>() {
            if let Ok(mut v) = f.hidden.lock() {
                *v = true;
            }
        }
    }
    let _ = rebuild_tray(app);
}

// ---------- entry ----------

fn main() {
    let autostart_args: Vec<String> = std::env::args().collect();
    let enable_autostart = autostart_args.iter().any(|a| a == "--autostart-at-login");

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart-at-login"]),
        ))
        .manage(Mutex::new(GiveGigsState::default()))
        .manage(AppFlags {
            hidden: Mutex::new(false),
            click_through: Mutex::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            gg_get_status,
            gg_open_browser_signin,
            gg_save_token,
            gg_verify,
            gg_commander,
            gg_approve,
            gg_deny,
            gg_sign_out,
            gg_open_mail,
            pet_drag,
            pet_wander,
            pet_set_click_through,
        ])
        .setup(move |app| {
            if enable_autostart {
                // Windows/macOS login items via the autostart plugin; on Linux
                // the plugin writes the ~/.config/autostart desktop entry.
                let _ = app.autolaunch().enable();
            }
            place_bottom_right(app.handle());
            if let Err(e) = build_tray(app.handle()) {
                eprintln!("tray unavailable: {}", e);
            }
            // Silent restore: a stored key in the OS keychain verifies
            // without bubble spam (same as the Electron build).
            if givegigs::is_signed_in() {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    // Silent restore: quiet on failure, status emit either way.
                    let state = handle.state::<Mutex<GiveGigsState>>();
                    if let Ok(profile) = givegigs::fetch_profile().await {
                        if let Ok(mut s) = state.lock() {
                            s.profile_email = Some(profile.email);
                            s.connected = true;
                        }
                        start_mail_poll(handle.clone());
                    }
                    let status = state.lock().unwrap().status();
                    let _ = handle.emit("gg:status", status);
                    let _ = rebuild_tray(&handle);
                });
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("ValleyNet Pet failed to start");
}
