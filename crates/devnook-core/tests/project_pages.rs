#![cfg(unix)]

use devnook_core::{
    model::{Project, ProjectEdit, ProjectPageInput, ProjectPageKind, ProjectRegisterInput},
    service_model::{Readiness, ServiceDefinition, ServiceSave},
    Core,
};
use std::{
    fs,
    os::unix::fs::symlink,
    path::Path,
    time::{Duration, Instant},
};
use tempfile::TempDir;

fn registration(path: &Path) -> ProjectRegisterInput {
    ProjectRegisterInput {
        path: path.to_str().unwrap().into(),
        name: None,
        category: None,
        project_type: None,
        frameworks: None,
    }
}

fn local(project: &Project, path: &str) -> ProjectPageInput {
    ProjectPageInput {
        id: String::new(),
        project_id: project.candidate.id.clone(),
        name: "Dashboard".into(),
        kind: ProjectPageKind::LocalHtml,
        relative_path: path.into(),
        service_id: None,
        description: String::new(),
    }
}

#[test]
fn explicit_registration_and_rescan_preserve_project_preferences_and_pages() {
    let temp = TempDir::new().unwrap();
    let root = temp.path().join("reports");
    fs::create_dir(&root).unwrap();
    fs::write(root.join("generate.py"), "raise Exception('never run')").unwrap();
    fs::write(root.join("index.HTML"), "<h1>Report</h1>").unwrap();
    let db_file = temp.path().join("registry.db");
    let core = Core::new(&db_file).unwrap();
    let mut input = registration(&root);
    input.project_type = Some("STATIC".into());
    input.frameworks = Some(vec!["HTML".into()]);
    let registered = core.register_project(input).unwrap();
    let id = &registered.candidate.id;
    assert_eq!(registered.candidate.name, "reports");
    assert_eq!(registered.candidate.project_type, "STATIC");
    assert_eq!(registered.candidate.frameworks, ["HTML"]);
    assert!(!registered.candidate.runnable);
    assert!(core.services().unwrap().is_empty());
    assert_eq!(registered.default_ide, core.settings().unwrap().default_ide);

    // Older v3 projects did not serialize pages.
    let db = rusqlite::Connection::open(&db_file).unwrap();
    let mut legacy = serde_json::to_value(&registered).unwrap();
    legacy.as_object_mut().unwrap().remove("pages");
    db.execute(
        "UPDATE projects SET payload=?1 WHERE id=?2",
        rusqlite::params![legacy.to_string(), id],
    )
    .unwrap();
    assert!(core.projects().unwrap()[0].pages.is_empty());
    let mut input = local(&registered, "index.HTML");
    input.service_id = Some("ignored-for-html".into());
    let saved = core.save_project_page(input.clone()).unwrap();
    assert_eq!(saved.pages[0].service_id, None);
    input.name = "Updated dashboard".into();
    let refreshed = core.save_project_page(input.clone()).unwrap();
    assert_eq!(refreshed.pages.len(), 1);
    assert_eq!(refreshed.pages[0].id, saved.pages[0].id);
    assert_eq!(refreshed.pages[0].created_at, saved.pages[0].created_at);
    assert_eq!(refreshed.pages[0].name, "Updated dashboard");
    input.id = refreshed.pages[0].id.clone();
    input.description = "Metrics".into();
    fs::write(root.join("second.htm"), "<h1>Report 2</h1>").unwrap();
    input.relative_path = "second.htm".into();
    let expected = core.save_project_page(input).unwrap().pages;
    assert_eq!(expected[0].created_at, saved.pages[0].created_at);
    assert_eq!(expected[0].relative_path, "second.htm");
    assert_eq!(expected[0].description, "Metrics");

    let edited = core
        .edit_project(ProjectEdit {
            id: id.clone(),
            name: "Reports".into(),
            category: "Data".into(),
            default_ide: "CURSOR".into(),
            is_favorite: true,
            repo_url: None,
            custom_links: None,
            homepage_url: None,
        })
        .unwrap();
    assert_eq!(edited[0].pages, expected);
    let mut repeated = registration(&root);
    repeated.name = Some(" Reports 2 ".into());
    repeated.category = Some(" ".into());
    repeated.frameworks = Some(vec![]);
    let repeated = core.register_project(repeated).unwrap();
    assert_eq!(&repeated.candidate.id, id);
    assert_eq!(repeated.candidate.name, "Reports 2");
    assert_eq!(repeated.candidate.project_type, "STATIC");
    assert_eq!(repeated.candidate.frameworks, ["HTML"]);
    assert_eq!(repeated.category, "Data");
    assert_eq!(repeated.created_at, registered.created_at);
    assert_eq!(repeated.default_ide, "CURSOR");
    assert!(repeated.is_favorite);
    assert_eq!(repeated.pages, expected);

    fs::write(
        root.join("package.json"),
        r#"{"scripts":{"dev":"vite"},"devDependencies":{"vite":"*"} }"#,
    )
    .unwrap();
    let scan = core.scan_start(root.to_str().unwrap().into(), 2).unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    let found = loop {
        let status = core.scan_status(&scan).unwrap();
        if status.status != "scanning" {
            assert_eq!(status.status, "completed");
            break status.candidates;
        }
        assert!(Instant::now() < deadline);
        std::thread::sleep(Duration::from_millis(10));
    };
    let rescanned = core
        .import_projects(&scan, found.into_iter().map(|item| item.id).collect())
        .unwrap();
    assert_eq!(rescanned.len(), 1);
    assert_eq!(rescanned[0].pages, expected);
    assert!(!rescanned[0].candidate.evidence.is_empty());
    let repeated = core.register_project(registration(&root)).unwrap();
    assert_eq!(repeated.candidate.evidence, rescanned[0].candidate.evidence);
    assert_eq!(
        repeated.candidate.components,
        rescanned[0].candidate.components
    );
    assert_eq!(repeated.pages, expected);
    assert_eq!(
        db.query_row("PRAGMA user_version", [], |row| row.get::<_, u32>(0))
            .unwrap(),
        3
    );
    drop(core);
    let core = Core::new(&db_file).unwrap();
    assert_eq!(core.projects().unwrap()[0].pages, expected);
    assert!(core.remove_project_page(id, "absent").is_err());
    assert!(core
        .remove_project_page(id, &expected[0].id)
        .unwrap()
        .pages
        .is_empty());
}

#[test]
fn directory_and_html_validation_reject_unsafe_or_invalid_inputs() {
    let temp = TempDir::new().unwrap();
    let root = temp.path().join("project");
    fs::create_dir(&root).unwrap();
    let outside = temp.path().join("outside.html");
    fs::write(&outside, "").unwrap();
    fs::write(root.join("script.txt"), "").unwrap();
    fs::create_dir(root.join("folder.html")).unwrap();
    symlink(&outside, root.join("escape.html")).unwrap();
    symlink(temp.path(), root.join("alias")).unwrap();
    symlink(&root, temp.path().join("linked-project")).unwrap();
    let core = Core::new(&temp.path().join("registry.db")).unwrap();
    for path in ["", "relative", outside.to_str().unwrap()] {
        assert!(
            core.register_project(registration(Path::new(path)))
                .is_err(),
            "{path:?}"
        );
    }
    for name in [
        "missing",
        "linked-project",
        "linked-project/",
        "linked-project/.",
    ] {
        assert!(
            core.register_project(registration(&temp.path().join(name)))
                .is_err(),
            "{name}"
        );
    }
    let mut invalid = registration(&root);
    invalid.project_type = Some("UNSUPPORTED".into());
    assert!(core.register_project(invalid).is_err());
    let mut invalid = registration(&root);
    invalid.frameworks = Some(vec!["x".repeat(41)]);
    assert!(core.register_project(invalid).is_err());
    let project = core.register_project(registration(&root)).unwrap();
    for path in [
        "../outside.html",
        "/tmp/outside.html",
        "alias/outside.html",
        "escape.html",
        "script.txt",
        "folder.html",
        "missing.htm",
        "folder.html//index.htm",
        "./index.htm",
        "folder.html/./index.htm",
        "folder.html/../index.htm",
        "page\\index.html",
        "page\t.html",
        "",
    ] {
        assert!(
            core.save_project_page(local(&project, path)).is_err(),
            "{path:?}"
        );
    }
    assert!(core.projects().unwrap()[0].pages.is_empty());
}

#[test]
fn service_pages_require_unarchived_services_owned_by_the_project_and_enforce_the_limit() {
    let temp = TempDir::new().unwrap();
    let root = temp.path().join("root");
    let other = temp.path().join("other");
    fs::create_dir(&root).unwrap();
    fs::create_dir(&other).unwrap();
    let core = Core::new(&temp.path().join("registry.db")).unwrap();
    let project = core.register_project(registration(&root)).unwrap();
    let other = core.register_project(registration(&other)).unwrap();
    let service = core
        .save_service(ServiceSave {
            definition: ServiceDefinition {
                id: String::new(),
                project_id: project.candidate.id.clone(),
                name: "test".into(),
                runtime_type: "OTHER".into(),
                executable: "/bin/sleep".into(),
                args: vec!["60".into()],
                shell_mode: false,
                working_directory: project.candidate.canonical_path.clone(),
                environment: Default::default(),
                secret_keys: vec![],
                expected_ports: vec![8080],
                dependencies: vec![],
                readiness: Readiness::default(),
                stop_grace_seconds: 1,
                log_limit_kb: 64,
                revision: String::new(),
                created_at: 0,
                updated_at: 0,
            },
            secret_values: Default::default(),
        })
        .unwrap();
    let mut input = local(&other, "/docs");
    input.kind = ProjectPageKind::ServicePath;
    input.service_id = Some(service.id.clone());
    assert!(core.save_project_page(input.clone()).is_err());
    input.project_id = project.candidate.id.clone();
    let saved = core.save_project_page(input.clone()).unwrap();
    assert_eq!(
        saved.pages[0].service_id.as_deref(),
        Some(service.id.as_str())
    );
    for invalid in [
        "docs",
        "//example.test/docs",
        "http://example.test",
        "/\u{1f}",
        "/a b",
    ] {
        let mut bad = input.clone();
        bad.relative_path = invalid.into();
        assert!(core.save_project_page(bad).is_err(), "{invalid:?}");
    }
    for number in 1..32 {
        let mut page = input.clone();
        page.relative_path = format!("/docs?page={number}");
        assert_eq!(
            core.save_project_page(page).unwrap().pages.len(),
            number + 1
        );
    }
    let mut overflow = input.clone();
    overflow.relative_path = "/overflow".into();
    assert!(core.save_project_page(overflow).unwrap_err().contains("32"));
    assert_eq!(
        core.save_project_page(input.clone()).unwrap().pages.len(),
        32
    );
    core.archive_service(&service.id).unwrap();
    assert!(core
        .save_project_page(input)
        .unwrap_err()
        .contains("已归档"));
    assert!(core.service_history(&service.id).unwrap().is_empty());
}
