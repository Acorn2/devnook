use super::*;
use services::Services;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Group {
    id: Option<String>,
    name: String,
    description: Option<String>,
    services: Vec<String>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Page {
    id: Option<String>,
    name: String,
    description: Option<String>,
    kind: ProjectPageKind,
    relative_path: String,
    service: Option<String>,
}

impl Core {
    pub(super) fn plan_groups(
        &self,
        inputs: &[Group],
        services: &Services,
        preview: &mut Value,
    ) -> Result<Vec<WorkspaceGroup>, String> {
        let existing = self.workspaces()?;
        let mut groups: Vec<WorkspaceGroup> = vec![];
        let mut actions = vec![];
        for input in inputs {
            let name = input.name.trim();
            let matched: Vec<_> = existing
                .iter()
                .filter(|g| input.id.as_ref().map_or(g.name == name, |id| &g.id == id))
                .collect();
            if matched.len() > 1 || (input.id.is_some() && matched.is_empty()) {
                return Err("启动方案 ID 不存在或同名匹配不唯一".into());
            }
            let old = matched.first().copied();
            let mut group = old.cloned().unwrap_or_default();
            if group
                .service_ids
                .iter()
                .any(|id| !services.all.iter().any(|d| &d.id == id))
            {
                return Err("启动方案包含其他项目或已失效服务，不能覆盖".into());
            }
            if groups
                .iter()
                .chain(&existing)
                .any(|g| g.name == name && (group.id.is_empty() || group.id != g.id))
                || groups
                    .iter()
                    .any(|g| !group.id.is_empty() && g.id == group.id)
            {
                return Err("启动方案重复".into());
            }
            group.name = name.into();
            if let Some(text) = &input.description {
                group.description = text.clone();
            }
            group.service_ids = input
                .services
                .iter()
                .map(|s| services.resolve(s))
                .collect::<Result<_, _>>()?;
            if name.is_empty()
                || name.len() > 160
                || group.description.len() > 2048
                || !(1..=64).contains(&group.service_ids.len())
                || group.service_ids.iter().collect::<HashSet<_>>().len() != group.service_ids.len()
            {
                return Err("启动方案名称、说明或服务列表无效".into());
            }
            workspace::ordered(&group.service_ids, &services.all)?;
            let change = action(old.map(|v| json!(v)).as_ref(), &json!(group));
            if change["action"] == "update"
                && self
                    .workspace_history(&group.id)?
                    .first()
                    .is_some_and(|r| r.busy() || r.state == "READY" || r.state == "ROLLBACK_FAILED")
            {
                return Err("请先停止启动方案，再修改配置".into());
            }
            actions.push(change);
            groups.push(group);
        }
        preview["actions"]["workspaces"] = json!(actions);
        preview["plan_summary"]["workspaces"] = json!(groups);
        Ok(groups)
    }
}

pub(super) fn page_summary(page: &ProjectPage) -> Value {
    let mut value = json!(page);
    value["service_id"] = json!(page.service_id);
    if page.kind == ProjectPageKind::ServicePath && sensitive_query(&page.relative_path) {
        value["relative_path"] = json!("[REDACTED]");
    }
    value
}
fn sensitive_query(path: &str) -> bool {
    url::Url::parse(&format!("http://localhost{path}")).is_ok_and(|url| {
        url.query_pairs()
            .any(|(k, _)| crate::supervisor::sensitive_key(&k))
    })
}
pub(super) fn plan_pages(
    root: &Path,
    project: Option<&Project>,
    inputs: &[Page],
    services: &Services,
    preview: &mut Value,
) -> Result<Vec<ProjectPageInput>, String> {
    let existing = project.map_or(&[][..], |p| p.pages.as_slice());
    let mut count = existing.len();
    let mut pages: Vec<ProjectPageInput> = vec![];
    let mut actions = vec![];
    for input in inputs {
        let (relative_path, service_id) = match input.kind {
            ProjectPageKind::LocalHtml => {
                if input.service.is_some() {
                    return Err("本地 HTML 不应绑定服务".into());
                }
                let (relative, file) =
                    project_pages::validate_local_html_path(root, &input.relative_path)?;
                services::directory(
                    root,
                    file.parent().and_then(Path::to_str).ok_or("页面目录无效")?,
                )?;
                (relative, None)
            }
            ProjectPageKind::ServicePath => {
                let path = project_pages::validate_service_relative_path(&input.relative_path)?;
                if sensitive_query(&path) {
                    return Err("页面路径不能包含凭据参数".into());
                }
                (
                    path,
                    Some(services.resolve(input.service.as_deref().ok_or("服务页面缺少服务")?)?),
                )
            }
        };
        let same = |p: &ProjectPage| {
            p.kind == input.kind && p.relative_path == relative_path && p.service_id == service_id
        };
        let old = existing
            .iter()
            .find(|p| input.id.as_ref().map_or_else(|| same(p), |id| &p.id == id));
        if old.is_none() {
            if input.id.is_some() {
                return Err("页面 ID 不属于当前项目".into());
            }
            count += 1;
        }
        let id = old.map(|p| p.id.clone()).unwrap_or_default();
        if existing.iter().any(|p| same(p) && p.id != id)
            || pages.iter().any(|p| {
                (!id.is_empty() && p.id == id)
                    || (p.kind == input.kind
                        && p.relative_path == relative_path
                        && p.service_id == service_id)
            })
        {
            return Err("页面目标重复".into());
        }
        let name = input.name.trim().to_owned();
        let description = input
            .description
            .as_deref()
            .or_else(|| old.map(|p| p.description.as_str()))
            .unwrap_or("")
            .trim()
            .into();
        let page = ProjectPageInput {
            id,
            project_id: project.map_or("", |p| p.candidate.id.as_str()).into(),
            name,
            description,
            kind: input.kind,
            relative_path,
            service_id,
        };
        if count > 32
            || page.name.is_empty()
            || page.name.chars().count() > 80
            || page.description.chars().count() > 160
        {
            return Err("页面名称、说明无效或超过 32 个页面".into());
        }
        let before = old.map(page_summary);
        actions.push(action(before.as_ref(), &json!(page)));
        pages.push(page);
    }
    preview["actions"]["pages"] = json!(actions);
    preview["plan_summary"]["pages"] = json!(pages);
    Ok(pages)
}
