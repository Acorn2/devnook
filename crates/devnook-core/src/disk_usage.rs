//! On-demand developer workspace disk usage inspection and safe Trash cleanup.
//! Only inspects registered project roots, never follows symlinks, never reads `.env`,
//! never deletes git-tracked files, and defaults exclusively to moving targets to Trash.

use crate::{ipc::CoreClient, model::Project, service_model::ServiceView};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    ffi::CString,
    fs, io,
    path::{Component, Path, PathBuf},
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const LOW_SPACE_BYTES: u64 = 50 * 1024 * 1024 * 1024; // 50 GiB
const LOW_SPACE_PERCENT: u64 = 10;
const MAX_ENTRIES_PER_ITEM: u64 = 80_000;
const MAX_ENTRIES_PER_PROJECT: u64 = 120_000;
const MAX_ENTRIES_TOTAL: u64 = 1_500_000;
const MAX_DEPTH_PER_ITEM: usize = 32;
const PREVIEW_TTL_SECONDS: u64 = 600;
const PROTECTED_TMP_NAMES: &[&str] = &["handoffs", "goals", "toolchain"];
const SECONDS_PER_DAY: u64 = 86_400;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct VolumeInfo {
    pub mount_point: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub low_space: bool,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CleanupCategory {
    TmpTask,
    DerivedData,
    NextCache,
    ProtectedTmp,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CleanupSafety {
    Safe,
    Running,
    Tracked,
    Protected,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct DiskItem {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub project_path: String,
    pub relative_path: String,
    pub full_path: String,
    pub category: CleanupCategory,
    pub safety: CleanupSafety,
    pub logical_bytes: u64,
    pub file_count: u64,
    pub modified_at: u64,
    pub project_last_used_at: u64,
    pub idle_days: u64,
    pub stale_days: u64,
    pub truncated: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DiskReport {
    pub volume: Option<VolumeInfo>,
    pub items: Vec<DiskItem>,
    pub reclaimable_bytes: u64,
    pub protected_bytes: u64,
    pub project_count: usize,
    pub scanned_projects_with_items: usize,
    pub scanned_at: u64,
    pub incomplete: bool,
    #[serde(default)]
    pub running_status_unavailable: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CleanupPreview {
    pub token: String,
    pub expires_at: u64,
    pub items: Vec<DiskItem>,
    pub total_logical_bytes: u64,
    pub available_before_bytes: Option<u64>,
    pub mode: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CleanupStatus {
    Trashed,
    Skipped,
    Failed,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CleanupEntryResult {
    pub id: String,
    pub project_name: String,
    pub relative_path: String,
    pub status: CleanupStatus,
    pub logical_bytes: u64,
    pub reason: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CleanupResult {
    pub results: Vec<CleanupEntryResult>,
    pub trashed_count: usize,
    pub skipped_count: usize,
    pub failed_count: usize,
    pub logical_trashed_bytes: u64,
    pub available_before_bytes: Option<u64>,
    pub available_after_bytes: Option<u64>,
    pub volume_after: Option<VolumeInfo>,
}

#[derive(Clone, Debug)]
pub(crate) struct StoredPreview {
    pub expires_at: u64,
    pub available_before_bytes: Option<u64>,
    pub items: Vec<DiskItem>,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn system_time_secs(t: io::Result<SystemTime>) -> u64 {
    t.ok()
        .and_then(|v| v.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn stable_id(project_id: &str, relative_path: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(project_id.as_bytes());
    hasher.update(b"\0");
    hasher.update(relative_path.as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(16);
    for b in &digest[..8] {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

pub fn volume_info() -> Option<VolumeInfo> {
    let candidates = ["/System/Volumes/Data", "/"];
    for mount in candidates {
        if Path::new(mount).exists() {
            if let Some(info) = statvfs_info(mount) {
                return Some(info);
            }
        }
    }
    None
}

fn statvfs_info(mount: &str) -> Option<VolumeInfo> {
    let c_path = CString::new(mount).ok()?;
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    let rc = unsafe { libc::statvfs(c_path.as_ptr(), &mut stat) };
    if rc != 0 {
        return None;
    }
    let block_size = stat.f_frsize as u64;
    if block_size == 0 {
        return None;
    }
    let total_bytes = (stat.f_blocks as u64).saturating_mul(block_size);
    let available_bytes = (stat.f_bavail as u64).saturating_mul(block_size);
    let free_bytes = (stat.f_bfree as u64).saturating_mul(block_size);
    let used_bytes = total_bytes.saturating_sub(free_bytes);
    let low_by_abs = available_bytes < LOW_SPACE_BYTES;
    let low_by_pct = total_bytes > 0
        && available_bytes.saturating_mul(100) < total_bytes.saturating_mul(LOW_SPACE_PERCENT);
    Some(VolumeInfo {
        mount_point: mount.to_owned(),
        total_bytes,
        used_bytes,
        available_bytes,
        low_space: low_by_abs || low_by_pct,
    })
}

fn validate_relative_target(rel: &str) -> Option<CleanupCategory> {
    let path = Path::new(rel);
    if path.is_absolute() {
        return None;
    }
    let mut parts = Vec::new();
    for comp in path.components() {
        match comp {
            Component::Normal(s) => parts.push(s.to_str()?),
            _ => return None,
        }
    }
    match parts.as_slice() {
        [".tmp", name] => {
            if name.is_empty() || name.chars().any(char::is_control) {
                return None;
            }
            if PROTECTED_TMP_NAMES.contains(name) {
                Some(CleanupCategory::ProtectedTmp)
            } else {
                Some(CleanupCategory::TmpTask)
            }
        }
        [".deriveddata"] => Some(CleanupCategory::DerivedData),
        [".next", "cache"] => Some(CleanupCategory::NextCache),
        _ => None,
    }
}

fn is_real_non_symlink_inside(root: &Path, target: &Path) -> Result<(PathBuf, PathBuf), String> {
    let root_meta = fs::symlink_metadata(root).map_err(|_| "项目目录不可访问")?;
    if !root_meta.is_dir() || root_meta.file_type().is_symlink() {
        return Err("项目目录无效或为符号链接".into());
    }
    let canonical_root = root.canonicalize().map_err(|_| "无法解析项目真实路径")?;

    // Check every segment from root to target to reject intermediate symlinks.
    let rel = target
        .strip_prefix(root)
        .map_err(|_| "目标路径不在项目目录内")?;
    let mut cursor = root.to_path_buf();
    let mut saw_segment = false;
    for comp in rel.components() {
        match comp {
            Component::Normal(seg) => {
                saw_segment = true;
                cursor.push(seg);
                let meta = fs::symlink_metadata(&cursor).map_err(|_| "目标已不存在")?;
                if meta.file_type().is_symlink() {
                    return Err("拒绝操作符号链接".into());
                }
            }
            _ => return Err("目标路径包含非法片段".into()),
        }
    }
    if !saw_segment {
        return Err("拒绝操作项目根目录本身".into());
    }
    let canonical_target = cursor.canonicalize().map_err(|_| "无法解析目标真实路径")?;
    if canonical_target == canonical_root || !canonical_target.starts_with(&canonical_root) {
        return Err("目标越出项目目录边界".into());
    }
    Ok((canonical_root, canonical_target))
}

fn git_tracked_targets(project_root: &Path) -> HashSet<String> {
    let mut tracked = HashSet::new();
    if !project_root.join(".git").exists() {
        return tracked;
    }
    let Ok(output) = Command::new("git")
        .arg("-C")
        .arg(project_root)
        .arg("ls-files")
        .arg("-z")
        .arg("--")
        .arg(".tmp")
        .arg(".deriveddata")
        .arg(".next/cache")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
    else {
        return tracked;
    };
    if !output.status.success() {
        return tracked;
    }
    for raw in output.stdout.split(|b| *b == 0) {
        if raw.is_empty() {
            continue;
        }
        let Ok(rel) = std::str::from_utf8(raw) else {
            continue;
        };
        let mut parts = rel.split('/');
        match (parts.next(), parts.next()) {
            (Some(".tmp"), Some(name)) if !name.is_empty() => {
                tracked.insert(format!(".tmp/{name}"));
            }
            (Some(".deriveddata"), _) => {
                tracked.insert(".deriveddata".to_owned());
            }
            (Some(".next"), Some("cache")) => {
                tracked.insert(".next/cache".to_owned());
            }
            _ => {}
        }
    }
    tracked
}

fn has_git_tracked_files(project_root: &Path, relative_path: &str) -> bool {
    if !project_root.join(".git").exists() {
        return false;
    }
    let Ok(output) = Command::new("git")
        .arg("-C")
        .arg(project_root)
        .arg("ls-files")
        .arg("--error-unmatch")
        .arg("--")
        .arg(relative_path)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
    else {
        return false;
    };
    output.status.success() && !output.stdout.is_empty()
}

struct SizeStats {
    logical_bytes: u64,
    file_count: u64,
    modified_at: u64,
    truncated: bool,
}

fn measure_entry(
    path: &Path,
    remaining_project: &mut u64,
    remaining_total: &mut u64,
) -> Option<SizeStats> {
    let meta = fs::symlink_metadata(path).ok()?;
    if meta.file_type().is_symlink() {
        return None;
    }
    let mut stats = SizeStats {
        logical_bytes: 0,
        file_count: 0,
        modified_at: system_time_secs(meta.modified()),
        truncated: false,
    };
    if meta.is_file() {
        stats.logical_bytes = meta.len();
        stats.file_count = 1;
        *remaining_project = remaining_project.saturating_sub(1);
        *remaining_total = remaining_total.saturating_sub(1);
        return Some(stats);
    }
    if !meta.is_dir() {
        return None;
    }
    let mut stack = vec![(path.to_path_buf(), 0usize)];
    let mut visited = 0u64;
    while let Some((dir, depth)) = stack.pop() {
        if visited >= MAX_ENTRIES_PER_ITEM || *remaining_project == 0 || *remaining_total == 0 {
            stats.truncated = true;
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if visited >= MAX_ENTRIES_PER_ITEM || *remaining_project == 0 || *remaining_total == 0 {
                stats.truncated = true;
                break;
            }
            let entry_path = entry.path();
            let Ok(m) = fs::symlink_metadata(&entry_path) else {
                continue;
            };
            if m.file_type().is_symlink() {
                continue;
            }
            visited += 1;
            *remaining_project = remaining_project.saturating_sub(1);
            *remaining_total = remaining_total.saturating_sub(1);
            let mtime = system_time_secs(m.modified());
            if mtime > stats.modified_at {
                stats.modified_at = mtime;
            }
            if m.is_file() {
                stats.logical_bytes = stats.logical_bytes.saturating_add(m.len());
                stats.file_count = stats.file_count.saturating_add(1);
            } else if m.is_dir() && depth < MAX_DEPTH_PER_ITEM {
                stack.push((entry_path, depth + 1));
            }
        }
    }
    Some(stats)
}

fn active_project_ids(services: &[ServiceView]) -> HashSet<String> {
    services
        .iter()
        .filter(|s| s.current_run.as_ref().is_some_and(|r| r.state.active()))
        .map(|s| s.definition.project_id.clone())
        .collect()
}

fn project_last_used_secs(project: &Project) -> u64 {
    project
        .last_used_ms
        .map(|ms| ms / 1000)
        .filter(|secs| *secs > 0)
        .unwrap_or(project.updated_at)
}

fn collect_candidates_in_project(project_root: &Path) -> Vec<(String, CleanupCategory)> {
    let mut found = Vec::new();
    let tmp_dir = project_root.join(".tmp");
    if let Ok(meta) = fs::symlink_metadata(&tmp_dir) {
        if meta.is_dir() && !meta.file_type().is_symlink() {
            if let Ok(entries) = fs::read_dir(&tmp_dir) {
                let mut names: Vec<String> = entries
                    .flatten()
                    .filter_map(|e| e.file_name().into_string().ok())
                    .collect();
                names.sort();
                for name in names {
                    if name == ".DS_Store" {
                        continue;
                    }
                    let rel = format!(".tmp/{name}");
                    if let Some(cat) = validate_relative_target(&rel) {
                        found.push((rel, cat));
                    }
                }
            }
        }
    }
    for fixed in [".deriveddata", ".next/cache"] {
        let p = project_root.join(fixed);
        if let Ok(meta) = fs::symlink_metadata(&p) {
            if !meta.file_type().is_symlink() {
                if let Some(cat) = validate_relative_target(fixed) {
                    found.push((fixed.to_owned(), cat));
                }
            }
        }
    }
    found
}

pub fn scan_projects(
    projects: &[Project],
    active_projects: &HashSet<String>,
    running_status_unavailable: bool,
    volume: Option<VolumeInfo>,
    now: u64,
) -> DiskReport {
    let mut remaining_total = MAX_ENTRIES_TOTAL;
    let mut items = Vec::new();
    let mut projects_with_items = HashSet::new();
    let mut incomplete = false;

    for project in projects {
        let root = Path::new(&project.candidate.canonical_path);
        let Ok(root_meta) = fs::symlink_metadata(root) else {
            continue;
        };
        if !root_meta.is_dir() || root_meta.file_type().is_symlink() {
            continue;
        }
        let last_used = project_last_used_secs(project);
        let idle_days = now.saturating_sub(last_used) / SECONDS_PER_DAY;
        let project_running = active_projects.contains(&project.candidate.id);
        let candidates = collect_candidates_in_project(root);
        if candidates.is_empty() {
            continue;
        }
        // Query git tracked entries once per project instead of once per directory.
        let tracked = git_tracked_targets(root);
        let mut remaining_project = MAX_ENTRIES_PER_PROJECT;

        for (rel, category) in candidates {
            if remaining_total == 0 {
                incomplete = true;
                break;
            }
            if remaining_project == 0 {
                incomplete = true;
                break;
            }
            let target = root.join(&rel);
            let Ok((_, canonical_target)) = is_real_non_symlink_inside(root, &target) else {
                continue;
            };
            let Some(stats) = measure_entry(
                &canonical_target,
                &mut remaining_project,
                &mut remaining_total,
            ) else {
                continue;
            };
            if stats.truncated {
                incomplete = true;
            }
            let safety = if category == CleanupCategory::ProtectedTmp {
                CleanupSafety::Protected
            } else if project_running {
                CleanupSafety::Running
            } else if tracked.contains(&rel) {
                CleanupSafety::Tracked
            } else {
                CleanupSafety::Safe
            };
            let stale_days = now.saturating_sub(stats.modified_at) / SECONDS_PER_DAY;
            projects_with_items.insert(project.candidate.id.clone());
            items.push(DiskItem {
                id: stable_id(&project.candidate.id, &rel),
                project_id: project.candidate.id.clone(),
                project_name: project.candidate.name.clone(),
                project_path: project.candidate.canonical_path.clone(),
                relative_path: rel,
                full_path: canonical_target.to_string_lossy().into_owned(),
                category,
                safety,
                logical_bytes: stats.logical_bytes,
                file_count: stats.file_count,
                modified_at: stats.modified_at,
                project_last_used_at: last_used,
                idle_days,
                stale_days,
                truncated: stats.truncated,
            });
        }
    }

    items.sort_by(|a, b| {
        b.logical_bytes
            .cmp(&a.logical_bytes)
            .then_with(|| a.project_name.cmp(&b.project_name))
            .then_with(|| a.relative_path.cmp(&b.relative_path))
    });

    let reclaimable_bytes = items
        .iter()
        .filter(|i| i.safety == CleanupSafety::Safe)
        .map(|i| i.logical_bytes)
        .sum();
    let protected_bytes = items
        .iter()
        .filter(|i| i.safety != CleanupSafety::Safe)
        .map(|i| i.logical_bytes)
        .sum();

    DiskReport {
        volume,
        items,
        reclaimable_bytes,
        protected_bytes,
        project_count: projects.len(),
        scanned_projects_with_items: projects_with_items.len(),
        scanned_at: now,
        incomplete,
        running_status_unavailable,
    }
}

pub(crate) fn prepare_from_cached(
    cached: &[DiskItem],
    active_projects: &HashSet<String>,
    selected_ids: &[String],
    volume: Option<VolumeInfo>,
    now: u64,
) -> Result<(CleanupPreview, StoredPreview), String> {
    if selected_ids.is_empty() {
        return Err("请至少选择一项要清理的目录".into());
    }
    let want: HashSet<&str> = selected_ids.iter().map(|s| s.as_str()).collect();
    let mut selected = Vec::new();
    for cached_item in cached {
        if !want.contains(cached_item.id.as_str()) {
            continue;
        }
        let Some(category) = validate_relative_target(&cached_item.relative_path) else {
            return Err(format!(
                "{} / {}：路径不在允许的白名单规则内",
                cached_item.project_name, cached_item.relative_path
            ));
        };
        if category == CleanupCategory::ProtectedTmp {
            return Err(format!(
                "{} / {}：受保护目录（handoffs/goals/toolchain）不能清理",
                cached_item.project_name, cached_item.relative_path
            ));
        }
        if active_projects.contains(&cached_item.project_id) {
            return Err(format!(
                "{} / {}：所属项目有运行中的托管服务，已阻断",
                cached_item.project_name, cached_item.relative_path
            ));
        }
        let root = Path::new(&cached_item.project_path);
        let target = root.join(&cached_item.relative_path);
        let (_, canonical_target) = is_real_non_symlink_inside(root, &target).map_err(|e| {
            format!(
                "{} / {}：{}",
                cached_item.project_name, cached_item.relative_path, e
            )
        })?;
        if has_git_tracked_files(root, &cached_item.relative_path) {
            return Err(format!(
                "{} / {}：包含 Git 已追踪文件，已阻断",
                cached_item.project_name, cached_item.relative_path
            ));
        }
        let mut proj_budget = MAX_ENTRIES_PER_PROJECT;
        let mut total_budget = MAX_ENTRIES_PER_ITEM;
        let stats = measure_entry(&canonical_target, &mut proj_budget, &mut total_budget)
            .ok_or_else(|| {
                format!(
                    "{} / {}：无法读取目标目录",
                    cached_item.project_name, cached_item.relative_path
                )
            })?;
        let mut item = cached_item.clone();
        item.full_path = canonical_target.to_string_lossy().into_owned();
        item.category = category;
        item.safety = CleanupSafety::Safe;
        item.logical_bytes = stats.logical_bytes;
        item.file_count = stats.file_count;
        item.modified_at = stats.modified_at;
        item.stale_days = now.saturating_sub(stats.modified_at) / SECONDS_PER_DAY;
        item.truncated = stats.truncated;
        selected.push(item);
    }
    if selected.is_empty() {
        return Err("未找到匹配的可清理项，请重新扫描".into());
    }
    selected.sort_by(|a, b| b.logical_bytes.cmp(&a.logical_bytes));
    let total_logical_bytes = selected.iter().map(|i| i.logical_bytes).sum();
    let token = Uuid::new_v4().to_string();
    let expires_at = now.saturating_add(PREVIEW_TTL_SECONDS);
    let available_before_bytes = volume.map(|v| v.available_bytes);
    let preview = CleanupPreview {
        token: token.clone(),
        expires_at,
        items: selected.clone(),
        total_logical_bytes,
        available_before_bytes,
        mode: "trash".into(),
    };
    let stored = StoredPreview {
        expires_at,
        available_before_bytes,
        items: selected,
    };
    Ok((preview, stored))
}

#[cfg(test)]
pub(crate) fn prepare_cleanup_with(
    projects: &[Project],
    active_projects: &HashSet<String>,
    selected_ids: &[String],
    volume: Option<VolumeInfo>,
    now: u64,
) -> Result<(CleanupPreview, StoredPreview), String> {
    if selected_ids.is_empty() {
        return Err("请至少选择一项要清理的目录".into());
    }
    let want: HashSet<&str> = selected_ids.iter().map(|s| s.as_str()).collect();
    let report = scan_projects(projects, active_projects, false, volume.clone(), now);
    let mut selected = Vec::new();
    for item in report.items {
        if !want.contains(item.id.as_str()) {
            continue;
        }
        if item.safety != CleanupSafety::Safe {
            let reason = match item.safety {
                CleanupSafety::Protected => "受保护目录（handoffs/goals）不能清理",
                CleanupSafety::Running => "所属项目有运行中的托管服务，已阻断",
                CleanupSafety::Tracked => "包含 Git 已追踪文件，已阻断",
                CleanupSafety::Safe => unreachable!(),
            };
            return Err(format!(
                "{} / {}：{}",
                item.project_name, item.relative_path, reason
            ));
        }
        selected.push(item);
    }
    if selected.is_empty() {
        return Err("未找到匹配的可清理项，请重新扫描".into());
    }
    let total_logical_bytes = selected.iter().map(|i| i.logical_bytes).sum();
    let token = Uuid::new_v4().to_string();
    let expires_at = now.saturating_add(PREVIEW_TTL_SECONDS);
    let available_before_bytes = volume.map(|v| v.available_bytes);
    let preview = CleanupPreview {
        token: token.clone(),
        expires_at,
        items: selected.clone(),
        total_logical_bytes,
        available_before_bytes,
        mode: "trash".into(),
    };
    let stored = StoredPreview {
        expires_at,
        available_before_bytes,
        items: selected,
    };
    Ok((preview, stored))
}

pub(crate) fn execute_cleanup_with(
    stored: StoredPreview,
    active_projects: &HashSet<String>,
    now: u64,
    trash_fn: &dyn Fn(&Path) -> Result<(), String>,
    volume_after_fn: &dyn Fn() -> Option<VolumeInfo>,
) -> Result<CleanupResult, String> {
    if now > stored.expires_at {
        return Err("清理预览已过期，请重新扫描后确认".into());
    }
    let mut results = Vec::with_capacity(stored.items.len());
    let mut trashed_count = 0usize;
    let mut skipped_count = 0usize;
    let mut failed_count = 0usize;
    let mut logical_trashed_bytes = 0u64;

    for item in stored.items {
        let skip = |reason: &str| CleanupEntryResult {
            id: item.id.clone(),
            project_name: item.project_name.clone(),
            relative_path: item.relative_path.clone(),
            status: CleanupStatus::Skipped,
            logical_bytes: item.logical_bytes,
            reason: Some(reason.to_owned()),
        };

        let Some(cat) = validate_relative_target(&item.relative_path) else {
            skipped_count += 1;
            results.push(skip("目标路径不在允许的白名单规则内"));
            continue;
        };
        if cat == CleanupCategory::ProtectedTmp {
            skipped_count += 1;
            results.push(skip("受保护目录（handoffs/goals）不能清理"));
            continue;
        }
        if active_projects.contains(&item.project_id) {
            skipped_count += 1;
            results.push(skip("所属项目当前有运行中的托管服务"));
            continue;
        }
        let root = Path::new(&item.project_path);
        let target = root.join(&item.relative_path);
        let Ok((_, canonical_target)) = is_real_non_symlink_inside(root, &target) else {
            skipped_count += 1;
            results.push(skip("目标已不存在、为符号链接或越界"));
            continue;
        };
        if canonical_target.to_string_lossy() != item.full_path {
            skipped_count += 1;
            results.push(skip("目标真实路径与预览时不一致"));
            continue;
        }
        if has_git_tracked_files(root, &item.relative_path) {
            skipped_count += 1;
            results.push(skip("检测到 Git 已追踪文件"));
            continue;
        }
        let mut proj_budget = MAX_ENTRIES_PER_ITEM;
        let mut budget = MAX_ENTRIES_PER_ITEM;
        let Some(fresh) = measure_entry(&canonical_target, &mut proj_budget, &mut budget) else {
            skipped_count += 1;
            results.push(skip("无法重新读取目标状态"));
            continue;
        };
        if fresh.modified_at != item.modified_at
            || fresh.file_count != item.file_count
            || fresh.logical_bytes != item.logical_bytes
        {
            skipped_count += 1;
            results.push(skip("预览后目录内容已发生变化，请重新扫描"));
            continue;
        }

        match trash_fn(&canonical_target) {
            Ok(()) => {
                trashed_count += 1;
                logical_trashed_bytes = logical_trashed_bytes.saturating_add(item.logical_bytes);
                results.push(CleanupEntryResult {
                    id: item.id,
                    project_name: item.project_name,
                    relative_path: item.relative_path,
                    status: CleanupStatus::Trashed,
                    logical_bytes: item.logical_bytes,
                    reason: None,
                });
            }
            Err(err) => {
                failed_count += 1;
                results.push(CleanupEntryResult {
                    id: item.id,
                    project_name: item.project_name,
                    relative_path: item.relative_path,
                    status: CleanupStatus::Failed,
                    logical_bytes: item.logical_bytes,
                    reason: Some(err),
                });
            }
        }
    }

    let volume_after = volume_after_fn();
    let available_after_bytes = volume_after.as_ref().map(|v| v.available_bytes);
    Ok(CleanupResult {
        results,
        trashed_count,
        skipped_count,
        failed_count,
        logical_trashed_bytes,
        available_before_bytes: stored.available_before_bytes,
        available_after_bytes,
        volume_after,
    })
}

/// Move a verified local path to macOS Trash without invoking a shell or deleting permanently.
pub fn move_to_trash(path: &Path) -> Result<(), String> {
    if !path.is_absolute() {
        return Err("只允许将绝对路径移入废纸篓".into());
    }
    if Path::new("/usr/bin/trash").is_file() {
        let output = Command::new("/usr/bin/trash")
            .arg("--stopOnError")
            .arg(path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .output()
            .map_err(|e| format!("无法调用系统废纸篓命令：{e}"))?;
        if output.status.success() {
            return Ok(());
        }
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
        return Err(if stderr.is_empty() {
            "移入废纸篓失败".into()
        } else {
            format!("移入废纸篓失败：{stderr}")
        });
    }
    // Fallback for macOS 12–13 where `/usr/bin/trash` may not exist.
    let output = Command::new("/usr/bin/osascript")
        .arg("-e")
        .arg("on run argv")
        .arg("-e")
        .arg("tell application \"Finder\" to delete POSIX file (item 1 of argv)")
        .arg("-e")
        .arg("end run")
        .arg("--")
        .arg(path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("无法调用 Finder 移入废纸篓：{e}"))?;
    if output.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();
    Err(if stderr.is_empty() {
        "移入废纸篓失败".into()
    } else {
        format!("移入废纸篓失败：{stderr}")
    })
}

pub fn reveal_item(project_path: &str, relative_path: &str) -> Result<(), String> {
    if validate_relative_target(relative_path).is_none() {
        return Err("路径不在允许范围内".into());
    }
    let root = Path::new(project_path);
    let target = root.join(relative_path);
    let (_, canonical_target) = is_real_non_symlink_inside(root, &target)?;
    if Command::new("/usr/bin/open")
        .arg("-R")
        .arg(canonical_target)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
    {
        Ok(())
    } else {
        Err("无法在 Finder 中显示该目录".into())
    }
}

impl CoreClient {
    pub fn disk_usage_scan(&self) -> Result<DiskReport, String> {
        let projects = self.projects()?;
        let (active, unavailable) = match self.services() {
            Ok(services) => (active_project_ids(&services), false),
            Err(_) => (HashSet::new(), true),
        };
        let report = scan_projects(&projects, &active, unavailable, volume_info(), now_secs());
        if let Ok(mut cache) = self.disk_last_items.lock() {
            cache.clear();
            for item in &report.items {
                cache.insert(item.id.clone(), item.clone());
            }
        }
        Ok(report)
    }

    pub fn prepare_disk_cleanup(&self, ids: Vec<String>) -> Result<CleanupPreview, String> {
        let mut seen = HashSet::new();
        let unique_ids: Vec<String> = ids
            .into_iter()
            .filter(|id| seen.insert(id.clone()))
            .collect();
        let cached: Vec<DiskItem> = {
            let cache = self.disk_last_items.lock().map_err(|_| "扫描缓存锁异常")?;
            unique_ids
                .iter()
                .filter_map(|id| cache.get(id).cloned())
                .collect()
        };
        if cached.is_empty() {
            return Err("未找到缓存的扫描记录，请重新扫描".into());
        }
        let services = self
            .services()
            .map_err(|_| "无法核验运行中服务状态，已暂停清理预览")?;
        let active = active_project_ids(&services);
        let now = now_secs();
        let (preview, stored) =
            prepare_from_cached(&cached, &active, &unique_ids, volume_info(), now)?;
        let mut previews = self.disk_previews.lock().map_err(|_| "清理预览锁异常")?;
        previews.retain(|_, v| v.expires_at >= now);
        previews.insert(preview.token.clone(), stored);
        Ok(preview)
    }

    pub fn confirm_disk_cleanup(&self, token: &str) -> Result<CleanupResult, String> {
        let stored = {
            let mut previews = self.disk_previews.lock().map_err(|_| "清理预览锁异常")?;
            previews
                .remove(token)
                .ok_or_else(|| "清理预览不存在、已使用或已过期".to_owned())?
        };
        let services = self
            .services()
            .map_err(|_| "无法核验运行中服务状态，已取消清理")?;
        let active = active_project_ids(&services);
        let result =
            execute_cleanup_with(stored, &active, now_secs(), &move_to_trash, &volume_info)?;
        if let Ok(mut cache) = self.disk_last_items.lock() {
            for entry in &result.results {
                if entry.status == CleanupStatus::Trashed {
                    cache.remove(&entry.id);
                }
            }
        }
        Ok(result)
    }
}

#[cfg(test)]
mod tests;
