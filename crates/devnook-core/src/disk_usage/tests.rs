use super::*;
use crate::model::Candidate;
use std::collections::{HashMap, HashSet};
use std::os::unix::fs::symlink;
use tempfile::tempdir;

fn make_project(id: &str, name: &str, root: &Path, last_used_secs: u64) -> Project {
    let canonical = root.canonicalize().unwrap().to_string_lossy().into_owned();
    Project {
        candidate: Candidate {
            id: id.into(),
            name: name.into(),
            root_path: canonical.clone(),
            canonical_path: canonical,
            project_type: "NODE".into(),
            frameworks: vec![],
            build_tools: vec![],
            evidence: vec![],
            is_git: false,
            is_monorepo: false,
            parent_path: None,
            runnable: true,
            needs_review: false,
            imported: true,
            components: vec![],
            boundary: String::new(),
            repo_url: None,
            homepage_url: None,
        },
        repo_manual: None,
        homepage_manual: None,
        default_ide: "VSCODE".into(),
        is_favorite: false,
        category: String::new(),
        created_at: last_used_secs,
        updated_at: last_used_secs,
        pages: vec![],
        custom_links: vec![],
        last_used_ms: Some(last_used_secs * 1000),
    }
}

fn write_bytes(path: &Path, len: usize) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, vec![b'x'; len]).unwrap();
}

#[test]
fn scan_classifies_safe_protected_and_symlinks() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("demo");
    let outside = dir.path().join("outside");
    write_bytes(&root.join(".tmp/old-check/a.png"), 2048);
    write_bytes(&root.join(".tmp/handoffs/note.md"), 128);
    write_bytes(&root.join(".tmp/goals/list.md"), 256);
    write_bytes(&root.join(".deriveddata/Build/out.bin"), 4096);
    write_bytes(&root.join(".next/cache/chunk.js"), 1024);
    write_bytes(&outside.join("secret.txt"), 512);
    symlink(&outside, root.join(".tmp/link-out")).unwrap();

    let now = 2_000_000_000u64;
    let project = make_project("p1", "Demo", &root, now - 10 * SECONDS_PER_DAY);
    let report = scan_projects(&[project], &HashSet::new(), false, None, now);

    assert_eq!(report.project_count, 1);
    assert_eq!(report.scanned_projects_with_items, 1);
    // Symlink `.tmp/link-out` must be ignored.
    assert!(!report
        .items
        .iter()
        .any(|i| i.relative_path == ".tmp/link-out"));

    let by_rel: HashMap<_, _> = report
        .items
        .iter()
        .map(|i| (i.relative_path.as_str(), i))
        .collect();
    assert_eq!(by_rel[".tmp/old-check"].safety, CleanupSafety::Safe);
    assert_eq!(by_rel[".deriveddata"].safety, CleanupSafety::Safe);
    assert_eq!(by_rel[".next/cache"].safety, CleanupSafety::Safe);
    assert_eq!(by_rel[".tmp/handoffs"].safety, CleanupSafety::Protected);
    assert_eq!(by_rel[".tmp/goals"].safety, CleanupSafety::Protected);
    assert_eq!(by_rel[".tmp/old-check"].idle_days, 10);
    assert_eq!(report.reclaimable_bytes, 2048 + 4096 + 1024);
    assert_eq!(report.protected_bytes, 128 + 256);
}

#[test]
fn scan_blocks_running_projects_and_git_tracked_tmp() {
    let dir = tempdir().unwrap();
    let running_root = dir.path().join("running-app");
    let git_root = dir.path().join("git-app");
    write_bytes(&running_root.join(".tmp/task-a/file.bin"), 1000);
    write_bytes(&git_root.join(".tmp/tracked/keep.txt"), 500);
    write_bytes(&git_root.join(".tmp/untracked/drop.txt"), 700);

    // Initialize a real git repo to verify tracked protection.
    assert!(Command::new("git")
        .args(["init", "-q"])
        .current_dir(&git_root)
        .status()
        .unwrap()
        .success());
    assert!(Command::new("git")
        .args(["add", "-f", ".tmp/tracked/keep.txt"])
        .current_dir(&git_root)
        .status()
        .unwrap()
        .success());

    let now = 2_000_000_000u64;
    let p_run = make_project("p-run", "Running", &running_root, now);
    let p_git = make_project("p-git", "GitApp", &git_root, now);
    let mut active = HashSet::new();
    active.insert("p-run".to_owned());

    let report = scan_projects(&[p_run, p_git], &active, false, None, now);
    let by_rel: HashMap<_, _> = report
        .items
        .iter()
        .map(|i| (i.relative_path.as_str(), i))
        .collect();
    assert_eq!(by_rel[".tmp/task-a"].safety, CleanupSafety::Running);
    assert_eq!(by_rel[".tmp/tracked"].safety, CleanupSafety::Tracked);
    assert_eq!(by_rel[".tmp/untracked"].safety, CleanupSafety::Safe);
    assert_eq!(report.reclaimable_bytes, 700);
}

#[test]
fn preview_and_execute_trash_validates_state_and_protects_handoffs() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("proj");
    write_bytes(&root.join(".tmp/old/a.bin"), 1024);
    write_bytes(&root.join(".tmp/changed/b.bin"), 2048);
    write_bytes(&root.join(".tmp/handoffs/h.md"), 128);

    let now = 2_000_000_000u64;
    let project = make_project("p1", "Proj", &root, now - 5 * SECONDS_PER_DAY);
    let report = scan_projects(
        std::slice::from_ref(&project),
        &HashSet::new(),
        false,
        None,
        now,
    );
    let old_id = report
        .items
        .iter()
        .find(|i| i.relative_path == ".tmp/old")
        .unwrap()
        .id
        .clone();
    let changed_id = report
        .items
        .iter()
        .find(|i| i.relative_path == ".tmp/changed")
        .unwrap()
        .id
        .clone();
    let handoff_id = report
        .items
        .iter()
        .find(|i| i.relative_path == ".tmp/handoffs")
        .unwrap()
        .id
        .clone();

    // Protected item must be rejected during preview.
    let err = prepare_cleanup_with(
        std::slice::from_ref(&project),
        &HashSet::new(),
        &[handoff_id],
        None,
        now,
    )
    .unwrap_err();
    assert!(err.contains("受保护"));

    // Valid preview for two safe items.
    let (preview, stored) = prepare_cleanup_with(
        std::slice::from_ref(&project),
        &HashSet::new(),
        &[old_id.clone(), changed_id.clone()],
        Some(VolumeInfo {
            mount_point: "/System/Volumes/Data".into(),
            total_bytes: 1000,
            used_bytes: 900,
            available_bytes: 100,
            low_space: true,
        }),
        now,
    )
    .unwrap();
    assert_eq!(preview.mode, "trash");
    assert_eq!(preview.total_logical_bytes, 3072);

    // Mutate one directory after preview so it gets skipped on execution.
    std::thread::sleep(std::time::Duration::from_millis(20));
    write_bytes(&root.join(".tmp/changed/new.bin"), 64);

    let trashed = std::cell::RefCell::new(Vec::<PathBuf>::new());
    let result = execute_cleanup_with(
        stored,
        &HashSet::new(),
        now + 10,
        &|path| {
            trashed.borrow_mut().push(path.to_path_buf());
            fs::remove_dir_all(path).map_err(|e| e.to_string())
        },
        &|| {
            Some(VolumeInfo {
                mount_point: "/System/Volumes/Data".into(),
                total_bytes: 1000,
                used_bytes: 800,
                available_bytes: 200,
                low_space: false,
            })
        },
    )
    .unwrap();

    assert_eq!(result.trashed_count, 1);
    assert_eq!(result.skipped_count, 1);
    assert_eq!(result.failed_count, 0);
    assert_eq!(result.logical_trashed_bytes, 1024);
    assert_eq!(result.available_before_bytes, Some(100));
    assert_eq!(result.available_after_bytes, Some(200));
    assert_eq!(trashed.borrow().len(), 1);
    assert!(trashed.borrow()[0].ends_with(".tmp/old"));
    assert!(root.join(".tmp/changed").exists());
    assert!(root.join(".tmp/handoffs/h.md").exists());
}

#[test]
fn prepare_from_cached_checks_only_selected_and_blocks_protected() {
    let dir = tempdir().unwrap();
    let root = dir.path().join("proj-cache");
    write_bytes(&root.join(".tmp/target-a/a.bin"), 4096);
    write_bytes(&root.join(".tmp/handoffs/h.md"), 64);

    let now = 2_000_000_000u64;
    let project = make_project("p1", "ProjCache", &root, now);
    let report = scan_projects(&[project], &HashSet::new(), false, None, now);
    let target = report
        .items
        .iter()
        .find(|i| i.relative_path == ".tmp/target-a")
        .unwrap()
        .clone();
    let handoff = report
        .items
        .iter()
        .find(|i| i.relative_path == ".tmp/handoffs")
        .unwrap()
        .clone();

    let (preview, _) = prepare_from_cached(
        &[target.clone()],
        &HashSet::new(),
        &[target.id.clone(), target.id],
        None,
        now,
    )
    .unwrap();
    assert_eq!(preview.items.len(), 1);
    assert_eq!(preview.total_logical_bytes, 4096);

    let err = prepare_from_cached(
        &[handoff.clone()],
        &HashSet::new(),
        &[handoff.id],
        None,
        now,
    )
    .unwrap_err();
    assert!(err.contains("受保护"));
}
