//! Service-level changes for an explicit list of existing projects. Never scan a common parent.
use super::*;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SyncInput {
    paths: Vec<String>,
    plans: Vec<ProjectPlan>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ProjectPlan {
    project: Target,
    services: Vec<Value>,
    #[serde(default)]
    links: Option<DetectedProjectLinks>,
    #[serde(default)]
    review: Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Target {
    path: String,
}

// Bind only this service and the project, not revisions of sibling services
// already processed in the same sync. prepare_registration rechecks conflicts.
pub(super) fn service_digest(plan: &Prepared) -> Result<[u8; 32], String> {
    let project = plan.project.as_ref().ok_or("请先单独登记此项目。")?;
    let service = plan
        .services
        .first()
        .map(|service| (&service.id, &service.revision));
    Ok(Sha256::digest(
        serde_json::to_vec(&(project, service, &plan.preview)).map_err(|_| "预览编码失败")?,
    )
    .into())
}

fn safe_name(name: &str) -> bool {
    !name.trim().is_empty()
        && name.len() <= 160
        && !name.chars().any(char::is_control)
        && !services::contains_credential(name)
}
fn checked_directory(raw: &str) -> Result<(u64, u64), String> {
    let path = Path::new(raw);
    if !path.is_absolute()
        || path.components().any(|c| {
            let name = c.as_os_str().to_string_lossy();
            name.starts_with(".env") || scanner::hard_skip(&name)
        })
    {
        return Err("请选择真实的项目目录。".into());
    }
    identity(path)
}

impl Core {
    fn prepare_sync_service(
        &self,
        path: &str,
        mut raw: Value,
    ) -> Result<(Manifest, Prepared), String> {
        let fields = raw.as_object_mut().ok_or("请在助手中核对服务字段。")?;
        let update = fields.contains_key("id");
        let revision = fields.remove("revision");
        if update != revision.is_some()
            || fields.keys().any(|key| match key.as_str() {
                "id" | "executable" | "args" | "working_directory" | "expected_ports"
                | "readiness" => false,
                "name" | "runtime_type" => update,
                _ => true,
            })
        {
            return Err("同步只接受启动字段，更新时须提供服务 ID 和版本。".into());
        }
        if !update && !raw["name"].as_str().is_some_and(safe_name) {
            return Err("请在助手中核对服务字段。".into());
        }
        let manifest = parse_manifest(json!({"project":{"path":path},"services":[raw]}))?;
        let plan = self.prepare_registration(&manifest, None)?;
        let action = &plan.preview["actions"]["services"][0];
        if update {
            if action["matched_by"] != "id" || revision.as_ref() != Some(&action["revision"]) {
                return Err("配置已变化，请重新预览".into());
            }
        } else if action["action"] == "update" {
            return Err("更新已有服务需要明确的 ID 和版本。".into());
        }
        Ok((manifest, plan))
    }

    pub(crate) fn registration_sync_submit(&self, value: Value) -> Result<Value, String> {
        self.preview_sync(value, true)
    }

    pub(crate) fn registration_sync_preview(&self, value: Value) -> Result<Value, String> {
        self.preview_sync(value, false)
    }

    fn preview_sync(&self, value: Value, desktop: bool) -> Result<Value, String> {
        let input: SyncInput =
            serde_json::from_value(value).map_err(|_| "同步清单需要 paths 和 plans。")?;
        let mut scope: std::collections::BTreeSet<_> = input.paths.iter().cloned().collect();
        if !(1..=512).contains(&input.paths.len())
            || scope.len() != input.paths.len()
            || input
                .plans
                .iter()
                .map(|p| p.services.len() + p.review.len() + usize::from(p.links.is_some()))
                .sum::<usize>()
                > 512
        {
            return Err("请提供不重复的项目路径，单批最多 512 项。".into());
        }
        // Validate the entire scope before accessing any plan path.
        for plan in &input.plans {
            if !scope.remove(&plan.project.path) {
                return Err("项目未选中或重复提交。".into());
            }
        }
        let mut batch = Batch {
            directory: None,
            created: Instant::now(),
            items: VecDeque::new(),
        };
        let mut rows = vec![];
        let (mut creates, mut updates, mut kept, mut blocked, mut review) = (0, 0, 0, 0, 0);
        let mut link_projects = 0;
        let projects = self.projects()?;
        let views = self.services()?;
        for project in input.plans {
            let path = project.project.path;
            let target = projects.iter().find(|p| p.candidate.canonical_path == path);
            let (directory_id, project_id) = match target
                .ok_or_else(|| "请先单独登记此项目。".to_string())
                .and_then(|p| Ok((checked_directory(&path)?, &p.candidate.id)))
            {
                Ok(info) => info,
                Err(error) => {
                    blocked += 1;
                    rows.push(
                        json!({"index":rows.len(),"path":path,"status":"blocked","error":error}),
                    );
                    continue;
                }
            };
            let existing_names: HashMap<_, _> = views
                .iter()
                .filter(|v| &v.definition.project_id == project_id)
                .map(|v| (v.definition.id.as_str(), v.definition.name.as_str()))
                .collect();
            let mut seen = HashSet::new();
            let mut entries = HashSet::new();
            for raw in project.services {
                let index = rows.len();
                let mut row = json!({"index":index,"path":path});
                let name = raw["id"]
                    .as_str()
                    .and_then(|id| {
                        // Only an existing service in this project may supply its display name.
                        existing_names.get(id).copied()
                    })
                    .or_else(|| raw["name"].as_str())
                    .filter(|s| safe_name(s));
                row["service"] = json!(name);
                let result = (|| -> Result<(), String> {
                    let (manifest, plan) = self.prepare_sync_service(&path, raw)?;
                    let digest = service_digest(&plan)?;
                    let service = &plan.services[0];
                    let action = &plan.preview["actions"]["services"][0];
                    row["service"] = json!(service.name);
                    if !seen.insert(service.name.clone())
                        || !entries.insert((
                            service.working_directory.clone(),
                            service.executable.clone(),
                            service.args.clone(),
                        ))
                    {
                        return Err("同一服务或入口重复提交。".into());
                    }
                    if action["action"] == "keep" {
                        kept += 1;
                        row["status"] = json!("keep");
                        return Ok(());
                    }
                    if action["action"] == "create" {
                        creates += 1;
                    } else {
                        updates += 1;
                    }
                    row["status"] = json!("ready");
                    row["preview"] = plan.preview;
                    batch.items.push_back(Item {
                        index,
                        manifest,
                        candidate: None,
                        digest,
                        identity: directory_id,
                    });
                    Ok(())
                })();
                if let Err(error) = result {
                    blocked += 1;
                    row["status"] = json!("blocked");
                    row["error"] = json!(error);
                }
                rows.push(row);
            }
            for name in project.review {
                if !safe_name(&name) {
                    return Err("请在助手中核对服务字段。".into());
                }
                review += 1;
                rows.push(json!({"index":rows.len(),"path":path,"service":name,"status":"review"}));
            }
            // Apply project links after this project's service rows. The service
            // digests include the project record and must still match at apply time.
            if let Some(links) = project.links {
                let index = rows.len();
                let mut row = json!({"index":index,"path":path,"kind":"links"});
                let result = (|| -> Result<(), String> {
                    let manifest = parse_manifest(json!({"project":{"path":path},"links":links}))?;
                    let prepared = self.prepare_registration(&manifest, None)?;
                    if prepared
                        .links
                        .as_ref()
                        .is_none_or(DetectedProjectLinks::is_empty)
                    {
                        kept += 1;
                        row["status"] = json!("keep");
                        return Ok(());
                    }
                    let digest = service_digest(&prepared)?;
                    row["status"] = json!("ready");
                    row["preview"] = prepared.preview;
                    link_projects += 1;
                    batch.items.push_back(Item {
                        index,
                        manifest,
                        candidate: None,
                        digest,
                        identity: directory_id,
                    });
                    Ok(())
                })();
                if let Err(error) = result {
                    blocked += 1;
                    row["status"] = json!("blocked");
                    row["error"] = json!(error);
                }
                rows.push(row);
            }
        }
        let mut output = json!({"mode":"sync","desktop":desktop,"root":null,"paths":input.paths,
            "warnings":[],"incomplete":false,"excluded":scope,"results":rows,
            "summary":{"discovered":input.paths.len(),"ready":batch.items.len(),"keep":kept,
            "blocked":blocked,"new_services":creates,"updated_services":updates,
            "link_projects":link_projects,"review":review}});
        if desktop {
            if !batch.items.is_empty() {
                output["expires_in_seconds"] = json!(BATCH_TTL);
                self.queue_desktop_batch(batch, &output)?;
            }
        } else {
            self.queue_cli_batch(batch, &mut output)?;
        }
        Ok(output)
    }
}
