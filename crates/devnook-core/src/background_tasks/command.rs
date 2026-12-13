use super::{Issue, Task};
use crate::{
    model::Project,
    process::{match_project, redact_command},
    service_drafts::{parse_command, CommandSpec},
};
use plist::{Dictionary, Value};
use std::{
    fs,
    io::ErrorKind,
    path::{Component, Path, PathBuf},
};

fn safe_word(word: &str) -> bool {
    !word.is_empty()
        && word.len() <= 2048
        && !word.chars().any(char::is_control)
        && !word.contains(['$', '`', '*', '?', '[', '=', '%', '|', ';', '>', '<', '&'])
        && !word.contains("://")
        && !word.starts_with('~')
        && redact_command(word) == word
        && Path::new(word).components().all(|part| {
            part != Component::ParentDir && !part.as_os_str().to_string_lossy().starts_with(".env")
        })
}

fn absolute(word: &str, cwd: Option<&str>) -> Option<PathBuf> {
    if !safe_word(word) {
        return None;
    }
    let path = Path::new(word);
    if path.is_absolute() {
        Some(path.to_owned())
    } else {
        Some(Path::new(cwd?).join(path))
    }
}

fn missing(path: &Path, dir: bool) -> bool {
    // A missing path is evidence. An unreadable path or a link is inconclusive.
    let mut prefix = PathBuf::new();
    for part in path.components() {
        prefix.push(part);
        match fs::symlink_metadata(&prefix) {
            Ok(m) if m.is_symlink() => return false,
            Ok(m) if prefix == path => return if dir { !m.is_dir() } else { !m.is_file() },
            Err(e) => return e.kind() == ErrorKind::NotFound,
            _ => (),
        }
    }
    false
}

fn basename(word: &str) -> &str {
    word.rsplit('/').next().unwrap_or(word)
}

// Only keep the executable and an unambiguous script operand. Inline programs,
// environment values, redirections and arbitrary flags never go to the WebView.
fn inspect(task: &mut Task, mut spec: CommandSpec, projects: &[Project]) {
    // One static shell wrapper only. Never surface arbitrary inline strings.
    let mut wrapper = None;
    if matches!(basename(&spec.executable), "bash" | "sh" | "zsh" | "dash")
        && spec.args.len() == 2
        && matches!(spec.args[0].as_str(), "-c" | "-lc" | "-cl")
    {
        let (dir, inner) = static_command(&spec.args[1]);
        if let Some(inner) = inner.filter(|s| {
            safe_word(&s.executable)
                && (s.executable.starts_with('/')
                    || matches!(
                        basename(&s.executable),
                        "python"
                            | "python3"
                            | "node"
                            | "sh"
                            | "bash"
                            | "zsh"
                            | "ruby"
                            | "perl"
                            | "php"
                            | "osascript"
                    ))
        }) {
            if dir.is_some() {
                task.cwd = dir;
            }
            wrapper = Some(format!(
                "{} {} … → ",
                basename(&spec.executable),
                spec.args[0]
            ));
            spec = inner;
        }
    }

    let cwd = task.cwd.as_deref();
    let mut paths = Vec::new();
    if let Some(dir) = cwd {
        if missing(Path::new(dir), true) {
            task.issues.push(Issue::MissingDirectory);
        }
        paths.push(PathBuf::from(dir));
    }
    let mut args = &spec.args[..];
    let mut program = spec.executable.as_str();
    if basename(program) == "env" {
        while args
            .first()
            .is_some_and(|arg| arg.contains('=') && !arg.starts_with('-'))
        {
            args = &args[1..];
        }
        if let Some(first) = args.first().filter(|p| !p.starts_with('-')) {
            program = first;
            args = &args[1..];
        }
    }
    if safe_word(program) && !program.starts_with('-') {
        let mut summary = program.to_owned();
        let mut name = basename(program);
        if program.contains('/') {
            if let Some(path) = absolute(program, cwd) {
                if missing(&path, false) {
                    task.issues.push(Issue::MissingExecutable);
                }
                paths.push(path);
            }
        }
        let interpreter = matches!(
            name,
            "sh" | "zsh"
                | "bash"
                | "dash"
                | "python"
                | "python3"
                | "ruby"
                | "perl"
                | "php"
                | "node"
                | "osascript"
                | "swift"
                | "bun"
        ) || name
            .strip_prefix("python3.")
            .is_some_and(|v| v.parse::<u8>().is_ok());
        if interpreter {
            if let Some(script) = args.first().filter(|s| {
                !s.starts_with('-') && safe_word(s) && (s.contains('/') || s.contains('.'))
            }) {
                name = basename(script);
                summary.push(' ');
                summary.push_str(script);
                if let Some(path) = absolute(script, cwd) {
                    if missing(&path, false) {
                        task.issues.push(Issue::MissingScript);
                    }
                    paths.push(path);
                }
                args = &args[1..];
            }
        }
        if !args.is_empty() {
            summary.push_str(" …");
        }
        task.command = Some(wrapper.unwrap_or_default() + &summary);
        if task.line.is_some() {
            task.name = name.to_owned();
        }
    }
    // Do not attribute conflicting paths to an arbitrary project.
    let mut matches = paths
        .iter()
        .filter_map(|p| match_project(p.to_str()?, projects));
    if let Some(p) = matches.next() {
        if matches.all(|other| other.candidate.id == p.candidate.id) {
            task.project_id = Some(p.candidate.id.clone());
            task.project_name = Some(p.candidate.name.clone());
        }
    }
}

pub(super) fn launch(task: &mut Task, dict: &Dictionary, projects: &[Project]) {
    task.cwd = dict
        .get("WorkingDirectory")
        .and_then(Value::as_string)
        .filter(|s| Path::new(s).is_absolute() && safe_word(s))
        .map(str::to_owned);
    let argv = dict
        .get("ProgramArguments")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default();
    let exe = dict
        .get("Program")
        .and_then(Value::as_string)
        .or_else(|| argv.first()?.as_string());
    if let Some(executable) = exe.filter(|s| !s.is_empty()) {
        let Some(args) = argv
            .iter()
            .skip(1)
            .take(16)
            .map(|v| v.as_string().map(str::to_owned))
            .collect::<Option<Vec<_>>>()
        else {
            task.issues.push(Issue::Invalid);
            return;
        };
        inspect(
            task,
            CommandSpec {
                executable: executable.to_owned(),
                args,
            },
            projects,
        );
    } else if !dict.contains_key("BundleProgram") {
        task.issues.push(Issue::Invalid);
    }
}

fn static_command(command: &str) -> (Option<String>, Option<CommandSpec>) {
    let mut command = command.trim();
    let mut dir = None;
    if let Some((cd, rest)) = command.split_once("&&") {
        if let Ok(spec) = parse_command(cd) {
            if spec.executable == "cd"
                && spec.args.len() == 1
                && safe_word(&spec.args[0])
                && Path::new(&spec.args[0]).is_absolute()
            {
                dir = Some(spec.args[0].clone());
                command = rest.trim();
            }
        }
    }
    // A redirection is common in cron. Only accept a separately parseable prefix.
    let prefix = command.split('>').next().unwrap_or_default();
    (dir, parse_command(prefix).ok())
}

pub(super) fn cron(task: &mut Task, command: &str, projects: &[Project]) {
    let (dir, spec) = static_command(command.split('%').next().unwrap_or_default());
    task.cwd = dir;
    if let Some(spec) = spec {
        inspect(task, spec, projects);
    }
}
