//! Study Hub desktop companion: one small, always-on-top window around Study
//! Hub's own web code. Notch, pill and expanded share one fixed, transparent
//! "stage" window at the screen edge (the page animates between them); the
//! panel resizes the window. Rust only does what a web page cannot: files on
//! disk, placement in physical pixels per monitor, letting the mouse through
//! outside the visible shape, the tray, autostart, notifications and updates.
//! All data logic — merge, sync, timer, planning — is the shared JavaScript.

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, PhysicalPosition, PhysicalSize, State, WebviewWindow,
    WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;
use sha2::{Digest, Sha256};
use std::io::Write;

/// The documents the page may read and write: one JSON file each.
const STORE_KEYS: &[&str] = &[
    "studyhub_v1",
    "studyhub_timer_v1",
    "studyhub_pomodoro_prefs_v1",
    "studyhub_pomodoro_history_v1",
    "companion_prefs_v1",
];

/// Only these addresses may be opened in the default browser.
const OPEN_PREFIXES: &[&str] = &[
    "https://em-vs-study-hub.vercel.app/",
    "https://github.com/EliasAslan/StudyHub/",
];

const WEB_APP_URL: &str = "https://em-vs-study-hub.vercel.app/";

fn err<E: std::fmt::Display>(error: E) -> String {
    error.to_string()
}

fn store_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(err)?.join("data");
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir)
}

fn store_path(app: &AppHandle, key: &str) -> Result<PathBuf, String> {
    if !STORE_KEYS.contains(&key) {
        return Err(format!("unknown store key: {key}"));
    }
    Ok(store_dir(app)?.join(format!("{key}.json")))
}

fn backup_path(path: &Path) -> PathBuf {
    path.with_extension("json.bak")
}

/// Every stored document as text. A missing file falls back to its backup.
#[tauri::command]
fn store_read_all(app: AppHandle) -> Result<HashMap<String, String>, String> {
    let mut out = HashMap::new();
    for key in STORE_KEYS {
        let path = store_path(&app, key)?;
        let text = match fs::read_to_string(&path) {
            Ok(text) => Some(text),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => fs::read_to_string(backup_path(&path)).ok(),
            Err(error) => return Err(format!("{key}: {error}")),
        };
        if let Some(text) = text {
            out.insert((*key).to_string(), text);
        }
    }
    Ok(out)
}

/// The previous good copy of a document, for when the current one is unreadable.
#[tauri::command]
fn store_read_backup(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let path = store_path(&app, &key)?;
    Ok(fs::read_to_string(backup_path(&path)).ok())
}

/// Atomic write: temp file, keep the old file as .bak, then rename.
#[tauri::command]
fn store_write(app: AppHandle, key: String, value: Option<String>) -> Result<(), String> {
    let path = store_path(&app, &key)?;
    let Some(text) = value else {
        return match fs::remove_file(&path) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(err(error)),
            _ => Ok(()),
        };
    };
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text.as_bytes()).map_err(err)?;
    if path.exists() {
        let _ = fs::copy(&path, backup_path(&path));
    }
    fs::rename(&tmp, &path).map_err(err)
}

#[tauri::command]
fn store_location(app: AppHandle) -> Result<String, String> {
    Ok(store_dir(&app)?.display().to_string())
}

#[tauri::command]
fn open_data_folder(app: AppHandle) -> Result<(), String> {
    let dir = store_dir(&app)?;
    app.opener().open_path(dir.display().to_string(), None::<&str>).map_err(err)
}

/// Size and place the window in logical pixels (the page computes both).
#[tauri::command]
fn window_geometry(window: WebviewWindow, x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    window.set_size(LogicalSize::new(width, height)).map_err(err)?;
    window.set_position(LogicalPosition::new(x, y)).map_err(err)?;
    Ok(())
}

/* ---------- stage: placement and the mouse ---------- */

/// Where the window goes: a size in logical pixels on the top edge of a
/// display's work area (without the taskbar).
#[derive(Clone, Debug, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct Placement {
    width: f64,
    height: f64,
    /// "center", "left" or "right".
    align: String,
    /// Sideways shift, logical pixels (clamped to the work area).
    offset: f64,
    /// Distance from the edges, logical pixels (the panel keeps a margin).
    margin: f64,
    /// The display's name; None or a display that is gone: the primary one.
    monitor: Option<String>,
}

/// The part of the window that takes the mouse, logical pixels relative to
/// the window. Outside it, clicks go to whatever is below.
#[derive(Clone, Copy, Debug, serde::Deserialize)]
struct HitRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// Work area and full bounds (physical pixels) and scale of a display.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Area {
    work: (i32, i32, u32, u32),
    bounds: (i32, i32, u32, u32),
    scale: f64,
}

impl Area {
    fn key(&self) -> (i32, i32, u32, u32, u64) {
        let (x, y, w, h) = self.work;
        (x, y, w, h, (self.scale * 1000.0).round() as u64)
    }
}

#[derive(Default)]
struct Stage {
    placement: Option<Placement>,
    /// The work area and scale the window was last placed for.
    placed_for: Option<(i32, i32, u32, u32, u64)>,
    /// None: the whole window takes the mouse (panel).
    hit: Option<HitRect>,
    /// Last known "cursor over the shape"; None forces the next check to apply.
    inside: Option<bool>,
    /// A fullscreen app (video, game, presentation) is in front: the stage steps aside.
    fullscreen: bool,
}

struct StageState(Mutex<Stage>);

/// While the pointer is over the shape the area grows by this much, so a
/// pointer resting on the edge does not flicker in and out.
const HOVER_SLACK: f64 = 6.0;
/// Beyond this distance from the shape the mouse is checked less often.
const NEAR: f64 = 160.0;

/// Is the window in front a fullscreen app on the given display (physical
/// bounds)? Maximised windows keep their title bar style and do not count,
/// nor does the desktop itself.
#[cfg(windows)]
fn foreground_fullscreen(monitor: (i32, i32, u32, u32)) -> bool {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetDesktopWindow, GetForegroundWindow, GetShellWindow, GetWindowLongW, GetWindowRect, GWL_STYLE,
        WS_CAPTION,
    };
    unsafe {
        let fg = GetForegroundWindow();
        if fg.is_null() || fg == GetShellWindow() || fg == GetDesktopWindow() {
            return false;
        }
        let mut class = [0u16; 64];
        let len = GetClassNameW(fg, class.as_mut_ptr(), class.len() as i32);
        let class = String::from_utf16_lossy(&class[..len.max(0) as usize]);
        if class == "Progman" || class == "WorkerW" || class == "Shell_TrayWnd" {
            return false;
        }
        if (GetWindowLongW(fg, GWL_STYLE) as u32) & WS_CAPTION == WS_CAPTION {
            return false;
        }
        let mut r: RECT = std::mem::zeroed();
        if GetWindowRect(fg, &mut r) == 0 {
            return false;
        }
        let (mx, my, mw, mh) = monitor;
        r.left <= mx && r.top <= my && r.right >= mx + mw as i32 && r.bottom >= my + mh as i32
    }
}

#[cfg(not(windows))]
fn foreground_fullscreen(_monitor: (i32, i32, u32, u32)) -> bool {
    false
}

/// Is the left mouse button held down? Then the pointer is dragging
/// something (a window, a file, a selection) and only passes by.
#[cfg(windows)]
fn mouse_held() -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    unsafe { (GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000) != 0 }
}

#[cfg(not(windows))]
fn mouse_held() -> bool {
    false
}

/// The display the companion lives on: the one named in the placement, the
/// primary one when it is not set or no longer connected.
fn area_for(window: &WebviewWindow, name: Option<&str>) -> Option<Area> {
    let chosen = name.and_then(|name| {
        window
            .available_monitors()
            .ok()?
            .into_iter()
            .find(|m| m.name().map(|n| n == name).unwrap_or(false))
    });
    let monitor = chosen
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten())?;
    let area = monitor.work_area();
    let (p, s) = (monitor.position(), monitor.size());
    Some(Area {
        work: (area.position.x, area.position.y, area.size.width, area.size.height),
        bounds: (p.x, p.y, s.width, s.height),
        scale: monitor.scale_factor(),
    })
}

/// Place the window for `p` in physical pixels, so every display and scale
/// factor gives the same logical size at the same edge.
fn place(window: &WebviewWindow, p: &Placement) -> Result<(i32, i32, u32, u32, u64), String> {
    let area = area_for(window, p.monitor.as_deref()).ok_or("no monitor")?;
    let (ax, ay, aw, ah) = (area.work.0, area.work.1, area.work.2 as i32, area.work.3 as i32);
    let scale = area.scale;
    let m = (p.margin * scale).round() as i32;
    // Never larger than the work area (a small screen or a high scale):
    // the panel then fits instead of reaching under the taskbar.
    let w = ((p.width * scale).round() as i32).min((aw - 2 * m).max(1));
    let h = ((p.height * scale).round() as i32).min((ah - 2 * m).max(1));
    let offset = (p.offset * scale).round() as i32;
    let x = match p.align.as_str() {
        "right" => ax + aw - w - m,
        "left" => ax + m,
        _ => ax + (aw - w) / 2,
    } + offset;
    let x = x.clamp(ax, (ax + aw - w).max(ax));
    let y = ay + m;
    // Move first: arriving on a display with another scale may resize the
    // window, so the size is set afterwards and the position once more.
    window.set_position(PhysicalPosition::new(x, y)).map_err(err)?;
    window.set_size(PhysicalSize::new(w.max(1) as u32, h.max(1) as u32)).map_err(err)?;
    window.set_position(PhysicalPosition::new(x, y)).map_err(err)?;
    Ok(area.key())
}

#[tauri::command]
fn window_place(window: WebviewWindow, stage: State<StageState>, placement: Placement) -> Result<(), String> {
    let placed = place(&window, &placement)?;
    if let Ok(mut s) = stage.0.lock() {
        s.placement = Some(placement);
        s.placed_for = Some(placed);
        s.inside = None;
    }
    Ok(())
}

/// Which part of the window takes the mouse; `None` means all of it.
#[tauri::command]
fn window_hit(window: WebviewWindow, stage: State<StageState>, rect: Option<HitRect>) -> Result<(), String> {
    let whole = rect.is_none();
    if let Ok(mut s) = stage.0.lock() {
        s.hit = rect;
        // Keep "inside" when the shape changes under a resting pointer, so a
        // growing shape does not report a leave and enter; a fresh check
        // follows anyway on the next tick.
        if whole {
            s.inside = Some(true);
            s.fullscreen = false;
        }
    }
    if whole {
        window.set_ignore_cursor_events(false).map_err(err)?;
    }
    Ok(())
}

/// The connected displays, for the settings.
#[tauri::command]
fn monitors_list(window: WebviewWindow) -> Vec<serde_json::Value> {
    let primary = window.primary_monitor().ok().flatten().and_then(|m| m.name().cloned());
    window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let name = m.name().cloned().unwrap_or_default();
            let scale = m.scale_factor();
            serde_json::json!({
                "name": name,
                "primary": primary.as_deref() == Some(name.as_str()),
                "width": (m.size().width as f64 / scale).round(),
                "height": (m.size().height as f64 / scale).round(),
                "scale": scale,
            })
        })
        .collect()
}

/// The pointer's distance from the hit area in logical px (0 inside).
fn distance(hit: &HitRect, x: f64, y: f64) -> f64 {
    let dx = (hit.x - x).max(x - (hit.x + hit.width)).max(0.0);
    let dy = (hit.y - y).max(y - (hit.y + hit.height)).max(0.0);
    dx.max(dy)
}

/// The watcher: is the cursor over the shape? Outside it the window lets the
/// mouse through; crossing the line tells the page (`companion://hover`),
/// which works without the window having focus. It checks 30 times a second
/// near the shape and about 8 times a second when the pointer is far away
/// or the panel is open, so an idle companion costs next to nothing.
/// It also
/// - hides the stage while a fullscreen app is in front (twice a second),
/// - re-places the window when the work area or scale changed (every 2 s:
///   taskbar moved, display settings, a display plugged in or out),
/// - notices a gap in time (sleep, hibernation) and starts fresh from the notch.
fn watch_stage(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last = Instant::now();
        let mut last_full = Instant::now();
        let mut last_place = Instant::now();
        let mut pause = Duration::from_millis(33);
        loop {
            std::thread::sleep(pause);
            let gap = last.elapsed();
            last = Instant::now();
            let Some(window) = app.get_webview_window("main") else { continue };
            if !window.is_visible().unwrap_or(false) {
                pause = Duration::from_millis(250);
                continue;
            }
            let stage = app.state::<StageState>();

            if gap > Duration::from_secs(4) {
                // Back from sleep: the displays may have changed and the
                // pointer is somewhere else. Place again, check again.
                if let Ok(mut s) = stage.0.lock() {
                    s.placed_for = None;
                    s.inside = None;
                }
                let _ = window.emit("companion://resume", ());
            }

            // Copy what is needed; never hold the lock while talking to the window.
            let (hit, inside, placement, placed_for, fullscreen) = match stage.0.lock() {
                Ok(s) => (s.hit, s.inside, s.placement.clone(), s.placed_for, s.fullscreen),
                Err(_) => continue,
            };

            if last_full.elapsed() >= Duration::from_millis(500) && hit.is_some() {
                last_full = Instant::now();
                let bounds = area_for(&window, placement.as_ref().and_then(|p| p.monitor.as_deref())).map(|a| a.bounds);
                let now_full = bounds.map(foreground_fullscreen).unwrap_or(false);
                if now_full != fullscreen {
                    if let Ok(mut s) = stage.0.lock() {
                        s.fullscreen = now_full;
                        s.inside = None;
                    }
                    if now_full {
                        let _ = window.set_ignore_cursor_events(true);
                    }
                    let _ = window.emit("companion://fullscreen", now_full);
                    continue;
                }
            }
            if fullscreen && hit.is_some() {
                pause = Duration::from_millis(250);
                continue;
            }

            if last_place.elapsed() >= Duration::from_secs(2) || placed_for.is_none() {
                last_place = Instant::now();
                if let Some(p) = placement.as_ref() {
                    let area = area_for(&window, p.monitor.as_deref());
                    if area.map(|a| a.key()) != placed_for {
                        if let Ok(placed) = place(&window, p) {
                            if let Ok(mut s) = stage.0.lock() {
                                s.placed_for = Some(placed);
                                s.inside = None;
                            }
                        }
                    }
                }
            }

            let Some(hit) = hit else {
                pause = Duration::from_millis(250);
                continue;
            };
            let (Ok(cursor), Ok(pos), Ok(scale)) = (window.cursor_position(), window.outer_position(), window.scale_factor())
            else {
                continue;
            };
            let lx = (cursor.x - pos.x as f64) / scale;
            let ly = (cursor.y - pos.y as f64) / scale;
            let d = distance(&hit, lx, ly);
            pause = Duration::from_millis(if d > NEAR { 120 } else { 33 });

            let was_inside = inside == Some(true);
            let slack = if was_inside { HOVER_SLACK } else { 0.0 };
            let mut now_inside = d <= slack;
            // Arriving with the button held is a drag passing by, not a visit.
            if now_inside && !was_inside && mouse_held() {
                now_inside = false;
            }
            if inside == Some(now_inside) {
                continue;
            }
            let _ = window.set_ignore_cursor_events(!now_inside);
            if let Ok(mut s) = stage.0.lock() {
                s.inside = Some(now_inside);
            }
            let _ = window.emit("companion://hover", now_inside);
        }
    });
}

/// After a scale change (window moved to another display, display settings),
/// put the window back where it belongs once the system has resized it.
fn replace_soon(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(60));
        let Some(window) = app.get_webview_window("main") else { return };
        let placement = app.state::<StageState>().0.lock().ok().and_then(|s| s.placement.clone());
        if let Some(p) = placement {
            if let Ok(placed) = place(&window, &p) {
                if let Ok(mut s) = app.state::<StageState>().0.lock() {
                    s.placed_for = Some(placed);
                }
            }
        }
    });
}

#[tauri::command]
fn window_show(window: WebviewWindow, focus: bool) -> Result<(), String> {
    if focus {
        window.show().map_err(err)?;
        return window.set_focus().map_err(err);
    }
    // At start and when the notch comes back, the app in front keeps the
    // focus. Tauri's show() activates the window (and only it makes the
    // webview visible), so it runs while the window cannot take the focus.
    window.set_focusable(false).map_err(err)?;
    let shown = window.show().map_err(err);
    window.set_focusable(true).map_err(err)?;
    shown
}

#[tauri::command]
fn window_hide(window: WebviewWindow) -> Result<(), String> {
    window.hide().map_err(err)
}

/// Island and overview float above other windows; the panel is a normal
/// window with a taskbar button.
#[tauri::command]
fn window_layer(window: WebviewWindow, on_top: bool, taskbar: bool) -> Result<(), String> {
    window.set_always_on_top(on_top).map_err(err)?;
    window.set_skip_taskbar(!taskbar).map_err(err)
}

#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification().builder().title(title).body(body).show().map_err(err)
}

#[tauri::command]
fn autostart_get(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(err)
}

#[tauri::command]
fn autostart_set(app: AppHandle, enabled: bool) -> Result<(), String> {
    let launcher = app.autolaunch();
    let result = if enabled { launcher.enable() } else { launcher.disable() };
    result.map_err(err)
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    if !OPEN_PREFIXES.iter().any(|prefix| url.starts_with(prefix)) {
        return Err("address not allowed".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(err)
}

#[tauri::command]
fn app_info(app: AppHandle) -> serde_json::Value {
    serde_json::json!({
        "version": app.package_info().version.to_string(),
        "updater": true,
        "autostarted": std::env::args().any(|arg| arg == "--autostart"),
    })
}

/// In-app updates: the page finds a newer release on GitHub (with the
/// installer's address, size and SHA-256 from GitHub's asset list) and passes
/// it here. Only installers of this project's releases are accepted.
const RELEASE_PREFIX: &str = "https://github.com/EliasAslan/StudyHub/releases/download/companion-v";

#[derive(serde::Deserialize)]
struct UpdateAsset {
    url: String,
    size: Option<u64>,
    sha256: Option<String>,
}

/// One update at a time (a second click, or the tray while it runs).
static UPDATING: AtomicBool = AtomicBool::new(false);

/// Download the installer to a temporary folder with progress
/// ("companion://update" events, at most ten a second), check size and
/// SHA-256, then start it quietly in update mode (/P /UPDATE /R: no wizard,
/// keep the settings, start the app again) and quit, as Tauri's own updater
/// does. The page saves its data before it calls this.
#[tauri::command]
async fn update_install(app: AppHandle, asset: UpdateAsset) -> Result<(), String> {
    let valid = asset.url.starts_with(RELEASE_PREFIX)
        && asset.url.ends_with("-setup.exe")
        && !asset.url[RELEASE_PREFIX.len()..].contains("..");
    if !valid {
        return Err("not a Study Hub release".into());
    }
    if UPDATING.swap(true, Ordering::SeqCst) {
        return Err("busy".into());
    }
    let result = download_update(&app, &asset).await;
    UPDATING.store(false, Ordering::SeqCst);
    let path = result?;
    let _ = app.emit("companion://update", serde_json::json!({ "phase": "install" }));
    std::process::Command::new(&path)
        .args(["/P", "/UPDATE", "/R"])
        .spawn()
        .map_err(err)?;
    let _ = app.emit("companion://update", serde_json::json!({ "phase": "restart" }));
    // A moment for the page to show it, then make room for the installer.
    std::thread::sleep(Duration::from_millis(400));
    app.exit(0);
    Ok(())
}

async fn download_update(app: &AppHandle, asset: &UpdateAsset) -> Result<PathBuf, String> {
    let emit = |payload: serde_json::Value| {
        let _ = app.emit("companion://update", payload);
    };
    emit(serde_json::json!({ "phase": "check" }));

    let dir = std::env::temp_dir().join("StudyHubUpdate");
    let _ = fs::remove_dir_all(&dir); // an earlier, unfinished download
    fs::create_dir_all(&dir).map_err(err)?;
    let name = asset.url.rsplit('/').next().unwrap_or("Study.Hub-setup.exe");
    let path = dir.join(name);

    let client = reqwest::Client::builder()
        .user_agent(concat!("StudyHub-Companion/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(15))
        .build()
        .map_err(err)?;
    let mut response = client
        .get(&asset.url)
        .send()
        .await
        .map_err(|e| format!("network: {e}"))?
        .error_for_status()
        .map_err(|e| format!("network: {e}"))?;
    let total = response.content_length().or(asset.size);

    let mut file = fs::File::create(&path).map_err(err)?;
    let mut hasher = Sha256::new();
    let started = Instant::now();
    let mut downloaded: u64 = 0;
    let mut written: u64 = 0;
    let mut last_sent: Option<Instant> = None;
    while let Some(chunk) = response.chunk().await.map_err(|e| format!("network: {e}"))? {
        downloaded += chunk.len() as u64;
        hasher.update(&chunk);
        file.write_all(&chunk).map_err(|e| format!("disk: {e}"))?;
        written += chunk.len() as u64;
        let done = total.is_some_and(|t| downloaded >= t);
        if done || last_sent.map_or(true, |at| at.elapsed() >= Duration::from_millis(100)) {
            last_sent = Some(Instant::now());
            emit(serde_json::json!({
                "phase": "download",
                "downloaded": downloaded,
                "written": written,
                "total": total,
                "elapsedMs": started.elapsed().as_millis() as u64,
            }));
        }
    }
    file.sync_all().map_err(|e| format!("disk: {e}"))?;
    drop(file);

    emit(serde_json::json!({ "phase": "verify", "downloaded": downloaded, "written": written, "total": total }));
    let fail = |message: String| {
        let _ = fs::remove_file(&path);
        Err(message)
    };
    if let Some(expected) = total {
        if downloaded != expected {
            return fail(format!("incomplete: {downloaded} of {expected} bytes"));
        }
    }
    let expected = asset
        .sha256
        .as_deref()
        .map(|s| s.trim().trim_start_matches("sha256:").to_ascii_lowercase())
        .unwrap_or_default();
    if expected.len() != 64 || !expected.chars().all(|c| c.is_ascii_hexdigit()) {
        return fail("checksum missing".into());
    }
    let actual = format!("{:x}", hasher.finalize());
    if expected != actual {
        return fail("checksum mismatch".into());
    }
    Ok(path)
}

/// The tray entry for updates: "Nach Updates suchen", or the version found.
struct UpdateItem(MenuItem<tauri::Wry>);

#[tauri::command]
fn tray_update(app: AppHandle, version: Option<String>) {
    if let Some(item) = app.try_state::<UpdateItem>() {
        let label = match version {
            Some(v) if !v.is_empty() => format!("Update auf {v} installieren …"),
            _ => "Nach Updates suchen …".to_string(),
        };
        let _ = item.0.set_text(label);
    }
}

#[tauri::command]
fn app_quit(app: AppHandle) {
    app.exit(0);
}

/// The page loaded and placed itself (see Companion.svelte).
static READY: AtomicBool = AtomicBool::new(false);
/// "Ausblenden" in the tray: the window stays hidden until shown again.
static HIDDEN: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn app_ready() {
    READY.store(true, Ordering::SeqCst);
}

/// Show the companion (if it was hidden) and open a view: "expanded",
/// "panel" or "settings".
fn reveal(app: &AppHandle, target: &str) {
    if let Some(window) = app.get_webview_window("main") {
        HIDDEN.store(false, Ordering::SeqCst);
        set_hide_label(app);
        let _ = window.show();
        let _ = window.set_focus();
        let _ = window.emit("companion://reveal", target.to_string());
    }
}

/// Hide the companion completely until it is shown again from the tray.
fn hide_or_show(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let hide = !HIDDEN.load(Ordering::SeqCst);
    HIDDEN.store(hide, Ordering::SeqCst);
    set_hide_label(app);
    if hide {
        let _ = window.emit("companion://hide", ());
        let _ = window.hide();
    } else {
        let _ = window.show();
        let _ = window.emit("companion://show", ());
    }
}

struct HideItem(MenuItem<tauri::Wry>);

fn set_hide_label(app: &AppHandle) {
    if let Some(item) = app.try_state::<HideItem>() {
        let _ = item.0.set_text(if HIDDEN.load(Ordering::SeqCst) { "Einblenden" } else { "Ausblenden" });
    }
}

/// Let the page write pending changes first; quit anyway after a moment.
fn request_quit(app: &AppHandle) {
    let _ = app.emit("companion://quit", ());
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(2500));
        handle.exit(0);
    });
}

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Öffnen", true, None::<&str>)?;
    let panel = MenuItem::with_id(app, "panel", "Panel öffnen", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Einstellungen …", true, None::<&str>)?;
    let web = MenuItem::with_id(app, "web", "Study Hub im Browser", true, None::<&str>)?;
    let update = MenuItem::with_id(app, "update", "Nach Updates suchen …", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Ausblenden", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let separator2 = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Beenden", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &panel, &settings, &web, &update, &separator, &hide, &separator2, &quit])?;
    app.manage(HideItem(hide.clone()));
    app.manage(UpdateItem(update.clone()));

    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Study Hub")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => reveal(app, "expanded"),
            "panel" => reveal(app, "panel"),
            "settings" => reveal(app, "settings"),
            "update" => reveal(app, "update"),
            "web" => {
                let _ = app.opener().open_url(WEB_APP_URL, None::<&str>);
            }
            "hide" => hide_or_show(app),
            "quit" => request_quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // A left click opens today at a glance; the menu is on the right button.
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                reveal(tray.app_handle(), "expanded");
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

/// If the page has not come up after a while (a broken update, WebView2
/// trouble), reload it once; if that does not help either, say so instead of
/// running invisibly with only a tray icon.
fn watch_startup(app: AppHandle) {
    std::thread::spawn(move || {
        for attempt in 0..2 {
            std::thread::sleep(Duration::from_secs(20));
            if READY.load(Ordering::SeqCst) {
                return;
            }
            let Some(window) = app.get_webview_window("main") else { return };
            if attempt == 0 {
                let _ = window.eval("location.reload()");
            } else {
                let _ = app
                    .notification()
                    .builder()
                    .title("Study Hub startet nicht")
                    .body("Die Oberfläche konnte nicht geladen werden. Beende Study Hub über das Symbol im Infobereich und starte es neu.")
                    .show();
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        // Must be first: a second start only brings the running one forward.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| reveal(app, "expanded")))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--autostart"])))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .manage(StageState(Mutex::new(Stage::default())));
    builder
        .invoke_handler(tauri::generate_handler![
            store_read_all,
            store_read_backup,
            store_write,
            store_location,
            open_data_folder,
            window_geometry,
            window_place,
            window_hit,
            window_show,
            window_hide,
            window_layer,
            monitors_list,
            notify,
            autostart_get,
            autostart_set,
            open_external,
            app_info,
            app_ready,
            update_install,
            tray_update,
            app_quit
        ])
        .setup(|app| {
            build_tray(app)?;
            watch_stage(app.handle().clone());
            watch_startup(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| match event {
            // Closing hides the window; "Beenden" in the tray quits.
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = window.hide();
            }
            WindowEvent::ScaleFactorChanged { .. } => replace_soon(window.app_handle()),
            _ => {}
        })
        .run(tauri::generate_context!())
        .expect("error while running the Study Hub companion");
}
