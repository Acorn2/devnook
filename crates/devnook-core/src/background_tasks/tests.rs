use super::*;
use chrono::TimeZone;
use serde_json::json;
use std::os::unix::fs::symlink;

fn friday() -> DateTime<Local> {
    Local.with_ymd_and_hms(2026, 12, 11, 9, 0, 0).unwrap()
}
fn project(path: &Path, id: &str) -> Project {
    serde_json::from_value(json!({"id":id,"name":id,"canonical_path":path,"root_path":path,"project_type":"Python",
      "frameworks":[],"build_tools":[],"evidence":[],"is_git":false,"is_monorepo":false,"runnable":true,
      "needs_review":false,"imported":true,"default_ide":"DEFAULT","is_favorite":false,"category":"","created_at":0,"updated_at":0})).unwrap()
}

#[test]
fn discovers_both_formats_without_evaluating_arguments() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap();
    let dir = root.join("test project");
    fs::create_dir(&dir).unwrap();
    let projects = [project(&root, "outer"), project(&dir, "inner")];
    let value = json!({
        "Label":"local.weekly","WorkingDirectory":dir,
        "ProgramArguments":["/usr/bin/env","TOKEN=private-marker","python3","backup.py","--key","private-marker"],
        "EnvironmentVariables":{"PASSWORD":"private-marker"},
        "StartCalendarInterval":[{"Hour":8,"Minute":0,"Weekday":1},{"Hour":9,"Minute":15}],
        "StartInterval":300,"RunAtLoad":true,"KeepAlive":{"SuccessfulExit":false}
    });
    plist::to_file_binary(dir.join("a.plist"), &value).unwrap();
    plist::to_file_xml(dir.join("b.plist"), &value).unwrap();
    let mut inv = Inventory::default();
    inv.directory(Source::User, &dir, &projects, friday());
    assert_eq!(inv.tasks.len(), 2);
    for task in &inv.tasks {
        assert_eq!(task.command.as_deref(), Some("python3 backup.py …"));
        assert_eq!(task.project_id.as_deref(), Some("inner"));
        assert_eq!(task.issues, [Issue::MissingScript]);
        assert_eq!(task.triggers.len(), 5);
        assert!(
            matches!(&task.triggers[1],Trigger::Calendar{expression,..} if expression=="0 8 * * 1")
        );
    }
    assert!(!serde_json::to_string(&inv)
        .unwrap()
        .contains("private-marker"));
    inv.attach_status(Some("PID\tStatus\tLabel\n123\t0\tlocal.weekly\n"));
    assert!(inv
        .tasks
        .iter()
        .all(|t| t.issues.contains(&Issue::Duplicate) && t.pid.is_none()));
}

#[test]
fn skips_links_oversized_files_and_unsafe_reveal_paths() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap();
    fs::write(dir.join("bad.plist"), b"broken").unwrap();
    fs::write(dir.join("big.plist"), vec![0; MAX_FILE as usize + 1]).unwrap();
    symlink(dir.join("bad.plist"), dir.join("linked.plist")).unwrap();
    symlink(&dir, dir.join("alias")).unwrap();
    let mut inv = Inventory::default();
    inv.directory(Source::User, &dir, &[], friday());
    inv.directory(Source::Shared, &dir.join("alias"), &[], friday());
    inv.directory(Source::Daemon, &dir.join("absent"), &[], friday());
    assert_eq!(inv.incomplete, [Source::User, Source::Shared]);
    assert_eq!(inv.tasks.len(), 1);
    assert_eq!(inv.tasks[0].issues, [Issue::Invalid]);
    for name in [
        "../bad.plist",
        "/bad.plist",
        "linked.plist",
        ".env.plist",
        "bad.txt",
        "alias/bad.plist",
    ] {
        assert!(checked_file(&dir, name).is_none());
    }
    assert!(checked_file(&dir, "bad.plist").is_some());
    assert!(Source::Cron.directory().is_none());
}

#[test]
fn cron_ignores_environment_and_preserves_source_line_and_local_time() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap();
    let mut inv = Inventory::default();
    let input=format!("# hi\nMAILTO = private-marker\n\n0 8 * * 1-5 cd '{}' && node job.js --token private-marker >> log\n@reboot sh -c 'echo private-marker'\n*/10 * * * * /bin/echo private-marker%private-marker\n90 * * * * private-marker",dir.display());
    inv.cron(&input, &[project(&dir, "job")], friday());
    assert_eq!(inv.tasks.len(), 4);
    let job = &inv.tasks[0];
    assert_eq!(job.line, Some(4));
    assert_eq!(job.project_name.as_deref(), Some("job"));
    assert_eq!(job.issues, [Issue::MissingScript]);
    let monday = Local
        .with_ymd_and_hms(2026, 12, 14, 8, 0, 0)
        .unwrap()
        .timestamp_millis();
    assert!(matches!(job.triggers[0],Trigger::Calendar{next:Some(n),..} if n==monday));
    assert!(matches!(inv.tasks[1].triggers[0], Trigger::Reboot));
    assert!(inv.tasks[1].issues.is_empty());
    assert!(
        matches!(inv.tasks[2].triggers[0],Trigger::Calendar{next:Some(n),..} if n==friday().timestamp_millis()+600000)
    );
    assert_eq!(inv.tasks[3].issues, [Issue::InvalidSchedule]);
    assert!(!serde_json::to_string(&inv)
        .unwrap()
        .contains("private-marker"));
}

#[test]
fn launch_status_is_domain_scoped_and_failures_are_unknown() {
    let mut inv = Inventory::default();
    for (source, label) in [
        (Source::User, "app"),
        (Source::Daemon, "app"),
        (Source::Shared, "idle"),
        (Source::User, "other"),
    ] {
        let mut task = Task::new(source, None, None);
        task.label = Some(label.to_owned());
        inv.tasks.push(task);
    }
    assert!(parse_listing("malformed").is_none());
    inv.attach_status(None);
    assert!(inv.status_unavailable && inv.tasks.iter().all(|t| t.loaded.is_none()));
    inv.attach_status(Some("PID\tStatus\tLabel\n49\t0\tapp\n-\t-15\tidle\n"));
    assert_eq!(inv.tasks[0].pid, Some(49));
    assert!(inv.tasks[1].pid.is_none() && inv.tasks[1].loaded.is_none());
    assert_eq!(inv.tasks[2].issues, [Issue::Exit]);
    assert_eq!(inv.tasks[2].loaded, Some(true));
    assert_eq!(inv.tasks[3].loaded, Some(false));
}

#[test]
fn does_not_infer_script_from_shell_code_or_dynamic_paths() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap();
    let mut inv = Inventory::default();
    inv.cron(&format!("@daily python -c 'private-marker.py'\n@hourly node $HOME/private-marker.js\n@weekly {}/missing\n@monthly cd '{}/missing' && pnpm run job",dir.display(),dir.display()),&[],friday());
    assert!(inv.tasks[0].issues.is_empty() && inv.tasks[1].issues.is_empty());
    assert!(!serde_json::to_string(&inv)
        .unwrap()
        .contains("private-marker"));
    assert_eq!(inv.tasks[2].issues, [Issue::MissingExecutable]);
    assert_eq!(inv.tasks[3].issues, [Issue::MissingDirectory]);
}

#[test]
fn calendar_supports_lists_names_and_sunday_alias_and_rejects_bad_ranges() {
    for pattern in [
        "0 8 * * 0,7",
        "0 8 * DEC sun",
        "0 8 13 * MON",
        "0 8 13,20 * *",
    ] {
        let (Trigger::Calendar { next, .. }, _) =
            schedule::cron_line(&format!("{pattern} cmd"), friday()).unwrap()
        else {
            panic!()
        };
        assert_eq!(
            next,
            Some(
                Local
                    .with_ymd_and_hms(2026, 12, 13, 8, 0, 0)
                    .unwrap()
                    .timestamp_millis()
            )
        );
    }
    for pattern in [
        "*/0 * * * * cmd",
        "* 24 * * * cmd",
        "@missing cmd",
        "* * * * *",
        "0 0 * * 5-2 cmd",
    ] {
        assert!(schedule::cron_line(pattern, friday()).is_none());
    }
}

#[test]
fn shell_wrappers_only_expose_resolved_static_operands() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path().canonicalize().unwrap();
    let mut data = vec![];
    plist::to_writer_xml(&mut data,&json!({"Label":"local.script","ProgramArguments":["/bin/zsh","-lc",format!("cd '{}' && python3 jobs/sync.py --key private-marker > out",dir.display())]})).unwrap();
    let mut task = Task::new(Source::User, None, None);
    parse_plist(&mut task, &data, &[project(&dir, "tools")], friday());
    assert_eq!(task.project_id.as_deref(), Some("tools"));
    assert_eq!(task.issues, [Issue::MissingScript]);
    assert_eq!(
        task.command.as_deref(),
        Some("zsh -lc … → python3 jobs/sync.py …")
    );
    assert!(!serde_json::to_string(&task)
        .unwrap()
        .contains("private-marker"));
}

#[test]
fn oversized_nesting_and_expanded_binary_data_are_rejected() {
    let xml = format!(
        "<plist><dict><key>a</key>{}{}{}</dict></plist>",
        "<array>".repeat(60),
        "<true/>",
        "</array>".repeat(60)
    );
    assert!(bounded_plist(xml.as_bytes()).is_none());
    let mut bytes = vec![];
    plist::to_writer_binary(&mut bytes, &vec!["x".repeat(8192); 300]).unwrap();
    assert!(bounded_plist(&bytes).is_none());
}

#[test]
fn inventory_keeps_partial_results_and_orders_issues_first() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap();
    let dir = |source| Some(root.join(format!("{source:?}")));
    for source in [Source::User, Source::Shared, Source::Daemon] {
        let folder = dir(source).unwrap();
        fs::create_dir(&folder).unwrap();
        plist::to_file_xml(
            folder.join("job.plist"),
            &json!({
                "Label":format!("local.{source:?}"),"Program":"/bin/sh","RunAtLoad":true
            }),
        )
        .unwrap();
    }
    let inv = Inventory::collect(
        &[],
        friday(),
        dir,
        None,
        Some("PID\tStatus\tLabel\n-\t1\tlocal.User\n"),
    );
    assert_eq!(inv.tasks.len(), 3);
    assert_eq!(inv.incomplete, [Source::Cron]);
    assert_eq!(inv.tasks[0].issues, [Issue::Exit]);
    assert_eq!(inv.tasks[0].source, Source::User);
    let snapshot = Inventory::collect(&[], friday(), dir, Some("@daily python3 job.py"), None);
    let ui = serde_json::to_value(&snapshot).unwrap();
    assert_eq!(ui["tasks"].as_array().unwrap().len(), 4);
    assert_eq!(ui["status_unavailable"], true);
    assert_eq!(ui["incomplete"], json!([]));
    assert!(snapshot.tasks.iter().all(|task| task.loaded.is_none()));
    assert!(ui["tasks"]
        .as_array()
        .unwrap()
        .iter()
        .any(|task| task["source"] == "cron" && task["triggers"][0]["kind"] == "calendar"));
}
