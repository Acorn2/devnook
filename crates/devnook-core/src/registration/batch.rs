//! Dialogue and desktop batches have disjoint handles and cannot consume each other.
mod desktop;
mod sync;
use super::*;
use crate::scanner;
pub(crate) use desktop::DesktopBatch;
use std::{
    collections::VecDeque,
    os::unix::fs::MetadataExt,
    path::PathBuf,
    sync::{Arc, Mutex},
};

const BATCH_TTL: u64 = 300;
const MAX_BATCHES: usize = 8;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    root: String,
    plans: Vec<Value>,
}

struct Item {
    index: usize,
    manifest: Manifest,
    candidate: Option<Candidate>,
    digest: [u8; 32],
    identity: (u64, u64),
}

pub(crate) struct Batch {
    // Explicit service sync has no shared directory. Each item binds its own path.
    directory: Option<(PathBuf, (u64, u64))>,
    pub(super) created: Instant,
    items: VecDeque<Item>,
}

// Require the exact canonical path emitted by the scanner. Detect a directory
// swapped for a link, or replaced at the same pathname, before applying.
fn identity(path: &Path) -> Result<(u64, u64), String> {
    let meta = path
        .symlink_metadata()
        .map_err(|_| "目录已移除或无法读取")?;
    if !meta.is_dir() || path.canonicalize().ok().as_deref() != Some(path) {
        return Err("目录已改变或包含符号链接".into());
    }
    Ok((meta.dev(), meta.ino()))
}

impl Core {
    fn directory_candidates(&self, raw: &str) -> Result<(PathBuf, ScanProgress), String> {
        let root = project_pages::validate_register_dir(raw)?;
        if root != Path::new(raw)
            || root.components().any(|c| {
                let name = c.as_os_str().to_string_lossy();
                name.starts_with(".env") || scanner::hard_skip(&name)
            })
        {
            return Err("请选择真实的绝对目录，不能包含符号链接、环境或依赖目录".into());
        }
        let (imported, known) = self.scan_history()?;
        let job = Arc::new(scanner::ScanJob {
            cancel: false.into(),
            progress: Mutex::new(ScanProgress::default()),
        });
        scanner::run_with_known(root.clone(), 0, imported, known, job.clone());
        let mut scan = std::mem::take(&mut *job.progress.lock().map_err(|_| "扫描状态不可用")?);
        if scan.status != "completed" {
            return Err("扫描未完成，请重试".into());
        }
        scan.candidates
            .sort_by(|a, b| a.canonical_path.cmp(&b.canonical_path));
        Ok((root, scan))
    }

    pub(crate) fn registration_scan(&self, raw: &str) -> Result<Value, String> {
        let (root, scan) = self.directory_candidates(raw)?;
        let candidates: Vec<_> = scan.candidates.iter().map(|c| {
            let components: Vec<_> = c.components.iter().map(|part| &part.canonical_path).collect();
            json!({
                "path": c.canonical_path, "name": c.name, "project_type": c.project_type,
                "frameworks": c.frameworks, "imported": c.imported, "needs_review": c.needs_review,
                "components": components
            })
        }).collect();
        Ok(json!({
            "mode": "scan", "root": root, "total": candidates.len(), "candidates": candidates,
            "warnings": scan.warnings, "incomplete": scan.incomplete
        }))
    }

    pub(crate) fn registration_batch_preview(&self, value: Value) -> Result<Value, String> {
        self.preview_batch(value, false)
    }

    pub(crate) fn registration_batch_submit(&self, value: Value) -> Result<Value, String> {
        self.preview_batch(value, true)
    }

    fn preview_batch(&self, value: Value, desktop: bool) -> Result<Value, String> {
        let input: Input =
            serde_json::from_value(value).map_err(|_| "批量清单需要 root 和 plans")?;
        if !(1..=512).contains(&input.plans.len()) {
            return Err("一次批量预览需要 1–512 个项目".into());
        }
        let (root, scan) = self.directory_candidates(&input.root)?;
        let mut batch = Batch {
            directory: Some((root.clone(), identity(&root)?)),
            created: Instant::now(),
            items: VecDeque::new(),
        };
        let mut candidates: std::collections::BTreeMap<_, _> = scan
            .candidates
            .iter()
            .map(|c| (c.canonical_path.as_str(), c))
            .collect();
        let mut results = vec![];
        let mut names = HashSet::new();
        let mut kept = 0;
        let mut blocked = 0;
        let mut new_projects = 0;
        let mut new_services = 0;
        for (index, raw) in input.plans.into_iter().enumerate() {
            let path = raw["project"]["path"]
                .as_str()
                .unwrap_or_default()
                .to_string();
            let selected = candidates.remove(path.as_str());
            let result = (|| -> Result<Value, String> {
                let candidate = selected.ok_or("目录不在本次候选中或重复提交")?;
                if raw["rejected"] == true {
                    return Err("清单未通过助手校验，请在对话中核对。".into());
                }
                let dir = Path::new(&path);
                if !dir.starts_with(&root) {
                    return Err("项目超出指定目录".into());
                }
                let directory_id = identity(dir)?;
                let mut manifest = parse_manifest(raw)?;
                if !candidate.imported {
                    manifest
                        .project
                        .project_type
                        .get_or_insert_with(|| candidate.project_type.clone());
                    manifest
                        .project
                        .frameworks
                        .get_or_insert_with(|| candidate.frameworks.clone());
                }
                let Prepared {
                    preview,
                    digest,
                    groups,
                    ..
                } = self.prepare_registration(&manifest, Some(&root))?;
                let actions = &preview["actions"];
                let project = &actions["project"];
                let mut create = match project["action"].as_str() {
                    Some("create") => true,
                    Some("keep") => false,
                    // Link updates can only fill unconfigured fields. Other project
                    // metadata and existing service settings remain outside this flow.
                    Some("update")
                        if project["changes"].as_object().is_some_and(|changes| {
                            changes
                                .keys()
                                .all(|key| matches!(key.as_str(), "repo_url" | "homepage_url"))
                        }) =>
                    {
                        true
                    }
                    _ => return Err("涉及修改已有配置，请保留原配置或单独预览该项目".into()),
                };
                for a in ["services", "pages", "workspaces"]
                    .iter()
                    .flat_map(|key| actions[*key].as_array().unwrap())
                {
                    match a["action"].as_str() {
                        Some("create") => create = true,
                        Some("keep") => (),
                        _ => return Err("涉及修改已有配置，请保留原配置或单独预览该项目".into()),
                    }
                }
                if !create {
                    kept += 1;
                    return Ok(json!({"status":"keep"}));
                }
                if groups.iter().any(|g| names.contains(&g.name)) {
                    return Err("本批次已有同名启动方案，请单独核对".into());
                }
                names.extend(groups.into_iter().map(|g| g.name));
                new_projects += usize::from(actions["project"]["action"] == "create");
                new_services += actions["services"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .filter(|a| a["action"] == "create")
                    .count();
                batch.items.push_back(Item {
                    index,
                    manifest,
                    digest,
                    candidate: (!candidate.imported).then(|| candidate.clone()),
                    identity: directory_id,
                });
                Ok(json!({"status":"ready","preview":preview}))
            })();
            let mut row = result.unwrap_or_else(|e| {
                blocked += 1;
                json!({"status":"blocked","error":e})
            });
            row["index"] = json!(index);
            if selected.is_some() {
                row["path"] = json!(path);
            }
            results.push(row);
        }
        let mut output = json!({"mode":"batch-preview","root":root,"incomplete":scan.incomplete,
            "warnings":scan.warnings,"excluded":candidates.keys().collect::<Vec<_>>(),
            "summary":{"discovered":scan.candidates.len(),"ready":batch.items.len(),"keep":kept,
            "blocked":blocked,"excluded":candidates.len(),"new_projects":new_projects,"new_services":new_services},
            "results":results});
        if desktop {
            output["desktop"] = json!(true);
            if !batch.items.is_empty() {
                output["expires_in_seconds"] = json!(BATCH_TTL);
                self.queue_desktop_batch(batch, &output)?;
            }
            return Ok(output);
        }
        self.queue_cli_batch(batch, &mut output)?;
        Ok(output)
    }

    fn queue_cli_batch(&self, mut batch: Batch, output: &mut Value) -> Result<(), String> {
        if !batch.items.is_empty() {
            let mut batches = self
                .registration_batches
                .lock()
                .map_err(|_| "批量预览锁异常")?;
            batches.retain(|_, b| b.created.elapsed().as_secs() < BATCH_TTL);
            if batches.len() >= MAX_BATCHES {
                return Err("待确认的批次过多，请先处理现有批次或等待过期".into());
            }
            let id = Uuid::new_v4().to_string();
            output["batch_id"] = json!(id);
            output["expires_in_seconds"] = json!(BATCH_TTL);
            batch.created = Instant::now();
            batches.insert(id, batch);
        }
        Ok(())
    }

    // One short write-gated RPC per project. Rotate the handle before the next
    // step so a duplicated confirmation cannot drain the rest of a batch.
    pub(crate) fn registration_batch_next(&self, id: &str) -> Result<Value, String> {
        let mut batch = self
            .registration_batches
            .lock()
            .map_err(|_| "批量预览锁异常")?
            .remove(id)
            .filter(|b| b.created.elapsed().as_secs() < BATCH_TTL)
            .ok_or("批量预览已失效或已使用，请重新预览")?;
        let item = batch.items.pop_front().ok_or("批次为空")?;
        let index = item.index;
        let mut result = self.write_batch_item(&batch, item);
        result["index"] = json!(index);
        if !batch.items.is_empty() {
            let next = Uuid::new_v4().to_string();
            result["next_id"] = json!(next);
            batch.created = Instant::now();
            self.registration_batches
                .lock()
                .map_err(|_| "批量预览锁异常")?
                .insert(next, batch);
        }
        Ok(result)
    }

    fn write_batch_item(&self, batch: &Batch, item: Item) -> Value {
        let path = item.manifest.project.path.clone();
        let step = (|| -> Result<Value, String> {
            if let Some((root, expected)) = &batch.directory {
                if identity(root)? != *expected {
                    return Err("目录身份发生变化，请重新预览".into());
                }
            }
            if identity(Path::new(&path))? != item.identity {
                return Err("目录身份发生变化，请重新预览".into());
            }
            let plan = self.prepare_registration(
                &item.manifest,
                batch.directory.as_ref().map(|(root, _)| root.as_path()),
            )?;
            let digest = if batch.directory.is_some() {
                plan.digest
            } else {
                sync::service_digest(&plan)?
            };
            if digest != item.digest {
                return Err("配置已变化，请重新预览".into());
            }
            Ok(self.write_registration(item.manifest.project, plan, item.candidate))
        })();
        let mut result=step.unwrap_or_else(|e|json!({"status":"failed","error":e,"completed":[],"failed_step":{"kind":"revalidate"}}));
        result["path"] = json!(path);
        result
    }
}
