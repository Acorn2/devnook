use super::*;
use crate::{secrets::SecretStore, service_storage, supervisor::RunnerLauncher};
use std::{fs, sync::Arc, time::Duration};

struct Locked;
impl SecretStore for Locked {
    fn set(&self, _: &str, _: &str) -> Result<(), String> {
        Ok(())
    }
    fn get(&self, _: &str) -> Result<String, String> {
        Err("fixture locked".into())
    }
}
fn fixture() -> (tempfile::TempDir, Core, Value) {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path().canonicalize().unwrap().join("app");
    fs::create_dir(&root).unwrap();
    let core = Core::with_runtime(
        &dir.path().join("data.sqlite"),
        RunnerLauncher::current().unwrap(),
        Arc::new(Locked),
    )
    .unwrap();
    let plan = json!({"project":{"path":root},"services":[{"name":"API","runtime_type":"PYTHON","executable":"python3","args":["app.py"]}]});
    (dir, core, plan)
}
fn apply(core: &Core, plan: Value) -> Value {
    let preview = core.registration_preview(plan).unwrap();
    core.registration_apply(preview["plan_id"].as_str().unwrap())
        .unwrap()
}

#[test]
fn keychain_failure_reports_saved_objects_and_unattempted_steps() {
    let (_dir, core, plan) = fixture();
    let first = apply(&core, plan.clone());
    let mut d = core.services().unwrap().remove(0).definition;
    d.secret_keys = vec!["FIXTURE_TOKEN".into()];
    let saved = core
        .save_service(ServiceSave {
            definition: d,
            secret_values: [("FIXTURE_TOKEN".into(), "fixture".into())].into(),
        })
        .unwrap();
    let update = json!({"project":plan["project"],"services":[
        {"name":"Web","runtime_type":"NODE","executable":"pnpm","args":["dev"]},
        {"id":first["services"][0]["id"],"dependencies":["Web"]}],
        "workspaces":[{"name":"All","services":["Web"]}]});
    let report = apply(&core, update.clone());
    assert_eq!(report["status"], "partial");
    assert_eq!(report["completed"][1]["name"], "Web");
    assert_eq!(report["remaining"][0]["name"], "API");
    assert_eq!(report["remaining"][1]["name"], "All");
    assert_eq!(report["error"], "fixture locked");
    assert!(core.workspaces().unwrap().is_empty());
    let retry = core.registration_preview(update).unwrap();
    assert_eq!(retry["actions"]["services"][0]["action"], "keep");
    assert_eq!(retry["actions"]["services"][1]["revision"], saved.revision);
    assert_eq!(
        retry["plan_summary"]["services"][1]["secret_keys"],
        json!(["FIXTURE_TOKEN"])
    );
}

#[test]
fn active_service_allows_keep_but_blocks_changes_before_any_writes() {
    let (_dir, core, plan) = fixture();
    let first = apply(&core, plan.clone());
    let d = core.services().unwrap().remove(0).definition;
    let mut update = plan.clone();
    update["project"]["name"] = json!("Not written");
    update["services"][0]["id"] = json!(d.id);
    update["services"][0]["args"] = json!(["other.py"]);
    let preview = core.registration_preview(update.clone()).unwrap();
    let run:ServiceRun=serde_json::from_value(json!({"id":"test","project_id":d.project_id,"service_id":d.id,"revision":d.revision,
    "launch_source":"TEST","state":"STARTING","started_at":now(),"log_path":"","stop_requested":false,"log_truncated":false})).unwrap();
    service_storage::save_run(&core.db.lock().unwrap(), &run).unwrap();
    assert!(core
        .registration_apply(preview["plan_id"].as_str().unwrap())
        .is_err());
    assert!(core.registration_preview(update).is_err());
    let kept = apply(&core, plan);
    assert_eq!(kept["services"], first["services"]);
    assert_eq!(kept["project"], first["project"]);
}

#[test]
fn expired_plan_and_changed_paths_cannot_write() {
    let (dir, core, mut plan) = fixture();
    let preview = core.registration_preview(plan.clone()).unwrap();
    let key = preview["plan_id"].as_str().unwrap();
    core.registrations
        .lock()
        .unwrap()
        .get_mut(key)
        .unwrap()
        .created -= Duration::from_secs(TTL);
    assert!(core.registration_apply(key).is_err());
    let sub = Path::new(plan["project"]["path"].as_str().unwrap()).join("worker");
    fs::create_dir(&sub).unwrap();
    plan["services"][0]["working_directory"] = json!("worker");
    let preview = core.registration_preview(plan.clone()).unwrap();
    fs::rename(&sub, dir.path().join("moved")).unwrap();
    std::os::unix::fs::symlink(dir.path().join("moved"), &sub).unwrap();
    assert!(core
        .registration_apply(preview["plan_id"].as_str().unwrap())
        .is_err());
    assert!(core.registration_preview(plan).is_err());
    assert!(core.projects().unwrap().is_empty());
}

#[test]
fn distinct_filter_targets_and_workers_can_share_a_directory() {
    let (_dir, core, mut plan) = fixture();
    plan["services"] = json!([
        {"name":"Web","executable":"pnpm","runtime_type":"NODE","args":["--filter","web","dev"]},
        {"name":"Docs","executable":"pnpm","runtime_type":"NODE","args":["--filter","docs","dev"]},
        {"name":"Worker","executable":"python3","runtime_type":"PYTHON","args":["-m","jobs"]},
        {"name":"Spring","executable":"./mvnw","runtime_type":"JAVA","args":["spring-boot:run"]}]);
    let first = apply(&core, plan.clone());
    assert_eq!(first["services"].as_array().unwrap().len(), 4);
    assert_eq!(first["services"], apply(&core, plan)["services"]);
    assert!(core
        .services()
        .unwrap()
        .iter()
        .all(|v| v.current_run.is_none()));
}

#[test]
fn inspect_filters_nested_repositories_and_masks_environment_in_diffs() {
    let (_dir, core, mut plan) = fixture();
    let root = Path::new(plan["project"]["path"].as_str().unwrap()).to_owned();
    let nested = root.join("frontend");
    fs::create_dir_all(nested.join(".git")).unwrap();
    fs::write(nested.join("package.json"), r#"{"scripts":{"dev":"vite"}}"#).unwrap();
    let mut invalid = plan.clone();
    invalid["services"][0]["working_directory"] = json!("frontend");
    assert!(core.registration_preview(invalid).is_err());
    plan["services"][0]["environment"] = json!({"FIXTURE":"private-original"});
    let saved = apply(&core, plan.clone());
    let context = core.project_inspect(root.to_str().unwrap()).unwrap();
    assert!(context["drafts"].as_array().unwrap().is_empty());
    assert!(!context.to_string().contains("private-original"));
    let update = json!({"project":plan["project"],"services":[{"id":saved["services"][0]["id"],"environment":{"FIXTURE":"private-changed"}}]});
    let preview = core.registration_preview(update).unwrap();
    assert_eq!(
        preview["actions"]["services"][0]["changes"]["environment"]["changed_keys"],
        json!(["FIXTURE"])
    );
    assert!(!preview.to_string().contains("private-"));
    plan["services"][0]["args"] = json!(["--cookie", "fixture"]);
    assert!(core.registration_preview(plan).is_err());
}

#[test]
fn desktop_requires_review_and_races_cli_for_one_confirmation() {
    let (_dir, core, mut plan) = fixture();
    plan["services"][0]["environment"] = json!({"MODE":"private-fixture"});
    let preview = core.registration_preview(plan.clone()).unwrap();
    let cli = preview["plan_id"].as_str().unwrap();
    let inbox = core.registration_inbox().unwrap();
    assert!(!inbox.to_string().contains(cli));
    let id = inbox[0]["review_id"].as_str().unwrap();
    assert!(core.registration_confirm(id, cli).is_err());
    let review = core.registration_review(id).unwrap();
    assert_eq!(review["actions"], preview["actions"]);
    assert!(!review.to_string().contains("private-fixture"));
    assert!(core.projects().unwrap().is_empty());
    let ticket = review["ticket"].as_str().unwrap();
    let other = core.registration_preview(plan).unwrap();
    let second = core.registration_inbox().unwrap();
    let second_id = second[0]["review_id"].as_str().unwrap();
    assert!(core.registration_confirm(second_id, ticket).is_err());
    core.registration_dismiss(second_id).unwrap();
    assert!(core
        .registration_apply(other["plan_id"].as_str().unwrap())
        .is_err());
    assert_eq!(
        core.registration_confirm(id, ticket).unwrap()["status"],
        "complete"
    );
    assert!(core.registration_confirm(id, ticket).is_err());
    assert!(core.registration_apply(cli).is_err());
    assert_eq!(core.registration_inbox().unwrap(), json!([]));
    assert!(core.services().unwrap()[0].current_run.is_none());
}

#[test]
fn expiry_and_concurrent_changes_block_reviewed_desktop_write() {
    let (_dir, core, plan) = fixture();
    let preview = core.registration_preview(plan.clone()).unwrap();
    let inbox = core.registration_inbox().unwrap();
    let id = inbox[0]["review_id"].as_str().unwrap();
    let review = core.registration_review(id).unwrap();
    let ticket = review["ticket"].as_str().unwrap();
    core.registrations
        .lock()
        .unwrap()
        .get_mut(preview["plan_id"].as_str().unwrap())
        .unwrap()
        .created -= Duration::from_secs(TTL);
    assert!(core.registration_confirm(id, ticket).is_err());
    assert_eq!(core.registration_inbox().unwrap(), json!([]));
    core.registration_preview(plan.clone()).unwrap();
    let inbox = core.registration_inbox().unwrap();
    let id = inbox[0]["review_id"].as_str().unwrap();
    let review = core.registration_review(id).unwrap();
    let ticket = review["ticket"].as_str().unwrap();
    apply(&core, json!({"project":plan["project"]}));
    assert!(core.registration_review(id).is_err());
    assert!(core.registration_confirm(id, ticket).is_err());
    assert!(core.services().unwrap().is_empty());
}

#[test]
fn directory_preview_expires_and_invalidates_changed_projects() {
    let (dir, core, plan) = fixture();
    let root = dir.path().canonicalize().unwrap();
    let app = root.join("app");
    fs::write(app.join("package.json"), r#"{"scripts":{"dev":"vite"}}"#).unwrap();
    fs::write(app.join("pyproject.toml"), "[project]\nname='app'").unwrap();
    let input = json!({"root":root,"plans":[plan]});
    let preview = || core.registration_batch_preview(input.clone()).unwrap();
    let first = preview();
    assert_eq!(first["summary"]["ready"], 1, "{first}");
    let id = first["batch_id"].as_str().unwrap();
    core.registration_batches
        .lock()
        .unwrap()
        .get_mut(id)
        .unwrap()
        .created -= Duration::from_secs(301);
    assert!(core.registration_batch_next(id).is_err());
    assert!(core.projects().unwrap().is_empty());
    let second = preview();
    assert_eq!(
        apply(&core, json!({"project":{"path":app,"name":"Custom"}}))["status"],
        "complete"
    );
    let result = core
        .registration_batch_next(second["batch_id"].as_str().unwrap())
        .unwrap();
    assert_eq!(result["status"], "failed");
    assert!(core.services().unwrap().is_empty());
    assert_eq!(core.projects().unwrap()[0].candidate.name, "Custom");
}
