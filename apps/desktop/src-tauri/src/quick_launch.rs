// Only the main GUI can choose a preset. No raw accelerator, project or command
// crosses the hotkey boundary.
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Binding {
    ControlCommandK,
    OptionShiftSpace,
    ControlShiftD,
    Off,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Origin {
    Visible,
    Hidden,
    Minimized,
}

#[cfg(target_os = "macos")]
mod mac {
    use super::*;
    use tauri_plugin_global_shortcut::{
        Builder, Code, GlobalShortcut, Modifiers, Shortcut, ShortcutState,
    };

    pub(super) fn shortcut(binding: Binding) -> Option<Shortcut> {
        use Binding::*;
        let (mods, code) = match binding {
            ControlCommandK => (Modifiers::CONTROL | Modifiers::SUPER, Code::KeyK),
            OptionShiftSpace => (Modifiers::ALT | Modifiers::SHIFT, Code::Space),
            ControlShiftD => (Modifiers::CONTROL | Modifiers::SHIFT, Code::KeyD),
            Off => return None,
        };
        Some(Shortcut::new(Some(mods), code))
    }

    pub fn setup(app: &AppHandle) {
        let plugin = Builder::new()
            .with_handler(|app, _, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                let Some(main) = app.get_webview_window("main") else {
                    return;
                };
                let origin = if main.is_minimized().unwrap_or(false) {
                    Origin::Minimized
                } else if !main.is_visible().unwrap_or(true) {
                    Origin::Hidden
                } else {
                    Origin::Visible
                };
                if crate::tray::show_main(app).is_ok() {
                    let _ = main.emit_to("main", "devnook:quick-launch", origin);
                }
            })
            .build();
        // Shortcut availability must not gate startup or the local Cmd+K path.
        if app.plugin(plugin).is_err() {
            eprintln!("DevNook global shortcut manager unavailable");
        }
    }

    pub fn configure(app: &AppHandle, next: Binding) -> Result<(), &'static str> {
        let Some(manager) = app.try_state::<GlobalShortcut<tauri::Wry>>() else {
            return if next == Binding::Off {
                Ok(())
            } else {
                Err("unavailable")
            };
        };
        let current = [
            Binding::ControlCommandK,
            Binding::OptionShiftSpace,
            Binding::ControlShiftD,
        ]
        .into_iter()
        .filter_map(shortcut)
        .find(|key| manager.is_registered(*key));
        replace(
            current,
            shortcut(next),
            |key| manager.register(key).is_ok(),
            |key| manager.unregister(key).is_ok(),
        )
    }

    // Acquire first. If another app owns the new key, the old one stays usable.
    pub(super) fn replace(
        old: Option<Shortcut>,
        next: Option<Shortcut>,
        register: impl Fn(Shortcut) -> bool,
        unregister: impl Fn(Shortcut) -> bool,
    ) -> Result<(), &'static str> {
        if old == next {
            return Ok(());
        }
        if next.is_some_and(|key| !register(key)) {
            return Err("registration_failed");
        }
        if old.is_some_and(|key| !unregister(key)) {
            if let Some(key) = next {
                unregister(key);
            }
            return Err("release_failed");
        }
        Ok(())
    }
}

#[cfg(target_os = "macos")]
pub use mac::setup;

#[tauri::command]
pub fn set_quick_launch_shortcut(
    window: WebviewWindow,
    binding: Binding,
) -> Result<(), &'static str> {
    if window.label() != "main" {
        return Err("unavailable");
    }
    #[cfg(target_os = "macos")]
    return mac::configure(window.app_handle(), binding);
    #[cfg(not(target_os = "macos"))]
    return if binding == Binding::Off {
        Ok(())
    } else {
        Err("unavailable")
    };
}

// Only cancelling a globally opened launcher should put the window back.
#[tauri::command]
pub fn restore_quick_launch_window(window: WebviewWindow, origin: Origin) -> Result<(), String> {
    if window.label() != "main" {
        return Err("unavailable".into());
    }
    match origin {
        Origin::Visible => return Ok(()),
        Origin::Hidden => window.hide(),
        Origin::Minimized => window.minimize(),
    }
    .map_err(|e| e.to_string())?;
    window
        .emit_to("main", "devnook:window-hidden", ())
        .map_err(|e| e.to_string())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::{mac::*, Binding, Binding::*};
    use std::cell::RefCell;

    #[test]
    fn restricted_presets_do_not_accept_arbitrary_keys_or_commands() {
        for (name, binding) in [
            ("control_command_k", ControlCommandK),
            ("option_shift_space", OptionShiftSpace),
            ("control_shift_d", ControlShiftD),
            ("off", Off),
        ] {
            assert_eq!(
                serde_json::from_value::<Binding>(serde_json::json!(name)).unwrap(),
                binding
            );
            assert_eq!(shortcut(binding).is_none(), binding == Off);
        }
        for value in [
            serde_json::json!("Command+Q"),
            serde_json::json!({"command": "start"}),
        ] {
            assert!(serde_json::from_value::<Binding>(value).is_err());
        }
    }

    #[test]
    fn conflict_and_repeated_registration_preserve_the_existing_shortcut() {
        let key = shortcut(ControlCommandK);
        assert_eq!(
            replace(key, shortcut(ControlShiftD), |_| false, |_| panic!()),
            Err("registration_failed")
        );
        assert!(replace(key, key, |_| panic!(), |_| panic!()).is_ok());
    }

    #[test]
    fn switches_register_first_and_off_releases_only_our_key() {
        let old = shortcut(ControlCommandK);
        let new = shortcut(OptionShiftSpace);
        let events = RefCell::new(Vec::new());
        replace(
            old,
            new,
            |k| {
                events.borrow_mut().push((true, k));
                true
            },
            |k| {
                events.borrow_mut().push((false, k));
                true
            },
        )
        .unwrap();
        assert_eq!(
            events.into_inner(),
            [(true, new.unwrap()), (false, old.unwrap())]
        );
        replace(new, None, |_| panic!(), |k| Some(k) == new).unwrap();
    }

    #[test]
    fn failed_release_rolls_back_the_new_registration() {
        let old = shortcut(ControlCommandK);
        let new = shortcut(ControlShiftD);
        let released = RefCell::new(Vec::new());
        assert_eq!(
            replace(
                old,
                new,
                |_| true,
                |k| {
                    released.borrow_mut().push(k);
                    Some(k) != old
                }
            ),
            Err("release_failed")
        );
        assert_eq!(released.into_inner(), [old.unwrap(), new.unwrap()]);
    }
}
