use std::{fs, sync::Mutex, thread, time::Duration};

use serde::{Deserialize, Serialize};
use tauri::{
    window::Color, AppHandle, Emitter, LogicalSize, Manager, Theme, WebviewWindow, Window,
    WindowEvent,
};

use crate::{hyprland::on_hyprland, storage, tray};

const FULL: (f64, f64) = (1200.0, 860.0);
const FULL_MIN: (f64, f64) = (860.0, 620.0);
const COMPACT: (f64, f64) = (400.0, 460.0);
const COMPACT_MIN: (f64, f64) = (340.0, 400.0);

#[derive(Clone, Copy, PartialEq, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Layer {
    Normal,
    Pinned,
    Top,
}

#[derive(Clone, Copy, PartialEq)]
pub struct Mode {
    pub layer: Layer,
    pub compact: bool,
}

/// Position in screen pixels, or in points on a Mac, where only points mean the same on every screen.
/// Size in logical pixels so it survives a change of display scaling.
#[derive(Clone, Copy, PartialEq, Debug, Serialize, Deserialize)]
struct Place {
    x: i32,
    y: i32,
    width: f64,
    height: f64,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Places {
    full: Option<Place>,
    maximized: bool,
    compact: Option<Place>,
}

#[derive(Default)]
struct Inner {
    places: Places,
    /// None until the page asks for a mode, and while switching, so half-way sizes are not remembered.
    mode: Option<Mode>,
    visible: bool,
    write_pending: bool,
}

/// Never hold this lock while calling a window method: Windows sends move and
/// resize events back from inside those calls, on the same thread.
#[derive(Default)]
struct Shell(Mutex<Inner>);

fn with<T>(app: &AppHandle, f: impl FnOnce(&mut Inner) -> T) -> Option<T> {
    app.try_state::<Shell>()
        .map(|s| f(&mut s.0.lock().unwrap()))
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

pub fn mode(app: &AppHandle) -> Option<Mode> {
    with(app, |s| s.mode).flatten()
}

pub fn setup(app: &AppHandle) -> Result<(), String> {
    // Losing remembered positions is harmless, so a bad file just means defaults.
    let places = fs::read_to_string(storage::data_dir(app)?.join("window.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    app.manage(Shell(Mutex::new(Inner {
        places,
        ..Default::default()
    })));

    if on_hyprland() {
        // The window would become larger than the space it gets, and lose its right side.
        if let Some(window) = main_window(app) {
            let _ = window.set_min_size(None::<LogicalSize<f64>>);
        }
    }

    // The page shows the window with its first apply_window. If that never comes, show it anyway.
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(5));
        if mode(&app).is_none() {
            show(&app);
        }
    });
    Ok(())
}

/// Runs on the main thread (not async), so the steps below cannot interleave with window events.
#[tauri::command]
pub fn apply_window(app: AppHandle, layer: Layer, compact: bool) -> Result<(), String> {
    let window = main_window(&app).ok_or("no window")?;
    let old = mode(&app);
    let new = Mode { layer, compact };
    apply(&app, &window, old, new).map_err(|e| e.to_string())?;
    tray::sync(&app);
    if old.is_none() {
        window.show().map_err(|e| e.to_string())?;
        window
            .set_skip_taskbar(layer == Layer::Pinned)
            .map_err(|e| e.to_string())?;
        set_visible(&app, true);
    }
    // Linux applies the new size later, so this would save the old one. The resize event saves the new one.
    if !cfg!(target_os = "linux") || old.map(|m| m.compact) == Some(compact) {
        remember(&app, &window);
    }
    Ok(())
}

/// The page has its own colors. These are for what is seen around it while the window changes size, and for lists
/// and menus that the system draws.
#[tauri::command]
pub fn set_theme(app: AppHandle, light: bool) -> Result<(), String> {
    let window = main_window(&app).ok_or("no window")?;
    let (theme, ground) = if light {
        (Theme::Light, Color(0xb5, 0xd6, 0xe4, 255))
    } else {
        (Theme::Dark, Color(0x14, 0x1b, 0x24, 255))
    };
    window
        .set_theme(Some(theme))
        .and_then(|()| window.set_background_color(Some(ground)))
        .map_err(|e| e.to_string())
}

fn apply(
    app: &AppHandle,
    window: &WebviewWindow,
    old: Option<Mode>,
    new: Mode,
) -> tauri::Result<()> {
    if on_hyprland() {
        with(app, |s| s.mode = Some(new));
        return Ok(());
    }
    if old.map(|m| m.compact) != Some(new.compact) {
        remember(app, window);
        with(app, |s| s.mode = None);
        // A Mac window counts as maximized by its size alone, so placing it is enough. Its unmaximize
        // would come after that, and bring the large size back.
        // On Linux, a window snapped to a side does not count as maximized, but keeps its size until this.
        if cfg!(target_os = "linux") || (!cfg!(target_os = "macos") && window.is_maximized()?) {
            window.unmaximize()?;
        }
        place(app, window, new.compact)?;
    }
    // Before changing layers, or a focus event in between would pin the window again.
    with(app, |s| s.mode = Some(new));
    if old.map(|m| m.layer) != Some(new.layer) {
        let pinned = new.layer == Layer::Pinned;
        // Leave the bottom before going to the top: while pinned, Windows forces every move to the bottom.
        if !pinned {
            window.set_always_on_bottom(false)?;
        }
        window.set_always_on_top(new.layer == Layer::Top)?;
        if pinned {
            window.set_always_on_bottom(true)?;
        }
        window.set_skip_taskbar(pinned)?;
        if old.is_some_and(|m| m.layer == Layer::Pinned) {
            raise(window, new.layer)?;
        }
    }
    Ok(())
}

/// Brings the window in front of the others. Focus alone does not if it is
/// already focused, and topmost alone does not if another app is.
fn raise(window: &WebviewWindow, layer: Layer) -> tauri::Result<()> {
    window.set_always_on_top(true)?;
    if layer != Layer::Top {
        window.set_always_on_top(false)?;
    }
    window.set_focus()
}

fn place(app: &AppHandle, window: &WebviewWindow, compact: bool) -> tauri::Result<()> {
    let areas = areas(window)?;
    let Some(here) = areas.first().copied() else {
        return Ok(());
    };
    let places = with(app, |s| s.places.clone()).unwrap_or_default();
    let (size, min) = if compact {
        (COMPACT, COMPACT_MIN)
    } else {
        (FULL, FULL_MIN)
    };
    let wanted = if compact { places.compact } else { places.full };
    let (place, area) = fit(
        wanted.unwrap_or_else(|| default_place(here, size, compact)),
        &areas,
    );
    #[cfg(target_os = "macos")]
    let place = not_filling(place, area);

    window.set_min_size(Some(LogicalSize::new(
        min.0.min(area.width as f64 / area.scale),
        min.1.min(area.height as f64 / area.scale),
    )))?;
    // Position first: moving to a screen with other scaling resizes the window.
    move_to(window, place)?;
    window.set_size(LogicalSize::new(place.width, place.height))?;
    // A Mac window keeps its bottom edge in place when resized, so its top has moved.
    #[cfg(target_os = "macos")]
    move_to(window, place)?;
    window.set_maximizable(!compact)?;
    let maximize = !compact && places.maximized;
    #[cfg(target_os = "linux")]
    if window.is_visible()? {
        settle(app, window, place, compact, maximize);
        return Ok(());
    }
    if maximize {
        window.maximize()?;
    }
    Ok(())
}

/// GTK can take the answer to the move for the answer to the new size, and then asks for the old size again.
/// So look once it has settled, and ask again. A window manager that wants another size gets its way.
/// Maximizing comes last, or Linux would do that before it resizes, and forget the normal size.
#[cfg(target_os = "linux")]
fn settle(app: &AppHandle, window: &WebviewWindow, place: Place, compact: bool, maximize: bool) {
    let app = app.clone();
    later(window, move |window| {
        for _ in 0..3 {
            // Switched again, or maximized by hand, in the meantime.
            if mode(&app).map(|m| m.compact) != Some(compact)
                || window.is_maximized().unwrap_or(true)
            {
                return;
            }
            let Ok(now) = current_place(&window) else {
                return;
            };
            if (now.width - place.width).abs() < 2.0 && (now.height - place.height).abs() < 2.0 {
                break;
            }
            let _ = window.set_size(LogicalSize::new(place.width, place.height));
            thread::sleep(Duration::from_millis(150));
        }
        if maximize {
            let _ = window.maximize();
        }
    });
}

/// Linux only queues what a window is told. This waits until that has reached the screen.
#[cfg(target_os = "linux")]
fn later(window: &WebviewWindow, f: impl FnOnce(WebviewWindow) + Send + 'static) {
    let window = window.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(150));
        f(window);
    });
}

fn move_to(window: &WebviewWindow, place: Place) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    let position = tauri::LogicalPosition::new(place.x, place.y);
    #[cfg(not(target_os = "macos"))]
    let position = tauri::PhysicalPosition::new(place.x, place.y);
    window.set_position(position)
}

/// Usable part of a screen, without the taskbar.
#[derive(Clone, Copy)]
struct Area {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    scale: f64,
}

/// The primary screen first.
fn areas(window: &WebviewWindow) -> tauri::Result<Vec<Area>> {
    let primary = window.primary_monitor()?.map(|m| *m.position());
    let mut monitors = window.available_monitors()?;
    monitors.sort_by_key(|m| Some(*m.position()) != primary);
    Ok(monitors
        .iter()
        .map(|m| {
            let area = m.work_area();
            let area = Area {
                x: area.position.x,
                y: area.position.y,
                width: area.size.width as i32,
                height: area.size.height as i32,
                scale: m.scale_factor(),
            };
            if cfg!(target_os = "macos") {
                in_points(area)
            } else {
                area
            }
        })
        .collect())
}

/// A Mac takes a window as large as the screen for a maximized one, and its maximize button would
/// then make it smaller than the app allows.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn not_filling(place: Place, area: Area) -> Place {
    let (width, height) = (
        area.width as f64 / area.scale,
        area.height as f64 / area.scale,
    );
    if place.width < width || place.height < height {
        return place;
    }
    Place {
        height: height - 40.0,
        ..place
    }
}

/// A Mac gives each screen in its own pixels, so screens with different scaling would overlap.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn in_points(area: Area) -> Area {
    let points = |pixels: i32| (pixels as f64 / area.scale).round() as i32;
    Area {
        x: points(area.x),
        y: points(area.y),
        width: points(area.width),
        height: points(area.height),
        scale: 1.0,
    }
}

fn default_place(area: Area, (width, height): (f64, f64), corner: bool) -> Place {
    let free_x = area.width - (width * area.scale) as i32;
    let free_y = area.height - (height * area.scale) as i32;
    let margin = (24.0 * area.scale) as i32;
    let (x, y) = if corner {
        (free_x - margin, free_y - margin)
    } else {
        (free_x / 2, free_y / 2)
    };
    Place {
        x: area.x + x,
        y: area.y + y,
        width,
        height,
    }
}

/// Keeps a remembered place fully on the screen it mostly covers, or on the
/// first one if its screen is gone.
fn fit(place: Place, areas: &[Area]) -> (Place, Area) {
    let size = |a: &Area| {
        (
            (place.width * a.scale) as i32,
            (place.height * a.scale) as i32,
        )
    };
    let overlap = |a: &Area| {
        let (w, h) = size(a);
        let x = (place.x + w).min(a.x + a.width) - place.x.max(a.x);
        let y = (place.y + h).min(a.y + a.height) - place.y.max(a.y);
        x.max(0) as i64 * y.max(0) as i64
    };
    let best = areas
        .iter()
        .max_by_key(|a| overlap(a))
        .filter(|a| overlap(a) > 0)
        .unwrap_or(&areas[0]);
    let (w, h) = size(best);
    let (w, h) = (w.min(best.width), h.min(best.height));
    let fitted = Place {
        x: place.x.clamp(best.x, best.x + best.width - w),
        y: place.y.clamp(best.y, best.y + best.height - h),
        width: place.width.min(best.width as f64 / best.scale),
        height: place.height.min(best.height as f64 / best.scale),
    };
    (fitted, *best)
}

fn current_place(window: &WebviewWindow) -> tauri::Result<Place> {
    let position = window.outer_position()?;
    #[cfg(target_os = "macos")]
    let position = position.to_logical::<i32>(window.scale_factor()?);
    let size = window
        .inner_size()?
        .to_logical::<f64>(window.scale_factor()?);
    Ok(Place {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
    })
}

fn remember(app: &AppHandle, window: &WebviewWindow) {
    if on_hyprland() {
        return;
    }
    let Some(mode) = mode(app) else { return };
    if window.is_minimized().unwrap_or(true) || !window.is_visible().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let Ok(place) = current_place(window) else {
        return;
    };
    let start_write = with(app, |s| {
        if mode.compact {
            if !maximized {
                s.places.compact = Some(place);
            }
        } else {
            s.places.maximized = maximized;
            if !maximized {
                s.places.full = Some(place);
            }
        }
        !std::mem::replace(&mut s.write_pending, true)
    });
    // Dragging sends a stream of events; write once shortly after.
    if start_write == Some(true) {
        let app = app.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(1));
            write_places(&app);
        });
    }
}

pub fn write_places(app: &AppHandle) {
    // The delayed write and the one on quit use the same temporary file.
    static WRITING: Mutex<()> = Mutex::new(());
    let _guard = WRITING.lock().unwrap();
    let text = with(app, |s| {
        s.write_pending = false;
        serde_json::to_string(&s.places)
    });
    if let (Some(Ok(text)), Ok(dir)) = (text, storage::data_dir(app)) {
        let _ = fs::create_dir_all(&dir)
            .and_then(|_| storage::write_atomic(&dir.join("window.json"), &text));
    }
}

pub fn show(app: &AppHandle) {
    let Some(window) = main_window(app) else {
        return;
    };
    if on_hyprland() {
        let _ = window.show();
        let _ = window.set_focus();
        set_visible(app, true);
        return;
    }
    let mode = mode(app);
    let pinned = mode.is_some_and(|m| m.layer == Layer::Pinned);
    let _ = window.unminimize();
    // A screen may have been unplugged while the window was hidden.
    if let (Some(mode), Ok(false)) = (mode, window.is_visible()) {
        if !window.is_maximized().unwrap_or(false) {
            let _ = place(app, &window, mode.compact);
        }
    }
    // When asked for, a pinned window comes forward until it loses focus.
    if pinned {
        let _ = window.set_always_on_bottom(false);
    }
    let _ = window.show();
    let _ = raise(&window, mode.map_or(Layer::Normal, |m| m.layer));
    if pinned {
        // Windows puts the taskbar button back whenever a window is shown.
        let _ = window.set_skip_taskbar(true);
    }
    // Ignored above if the window was hidden, because it is not on screen yet.
    #[cfg(target_os = "linux")]
    later(&window, |window| {
        let _ = window.set_focus();
    });
    set_visible(app, true);
}

fn hide(app: &AppHandle) {
    if let Some(window) = main_window(app) {
        remember(app, &window);
        let _ = window.hide();
        set_visible(app, false);
    }
}

pub fn toggle(app: &AppHandle) {
    // A pinned window is on screen but usually covered, so a click always brings it forward.
    let pinned = mode(app).is_some_and(|m| m.layer == Layer::Pinned);
    match main_window(app) {
        Some(w)
            if !pinned && w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) =>
        {
            hide(app)
        }
        _ => show(app),
    }
}

#[tauri::command]
pub fn hide_window(app: AppHandle) {
    hide(&app);
}

#[tauri::command]
pub fn minimize_window(app: AppHandle) {
    // A pinned window has no taskbar button to come back from.
    if mode(&app).is_some_and(|m| m.layer == Layer::Pinned) {
        hide(&app);
    } else if let Some(window) = main_window(&app) {
        let _ = window.minimize();
    }
}

fn update_visibility(app: &AppHandle, window: &WebviewWindow) {
    let visible = window.is_visible().unwrap_or(true) && !window.is_minimized().unwrap_or(false);
    set_visible(app, visible);
}

/// Tells the page when it starts or stops being on screen, so the pond can rest.
fn set_visible(app: &AppHandle, visible: bool) {
    if with(app, |s| {
        std::mem::replace(&mut s.visible, visible) != visible
    }) == Some(true)
    {
        let _ = app.emit("visibility", visible);
    }
}

#[cfg(windows)]
fn is_foreground(window: &WebviewWindow) -> bool {
    #[link(name = "user32")]
    extern "system" {
        fn GetForegroundWindow() -> *mut std::ffi::c_void;
    }
    // Safe: takes nothing and only returns a handle, or null.
    window
        .hwnd()
        .is_ok_and(|own| own.0 == unsafe { GetForegroundWindow() })
}

#[cfg(not(windows))]
fn is_foreground(_: &WebviewWindow) -> bool {
    false
}

pub fn on_event(window: &Window, event: &WindowEvent) {
    let app = window.app_handle();
    let Some(window) = main_window(app) else {
        return;
    };
    // A Mac sends nothing else when the window comes back from the Dock.
    #[cfg(target_os = "macos")]
    if matches!(event, WindowEvent::Focused(_)) {
        update_visibility(app, &window);
    }
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(app);
        }
        _ if on_hyprland() => {
            if matches!(event, WindowEvent::Resized(_) | WindowEvent::Focused(true)) {
                update_visibility(app, &window);
            }
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            // The widget stays small, even after a double-click on its title bar. A Mac does not
            // enlarge it, and would answer unmaximize with a size of its own.
            if !cfg!(target_os = "macos")
                && mode(app).is_some_and(|m| m.compact)
                && window.is_maximized().unwrap_or(false)
            {
                let _ = window.unmaximize();
                return;
            }
            remember(app, &window);
            update_visibility(app, &window);
        }
        // Windows ignores "always on top" from an app that is not in front, so ask again once it is.
        WindowEvent::Focused(true) if mode(app).is_some_and(|m| m.layer == Layer::Top) => {
            let _ = window.set_always_on_top(false);
            let _ = window.set_always_on_top(true);
        }
        // Focus moving from the window to its own page also counts as a loss, so ask who is in front.
        WindowEvent::Focused(false)
            if mode(app).is_some_and(|m| m.layer == Layer::Pinned) && !is_foreground(&window) =>
        {
            let _ = window.set_always_on_bottom(true);
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const PRIMARY: Area = Area {
        x: 0,
        y: 0,
        width: 1920,
        height: 1040,
        scale: 1.0,
    };
    const SECOND: Area = Area {
        x: 1920,
        y: 0,
        width: 2560,
        height: 1400,
        scale: 1.25,
    };
    const SAVED: Place = Place {
        x: 2000,
        y: 100,
        width: 1200.0,
        height: 860.0,
    };

    #[test]
    fn stays_put_when_its_screen_is_there() {
        assert_eq!(fit(SAVED, &[PRIMARY, SECOND]).0, SAVED);
    }

    #[test]
    fn comes_back_to_the_primary_screen_when_its_screen_is_gone() {
        let (place, _) = fit(SAVED, &[PRIMARY]);
        assert_eq!((place.x, place.y), (720, 100));
    }

    #[test]
    fn shrinks_to_a_smaller_screen() {
        let small = Area {
            x: 0,
            y: 0,
            width: 1366,
            height: 728,
            scale: 1.25,
        };
        let (place, _) = fit(SAVED, &[small]);
        assert_eq!((place.x, place.y), (0, 0));
        assert!(place.width * small.scale <= 1366.0 && place.height * small.scale <= 728.0);
    }

    #[test]
    fn mac_screens_with_different_scaling_do_not_overlap() {
        let laptop = in_points(Area {
            x: 0,
            y: 0,
            width: 3024,
            height: 1890,
            scale: 2.0,
        });
        let monitor = in_points(Area {
            x: 1512,
            scale: 1.0,
            ..PRIMARY
        });
        let saved = Place { x: 1700, ..SAVED };
        assert_eq!(fit(saved, &[laptop, monitor]).0, saved);
    }

    #[test]
    fn a_mac_window_never_fills_the_screen_by_itself() {
        let small = Area {
            width: 1024,
            height: 677,
            ..PRIMARY
        };
        let (place, area) = fit(SAVED, &[small]);
        let place = not_filling(place, area);
        assert_eq!((place.width, place.height), (1024.0, 637.0));
        assert_eq!(not_filling(SAVED, PRIMARY), SAVED);
    }

    #[test]
    fn widget_starts_in_the_bottom_right_corner() {
        let place = default_place(PRIMARY, COMPACT, true);
        assert_eq!((place.x, place.y), (1496, 556));
    }
}
