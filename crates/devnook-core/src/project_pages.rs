use crate::{
    model::{
        now, Candidate, Project, ProjectPage, ProjectPageInput, ProjectPageKind,
        ProjectRegisterInput,
    },
    service_storage, storage, Core,
};
use rusqlite::TransactionBehavior;
use std::{
    fs,
    path::{Component, Path, PathBuf},
};
use url::Url;
use uuid::Uuid;

pub(crate) const INVALID_SERVICE_PATH: &str =
    "服务页面路径必须以 / 开头，且不能包含主机、反斜杠、空白或控制字符（最多 512 字节）";

pub(crate) fn validate_register_dir(raw_path: &str) -> Result<PathBuf, String> {
    let path = Path::new(raw_path);
    if !path.is_absolute() {
        return Err("登记项目需要绝对目录路径".into());
    }
    // Remove trailing separators and interior "." before testing the last entry.
    let path: PathBuf = path.components().collect();
    let metadata = fs::symlink_metadata(&path).map_err(|_| "项目目录不存在或不可访问")?;
    if metadata.file_type().is_symlink() || !metadata.is_dir() {
        return Err("登记路径必须是真实目录，不能是符号链接".into());
    }
    let path = path
        .canonicalize()
        .map_err(|_| "项目目录不存在或不可访问")?;
    path.to_str().ok_or("项目目录路径必须为 UTF-8")?;
    Ok(path)
}

pub(crate) fn validate_local_html_path(
    project_root: &Path,
    relative_path: &str,
) -> Result<(String, PathBuf), String> {
    let invalid_path = "HTML 路径必须是项目内的相对路径（最多 512 字节）";
    // Path::components normalizes repeated separators and interior ".".
    if relative_path.len() > 512
        || relative_path.contains('\\')
        || relative_path.chars().any(char::is_control)
        || relative_path
            .split('/')
            .any(|part| matches!(part, "" | "." | ".."))
    {
        return Err(invalid_path.into());
    }

    let invalid_root = "项目目录已变化或不可访问";
    let canonical_root = project_root.canonicalize().map_err(|_| invalid_root)?;
    if canonical_root != project_root || !canonical_root.is_dir() {
        return Err(invalid_root.into());
    }

    let mut file = canonical_root.clone();
    let mut parts = Path::new(relative_path).components().peekable();
    while let Some(part) = parts.next() {
        let Component::Normal(part) = part else {
            return Err(invalid_path.into());
        };
        file.push(part);
        let metadata = fs::symlink_metadata(&file).map_err(|_| "HTML 文件不存在或不可访问")?;
        if metadata.file_type().is_symlink() {
            return Err("HTML 路径不能包含符号链接".into());
        }
        if parts.peek().is_none() && !metadata.is_file() {
            return Err("请选择 .html 或 .htm 文件".into());
        }
    }
    if !file
        .extension()
        .and_then(|ext| ext.to_str())
        .is_some_and(|ext| ext.eq_ignore_ascii_case("html") || ext.eq_ignore_ascii_case("htm"))
    {
        return Err("请选择 .html 或 .htm 文件".into());
    }

    let canonical_file = file
        .canonicalize()
        .map_err(|_| "HTML 文件不存在或不可访问")?;
    if canonical_file != file || !canonical_file.starts_with(&canonical_root) {
        return Err("HTML 文件必须位于项目目录内，且不能经过符号链接".into());
    }
    Ok((relative_path.into(), canonical_file))
}

pub(crate) fn validate_service_relative_path(relative_path: &str) -> Result<String, String> {
    join_service_page_url("http://127.0.0.1:8080/", relative_path)?;
    Ok(relative_path.into())
}

pub(crate) fn join_service_page_url(base_url: &str, relative_path: &str) -> Result<String, String> {
    if relative_path.len() > 512
        || !relative_path.starts_with('/')
        || relative_path.starts_with("//")
        || relative_path.contains("://")
        || relative_path.contains('\\')
        || relative_path
            .chars()
            .any(|c| c.is_whitespace() || c.is_control())
    {
        return Err(INVALID_SERVICE_PATH.into());
    }
    let invalid_address = "服务页面地址无效";
    let base = Url::parse(base_url).map_err(|_| invalid_address)?;
    if !matches!(base.scheme(), "http" | "https")
        || base.host().is_none()
        || !base.username().is_empty()
        || base.password().is_some()
    {
        return Err(invalid_address.into());
    }
    let joined = base.join(relative_path).map_err(|_| INVALID_SERVICE_PATH)?;
    if joined.origin() != base.origin() {
        return Err(INVALID_SERVICE_PATH.into());
    }
    Ok(joined.into())
}

pub(crate) fn open_local_html_in_browser(canonical_file: &Path) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        if let Some(bundle) = crate::ide::macos::default_http_browser_bundle_id() {
            if Command::new("/usr/bin/open")
                .args(["-b", &bundle])
                .arg(canonical_file)
                .status()
                .is_ok_and(|status| status.success())
            {
                return Ok(());
            }
        }
        let status = Command::new("/usr/bin/open")
            .arg(canonical_file)
            .status()
            .map_err(|_| "无法打开 HTML 文件，请检查系统默认应用设置")?;
        if !status.success() {
            return Err("系统默认应用未接受 HTML 文件打开请求".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = canonical_file;
        Err("浏览器快捷打开目前仅支持 macOS".into())
    }
}

pub(crate) fn normalized_registration(
    input: ProjectRegisterInput,
) -> Result<ProjectRegisterInput, String> {
    let directory = validate_register_dir(&input.path)?;
    let canonical_path = directory.to_str().ok_or("项目目录路径必须为 UTF-8")?;
    let name = input.name.map(|value| value.trim().to_string());
    let category = input.category.map(|value| value.trim().to_string());
    if name.as_ref().is_some_and(|value| value.len() > 160)
        || category.as_ref().is_some_and(|value| value.len() > 80)
    {
        return Err("项目名称或分类长度不合法".into());
    }
    let project_type = input.project_type.map(|value| value.trim().to_string());
    let types = [
        "NODE", "JAVA", "PYTHON", "RUST", "GO", "DOTNET", "PHP", "RUBY", "DART", "SWIFT", "CPP",
        "STATIC", "MIXED", "UNKNOWN",
    ];
    if project_type
        .as_ref()
        .is_some_and(|value| !value.is_empty() && !types.contains(&value.as_str()))
    {
        return Err("登记的项目类型无效".into());
    }
    let mut frameworks = input.frameworks;
    if let Some(values) = frameworks.as_mut() {
        if values.len() > 16 || values.iter().any(|value| value.trim().chars().count() > 40) {
            return Err("项目框架最多 16 项，每项最多 40 字符".into());
        }
        for value in values.iter_mut() {
            *value = value.trim().to_string();
        }
        values.retain(|value| !value.is_empty());
    }

    Ok(ProjectRegisterInput {
        path: canonical_path.to_string(),
        name,
        category,
        project_type,
        frameworks,
    })
}

impl Core {
    pub fn register_project(&self, input: ProjectRegisterInput) -> Result<Project, String> {
        self.register_with_candidate(input, None, None)
    }

    pub(crate) fn register_with_candidate(
        &self,
        input: ProjectRegisterInput,
        scanned: Option<Candidate>,
        links: Option<crate::project_links::DetectedProjectLinks>,
    ) -> Result<Project, String> {
        let ProjectRegisterInput {
            path,
            name,
            category,
            project_type,
            frameworks,
        } = normalized_registration(input)?;
        let canonical_path = path.as_str();
        let directory = Path::new(canonical_path);
        let candidate = scanned.unwrap_or_else(|| {
            let detected_links = crate::project_links::detect_project_links(directory);
            Candidate {
                id: String::new(),
                name: directory
                    .file_name()
                    .and_then(|name| name.to_str())
                    .unwrap_or(canonical_path)
                    .into(),
                root_path: canonical_path.into(),
                canonical_path: canonical_path.into(),
                project_type: "UNKNOWN".into(),
                frameworks: vec![],
                build_tools: vec![],
                evidence: vec![],
                is_git: crate::scanner::git_boundary(directory),
                is_monorepo: false,
                parent_path: None,
                runnable: false,
                needs_review: false,
                imported: true,
                components: vec![],
                boundary: String::new(),
                repo_url: detected_links.repo_url,
                homepage_url: detected_links.homepage_url,
            }
        });
        if candidate.canonical_path != path {
            return Err("扫描候选与登记目录不匹配".into());
        }
        let mut db = self.db.lock().map_err(|_| "项目库锁异常")?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let project = storage::upsert_registered_project(
            &tx,
            candidate,
            name,
            category,
            project_type,
            frameworks,
            links,
            &storage::settings(&tx)?,
        )?;
        storage::audit(&tx, "register_project", &project.candidate.id, "OK")?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(project)
    }

    pub fn save_project_page(&self, input: ProjectPageInput) -> Result<Project, String> {
        let name = input.name.trim();
        if name.is_empty() || name.chars().count() > 80 {
            return Err("页面名称不能为空，且最多 80 字符".into());
        }
        if input.description.chars().count() > 160 {
            return Err("页面说明最多 160 字符".into());
        }
        let mut db = self.db.lock().map_err(|_| "项目库锁异常")?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let project = storage::project(&tx, &input.project_id)?;
        let (relative_path, service_id) = match input.kind {
            ProjectPageKind::LocalHtml => (
                validate_local_html_path(
                    Path::new(&project.candidate.canonical_path),
                    &input.relative_path,
                )?
                .0,
                None,
            ),
            ProjectPageKind::ServicePath => {
                let id = input.service_id.ok_or("请选择本项目的服务")?;
                let service = service_storage::definition(&tx, &id)?;
                if service.project_id != input.project_id {
                    return Err("关联服务必须属于当前项目".into());
                }
                (
                    validate_service_relative_path(&input.relative_path)?,
                    Some(id),
                )
            }
        };

        let mut pages = project.pages;
        let existing = if input.id.is_empty() {
            pages.iter().position(|page| {
                page.kind == input.kind
                    && page.relative_path == relative_path
                    && page.service_id == service_id
            })
        } else {
            Some(
                pages
                    .iter()
                    .position(|page| page.id == input.id)
                    .ok_or("项目快捷页面不存在")?,
            )
        };
        let timestamp = now();
        let mut page = ProjectPage {
            id: String::new(),
            name: name.into(),
            kind: input.kind,
            relative_path,
            service_id,
            description: input.description.trim().into(),
            created_at: timestamp,
            updated_at: timestamp,
        };
        if let Some(index) = existing {
            page.id = pages[index].id.clone();
            page.created_at = pages[index].created_at;
            pages[index] = page;
        } else {
            if pages.len() >= 32 {
                return Err("每个项目最多保存 32 个快捷页面".into());
            }
            page.id = Uuid::new_v4().to_string();
            pages.push(page);
        }
        let project = storage::save_project_pages(&tx, &input.project_id, pages)?;
        storage::audit(&tx, "save_project_page", &input.project_id, "OK")?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(project)
    }

    pub fn remove_project_page(&self, project_id: &str, page_id: &str) -> Result<Project, String> {
        let mut db = self.db.lock().map_err(|_| "项目库锁异常")?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|e| e.to_string())?;
        let mut pages = storage::project(&tx, project_id)?.pages;
        let index = pages
            .iter()
            .position(|page| page.id == page_id)
            .ok_or("项目快捷页面不存在")?;
        pages.remove(index);
        let project = storage::save_project_pages(&tx, project_id, pages)?;
        storage::audit(&tx, "remove_project_page", project_id, "OK")?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(project)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_service_page_paths_on_the_verified_origin() {
        assert_eq!(
            join_service_page_url("http://127.0.0.1:3500/", "/docs?tab=port#usage").unwrap(),
            "http://127.0.0.1:3500/docs?tab=port#usage"
        );
        assert_eq!(
            join_service_page_url("https://[::1]:8443/", "/报告.html").unwrap(),
            "https://[::1]:8443/%E6%8A%A5%E5%91%8A.html"
        );
        assert!(validate_service_relative_path("/").is_ok());
        assert!(validate_service_relative_path(&format!("/{}", "a".repeat(511))).is_ok());
        assert!(validate_service_relative_path(&format!("/{}", "a".repeat(512))).is_err());
        for input in [
            "",
            "docs",
            "http://evil.test",
            "//evil.test",
            "/\\evil.test",
            "/some?fallback=https://evil.test",
            "/with space",
            "/\r\n//evil.test",
            "/\t",
            "/\u{7f}",
            "/\u{00a0}",
            "/\0",
        ] {
            assert!(
                join_service_page_url("http://localhost:8000/", input).is_err(),
                "{input:?}"
            );
        }
        assert!(join_service_page_url("file:///tmp/", "/docs").is_err());
        assert!(join_service_page_url("http://user@localhost:8000/", "/docs").is_err());
    }
}
