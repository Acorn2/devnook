use crate::{model::Project, scanner::hard_skip};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{fs, io::Read, os::unix::fs::OpenOptionsExt, path::Path};
use url::Url;

const MAX_URL_LENGTH: usize = 2048;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CustomLink {
    #[serde(default)]
    pub id: String,
    pub name: String,
    pub url: String,
}

pub(crate) fn normalize_custom_links(
    mut links: Vec<CustomLink>,
    existing: &[CustomLink],
) -> Result<Vec<CustomLink>, String> {
    use std::collections::HashSet;
    let mut names = HashSet::new();
    let mut ids = HashSet::new();
    for link in &mut links {
        link.name = link.name.trim().into();
        if link.name.is_empty()
            || link.name.chars().count() > 60
            || link.name.chars().any(char::is_control)
        {
            return Err("链接名称应为 1–60 个字符".into());
        }
        if !names.insert(link.name.to_lowercase()) {
            return Err("同一项目的自定义链接名称不能重复".into());
        }
        link.url = validate_external_url(&link.url)?.ok_or("链接地址不能为空")?;
        if link.id.is_empty() {
            link.id = uuid::Uuid::new_v4().to_string();
        } else if !existing.iter().any(|old| old.id == link.id) || !ids.insert(link.id.clone()) {
            return Err("链接记录已变更，请重新打开项目编辑窗口".into());
        }
    }
    Ok(links)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProjectLinkKind {
    Repo,
    Homepage,
    Custom(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DetectedProjectLinks {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub homepage_url: Option<String>,
}

impl DetectedProjectLinks {
    pub(crate) fn only_missing(&self, project: Option<&Project>) -> Self {
        Self {
            repo_url: self.repo_url.clone().filter(|_| {
                project
                    .is_none_or(|p| p.candidate.repo_url.is_none() && p.repo_manual != Some(true))
            }),
            homepage_url: self.homepage_url.clone().filter(|_| {
                project.is_none_or(|p| {
                    p.candidate.homepage_url.is_none() && p.homepage_manual != Some(true)
                })
            }),
        }
    }

    pub(crate) fn is_empty(&self) -> bool {
        self.repo_url.is_none() && self.homepage_url.is_none()
    }
}

pub fn validate_external_url(raw: &str) -> Result<Option<String>, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.len() > MAX_URL_LENGTH
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err("链接地址格式无效或过长（最多 2048 字节）".into());
    }
    let parsed = Url::parse(trimmed).map_err(|_| "请输入有效的 http:// 或 https:// 链接地址")?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err("链接地址仅支持 http:// 或 https:// 协议".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("链接地址不能包含用户名或密码凭据".into());
    }
    if trimmed.contains('\\')
        || !trimmed.split_once("://").is_some_and(|(scheme, rest)| {
            scheme.eq_ignore_ascii_case(parsed.scheme()) && !rest.starts_with('/')
        })
    {
        return Err("请输入有效的 http:// 或 https:// 链接地址".into());
    }
    // Check decoded keys, including OAuth fragments and SPA query strings.
    for params in [parsed.query(), parsed.fragment()].into_iter().flatten() {
        if params.split('?').any(|part| {
            url::form_urlencoded::parse(part.as_bytes()).any(|(key, _)| {
                let key = key.to_ascii_lowercase().replace('-', "_");
                matches!(
                    key.as_str(),
                    "token"
                        | "signature"
                        | "sig"
                        | "apikey"
                        | "api_key"
                        | "password"
                        | "passwd"
                        | "secret"
                        | "authorization"
                        | "credential"
                        | "x_amz_credential"
                        | "auth"
                        | "jwt"
                ) || key.ends_with("_token")
                    || key.ends_with("_signature")
                    || key.ends_with("_secret")
            })
        }) {
            return Err("请移除链接中的令牌、密码或签名参数".into());
        }
    }
    Ok(Some(trimmed.to_string()))
}

pub fn normalize_git_remote_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_URL_LENGTH {
        return None;
    }

    // Handle SCP-like SSH syntax: [user@]host:owner/repo[.git]
    if !trimmed.contains("://") {
        let trimmed = trimmed.split(['?', '#']).next()?;
        let without_user = trimmed
            .rsplit_once('@')
            .map(|(_, rest)| rest)
            .unwrap_or(trimmed);
        let (host, raw_path) = without_user.split_once(':')?;
        if host.is_empty()
            || host.contains('/')
            || host.contains('\\')
            || host.chars().any(|c| c.is_whitespace() || c.is_control())
            || (!host.contains('.') && host != "localhost")
        {
            return None;
        }
        let raw_path = raw_path.trim_end_matches('/');
        let clean_path = raw_path
            .trim_start_matches('/')
            .strip_suffix(".git")
            .unwrap_or(raw_path.trim_start_matches('/'))
            .trim_end_matches('/');
        if clean_path.is_empty() {
            return None;
        }
        let candidate = format!("https://{host}/{clean_path}");
        return validate_external_url(&candidate).ok().flatten();
    }

    let mut parsed = Url::parse(trimmed).ok()?;
    match parsed.scheme() {
        "http" | "https" => {
            // Strip any embedded token/username/password from .git/config URLs.
            parsed.set_username("").ok()?;
            parsed.set_password(None).ok()?;
            let path = parsed.path().trim_end_matches('/').to_string();
            let stripped = path.strip_suffix(".git").unwrap_or(&path);
            let clean_path = if stripped == "/" {
                "/"
            } else {
                stripped.trim_end_matches('/')
            };
            parsed.set_path(clean_path);
            parsed.set_query(None);
            parsed.set_fragment(None);
            let result = parsed.to_string();
            let result = if clean_path == "/" {
                result
            } else {
                result.trim_end_matches('/').to_string()
            };
            validate_external_url(&result).ok().flatten()
        }
        "ssh" | "git" => {
            let host = parsed.host_str()?;
            if host.is_empty() || (!host.contains('.') && host != "localhost") {
                return None;
            }
            let raw_path = parsed.path().trim_matches('/');
            let clean_path = raw_path
                .strip_suffix(".git")
                .unwrap_or(raw_path)
                .trim_end_matches('/');
            if clean_path.is_empty() {
                return None;
            }
            let candidate = format!("https://{host}/{clean_path}");
            validate_external_url(&candidate).ok().flatten()
        }
        _ => None,
    }
}

fn read_link_file(path: &Path) -> Option<String> {
    // Reject symlinks in every component during open on macOS, including
    // parent directories replaced between discovery and manual detection.
    if !path.is_absolute() {
        return None;
    }
    #[cfg(target_os = "macos")]
    let flags = libc::O_NOFOLLOW_ANY;
    #[cfg(not(target_os = "macos"))]
    let flags = {
        if path.canonicalize().ok().as_deref() != Some(path) {
            return None;
        }
        libc::O_NOFOLLOW
    };
    const LIMIT: u64 = 1_048_576;
    let file = fs::OpenOptions::new()
        .read(true)
        .custom_flags(flags | libc::O_NONBLOCK)
        .open(path)
        .ok()?;
    let metadata = file.metadata().ok()?;
    if !metadata.is_file() || metadata.len() > LIMIT {
        return None;
    }
    let mut text = String::new();
    file.take(LIMIT + 1).read_to_string(&mut text).ok()?;
    (text.len() <= LIMIT as usize).then_some(text)
}

pub(crate) fn saved_url<'de, D: serde::Deserializer<'de>>(
    input: D,
) -> Result<Option<String>, D::Error> {
    // Legacy payloads may predate the sensitive-parameter checks. Never
    // surface an unsafe value in search, copy actions or local IPC.
    Ok(Option::<String>::deserialize(input)?
        .and_then(|raw| validate_external_url(&raw).ok().flatten()))
}

// Only use a linked worktree's common config within the explicitly selected
// scan root. Never follow an arbitrary gitdir, commondir or include directive.
pub(crate) fn worktree_repo(root: &Path, project: &Path) -> Option<String> {
    let marker = project.join(".git");
    if !project.starts_with(root) || !crate::scanner::plain_file(&marker) {
        return None;
    }
    let text = read_link_file(&marker)?;
    let raw = text.trim().strip_prefix("gitdir: ")?;
    if raw.len() > 4096 || raw.chars().any(char::is_control) {
        return None;
    }
    let mut dir = project.to_path_buf();
    let path = Path::new(raw);
    let relative = if path.is_absolute() {
        dir = root.to_path_buf();
        path.strip_prefix(root).ok()?
    } else {
        path
    };
    for component in relative.components() {
        use std::path::Component;
        match component {
            Component::Normal(name) if name == ".git" || !hard_skip(name.to_str()?) => {
                dir.push(name)
            }
            Component::ParentDir if dir != root => {
                dir.pop();
            }
            Component::CurDir => continue,
            _ => return None,
        }
    }
    let common = dir.parent()?.parent()?;
    if !common.starts_with(root)
        || !common.ends_with(".git")
        || !dir.parent()?.ends_with("worktrees")
        || Path::new(read_link_file(&dir.join("gitdir"))?.trim()) != marker
    {
        return None;
    }
    parse_git_config_remote(&read_link_file(&common.join("config"))?)
}

pub fn detect_git_repo_url(project_root: &Path) -> Option<String> {
    let git_dir = project_root.join(".git");
    let meta = fs::symlink_metadata(&git_dir).ok()?;
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return None;
    }
    let text = read_link_file(&git_dir.join("config"))?;
    parse_git_config_remote(&text)
}

fn parse_git_config_remote(text: &str) -> Option<String> {
    let mut current_remote: Option<String> = None;
    let mut origin_url: Option<String> = None;
    let mut first_remote_url: Option<String> = None;

    for raw_line in text.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            let inner = line[1..line.len() - 1].trim();
            current_remote = parse_remote_section_name(inner);
            continue;
        }
        let Some(remote_name) = current_remote.as_deref() else {
            continue;
        };
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        if !key.trim().eq_ignore_ascii_case("url") {
            continue;
        }
        let value = value.trim().trim_matches('"');
        let Some(normalized) = normalize_git_remote_url(value) else {
            continue;
        };
        if remote_name == "origin" && origin_url.is_none() {
            origin_url = Some(normalized);
            break;
        }
        if first_remote_url.is_none() {
            first_remote_url = Some(normalized);
        }
    }

    origin_url.or(first_remote_url)
}

fn parse_remote_section_name(section: &str) -> Option<String> {
    let rest = section.strip_prefix("remote")?.trim_start();
    if !rest.starts_with('"') || !rest.ends_with('"') || rest.len() < 2 {
        return None;
    }
    Some(rest[1..rest.len() - 1].to_string())
}

pub fn detect_homepage_url(project_root: &Path) -> Option<String> {
    if let Some(text) = read_link_file(&project_root.join("package.json")) {
        if let Ok(pkg) = serde_json::from_str::<Value>(&text) {
            if let Some(homepage) = pkg.get("homepage").and_then(Value::as_str) {
                if let Ok(Some(valid)) = validate_external_url(homepage) {
                    return Some(valid);
                }
            }
        }
    }

    if let Some(text) = read_link_file(&project_root.join("Cargo.toml")) {
        if let Some(homepage) = parse_cargo_homepage(&text) {
            if let Ok(Some(valid)) = validate_external_url(&homepage) {
                return Some(valid);
            }
        }
    }

    for relative in ["manifest.json", "public/manifest.json"] {
        if let Some(text) = read_link_file(&project_root.join(relative)) {
            if let Ok(manifest) = serde_json::from_str::<Value>(&text) {
                if let Some(homepage) = manifest.get("homepage_url").and_then(Value::as_str) {
                    if let Ok(Some(valid)) = validate_external_url(homepage) {
                        return Some(valid);
                    }
                }
            }
        }
    }

    None
}

fn parse_cargo_homepage(text: &str) -> Option<String> {
    let doc: toml::Value = toml::from_str(text).ok()?;
    doc.get("package")
        .and_then(|p| p.get("homepage"))
        .and_then(toml::Value::as_str)
        .or_else(|| {
            doc.get("workspace")?
                .get("package")?
                .get("homepage")?
                .as_str()
        })
        .map(str::to_owned)
}

fn same_as_repo(repo_url: &str, homepage_url: &str) -> bool {
    let strip = |u: &str| {
        u.split('#')
            .next()
            .unwrap_or(u)
            .trim_end_matches('/')
            .to_ascii_lowercase()
    };
    strip(repo_url) == strip(homepage_url)
}

pub fn detect_project_links(project_root: &Path) -> DetectedProjectLinks {
    let repo_url = detect_git_repo_url(project_root);
    deduplicate(repo_url, detect_homepage_url(project_root))
}

pub(crate) fn deduplicate(
    repo_url: Option<String>,
    homepage_url: Option<String>,
) -> DetectedProjectLinks {
    let homepage_url = homepage_url.filter(|homepage| {
        repo_url
            .as_deref()
            .is_none_or(|repo| !same_as_repo(repo, homepage))
    });
    DetectedProjectLinks {
        repo_url,
        homepage_url,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_git_remotes_and_strips_embedded_credentials() {
        assert_eq!(
            normalize_git_remote_url("git@git.test:owner/devnook.git").as_deref(),
            Some("https://git.test/owner/devnook")
        );
        assert_eq!(
            normalize_git_remote_url("git@code.test:group/sub/project.git").as_deref(),
            Some("https://code.test/group/sub/project")
        );
        assert_eq!(
            normalize_git_remote_url("ssh://git@git.test:22/owner/devnook.git").as_deref(),
            Some("https://git.test/owner/devnook")
        );
        assert_eq!(
            normalize_git_remote_url("https://token_secret@git.test/owner/devnook.git").as_deref(),
            Some("https://git.test/owner/devnook")
        );
        assert_eq!(
            normalize_git_remote_url("https://user:pass@code.test/org/repo.git").as_deref(),
            Some("https://code.test/org/repo")
        );
        assert_eq!(normalize_git_remote_url("/Users/dev/local-repo.git"), None);
        assert_eq!(normalize_git_remote_url("file:///tmp/repo.git"), None);
    }

    #[test]
    fn validates_external_urls_strictly() {
        assert_eq!(validate_external_url("   ").unwrap(), None);
        assert_eq!(
            validate_external_url("https://docs.devnook.test/app").unwrap(),
            Some("https://docs.devnook.test/app".into())
        );
        assert!(validate_external_url("javascript:alert(1)").is_err());
        assert!(validate_external_url("file:///etc/passwd").is_err());
        assert!(validate_external_url("https://token@git.test/owner/devnook").is_err());
        assert!(validate_external_url("not-a-url").is_err());
    }

    #[test]
    fn detects_repo_and_homepage_and_deduplicates_readme_homepage() {
        let dir = tempfile::TempDir::new().unwrap();
        fs::create_dir_all(dir.path().join(".git")).unwrap();
        fs::write(
            dir.path().join(".git/config"),
            "[core]\n    bare = false\n[remote \"upstream\"]\n    url = git@git.test:other/devnook.git\n[remote \"origin\"]\n    url = https://secret_tok@git.test/owner/devnook.git\n",
        )
        .unwrap();
        fs::write(
            dir.path().join("package.json"),
            r#"{"name":"devnook","homepage":"https://git.test/owner/devnook#readme"}"#,
        )
        .unwrap();

        let detected = detect_project_links(&dir.path().canonicalize().unwrap());
        assert_eq!(
            detected.repo_url.as_deref(),
            Some("https://git.test/owner/devnook")
        );
        assert_eq!(detected.homepage_url, None);

        fs::write(
            dir.path().join("package.json"),
            r#"{"name":"devnook","homepage":"https://app.devnook.test"}"#,
        )
        .unwrap();
        let detected = detect_project_links(&dir.path().canonicalize().unwrap());
        assert_eq!(
            detected.homepage_url.as_deref(),
            Some("https://app.devnook.test")
        );
    }

    #[test]
    fn detects_cargo_and_extension_manifest_homepages() {
        let dir = tempfile::TempDir::new().unwrap();
        fs::write(
            dir.path().join("Cargo.toml"),
            "[package]\nname = \"demo\"\nhomepage = \"https://demo.devnook.test\"\n",
        )
        .unwrap();
        assert_eq!(
            detect_homepage_url(&dir.path().canonicalize().unwrap()).as_deref(),
            Some("https://demo.devnook.test")
        );

        let ext = tempfile::TempDir::new().unwrap();
        fs::write(
            ext.path().join("manifest.json"),
            r#"{"manifest_version":3,"homepage_url":"https://store.devnook.test/detail/demo"}"#,
        )
        .unwrap();
        assert_eq!(
            detect_homepage_url(&ext.path().canonicalize().unwrap()).as_deref(),
            Some("https://store.devnook.test/detail/demo")
        );
    }

    #[test]
    fn rejects_secret_parameters_but_preserves_business_queries() {
        for suffix in [
            "?access%5Ftoken=x",
            "?X-Amz-Signature=x",
            "#/route?api-key=x",
            "#id_token=x",
            "?q=y&password=x",
        ] {
            assert!(validate_external_url(&format!("https://demo.test/{suffix}")).is_err());
        }
        assert_eq!(
            validate_external_url("https://demo.test/?id=42#guide")
                .unwrap()
                .as_deref(),
            Some("https://demo.test/?id=42#guide")
        );
        assert_eq!(
            parse_cargo_homepage("[package]\nhomepage='https://demo.test/#guide' # note")
                .as_deref(),
            Some("https://demo.test/#guide")
        );
    }

    #[test]
    fn skips_linked_manifest_parents_roots_and_files() {
        use std::os::unix::fs::symlink;
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let app = root.join("app");
        fs::create_dir(&app).unwrap();
        fs::write(
            root.join("manifest.json"),
            r#"{"homepage_url":"https://outside.test"}"#,
        )
        .unwrap();
        symlink(&root, app.join("public")).unwrap();
        symlink(root.join("manifest.json"), app.join("manifest.json")).unwrap();
        symlink(&root, root.join("alias")).unwrap();
        assert_eq!(detect_homepage_url(&app), None);
        assert_eq!(detect_homepage_url(&root.join("alias")), None);
        assert!(detect_homepage_url(&root).is_some());
    }

    #[test]
    fn worktree_requires_matching_backlink_and_scan_boundary() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path().canonicalize().unwrap();
        let app = root.join("feature");
        let meta = root.join("main/.git/worktrees/feature");
        fs::create_dir_all(&meta).unwrap();
        fs::create_dir(&app).unwrap();
        fs::write(app.join(".git"), format!("gitdir: {}", meta.display())).unwrap();
        fs::write(
            root.join("main/.git/config"),
            "[remote \"origin\"]\nurl = git@github.com:org/demo.git",
        )
        .unwrap();
        assert_eq!(worktree_repo(&root, &app), None);
        fs::write(meta.join("gitdir"), app.join(".git").to_str().unwrap()).unwrap();
        assert_eq!(
            worktree_repo(&root, &app).as_deref(),
            Some("https://github.com/org/demo")
        );
        assert_eq!(worktree_repo(&app, &app), None);
    }
}
