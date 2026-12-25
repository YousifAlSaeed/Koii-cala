use std::{thread, time::Duration};

use serde_json::json;
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, Wry,
};

use crate::{
    hyprland::on_hyprland,
    window::{self, Layer},
};

struct Checks {
    layers: [(Layer, CheckMenuItem<Wry>); 3],
    widget: CheckMenuItem<Wry>,
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let layer = |id, text| CheckMenuItem::with_id(app, id, text, true, false, None::<&str>);
    let checks = Checks {
        layers: [
            (Layer::Normal, layer("normal", "Normal")?),
            (Layer::Pinned, layer("pinned", "Pinned to desktop")?),
            (Layer::Top, layer("top", "Always on top")?),
        ],
        widget: layer("widget", "Widget size")?,
    };
    let [normal, pinned, top] = &checks.layers;
    let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = if on_hyprland() {
        Menu::with_items(app, &[&open, &quit])?
    } else {
        Menu::with_items(
            app,
            &[
                &open,
                &Submenu::with_items(app, "Window mode", true, &[&normal.1, &pinned.1, &top.1])?,
                &checks.widget,
                &PredefinedMenuItem::separator(app)?,
                &quit,
            ],
        )?
    };
    app.manage(checks);

    TrayIconBuilder::with_id("main")
        .icon(tauri::include_image!("icons/32x32.png"))
        .tooltip("Koi Calendar")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                window::toggle(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// Window choices go to the page, whose settings decide; it answers with apply_window.
/// Also gets the clicks from the Mac menu bar.
fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => window::show(app),
        "minimize" => window::minimize_window(app.clone()),
        "close" => window::hide_window(app.clone()),
        "quit" => {
            let _ = app.emit("tray", json!({ "quit": true }));
            // If the page cannot answer, quit anyway.
            let app = app.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_secs(4));
                app.exit(0);
            });
        }
        "normal" | "pinned" | "top" | "widget" => {
            window::show(app);
            let change = match id {
                "widget" => json!({ "compact": !window::mode(app).is_some_and(|m| m.compact) }),
                layer => json!({ "windowLayer": layer }),
            };
            let _ = app.emit("tray", change);
            // Windows ticks the clicked item by itself; show the real state until the page answers.
            sync(app);
        }
        _ => {}
    }
}

pub fn sync(app: &AppHandle) {
    let (Some(checks), Some(mode)) = (app.try_state::<Checks>(), window::mode(app)) else {
        return;
    };
    for (layer, item) in &checks.layers {
        let _ = item.set_checked(*layer == mode.layer);
    }
    let _ = checks.widget.set_checked(mode.compact);
}
