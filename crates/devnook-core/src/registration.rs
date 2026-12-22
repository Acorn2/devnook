//! CLI registration with optional desktop review. The IPC write gate covers revalidation and all writes.
//! The pending manifest, digest, and review handles are kept only in memory.
mod batch;
pub(crate) use batch::{Batch, DesktopBatch};
mod inspect;
mod review;
mod services;
mod targets;
#[cfg(test)]
mod tests;
use crate::{
    model::*,
    project_links::{self, DetectedProjectLinks},
    project_pages,
    service_model::*,
    workspace::{self, WorkspaceGroup},
    Core,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
    time::Instant,
};
use uuid::Uuid;

const TTL: u64 = 180;
pub(crate) struct Pending {
    review_id: String,
    ticket: Option<String>,
    project: Value,
    service_count: usize,
    created: Instant,
    manifest: Manifest,
    digest: [u8; 32],
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Manifest {
    project: ProjectRegisterInput,
    #[serde(default)]
    links: Option<DetectedProjectLinks>,
    #[serde(default)]
    services: Vec<Value>,
    #[serde(default)]
    workspaces: Vec<targets::Group>,
    #[serde(default)]
    pages: Vec<targets::Page>,
}
fn parse_manifest(plan: Value) -> Result<Manifest, String> {
    if plan["project"].as_object().is_some_and(|p| {
        p.keys().any(|k| {
            !["path", "name", "category", "project_type", "frameworks"].contains(&k.as_str())
        })
    }) {
        return Err("项目字段无效".into());
    }
    serde_json::from_value(plan).map_err(|_| "登记清单字段无效".into())
}

struct Prepared {
    project: Option<Project>,
    links: Option<DetectedProjectLinks>,
    services: Vec<ServiceDefinition>,
    groups: Vec<WorkspaceGroup>,
    pages: Vec<ProjectPageInput>,
    preview: Value,
    digest: [u8; 32],
}

fn action(previous: Option<&Value>, next: &Value) -> Value {
    let mut changes = json!({});
    for (key, new) in next.as_object().unwrap() {
        if ["revision", "created_at", "updated_at", "id", "project_id"].contains(&key.as_str()) {
            continue;
        }
        let old = previous.and_then(|p| p.get(key));
        if old != Some(new) {
            changes[key] = json!({"before":old,"after":new});
        }
    }
    let kind = if previous.is_none() {
        "create"
    } else if changes == json!({}) {
        "keep"
    } else {
        "update"
    };
    json!({"action":kind,"id":previous.map(|p|&p["id"]),"name":next["name"],
    "revision":previous.and_then(|p|p.get("revision")),"changes":changes})
}

fn project_summary(p: &Project) -> Value {
    let c = &p.candidate;
    json!({"id":c.id,"path":c.canonical_path,"name":c.name,"category":p.category,
    "project_type":c.project_type,"frameworks":c.frameworks,
    "repo_url":c.repo_url,"homepage_url":c.homepage_url})
}

fn project_action(
    old: Option<&Project>,
    input: &ProjectRegisterInput,
    links: Option<&DetectedProjectLinks>,
) -> (Value, Value) {
    let before = old.map(project_summary);
    let mut after = before.clone().unwrap_or_else(|| {
        json!({"path":input.path,
        "name":Path::new(&input.path).file_name().and_then(|s|s.to_str()).unwrap_or(&input.path),
        "category":"","project_type":"UNKNOWN","frameworks":[]})
    });
    for (key, field) in [
        ("name", &input.name),
        ("category", &input.category),
        ("project_type", &input.project_type),
    ] {
        if let Some(s) = field.as_ref().filter(|s| !s.is_empty()) {
            after[key] = json!(s);
        }
    }
    if let Some(f) = input.frameworks.as_ref().filter(|f| !f.is_empty()) {
        after["frameworks"] = json!(f);
    }
    if let Some(links) = links {
        if let Some(url) = &links.repo_url {
            after["repo_url"] = json!(url);
        }
        if let Some(url) = &links.homepage_url {
            after["homepage_url"] = json!(url);
        }
    }
    (action(before.as_ref(), &after), after)
}

fn resolve_links(
    root: &Path,
    old: Option<&Project>,
    supplied: &DetectedProjectLinks,
    scan_root: Option<&Path>,
) -> Result<DetectedProjectLinks, String> {
    let validate = |raw: Option<&str>| -> Result<Option<String>, String> {
        raw.map(|value| {
            project_links::validate_external_url(value)?.ok_or_else(|| "链接地址不能为空".into())
        })
        .transpose()
    };
    let repo_url = validate(supplied.repo_url.as_deref())?;
    let homepage_url = validate(supplied.homepage_url.as_deref())?;
    let detected = if repo_url.is_none() || homepage_url.is_none() {
        project_links::detect_project_links(root)
    } else {
        DetectedProjectLinks::default()
    };
    let repo_url = repo_url
        .or(detected.repo_url)
        .or_else(|| scan_root.and_then(|scope| project_links::worktree_repo(scope, root)));
    let homepage_url = homepage_url.or(detected.homepage_url).filter(|url| {
        let Ok(parsed) = url::Url::parse(url) else {
            return false;
        };
        match parsed.host() {
            Some(url::Host::Domain(name)) => {
                let name = name.trim_end_matches('.');
                name != "localhost" && !name.ends_with(".localhost")
            }
            Some(url::Host::Ipv4(address)) => !address.is_loopback() && !address.is_unspecified(),
            Some(url::Host::Ipv6(address)) => {
                !address.is_loopback()
                    && !address.is_unspecified()
                    && address
                        .to_ipv4_mapped()
                        .is_none_or(|ip| !ip.is_loopback() && !ip.is_unspecified())
            }
            None => false,
        }
    });
    let effective_repo = old
        .and_then(|p| p.candidate.repo_url.clone())
        .or_else(|| repo_url.clone());
    let homepage_url = project_links::deduplicate(effective_repo, homepage_url).homepage_url;
    Ok(DetectedProjectLinks {
        repo_url,
        homepage_url,
    }
    .only_missing(old))
}

impl Core {
    fn registration_state(
        &self,
        path: &str,
    ) -> Result<(Option<Project>, Vec<ServiceView>), String> {
        let project = self
            .projects()?
            .into_iter()
            .find(|p| p.candidate.canonical_path == path);
        let views = if let Some(p) = &project {
            self.services()?
                .into_iter()
                .filter(|v| v.definition.project_id == p.candidate.id)
                .collect()
        } else {
            vec![]
        };
        Ok((project, views))
    }
    fn prepare_registration(
        &self,
        m: &Manifest,
        scan_root: Option<&Path>,
    ) -> Result<Prepared, String> {
        let input = project_pages::normalized_registration(m.project.clone())?;
        if Path::new(&input.path)
            .components()
            .any(|part| part.as_os_str().to_string_lossy().starts_with(".env"))
        {
            return Err("登记目录不能是环境目录".into());
        }
        let (project, views) = self.registration_state(&input.path)?;
        let id = project
            .as_ref()
            .map(|p| p.candidate.id.as_str())
            .unwrap_or("");
        let root = Path::new(&input.path);
        let links = m
            .links
            .as_ref()
            .map(|supplied| resolve_links(root, project.as_ref(), supplied, scan_root))
            .transpose()?;
        let (project_change, summary) = project_action(project.as_ref(), &input, links.as_ref());
        let mut preview = json!({"mode":"dry-run","plan_summary":{"project":summary},
        "actions":{"project":project_change},"warnings":[]});
        let services = self.plan_services(root, id, &m.services, &views, &mut preview)?;
        let groups = self.plan_groups(&m.workspaces, &services, &mut preview)?;
        let pages = targets::plan_pages(root, project.as_ref(), &m.pages, &services, &mut preview)?;
        let versions: Vec<_> = views
            .iter()
            .map(|v| (&v.definition.id, &v.definition.revision))
            .collect();
        let digest = Sha256::digest(
            serde_json::to_vec(&(&project, versions, &preview)).map_err(|_| "预览编码失败")?,
        )
        .into();
        Ok(Prepared {
            project,
            links,
            services: services.planned,
            groups,
            pages,
            preview,
            digest,
        })
    }
    pub(crate) fn registration_preview(&self, plan: Value) -> Result<Value, String> {
        let manifest = parse_manifest(plan)?;
        let Prepared {
            mut preview,
            digest,
            ..
        } = self.prepare_registration(&manifest, None)?;
        let mut plans = self.registrations.lock().map_err(|_| "预览锁异常")?;
        plans.retain(|_, v| v.created.elapsed().as_secs() < TTL);
        if plans.len() >= 32 {
            if let Some(oldest) = plans
                .iter()
                .min_by_key(|(_, p)| p.created)
                .map(|(id, _)| id.clone())
            {
                plans.remove(&oldest);
            }
        }
        let id = Uuid::new_v4().to_string();
        preview["plan_id"] = json!(id);
        preview["expires_in_seconds"] = json!(TTL);
        plans.insert(
            id,
            Pending {
                review_id: Uuid::new_v4().to_string(),
                ticket: None,
                project: preview["plan_summary"]["project"].clone(),
                service_count: manifest.services.len(),
                manifest,
                digest,
                created: Instant::now(),
            },
        );
        Ok(preview)
    }
    pub(crate) fn registration_apply(&self, id: &str) -> Result<Value, String> {
        let pending = self
            .registrations
            .lock()
            .map_err(|_| "预览锁异常")?
            .remove(id)
            .filter(|p| p.created.elapsed().as_secs() < TTL)
            .ok_or("预览已失效或已使用，请重新预览")?;
        let plan = self
            .prepare_registration(&pending.manifest, None)
            .map_err(|e| format!("登记条件已改变，请重新预览：{e}"))?;
        if plan.digest != pending.digest {
            return Err("配置已变化，请重新预览".into());
        }
        Ok(self.write_registration(pending.manifest.project, plan, None))
    }

    fn verify_registration(&self, pid: &str, report: &Value) -> Result<(), String> {
        let project = self
            .projects()?
            .into_iter()
            .find(|p| p.candidate.id == pid)
            .ok_or("项目回读失败")?;
        if report["project"] != project_summary(&project) {
            return Err("项目元数据回读不一致".into());
        }
        let services = self.services()?;
        let groups = self.workspaces()?;
        for saved in report["services"].as_array().unwrap() {
            if !services.iter().any(|v| {
                v.definition.project_id == pid
                    && saved["id"] == v.definition.id
                    && saved["revision"] == v.definition.revision
            }) {
                return Err("服务版本回读不一致".into());
            }
        }
        for saved in report["workspaces"].as_array().unwrap() {
            if !groups
                .iter()
                .any(|g| saved["id"] == g.id && saved["revision"] == g.revision)
            {
                return Err("启动方案版本回读不一致".into());
            }
        }
        for saved in report["pages"].as_array().unwrap() {
            if !project.pages.iter().any(|p| *saved == json!(p)) {
                return Err("页面回读不一致".into());
            }
        }
        Ok(())
    }
    fn write_registration(
        &self,
        input: ProjectRegisterInput,
        plan: Prepared,
        scanned: Option<Candidate>,
    ) -> Value {
        let actions = &plan.preview["actions"];
        let mut steps = vec![
            json!({"kind":"project","name":actions["project"]["name"],"action":actions["project"]["action"]}),
        ];
        for key in ["services", "workspaces", "pages"] {
            for a in actions[key].as_array().unwrap() {
                steps.push(json!({"kind":key,"name":a["name"],"action":a["action"]}));
            }
        }
        let mut done = 0;
        let mut result = json!({"mode":"apply","services":[],"workspaces":[],"pages":[],"warnings":plan.preview["warnings"]});
        let mut ids = HashMap::new();
        let resolve = |id: &mut String, ids: &HashMap<String, String>| {
            if let Some(real) = ids.get(id) {
                *id = real.clone();
            }
        };
        let outcome = (|| -> Result<(), String> {
            let project = if actions["project"]["action"] == "keep" {
                plan.project.ok_or("项目不存在")?
            } else {
                self.register_with_candidate(input, scanned, plan.links)?
            };
            result["project"] = project_summary(&project);
            done += 1;
            let pid = project.candidate.id;
            for (i, mut d) in plan.services.into_iter().enumerate() {
                let key = d.id.clone();
                if actions["services"][i]["action"] != "keep" {
                    if d.revision.is_empty() {
                        d.id.clear();
                    }
                    d.project_id = pid.clone();
                    for dep in &mut d.dependencies {
                        resolve(dep, &ids);
                    }
                    d = self.save_service(ServiceSave {
                        definition: d,
                        secret_values: Default::default(),
                    })?;
                }
                ids.insert(key, d.id.clone());
                result["services"].as_array_mut().unwrap().push(json!({"id":d.id,"name":d.name,"revision":d.revision,
                "created_at":d.created_at,"dependencies":d.dependencies,"expected_ports":d.expected_ports}));
                done += 1;
            }
            for (i, mut group) in plan.groups.into_iter().enumerate() {
                if actions["workspaces"][i]["action"] != "keep" {
                    for id in &mut group.service_ids {
                        resolve(id, &ids);
                    }
                    group = self.save_workspace(group)?;
                }
                result["workspaces"]
                    .as_array_mut()
                    .unwrap()
                    .push(json!(group));
                done += 1;
            }
            let mut pages = project.pages;
            for (i, mut page) in plan.pages.into_iter().enumerate() {
                if let Some(id) = &mut page.service_id {
                    resolve(id, &ids);
                }
                page.project_id = pid.clone();
                if actions["pages"][i]["action"] != "keep" {
                    pages = self.save_project_page(page.clone())?.pages;
                }
                let saved = pages
                    .iter()
                    .find(|p| {
                        p.kind == page.kind
                            && p.relative_path == page.relative_path
                            && p.service_id == page.service_id
                    })
                    .ok_or("快捷页面回读失败")?;
                result["pages"].as_array_mut().unwrap().push(json!(saved));
                done += 1;
            }
            self.verify_registration(&pid, &result)
        })();
        if let Err(error) = outcome {
            result["error"] = json!(error);
            result["failed_step"] = steps
                .get(done)
                .cloned()
                .unwrap_or_else(|| json!({"kind":"verify"}));
            result["status"] = json!(if steps[..done].iter().any(|s| s["action"] != "keep") {
                "partial"
            } else {
                "failed"
            });
        } else {
            result["status"] = json!("complete");
        }
        result["completed"] = json!(steps[..done]);
        result["remaining"] = json!(steps[done..]);
        result
    }
}
