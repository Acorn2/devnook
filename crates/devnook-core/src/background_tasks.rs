//! On-demand, local GUI inventory. Never load jobs or evaluate their commands.
mod command;
mod schedule;

use crate::{ipc::CoreClient, model::Project};
use chrono::{DateTime, Local};
use plist::Value;
use schedule::Trigger;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs::{self, OpenOptions},
    io::{self, ErrorKind, Read},
    os::unix::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

const MAX_FILE: u64 = 512 * 1024;
const MAX_ENTRIES: usize = 512;
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Source {
    User,
    Shared,
    Daemon,
    Cron,
}
impl Source {
    fn directory(self) -> Option<PathBuf> {
        match self {
            Self::User => Some(std::env::home_dir()?.join("Library/LaunchAgents")),
            Self::Shared => Some("/Library/LaunchAgents".into()),
            Self::Daemon => Some("/Library/LaunchDaemons".into()),
            Self::Cron => None,
        }
    }
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "snake_case")]
enum Issue {
    Unreadable,
    Invalid,
    InvalidSchedule,
    MissingDirectory,
    MissingExecutable,
    MissingScript,
    Exit,
    Duplicate,
}

#[derive(Serialize, Debug)]
struct Task {
    source: Source,
    file: Option<String>,
    line: Option<usize>,
    name: String,
    command: Option<String>,
    cwd: Option<String>,
    project_id: Option<String>,
    project_name: Option<String>,
    triggers: Vec<Trigger>,
    loaded: Option<bool>,
    pid: Option<u32>,
    exit_code: Option<i32>,
    issues: Vec<Issue>,
    #[serde(skip)]
    label: Option<String>,
}

impl Task {
    fn new(source: Source, file: Option<String>, line: Option<usize>) -> Self {
        Self {
            source,
            name: file
                .clone()
                .unwrap_or_else(|| format!("Cron #{}", line.unwrap_or_default())),
            file,
            line,
            command: None,
            cwd: None,
            project_id: None,
            project_name: None,
            triggers: vec![],
            loaded: None,
            pid: None,
            exit_code: None,
            issues: vec![],
            label: None,
        }
    }
}

#[derive(Serialize, Default)]
pub struct Inventory {
    tasks: Vec<Task>,
    incomplete: Vec<Source>,
    status_unavailable: bool,
}

fn valid_filename(file: &str) -> bool {
    !file.starts_with('.')
        && !file.contains('/')
        && file.ends_with(".plist")
        && !file.chars().any(char::is_control)
}

fn check_dir(path: &Path) -> io::Result<()> {
    let mut dir = PathBuf::new();
    for part in path.components() {
        dir.push(part);
        if !fs::symlink_metadata(&dir)?.is_dir() {
            return Err(ErrorKind::InvalidInput.into());
        }
    }
    Ok(())
}

fn read_plist(path: &Path) -> io::Result<Vec<u8>> {
    if !fs::symlink_metadata(path)?.is_file() {
        return Err(ErrorKind::InvalidInput.into());
    }
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)?;
    let meta = file.metadata()?;
    if !meta.is_file() || meta.len() > MAX_FILE {
        return Err(ErrorKind::InvalidInput.into());
    }
    let mut bytes = vec![];
    file.take(MAX_FILE + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_FILE {
        return Err(ErrorKind::InvalidData.into());
    }
    Ok(bytes)
}

// Bound the decoded tree as well as file size. Binary plists can reuse the
// same object many times, and nested collections otherwise recurse unboundedly.
fn bounded_plist(bytes: &[u8]) -> Option<Value> {
    use plist::stream::{Event, Reader};
    let mut depth = 0usize;
    let mut expanded = 0;
    let events = Reader::new(io::Cursor::new(bytes))
        .take(16_384)
        .take_while(|event| {
            match event {
                Ok(Event::StartArray(_) | Event::StartDictionary(_)) => depth += 1,
                Ok(Event::EndCollection) => depth = depth.saturating_sub(1),
                Ok(Event::String(s)) => expanded += s.len(),
                Ok(Event::Data(data)) => expanded += data.len(),
                _ => (),
            }
            depth <= 32 && expanded <= 2_097_152
        });
    Value::from_events(events).ok()
}

fn parse_plist(task: &mut Task, bytes: &[u8], projects: &[Project], now: DateTime<Local>) {
    let Some(Value::Dictionary(dict)) = bounded_plist(bytes) else {
        task.issues.push(Issue::Invalid);
        return;
    };
    if let Some(label) = dict.get("Label").and_then(Value::as_string).filter(|s| {
        !s.is_empty()
            && s.len() <= 512
            && !s.chars().any(|c| c.is_whitespace() || c.is_control())
            && !s.contains("://")
            && !s.contains('=')
    }) {
        task.name = label.to_owned();
        task.label = Some(label.to_owned());
    } else {
        task.issues.push(Issue::Invalid);
    }
    let (triggers, invalid) = schedule::launch(&dict, now);
    task.triggers = triggers;
    if invalid {
        task.issues.push(Issue::InvalidSchedule);
    }
    command::launch(task, &dict, projects);
    let mut seen = Vec::new();
    for issue in std::mem::take(&mut task.issues) {
        if !seen.contains(&issue) {
            seen.push(issue);
        }
    }
    task.issues = seen;
}

impl Inventory {
    fn directory(
        &mut self,
        source: Source,
        dir: &Path,
        projects: &[Project],
        now: DateTime<Local>,
    ) {
        let entries = match check_dir(dir).and_then(|_| fs::read_dir(dir)) {
            Ok(entries) => entries,
            Err(e) if e.kind() == ErrorKind::NotFound => return,
            Err(_) => {
                self.incomplete.push(source);
                return;
            }
        };
        let mut incomplete = false;
        let mut bytes_read = 0;
        for (index, entry) in entries.enumerate() {
            if index >= MAX_ENTRIES || bytes_read >= 16 * 1024 * 1024 {
                incomplete = true;
                break;
            }
            let Ok(entry) = entry else {
                incomplete = true;
                continue;
            };
            let Ok(file) = entry.file_name().into_string() else {
                incomplete = true;
                continue;
            };
            if !valid_filename(&file) {
                continue;
            }
            let mut task = Task::new(source, Some(file), None);
            match read_plist(&entry.path()) {
                Ok(bytes) => {
                    bytes_read += bytes.len();
                    parse_plist(&mut task, &bytes, projects, now);
                }
                Err(e) if e.kind() == ErrorKind::InvalidInput => {
                    incomplete = true;
                    continue;
                }
                Err(_) => task.issues.push(Issue::Unreadable),
            }
            self.tasks.push(task);
        }
        if incomplete {
            self.incomplete.push(source);
        }
    }

    fn cron(&mut self, text: &str, projects: &[Project], now: DateTime<Local>) {
        let mut count = 0;
        for (index, line) in text.lines().enumerate() {
            let line = line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if let Some((name, _)) = line.split_once('=') {
                if name
                    .trim()
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_')
                {
                    continue;
                }
            }
            if count >= MAX_ENTRIES {
                self.incomplete.push(Source::Cron);
                break;
            }
            count += 1;
            let mut task = Task::new(Source::Cron, None, Some(index + 1));
            if let Some((trigger, cmd)) = schedule::cron_line(line, now) {
                task.triggers.push(trigger);
                command::cron(&mut task, cmd, projects);
            } else {
                task.issues.push(Issue::InvalidSchedule);
            }
            self.tasks.push(task);
        }
    }

    // launchctl list reports the caller's domain. System daemons must never
    // inherit a user agent's PID, even if their identifiers are identical.
    fn attach_status(&mut self, listing: Option<&str>) {
        let statuses = listing.and_then(parse_listing);
        self.status_unavailable = statuses.is_none();
        let mut counts = HashMap::new();
        for task in &self.tasks {
            if let Some(label) = &task.label {
                *counts
                    .entry((task.source == Source::Daemon, label.clone()))
                    .or_insert(0) += 1;
            }
        }
        for task in &mut self.tasks {
            let Some(label) = &task.label else {
                continue;
            };
            if counts[&(task.source == Source::Daemon, label.clone())] > 1 {
                task.issues.push(Issue::Duplicate);
                continue;
            }
            if task.source == Source::Daemon {
                continue;
            }
            let Some(map) = &statuses else {
                continue;
            };
            task.loaded = Some(map.contains_key(label.as_str()));
            if let Some(&(pid, status)) = map.get(label.as_str()) {
                task.pid = pid;
                task.exit_code = status;
                if status.is_some_and(|s| s != 0) {
                    task.issues.push(Issue::Exit);
                }
            }
        }
    }
}

type Listing<'a> = HashMap<&'a str, (Option<u32>, Option<i32>)>;
fn parse_listing(text: &str) -> Option<Listing<'_>> {
    let mut lines = text.lines();
    if !lines
        .next()?
        .split_whitespace()
        .eq(["PID", "Status", "Label"])
    {
        return None;
    }
    let mut map = HashMap::new();
    for line in lines {
        let mut parts = line.splitn(3, '\t');
        let pid = match parts.next()?.trim() {
            "-" => None,
            n => Some(n.parse().ok()?),
        };
        let status = match parts.next()?.trim() {
            "-" => None,
            n => Some(n.parse().ok()?),
        };
        map.insert(parts.next()?.trim(), (pid, status));
    }
    Some(map)
}

fn capture(mut pipe: impl Read) -> io::Result<Vec<u8>> {
    let mut bytes = vec![];
    pipe.by_ref().take(2_097_153).read_to_end(&mut bytes)?;
    if bytes.len() > 2_097_152 {
        return Err(ErrorKind::InvalidData.into());
    }
    Ok(bytes)
}

fn diagnostic(program: &str, arg: &str) -> Option<String> {
    let mut child = Command::new(program)
        .arg(arg)
        .env("LC_ALL", "C")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .ok()?;
    let out = child.stdout.take()?;
    let err = child.stderr.take()?;
    let stdout = thread::spawn(move || capture(out));
    let stderr = thread::spawn(move || capture(err));
    let start = Instant::now();
    let status = loop {
        match child.try_wait() {
            Ok(Some(s)) => break s,
            Ok(None) if start.elapsed() < Duration::from_secs(3) => {
                thread::sleep(Duration::from_millis(15))
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    };
    let bytes = stdout.join().ok()?.ok()?;
    let errors = stderr.join().ok()?.ok()?;
    if status.success() {
        return String::from_utf8(bytes).ok();
    }
    let message = String::from_utf8_lossy(&errors);
    let reason = message.strip_prefix("crontab: ").unwrap_or(&message);
    (program == "/usr/bin/crontab"
        && status.code() == Some(1)
        && reason.starts_with("no crontab for "))
    .then(String::new)
}

impl CoreClient {
    pub fn background_tasks(&self) -> Result<Inventory, String> {
        if !cfg!(target_os = "macos") {
            return Err("unavailable".into());
        }
        let projects = self.projects()?;
        Ok(Inventory::collect(
            &projects,
            Local::now(),
            Source::directory,
            diagnostic("/usr/bin/crontab", "-l").as_deref(),
            diagnostic("/bin/launchctl", "list").as_deref(),
        ))
    }
}

impl Inventory {
    fn collect(
        projects: &[Project],
        now: DateTime<Local>,
        directory: impl Fn(Source) -> Option<PathBuf>,
        cron: Option<&str>,
        listing: Option<&str>,
    ) -> Self {
        let mut inventory = Self::default();
        for source in [Source::User, Source::Shared, Source::Daemon] {
            if let Some(dir) = directory(source) {
                inventory.directory(source, &dir, projects, now);
            } else {
                inventory.incomplete.push(source);
            }
        }
        if let Some(text) = cron {
            inventory.cron(text, projects, now);
        } else {
            inventory.incomplete.push(Source::Cron);
        }
        inventory.attach_status(listing);
        inventory.tasks.sort_by_cached_key(|task| {
            (
                task.issues.is_empty(),
                task.project_id.is_none(),
                task.name.to_lowercase(),
            )
        });
        inventory
    }
}

fn checked_file(dir: &Path, file: &str) -> Option<PathBuf> {
    if !valid_filename(file) {
        return None;
    }
    check_dir(dir).ok()?;
    let path = dir.join(file);
    fs::symlink_metadata(&path).ok()?.is_file().then_some(path)
}

pub fn reveal(source: Source, file: &str) -> Result<(), String> {
    let path = source
        .directory()
        .and_then(|dir| checked_file(&dir, file))
        .ok_or("unavailable")?;
    if Command::new("/usr/bin/open")
        .arg("-R")
        .arg(path)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
    {
        Ok(())
    } else {
        Err("unavailable".into())
    }
}

#[cfg(test)]
mod tests;
