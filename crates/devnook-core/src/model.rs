use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ComponentCandidate {
    pub name: String,
    pub canonical_path: String,
    pub project_type: String,
    pub frameworks: Vec<String>,
    pub build_tools: Vec<String>,
    pub evidence: Vec<String>,
    pub runnable: bool,
    pub needs_review: bool,
    pub imported: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Candidate {
    pub id: String,
    pub name: String,
    pub root_path: String,
    pub canonical_path: String,
    pub project_type: String,
    pub frameworks: Vec<String>,
    pub build_tools: Vec<String>,
    pub evidence: Vec<String>,
    pub is_git: bool,
    pub is_monorepo: bool,
    pub parent_path: Option<String>,
    pub runnable: bool,
    pub needs_review: bool,
    pub imported: bool,
    #[serde(default)]
    pub components: Vec<ComponentCandidate>,
    #[serde(default)]
    pub boundary: String,
    #[serde(
        default,
        deserialize_with = "crate::project_links::saved_url",
        skip_serializing_if = "Option::is_none"
    )]
    pub repo_url: Option<String>,
    #[serde(
        default,
        deserialize_with = "crate::project_links::saved_url",
        skip_serializing_if = "Option::is_none"
    )]
    pub homepage_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    #[serde(flatten)]
    pub candidate: Candidate,
    // Missing provenance on older records protects existing non-empty links.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo_manual: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub homepage_manual: Option<bool>,
    pub default_ide: String,
    pub is_favorite: bool,
    pub category: String,
    pub created_at: u64,
    pub updated_at: u64,
    #[serde(default)]
    pub pages: Vec<ProjectPage>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub custom_links: Vec<crate::project_links::CustomLink>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_used_ms: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProjectPageKind {
    LocalHtml,
    ServicePath,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectPage {
    pub id: String,
    pub name: String,
    pub kind: ProjectPageKind,
    pub relative_path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub service_id: Option<String>,
    #[serde(default)]
    pub description: String,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectPageInput {
    #[serde(default)]
    pub id: String,
    pub project_id: String,
    pub name: String,
    pub kind: ProjectPageKind,
    pub relative_path: String,
    #[serde(default)]
    pub service_id: Option<String>,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectRegisterInput {
    pub path: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub category: Option<String>,
    #[serde(default)]
    pub project_type: Option<String>,
    #[serde(default)]
    pub frameworks: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectEdit {
    pub id: String,
    pub name: String,
    pub default_ide: String,
    pub is_favorite: bool,
    pub category: String,
    #[serde(default)]
    pub repo_url: Option<String>,
    #[serde(default)]
    pub homepage_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom_links: Option<Vec<crate::project_links::CustomLink>>,
}

fn default_terminal() -> String {
    "TERMINAL".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Settings {
    pub scan_depth: usize,
    pub refresh_seconds: u64,
    pub default_ide: String,
    #[serde(default = "default_terminal")]
    pub default_terminal: String,
    pub idea_path: String,
    pub vscode_path: String,
    pub cursor_path: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            scan_depth: 4,
            refresh_seconds: 2,
            default_ide: "VSCODE".into(),
            default_terminal: default_terminal(),
            idea_path: String::new(),
            vscode_path: String::new(),
            cursor_path: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ScanProgress {
    pub id: String,
    pub status: String,
    pub visited: usize,
    #[serde(default)]
    pub entries: usize,
    pub current_path: String,
    pub candidates: Vec<Candidate>,
    pub warnings: Vec<String>,
    #[serde(default)]
    pub incomplete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortBinding {
    pub pid: u32,
    pub name: String,
    pub address: String,
    pub port: u16,
    pub family: String,
    pub first_seen: u64,
    pub project_id: Option<String>,
    pub command: String,
    pub cwd: Option<String>,
    #[serde(default = "observed")]
    pub source: String,
    #[serde(default)]
    pub service_id: Option<String>,
    /// Display classification only; never grants ownership or process control.
    #[serde(default)]
    pub process_kind: ProcessKind,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ProcessKind {
    Service,
    DevelopmentTool,
    #[default]
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParentProcess {
    pub pid: u32,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessDetail {
    pub pid: u32,
    pub ppid: u32,
    pub pgid: u32,
    pub uid: u32,
    pub name: String,
    pub command: String,
    pub executable: Option<String>,
    pub cwd: Option<String>,
    pub start_time: String,
    pub elapsed: String,
    pub fingerprint: String,
    pub start_identity: Option<String>,
    pub bindings: Vec<PortBinding>,
    pub parents: Vec<ParentProcess>,
    pub project_id: Option<String>,
    pub suggested_project_id: Option<String>,
    pub confidence: String,
    pub source: String,
    pub can_stop: bool,
    pub stop_reason: String,
    #[serde(default)]
    pub service_id: Option<String>,
    #[serde(default)]
    pub memory_rss_bytes: Option<u64>,
    #[serde(default)]
    pub cpu_time_ms: Option<u64>,
}
fn observed() -> String {
    "OBSERVED".into()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StopPreview {
    pub token: String,
    pub process: ProcessDetail,
    pub expires_in_seconds: u64,
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}
pub fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
