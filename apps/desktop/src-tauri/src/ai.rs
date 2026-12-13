use super::{run, Core};
use devnook_core::skill_install::{self, SkillStatus};
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{State, WebviewWindow};

fn main_only(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("unavailable".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn skill_status(window: WebviewWindow) -> Result<Vec<SkillStatus>, String> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(skill_install::skill_status)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn install_skill(
    window: WebviewWindow,
    target: String,
    fingerprint: String,
) -> Result<SkillStatus, String> {
    main_only(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        skill_install::install_skill(&target, &fingerprint)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn registration_inbox(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, |c| {
        c.invoke_supported("registration_inbox", json!({}))
    })
    .await
}
#[tauri::command]
pub async fn registration_review(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    review_id: String,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported("registration_review", json!({"review_id":review_id}))
    })
    .await
}
#[tauri::command]
pub async fn registration_dismiss(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    review_id: String,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported("registration_dismiss", json!({"review_id":review_id}))
    })
    .await
}
#[tauri::command]
pub async fn registration_confirm(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    review_id: String,
    ticket: String,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported(
            "registration_confirm",
            json!({"review_id":review_id,"ticket":ticket}),
        )
    })
    .await
}

#[tauri::command]
pub async fn registration_batch_list(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported("registration_batch_list", json!({}))
    })
    .await
}

#[tauri::command]
pub async fn registration_batch_review(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    review_id: String,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported("registration_batch_review", json!({"review_id":review_id}))
    })
    .await
}

#[tauri::command]
pub async fn registration_batch_step(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    review_id: String,
    ticket: String,
    selected: Vec<usize>,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported(
            "registration_batch_step",
            json!({"review_id":review_id,"ticket":ticket,"selected":selected}),
        )
    })
    .await
}

#[tauri::command]
pub async fn registration_batch_dismiss(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    review_id: String,
) -> Result<Value, String> {
    main_only(&window)?;
    run(core, move |c| {
        c.invoke_supported("registration_batch_dismiss", json!({"review_id":review_id}))
    })
    .await
}
