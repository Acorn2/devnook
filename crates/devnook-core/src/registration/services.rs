use super::*;
use crate::{process, supervisor};
use std::path::Component;

pub(super) struct Services {
    pub planned: Vec<ServiceDefinition>,
    pub all: Vec<ServiceDefinition>,
    aliases: HashMap<String, HashSet<String>>,
}

impl Services {
    pub fn resolve(&self, key: &str) -> Result<String, String> {
        let ids = self
            .aliases
            .get(key)
            .ok_or("服务引用不存在或不属于当前项目")?;
        if ids.len() != 1 {
            return Err("服务引用有歧义，请指定唯一 ID".into());
        }
        Ok(ids.iter().next().unwrap().clone())
    }
    fn alias(&mut self, name: &str, id: &str) {
        self.aliases
            .entry(name.into())
            .or_default()
            .insert(id.into());
    }
}

pub(super) fn directory(root: &Path, cwd: &str) -> Result<String, String> {
    let path = root.join(cwd);
    let relative = path
        .strip_prefix(root)
        .map_err(|_| "工作目录必须位于项目内")?;
    let mut current = root.to_owned();
    for part in relative.components() {
        let Component::Normal(name) = part else {
            return Err("工作目录不能包含上级路径".into());
        };
        current.push(name);
        if name.to_string_lossy().starts_with(".env")
            || name == ".git"
            || !current.symlink_metadata().is_ok_and(|m| m.is_dir())
            || current.join(".git").symlink_metadata().is_ok()
        {
            return Err("工作目录不可用，或包含符号链接、环境目录、独立仓库".into());
        }
    }
    if cwd.trim().is_empty() || current.canonicalize().ok().as_ref() != Some(&current) {
        return Err("工作目录无效或已改变".into());
    }
    Ok(current.to_string_lossy().into())
}

fn same_entry(a: &ServiceDefinition, b: &ServiceDefinition) -> bool {
    a.working_directory == b.working_directory
        && a.executable == b.executable
        && a.args == b.args
        && a.shell_mode == b.shell_mode
}
fn merge(
    input: &Value,
    root: &Path,
    project_id: &str,
    old: Option<&ServiceDefinition>,
) -> Result<ServiceDefinition, String> {
    let mut definition = old.map(|d| json!(d)).unwrap_or_else(|| {
        json!({
            "id":"","project_id":project_id,"args":[],"shell_mode":false,"working_directory":".",
            "environment":{},"secret_keys":[],"expected_ports":[],"dependencies":[],
            "readiness":Readiness::default(),"stop_grace_seconds":5,"log_limit_kb":1024,
            "revision":"","created_at":0,"updated_at":0
        })
    });
    for (key, val) in input.as_object().ok_or("服务必须是对象")? {
        match key.as_str() {
            "id" => continue,
            "name" | "runtime_type" | "executable" | "args" | "shell_mode"
            | "working_directory" | "expected_ports" | "secret_keys" | "dependencies"
            | "stop_grace_seconds" | "log_limit_kb" => definition[key] = val.clone(),
            "readiness" | "environment" => {
                if key == "readiness"
                    && val.get("kind").is_some()
                    && val["kind"] != definition[key]["kind"]
                {
                    // Keep the user's timing preferences across changes of readiness kind.
                    definition[key]["port"] = Value::Null;
                    definition[key]["url"] = json!("");
                    definition[key]["phrase"] = json!("");
                }
                for (k, v) in val.as_object().ok_or("环境或就绪设置无效")? {
                    if key == "readiness" && definition[key].get(k).is_none() {
                        return Err("就绪设置包含未知字段".into());
                    }
                    if key == "environment" && k.eq_ignore_ascii_case("secret_values") {
                        return Err("禁止提供 secret_values".into());
                    }
                    definition[key][k] = v.clone();
                }
            }
            _ => return Err("服务包含不支持的字段，禁止提供 secret_values".into()),
        }
    }
    let mut d: ServiceDefinition = serde_json::from_value(definition)
        .map_err(|_| "服务字段不完整或类型无效，新服务需要 name、runtime_type 和 executable")?;
    d.working_directory = directory(root, &d.working_directory)?;
    d.name = d.name.trim().into();
    Ok(d)
}

fn identify<'a>(
    raw: &Value,
    root: &Path,
    pid: &str,
    views: &'a [ServiceView],
) -> Result<(ServiceDefinition, Option<&'a ServiceView>, String), String> {
    if let Some(id) = raw.get("id") {
        let view = views
            .iter()
            .find(|v| Some(v.definition.id.as_str()) == id.as_str())
            .ok_or("服务 ID 不存在或不属于当前项目")?;
        let d = merge(raw, root, pid, Some(&view.definition))?;
        return Ok((d, Some(view), "id".into()));
    }
    let d = merge(raw, root, pid, None)?;
    let same: Vec<_> = views
        .iter()
        .filter(|v| same_entry(&d, &v.definition))
        .collect();
    let names: Vec<_> = views
        .iter()
        .filter(|v| v.definition.name == d.name)
        .collect();
    if same.len() > 1
        || names.len() > 1
        || names
            .first()
            .is_some_and(|n| !same_entry(&d, &n.definition))
    {
        return Err(
            "同名服务的入口不同或匹配不唯一，请先 inspect 核对目录和命令，再指定服务 ID".into(),
        );
    }
    if let Some(view) = same.first() {
        let mut updated = merge(raw, root, pid, Some(&view.definition))?;
        updated.name = view.definition.name.clone();
        return Ok((updated, Some(view), "entry".into()));
    }
    Ok((d, None, "new".into()))
}

pub(super) fn contains_credential(text: &str) -> bool {
    if process::redact_command(text).contains("[REDACTED") {
        return true;
    }
    let text = text.to_ascii_lowercase();
    if text.contains("bearer ") || text.contains("private key-----") {
        return true;
    }
    text.split_whitespace().any(|word| {
        let key = word
            .trim_start_matches('-')
            .split('=')
            .next()
            .unwrap_or_default()
            .replace('-', "_");
        (word.starts_with("--") || word.contains('='))
            && (matches!(
                key.as_str(),
                "auth" | "cookie" | "credential" | "credentials"
            ) || key.ends_with("_key")
                || key.ends_with("_token"))
            || url::Url::parse(word).is_ok_and(|url| {
                url.query_pairs()
                    .any(|(k, _)| supervisor::sensitive_key(&k))
            })
    })
}

pub(super) fn summary(d: &ServiceDefinition) -> Value {
    let mut obj = json!(d);
    obj.as_object_mut().unwrap().remove("environment");
    obj["environment_keys"] = json!(d.environment.keys().collect::<Vec<_>>());
    for key in ["executable", "args", "readiness"] {
        let text = match key {
            "args" => format!("{} {}", d.executable, d.args.join(" ")),
            "readiness" => format!("{} {}", d.readiness.url, d.readiness.phrase),
            _ => d.executable.clone(),
        };
        if contains_credential(&text) {
            obj[key] = json!("[REDACTED]");
        }
    }
    obj
}

impl Core {
    pub(super) fn plan_services(
        &self,
        root: &Path,
        pid: &str,
        inputs: &[Value],
        views: &[ServiceView],
        preview: &mut Value,
    ) -> Result<Services, String> {
        if inputs.len() > 128 {
            return Err("一次最多登记 128 个服务".into());
        }
        let mut state = Services {
            planned: vec![],
            all: views.iter().map(|v| v.definition.clone()).collect(),
            aliases: HashMap::new(),
        };
        for v in views {
            let d = &v.definition;
            state.alias(&d.id, &d.id);
            state.alias(&d.name, &d.id);
        }
        let mut pending = HashMap::new();
        let mut keys = Vec::new();
        for (index, raw) in inputs.iter().enumerate() {
            let (mut d, old, reason) =
                identify(raw, root, pid, views).map_err(|e| format!("services[{index}]：{e}"))?;
            if old.is_none() {
                d.id = format!("new:{index}");
            }
            if state.all.iter().any(|other| {
                other.id != d.id
                    && ((other.name == d.name && old.is_none_or(|v| v.definition.name != d.name))
                        || (same_entry(other, &d)
                            && old.is_none_or(|v| !same_entry(&v.definition, &d))))
            }) || pending.contains_key(&d.id)
            {
                return Err("服务名称、入口或目标 ID 重复，请核对清单".into());
            }
            state.alias(&d.name, &d.id);
            if let Some(name) = raw["name"].as_str() {
                state.alias(name.trim(), &d.id);
            }
            if contains_credential(&format!("{} {}", d.executable, d.args.join(" ")))
                || contains_credential(&format!("{} {}", d.readiness.url, d.readiness.phrase))
                || d.environment.values().any(|v| contains_credential(v))
            {
                return Err("命令、就绪条件或普通环境变量疑似包含凭据".into());
            }
            let mut d = supervisor::validate_for_root(d, root)?;
            let known = old
                .map(|v| v.definition.secret_keys.clone())
                .unwrap_or_default();
            let missing: Vec<_> = d
                .secret_keys
                .iter()
                .filter(|k| !known.contains(k))
                .collect();
            if !missing.is_empty() {
                preview["warnings"].as_array_mut().unwrap().push(json!({"service":d.name,"secret_keys":missing,"message":"新密钥未保存，请在 DevNook 编辑服务并填写后再启动。"}));
            }
            if known.iter().any(|k| d.environment.contains_key(k)) {
                return Err("普通变量与已有密钥重名".into());
            }
            d.secret_keys = known;
            if d.environment.len() + d.secret_keys.len() > 100 {
                return Err("合并后环境变量超过 100 项".into());
            }
            keys.push(d.id.clone());
            state.all.retain(|v| v.id != d.id);
            state.all.push(d.clone());
            pending.insert(d.id.clone(), (old, reason));
        }
        for i in 0..state.all.len() {
            if pending.contains_key(&state.all[i].id) {
                let deps = state.all[i]
                    .dependencies
                    .iter()
                    .map(|s| state.resolve(s))
                    .collect::<Result<Vec<_>, _>>()?;
                if deps.iter().collect::<HashSet<_>>().len() != deps.len() {
                    return Err("依赖不能重复".into());
                }
                state.all[i].dependencies = deps;
            }
        }
        let mut actions = vec![];
        for id in workspace::ordered(&keys, &state.all)? {
            let Some((old, reason)) = pending.remove(&id) else {
                continue;
            };
            let d = state.all.iter().find(|d| d.id == id).unwrap();
            let mut bounds = d.clone();
            bounds.project_id = Uuid::nil().to_string();
            if old.is_none() {
                bounds.id.clear();
            }
            bounds
                .dependencies
                .iter_mut()
                .for_each(|id| *id = Uuid::nil().to_string());
            if serde_json::to_vec(&ServiceSave {
                definition: bounds,
                secret_values: Default::default(),
            })
            .map_err(|_| "服务编码失败")?
            .len()
                > 131072
            {
                return Err("服务配置超过 128 KiB".into());
            }
            let mut change = action(old.map(|v| summary(&v.definition)).as_ref(), &summary(d));
            change["matched_by"] = json!(reason);
            if let Some(v) = old {
                let changed: Vec<_> = d
                    .environment
                    .iter()
                    .filter(|(k, val)| v.definition.environment.get(*k) != Some(*val))
                    .map(|(k, _)| k)
                    .collect();
                if !changed.is_empty() {
                    change["action"] = json!("update");
                    change["changes"]["environment"] = json!({"changed_keys":changed});
                }
                if change["action"] == "update" {
                    if v.current_run.as_ref().is_some_and(|r| r.state.active()) {
                        return Err("服务仍在运行或状态未知，请先在 DevNook 确认状态".into());
                    }
                    self.ensure_service_available(&id)?;
                }
            }
            actions.push(change);
            state.planned.push(d.clone());
        }
        preview["actions"]["services"] = json!(actions);
        preview["plan_summary"]["services"] =
            json!(state.planned.iter().map(summary).collect::<Vec<_>>());
        Ok(state)
    }
}
