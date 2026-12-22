use super::*;
use crate::scanner;
use std::sync::{Arc, Mutex};

impl Core {
    pub(crate) fn project_inspect(&self, path: &str) -> Result<Value, String> {
        let root = project_pages::validate_register_dir(path)?;
        if root
            .components()
            .any(|part| part.as_os_str().to_string_lossy().starts_with(".env"))
        {
            return Err("不能检查环境目录".into());
        }
        let path = root.to_str().ok_or("项目路径无效")?;
        let (project, views) = self.registration_state(path)?;
        let mut candidates = vec![path.to_string()];
        let mut known = vec![];
        let mut pid = "";
        if let Some(p) = &project {
            pid = &p.candidate.id;
            for c in &p.candidate.components {
                if let Ok(dir) = services::directory(&root, &c.canonical_path) {
                    known.push(dir.clone().into());
                    candidates.push(dir);
                }
            }
        }
        // A private scan cannot replace a GUI scan or become an import handle.
        let job = Arc::new(scanner::ScanJob {
            cancel: false.into(),
            progress: Mutex::new(ScanProgress::default()),
        });
        scanner::run_with_known(root.clone(), 0, Default::default(), known, job.clone());
        let scan = job.progress.lock().map_err(|_| "扫描状态不可用")?;
        let mut evidence = vec![];
        for c in &scan.candidates {
            if services::directory(&root, &c.canonical_path).is_err() {
                continue;
            }
            candidates.push(c.canonical_path.clone());
            evidence.push(json!({"path":c.canonical_path,"project_type":c.project_type,"evidence":c.evidence,"frameworks":c.frameworks,"runnable":c.runnable}));
            for part in &c.components {
                if let Ok(dir) = services::directory(&root, &part.canonical_path) {
                    candidates.push(dir);
                    evidence.push(json!({"path":part.canonical_path,"project_type":part.project_type,"evidence":part.evidence,"frameworks":part.frameworks,"runnable":part.runnable}));
                }
            }
        }
        let drafts = Self::drafts_for_paths(&root, pid, candidates)
            .into_iter()
            .map(|d| {
                json!({
                    "definition":services::summary(&d.definition),
                    "source":d.source,
                    "workspace_launch":d.workspace_launch,
                    "independent_entrypoint":d.independent_entrypoint
                })
            })
            .collect::<Vec<_>>();
        let services = views
            .iter()
            .map(|v| {
                let mut s = services::summary(&v.definition);
                s["state"] = json!(v.current_run.as_ref().map(|r| &r.state));
                s["directory_unavailable"] =
                    json!(services::directory(&root, &v.definition.working_directory).is_err());
                s
            })
            .collect::<Vec<_>>();
        let ids: HashSet<_> = views.iter().map(|v| &v.definition.id).collect();
        let groups = self.workspaces()?.into_iter()
            .filter(|g|g.service_ids.iter().any(|id|ids.contains(id)))
            .map(|g|json!({
                "id":g.id,"name":g.name,"revision":g.revision,
                "mixed":g.service_ids.iter().any(|id|!ids.contains(id)),
                "service_ids":g.service_ids.iter().filter(|id|ids.contains(id)).collect::<Vec<_>>()
            })).collect::<Vec<_>>();
        let pages = project
            .iter()
            .flat_map(|p| p.pages.iter().map(targets::page_summary))
            .collect::<Vec<_>>();
        Ok(json!({
            "mode":"inspect","path":path,"project":project.as_ref().map(project_summary),
            "link_suggestions":resolve_links(&root, project.as_ref(), &DetectedProjectLinks::default(), None)?,
            "services":services,"workspaces":groups,"pages":pages,
            "evidence":evidence,"drafts":drafts,"incomplete":scan.incomplete,"warnings":scan.warnings
        }))
    }
}
