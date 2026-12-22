#![cfg(target_os = "macos")]
use devnook_core::{
    access::{GrantCreated, GrantInput, RequestContext},
    ipc::CoreClient,
    service_model::*,
    supervisor,
    workspace::*,
};
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    process::{Command, Stdio},
    time::{Duration, Instant},
};
use tempfile::TempDir;
const BIN: &str = env!("CARGO_BIN_EXE_devnook");
fn wait<T>(mut f: impl FnMut() -> Option<T>) -> T {
    let deadline = Instant::now() + Duration::from_secs(18);
    loop {
        if let Some(v) = f() {
            return v;
        }
        assert!(Instant::now() < deadline, "timed out");
        std::thread::sleep(Duration::from_millis(60));
    }
}
struct Harness {
    temp: TempDir,
    client: CoreClient,
    project: String,
}
impl Harness {
    fn new() -> Self {
        let temp = TempDir::new().unwrap();
        std::fs::write(temp.path().join("package.json"), "{}").unwrap();
        let client = CoreClient::new(temp.path(), PathBuf::from(BIN)).unwrap();
        let scan = client
            .scan_start(temp.path().to_string_lossy().into(), 2)
            .unwrap();
        let progress = wait(|| {
            client
                .scan_status(&scan)
                .ok()
                .filter(|s| s.status == "completed")
        });
        let projects = client
            .import_projects(
                &scan,
                progress.candidates.iter().map(|c| c.id.clone()).collect(),
            )
            .unwrap();
        Self {
            temp,
            client,
            project: projects[0].candidate.id.clone(),
        }
    }
    fn definition(&self, name: &str) -> ServiceDefinition {
        ServiceDefinition {
            id: String::new(),
            project_id: self.project.clone(),
            name: name.into(),
            runtime_type: "NODE".into(),
            executable: supervisor::resolve_program("node")
                .unwrap()
                .to_string_lossy()
                .into(),
            args: vec![
                "-e".into(),
                "console.log('READY');setInterval(()=>console.log('heartbeat'),300)".into(),
            ],
            shell_mode: false,
            working_directory: self
                .temp
                .path()
                .canonicalize()
                .unwrap()
                .to_string_lossy()
                .into(),
            environment: Default::default(),
            secret_keys: vec![],
            expected_ports: vec![],
            dependencies: vec![],
            readiness: Readiness {
                grace_ms: 100,
                interval_ms: 100,
                timeout_seconds: 3,
                ..Default::default()
            },
            stop_grace_seconds: 1,
            log_limit_kb: 64,
            revision: String::new(),
            created_at: 0,
            updated_at: 0,
        }
    }
    fn save(&self, d: ServiceDefinition) -> ServiceDefinition {
        self.client
            .save_service(ServiceSave {
                definition: d,
                secret_values: Default::default(),
            })
            .unwrap()
    }
    fn cli(&self, args: &[&str]) -> std::process::Output {
        Command::new(BIN)
            .arg("--data-dir")
            .arg(self.temp.path())
            .arg("--json")
            .args(args)
            .stdin(Stdio::null())
            .output()
            .unwrap()
    }
    fn grant(&self, service: Vec<String>, workspaces: Vec<String>) -> GrantCreated {
        self.client.invoke("create_agent_grant",json!({"input":GrantInput{name:"test agent".into(),service_ids:service,workspace_ids:workspaces,project_ids:vec![],scan_roots:vec![]}})).unwrap()
    }
    fn agent(&self, token: &str) -> CoreClient {
        CoreClient::new(self.temp.path(), PathBuf::from(BIN))
            .unwrap()
            .with_context(RequestContext {
                origin: "MCP".into(),
                credential: token.into(),
                read_only: false,
            })
    }
}
impl Drop for Harness {
    fn drop(&mut self) {
        if let Ok(groups) = self.client.workspaces() {
            for g in groups {
                if let Ok(p) = self.client.prepare_workspace_action(&g.id, "stop") {
                    let _ = self.client.confirm_workspace_action(&p.token);
                }
            }
        }
        let _ = wait(|| {
            let busy = self.client.workspaces().ok()?.iter().any(|g| {
                self.client
                    .workspace_history(&g.id)
                    .ok()
                    .and_then(|r| r.first().cloned())
                    .is_some_and(|r| r.busy())
            });
            (!busy).then_some(())
        });
        for s in self.client.services().unwrap_or_default() {
            if let Some(run) = s.current_run {
                let _ = self.client.stop_service_run(&s.definition.id, &run.id);
            }
        }
        wait(|| {
            self.client
                .services()
                .ok()?
                .iter()
                .all(|s| s.current_run.as_ref().is_none_or(|r| !r.state.active()))
                .then_some(())
        });
        let _: Result<Value, _> = self.client.invoke("shutdown", json!({}));
    }
}

#[test]
fn development_app_endpoints_stay_local_and_mcp_cannot_supply_application_paths() {
    let h = Harness::new();
    let apps: devnook_core::ide::DevelopmentApps =
        h.client.invoke("list_development_apps", json!({})).unwrap();
    assert!(apps.project_defaults.contains_key(&h.project));
    let created: GrantCreated = h.client.invoke("create_agent_grant", json!({"input":GrantInput {name:"isolated app permissions".into(),project_ids:vec![h.project.clone()],..Default::default()}})).unwrap();
    let agent = h.agent(&created.token);
    for method in [
        "list_development_apps",
        "inspect_development_app",
        "remember_development_app",
        "set_project_app",
    ] {
        assert!(agent.invoke::<Value>(method, json!({"id":h.project,"path":"/Applications/Visual Studio Code.app","target":"APP:/Applications/Visual Studio Code.app"})).is_err());
    }
    let error = agent
        .open_project(&h.project, "APP:/Applications/Visual Studio Code.app")
        .unwrap_err();
    assert!(error.contains("固定目标"));
    // No launch is performed; malformed paths fail through local validation as well.
    assert!(h
        .client
        .invoke::<Value>(
            "set_project_app",
            json!({"id":h.project,"target":"APP:relative.app"})
        )
        .is_err());
    assert!(h
        .client
        .invoke::<Value>(
            "inspect_development_app",
            json!({"path":"/not-an-installed-app.app"})
        )
        .is_err());
}

#[test]
fn local_service_and_project_actions_are_not_exposed_to_mcp_even_with_a_grant() {
    let h = Harness::new();
    let saved = h.save(h.definition("scoped service"));
    let grant = h.grant(vec![saved.id.clone()], vec![]);
    let agent = h.agent(&grant.token);
    for method in [
        "external_service_configuration",
        "prepare_external_service_stop",
        "prepare_external_service_handoff",
        "confirm_external_service_handoff",
        "prepare_service_restart",
        "stop_service_run",
        "remove_project_if_unchanged",
    ] {
        let error = agent.invoke::<Value>(method, json!({"id":saved.id,"revision":saved.revision,"pid":1,"fingerprint":"test","token":"test","confirmed_pid":1})).unwrap_err();
        assert!(error.contains("MCP 无权调用"), "{method}: {error}");
    }
    assert!(h.client.service_history(&saved.id).unwrap().is_empty());
}
#[test]
fn cli_shared_state_confirmations_logs_exit_codes_and_persistence() {
    let h = Harness::new();
    let d = h.save(h.definition("cli"));
    let rejected = h.cli(&["service", "start", &d.id]);
    assert!(!rejected.status.success());
    assert!(h.client.service_history(&d.id).unwrap().is_empty());
    let started = h.cli(&["service", "start", &d.id, "--yes"]);
    assert!(
        started.status.success(),
        "{}",
        String::from_utf8_lossy(&started.stderr)
    );
    let run: ServiceRun = serde_json::from_slice(&started.stdout).unwrap();
    wait(|| {
        h.client
            .service_history(&d.id)
            .ok()?
            .first()
            .filter(|r| r.state == ServiceState::Ready)
            .cloned()
    });
    let status = h.cli(&["service", "status", &d.id]);
    let view: ServiceView = serde_json::from_slice(&status.stdout).unwrap();
    assert_eq!(view.current_run.unwrap().id, run.id);
    let logs = h.cli(&["service", "logs", &d.id]);
    assert!(logs.status.success());
    assert!(String::from_utf8_lossy(&logs.stdout).contains("READY"));
    assert!(!h
        .cli(&["service", "start", &d.id, "--yes"])
        .status
        .success());
    assert!(h
        .cli(&["service", "restart", &d.id, "--yes"])
        .status
        .success());
    let stale = h.client.stop_service_run(&d.id, &run.id).unwrap_err();
    assert!(stale.contains("运行实例已改变"), "{stale}");
    assert!(h
        .client
        .invoke::<Value>("stop_service", json!({"id":d.id}))
        .is_err());
    let replacement = wait(|| {
        h.client
            .service_history(&d.id)
            .ok()?
            .into_iter()
            .next()
            .filter(|r| r.state == ServiceState::Ready)
    });
    assert_ne!(replacement.id, run.id);
    assert!(h.cli(&["service", "stop", &d.id, "--yes"]).status.success());
    wait(|| {
        h.client
            .service_history(&d.id)
            .ok()?
            .first()
            .filter(|r| !r.state.active())
            .cloned()
    });
    let pid = h.client.invoke::<Value>("ping", json!({})).unwrap()["pid"]
        .as_u64()
        .unwrap();
    Command::new("/bin/kill")
        .args(["-KILL", &pid.to_string()])
        .status()
        .unwrap();
    wait(|| {
        devnook_core::process::identity(pid as u32)
            .is_none_or(|p| !p.alive)
            .then_some(())
    });
    let status = h.cli(&["service", "status", &d.id]);
    assert!(
        status.status.success(),
        "{}",
        String::from_utf8_lossy(&status.stderr)
    );
    assert_eq!(
        serde_json::from_slice::<Value>(&status.stdout).unwrap()["definition"]["id"],
        d.id
    );
}
#[test]
fn workspace_cli_and_core_crash_rolls_back_only_owned_runs() {
    let h = Harness::new();
    let a = h.save(h.definition("existing"));
    let p = h.client.prepare_service_action(&a.id, "start").unwrap();
    h.client.confirm_service_action(&p.token).unwrap();
    wait(|| {
        h.client
            .service_history(&a.id)
            .ok()?
            .first()
            .filter(|r| r.state == ServiceState::Ready)
            .cloned()
    });
    let mut b = h.definition("waiting");
    b.dependencies = vec![a.id.clone()];
    b.readiness.kind = ReadinessKind::LogPhrase;
    b.readiness.phrase = "NEVER".into();
    b.readiness.timeout_seconds = 30;
    let b = h.save(b);
    let w = h
        .client
        .save_workspace(WorkspaceGroup {
            name: "recover".into(),
            service_ids: vec![b.id.clone()],
            ..Default::default()
        })
        .unwrap();
    let started = h.cli(&["workspace", "start", &w.id, "--no-wait", "--yes"]);
    assert!(
        started.status.success(),
        "{}",
        String::from_utf8_lossy(&started.stderr)
    );
    wait(|| {
        h.client
            .service_history(&b.id)
            .ok()?
            .first()
            .filter(|r| r.pid.is_some())
            .cloned()
    });
    let status = h.cli(&["workspace", "status", &w.id]);
    assert!(status.status.success());
    assert_eq!(
        serde_json::from_slice::<Value>(&status.stdout).unwrap()["state"],
        "STARTING"
    );
    let pid = h.client.invoke::<Value>("ping", json!({})).unwrap()["pid"]
        .as_u64()
        .unwrap();
    Command::new("/bin/kill")
        .args(["-KILL", &pid.to_string()])
        .status()
        .unwrap();
    wait(|| {
        devnook_core::process::identity(pid as u32)
            .is_none_or(|p| !p.alive)
            .then_some(())
    });
    // Simulate the journal gap between creating the service run and recording its ID
    // on the workspace. Recovery must use the durable per-service ownership marker.
    let db = devnook_core::storage::open(&h.temp.path().join("devnook.db")).unwrap();
    db.execute("UPDATE workspace_runs SET payload=json_set(payload,'$.owned_run_ids',json('[]')) WHERE workspace_id=?1", [&w.id]).unwrap();
    drop(db);
    let recovered = wait(|| {
        h.client
            .workspace_history(&w.id)
            .ok()?
            .into_iter()
            .next()
            .filter(|r| r.state == "FAILED")
    });
    assert!(recovered.error.unwrap().contains("中断"));
    assert_eq!(
        h.client.service_history(&a.id).unwrap()[0].state,
        ServiceState::Ready
    );
    assert_eq!(
        h.client.service_history(&b.id).unwrap()[0].state,
        ServiceState::Stopped
    );
}
#[test]
fn cli_project_registration_pages_and_open_revalidation() {
    let h = Harness::new();
    let root = h.temp.path().join("reports");
    std::fs::create_dir(&root).unwrap();
    std::fs::write(root.join("report.html"), "<h1>Report</h1>").unwrap();
    let path = root.to_str().unwrap();
    let rejected = h.cli(&["project", "register", path]);
    assert!(!rejected.status.success());
    assert!(String::from_utf8_lossy(&rejected.stderr).contains("--yes"));
    assert_eq!(h.client.projects().unwrap().len(), 1);

    let registered = h.cli(&[
        "project",
        "register",
        path,
        "--name",
        "Reports",
        "--type",
        "STATIC",
        "--framework",
        "HTML",
        "--framework",
        "CSS",
        "--yes",
    ]);
    assert!(registered.status.success(), "{:?}", registered);
    let registered: Value = serde_json::from_slice(&registered.stdout).unwrap();
    let project = registered["id"].as_str().unwrap();
    assert_eq!(registered["name"], "Reports");
    assert_eq!(registered["frameworks"], json!(["HTML", "CSS"]));
    assert_eq!(registered["pages"], json!([]));

    let save = [
        "project",
        "page",
        "save",
        project,
        "--name",
        "Report",
        "--file",
        "report.html",
    ];
    assert!(!h.cli(&save).status.success());
    let mut args = save.to_vec();
    args.push("--yes");
    let saved = h.cli(&args);
    assert!(saved.status.success(), "{:?}", saved);
    let saved: Value = serde_json::from_slice(&saved.stdout).unwrap();
    let page = saved["pages"][0]["id"].as_str().unwrap();

    let listed = h.cli(&["project", "page", "list", project]);
    assert!(listed.status.success(), "{:?}", listed);
    assert_eq!(
        serde_json::from_slice::<Value>(&listed.stdout).unwrap(),
        saved["pages"]
    );

    let rejected = h.cli(&["project", "page", "open", project, page]);
    assert!(!rejected.status.success());
    assert!(String::from_utf8_lossy(&rejected.stderr).contains("--yes"));
    std::fs::remove_file(root.join("report.html")).unwrap();
    let unavailable = h.cli(&["project", "page", "open", project, page, "--yes"]);
    assert!(!unavailable.status.success());
    assert!(String::from_utf8_lossy(&unavailable.stderr).contains("HTML 文件不存在或不可访问"));
    std::fs::write(h.temp.path().join("outside.html"), "").unwrap();
    std::os::unix::fs::symlink(h.temp.path().join("outside.html"), root.join("report.html"))
        .unwrap();
    let linked = h.cli(&["project", "page", "open", project, page, "--yes"]);
    assert!(!linked.status.success());
    assert!(String::from_utf8_lossy(&linked.stderr).contains("HTML 路径不能包含符号链接"));

    let rejected = h.cli(&["project", "page", "remove", project, page]);
    assert!(!rejected.status.success());
    let removed = h.cli(&["project", "page", "remove", project, page, "--yes"]);
    assert!(removed.status.success(), "{:?}", removed);
    assert_eq!(
        serde_json::from_slice::<Value>(&removed.stdout).unwrap()["pages"],
        json!([])
    );

    let mut definition = h.definition("quiet service");
    definition.project_id = project.into();
    definition.working_directory = registered["canonical_path"].as_str().unwrap().into();
    definition.expected_ports = vec![3456];
    let service = h.save(definition);
    let prefix = [
        "project", "page", "save", project, "--name", "Docs", "--yes",
    ];
    for flags in [
        vec![],
        vec![
            "--file",
            "report.html",
            "--service",
            &service.id,
            "--path",
            "/docs",
        ],
        vec!["--service", &service.id],
        vec!["--path", "/docs"],
    ] {
        let output = h.cli(&[prefix.as_slice(), flags.as_slice()].concat());
        assert!(!output.status.success(), "{output:?}");
        assert_eq!(output.status.code(), Some(2), "{output:?}");
    }
    let saved = h.cli(
        &[
            prefix.as_slice(),
            &["--service", &service.id, "--path", "/docs"],
        ]
        .concat(),
    );
    assert!(saved.status.success(), "{saved:?}");
    let saved: Value = serde_json::from_slice(&saved.stdout).unwrap();
    let saved_page = &saved["pages"][0];
    assert_eq!(saved_page["service_id"], service.id);
    let page = saved_page["id"].as_str().unwrap();
    let result = h.cli(&["project", "page", "open", project, page, "--yes"]);
    assert!(!result.status.success());
    assert!(String::from_utf8_lossy(&result.stderr).contains("关联服务尚未运行或未监听端口"));
    assert!(h.client.service_history(&service.id).unwrap().is_empty());

    let audit: Value = h.client.invoke("access_audits", json!({})).unwrap();
    for method in [
        "register_project",
        "save_project_page",
        "remove_project_page",
    ] {
        assert!(
            audit.as_array().unwrap().iter().any(|entry| {
                entry["action"] == method && entry["origin"] == "CLI" && entry["result"] == "OK"
            }),
            "{method}"
        );
    }
}

#[test]
fn local_project_links_use_saved_values_and_stay_private_over_uds() {
    use devnook_core::{model::ProjectEdit, project_links::ProjectLinkKind};
    let h = Harness::new();
    std::fs::write(
        h.temp.path().join("package.json"),
        r#"{"homepage":"https://app.test"}"#,
    )
    .unwrap();
    let detected = h.client.detect_project_links(&h.project).unwrap();
    assert_eq!(detected.homepage_url.as_deref(), Some("https://app.test"));
    assert!(h
        .client
        .open_project_link(&h.project, ProjectLinkKind::Homepage)
        .is_err());
    let edit = ProjectEdit {
        id: h.project.clone(),
        name: "Fixture".into(),
        category: String::new(),
        is_favorite: false,
        default_ide: "VSCODE".into(),
        repo_url: Some("https://git.test/org/demo".into()),
        custom_links: Some(vec![devnook_core::project_links::CustomLink {
            id: String::new(),
            name: "Deploy".into(),
            url: "https://console.test".into(),
        }]),
        homepage_url: detected.homepage_url,
    };
    h.client.edit_project(edit.clone()).unwrap();
    let local = h.client.projects().unwrap().remove(0);
    assert_eq!(local.candidate.repo_url, edit.repo_url);
    assert_eq!(local.candidate.homepage_url, edit.homepage_url);
    assert_eq!(local.custom_links.len(), 1);
    assert!(h
        .client
        .open_project_link(&h.project, ProjectLinkKind::Custom("missing".into()))
        .is_err());
    assert!(h.client.projects().unwrap()[0].last_used_ms.is_none());
    h.client
        .invoke::<()>("mark_project_used", json!({"id":h.project}))
        .unwrap();
    let used = h.client.projects().unwrap()[0].last_used_ms.unwrap();
    let mut preference = edit.clone();
    preference.custom_links = None;
    h.client.edit_project(preference).unwrap();
    assert_eq!(h.client.projects().unwrap()[0].last_used_ms, Some(used));
    let agent = h.agent("");
    assert!(agent
        .invoke::<()>("mark_project_used", json!({"id":h.project}))
        .is_err());
    assert!(agent
        .open_project_link(
            &h.project,
            ProjectLinkKind::Custom(local.custom_links[0].id.clone())
        )
        .is_err());
    assert!(agent.detect_project_links(&h.project).is_err());
    assert!(agent
        .open_project_link(&h.project, ProjectLinkKind::Repo)
        .is_err());
    assert!(agent.edit_project(edit).is_err());
    let private = agent.projects().unwrap().remove(0);
    assert_eq!(private.last_used_ms, None);
    assert!(private.custom_links.is_empty());
    assert_eq!(private.candidate.repo_url, None);
    assert_eq!(private.candidate.homepage_url, None);
    let mut legacy = serde_json::to_value(local).unwrap();
    legacy["repo_url"] = json!("https://git.test/?access_token=fixture");
    let filtered: devnook_core::model::Project = serde_json::from_value(legacy).unwrap();
    assert_eq!(filtered.candidate.repo_url, None);
}
