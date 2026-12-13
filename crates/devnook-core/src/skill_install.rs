//! Local GUI only. The caller selects a known client, never a destination path or payload.
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{ErrorKind, Read},
    os::unix::fs::{DirBuilderExt, OpenOptionsExt},
    path::{Path, PathBuf},
    sync::Mutex,
};
use uuid::Uuid;

const NAME: &str = "devnook-register";
const TARGETS: [(&str, &str); 3] = [
    ("codex", ".codex"),
    ("claude", ".claude"),
    ("agents", ".agents"),
];
const FILES: [(&str, &str); 4] = [
    (
        "SKILL.md",
        include_str!("../../../skills/devnook-register/SKILL.md"),
    ),
    (
        "references/discovery.md",
        include_str!("../../../skills/devnook-register/references/discovery.md"),
    ),
    (
        "references/cli-and-schema.md",
        include_str!("../../../skills/devnook-register/references/cli-and-schema.md"),
    ),
    (
        "scripts/apply-registration.mjs",
        include_str!("../../../skills/devnook-register/scripts/apply-registration.mjs"),
    ),
];
static INSTALL: Mutex<()> = Mutex::new(());
#[derive(Serialize)]
pub struct SkillStatus {
    target: String,
    state: &'static str,
    linked: bool,
    version: Option<String>,
    bundled: String,
    fingerprint: String,
    backup: Option<String>,
}

fn version(text: &str) -> Option<String> {
    let header = text.strip_prefix("---\n")?.split_once("\n---")?.0;
    if !header.lines().any(|l| l.trim() == "name: devnook-register") {
        return None;
    }
    let value = header
        .lines()
        .find_map(|l| l.trim().strip_prefix("version:"))?
        .trim()
        .trim_matches(['\'', '"']);
    parse_version(value).map(|_| value.into())
}
fn parse_version(text: &str) -> Option<[u32; 3]> {
    text.split('.')
        .map(str::parse)
        .collect::<Result<Vec<_>, _>>()
        .ok()?
        .try_into()
        .ok()
}
fn client(home: &Path, target: &str) -> Result<PathBuf, String> {
    TARGETS
        .iter()
        .find(|(id, _)| target == *id)
        .map(|(_, dir)| home.join(dir))
        .ok_or_else(|| "不支持的 Skill 目录".into())
}
fn ensure_dir(dir: &Path, create: bool) -> Result<bool, String> {
    match dir.symlink_metadata() {
        Ok(m) if m.is_dir() => Ok(true),
        Err(e) if e.kind() == ErrorKind::NotFound => {
            if create {
                fs::DirBuilder::new()
                    .mode(0o700)
                    .create(dir)
                    .map_err(|_| "无法创建 Skill 目录")?;
            }
            Ok(create)
        }
        _ => Err("Skill 目录不可访问或包含链接".into()),
    }
}
fn file(dir: &Path, rel: &str) -> Result<Option<String>, String> {
    if let Some((parent, _)) = rel.split_once('/') {
        if !ensure_dir(&dir.join(parent), false)? {
            return Ok(None);
        }
    }
    let path = dir.join(rel);
    match path.symlink_metadata() {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Ok(m) if m.is_file() && m.len() <= 524288 => {}
        _ => return Err("Skill 文件异常".into()),
    }
    let mut text = String::new();
    fs::OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)
        .and_then(|f| f.take(524289).read_to_string(&mut text))
        .map_err(|_| "无法读取 Skill 文件")?;
    Ok(Some(text))
}
fn status(home: &Path, target: &str) -> SkillStatus {
    let mut s = SkillStatus {
        target: target.into(),
        state: "missing",
        linked: false,
        version: None,
        bundled: version(FILES[0].1).expect("bundled skill version"),
        fingerprint: String::new(),
        backup: None,
    };
    if inspect(home, &mut s).is_err() {
        s.state = "blocked";
    }
    s
}
fn inspect(home: &Path, s: &mut SkillStatus) -> Result<(), String> {
    let base = client(home, &s.target)?;
    let skills = base.join("skills");
    if !ensure_dir(&base, false)? || !ensure_dir(&skills, false)? {
        return Ok(());
    }
    let path = skills.join(NAME);
    let metadata = match path.symlink_metadata() {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        other => other.map_err(|_| "Skill 目录不可访问")?,
    };
    s.linked = metadata.is_symlink();
    // Linked checkouts are read-only, even when they need an update.
    let dir = if s.linked {
        path.canonicalize().map_err(|_| "Skill 链接不可用")?
    } else {
        path
    };
    if !ensure_dir(&dir, false)? {
        return Err("Skill 目录不可用".into());
    }
    let mut digest = Sha256::new();
    let mut exact = true;
    for (rel, expected) in FILES {
        let content = file(&dir, rel)?;
        if rel == "SKILL.md" {
            s.version = content.as_deref().and_then(version);
            if s.version.is_none() {
                return Err("未识别的 Skill".into());
            }
        }
        exact &= content.as_deref() == Some(expected);
        digest.update(Sha256::digest(
            content.as_deref().unwrap_or_default().as_bytes(),
        ));
    }
    s.fingerprint = format!("{:x}", digest.finalize());
    let installed = s.version.as_deref().and_then(parse_version);
    let bundled = parse_version(&s.bundled);
    s.state = if exact {
        "ready"
    } else if installed > bundled {
        "newer"
    } else if installed < bundled {
        "outdated"
    } else {
        "modified"
    };
    Ok(())
}
pub fn skill_status() -> Result<Vec<SkillStatus>, String> {
    let home = std::env::home_dir().ok_or("无法确定用户目录")?;
    Ok(TARGETS.iter().map(|(id, _)| status(&home, id)).collect())
}
pub fn install_skill(target: &str, fingerprint: &str) -> Result<SkillStatus, String> {
    let home = std::env::home_dir().ok_or("无法确定用户目录")?;
    install(&home, target, fingerprint)
}

#[cfg(target_os = "macos")]
fn publish(stage: &Path, path: &Path, update: bool) -> Result<(), String> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};
    let from = CString::new(stage.as_os_str().as_bytes()).map_err(|_| "目录无效")?;
    let to = CString::new(path.as_os_str().as_bytes()).map_err(|_| "目录无效")?;
    let flags = if update {
        libc::RENAME_SWAP
    } else {
        libc::RENAME_EXCL
    };
    // Both C strings outlive the call. Swap leaves the original directory in the backup slot.
    if unsafe { libc::renamex_np(from.as_ptr(), to.as_ptr(), flags) } != 0 {
        return Err("未能切换 Skill 目录，原有安装已保留".into());
    }
    Ok(())
}
#[cfg(not(target_os = "macos"))]
fn publish(_: &Path, _: &Path, _: bool) -> Result<(), String> {
    Err("Skill 安装仅支持 macOS".into())
}

fn install(home: &Path, target: &str, fingerprint: &str) -> Result<SkillStatus, String> {
    let _guard = INSTALL.lock().map_err(|_| "安装锁异常")?;
    let base = client(home, target)?;
    let skills = base.join("skills");
    let old = status(home, target);
    if old.linked
        || !matches!(old.state, "missing" | "outdated" | "modified")
        || old.fingerprint != fingerprint
    {
        return Err("安装状态已变化或受外部管理，请重新检测".into());
    }
    let update = old.state != "missing";
    let backups = base.join("devnook-backups");
    for dir in [&base, &skills, &backups] {
        ensure_dir(dir, true)?;
    }
    let stage = backups.join(format!("{NAME}-{}", Uuid::new_v4()));
    let path = skills.join(NAME);
    fs::DirBuilder::new()
        .mode(0o700)
        .create(&stage)
        .map_err(|_| "无法创建 Skill 目录")?;
    let output = (|| -> Result<(), String> {
        for dir in [&stage.join("references"), &stage.join("scripts")] {
            fs::DirBuilder::new()
                .mode(0o700)
                .create(dir)
                .map_err(|_| "无法创建 Skill 目录")?;
        }
        for (rel, data) in FILES {
            fs::write(stage.join(rel), data).map_err(|_| "无法写入 Skill 文件")?;
        }
        let current = status(home, target);
        if current.linked || current.state != old.state || current.fingerprint != fingerprint {
            return Err("安装状态已变化或受外部管理，请重新检测".into());
        }
        publish(&stage, &path, update)
    })();
    if let Err(e) = output {
        for (rel, _) in FILES {
            let _ = fs::remove_file(stage.join(rel));
        }
        for dir in [stage.join("references"), stage.join("scripts"), stage] {
            let _ = fs::remove_dir(dir);
        }
        return Err(e);
    }
    let mut saved = status(home, target);
    if update {
        saved.backup = Some(stage.to_string_lossy().into());
    }
    Ok(saved)
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    use std::os::unix::fs::symlink;
    #[test]
    fn install_only_fixed_files_and_swap_after_recheck() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path();
        assert!(install(home, "../other", "").is_err());
        for (target, _) in TARGETS {
            assert_eq!(status(home, target).state, "missing");
            let first = install(home, target, "").unwrap();
            assert_eq!(first.state, "ready");
            assert!(first.backup.is_none());
            assert!(install(home, target, &first.fingerprint).is_err());
        }
        let root = home.join(".codex/skills/devnook-register");
        assert!(!root.join("scripts/apply-registration.test.mjs").exists());
        fs::write(
            root.join("SKILL.md"),
            "---\nname: devnook-register\nmetadata:\n  version: '1.0.3'\n---\n",
        )
        .unwrap();
        let old = status(home, "codex");
        assert_eq!(old.state, "outdated");
        fs::write(root.join("references/discovery.md"), "local edits").unwrap();
        assert!(install(home, "codex", &old.fingerprint).is_err());
        let new = install(home, "codex", &status(home, "codex").fingerprint).unwrap();
        assert_eq!(new.state, "ready");
        assert_eq!(
            fs::read_to_string(Path::new(&new.backup.unwrap()).join("references/discovery.md"))
                .unwrap(),
            "local edits"
        );
        fs::write(
            root.join("SKILL.md"),
            "---\nname: devnook-register\nversion: 88.0.0\n---",
        )
        .unwrap();
        let newer = status(home, "codex");
        assert_eq!(newer.state, "newer");
        assert!(install(home, "codex", &newer.fingerprint).is_err());
    }
    #[test]
    fn protect_links_unknown_contents_and_customizations() {
        let dir = tempfile::tempdir().unwrap();
        let home = dir.path();
        let root = home.join(".codex/skills/devnook-register");
        install(home, "codex", "").unwrap();
        let linked = home.join(".agents/skills/devnook-register");
        fs::create_dir_all(linked.parent().unwrap()).unwrap();
        symlink(&root, &linked).unwrap();
        let check = status(home, "agents");
        assert!(check.linked && check.state == "ready");
        fs::write(root.join("scripts/apply-registration.mjs"), "local").unwrap();
        let check = status(home, "agents");
        assert_eq!(check.state, "modified");
        assert!(install(home, "agents", &check.fingerprint).is_err());
        symlink(home.join(".codex"), home.join(".claude")).unwrap();
        assert!(install(home, "claude", "").is_err());
        fs::write(root.join("SKILL.md"), "unrelated").unwrap();
        assert_eq!(status(home, "codex").state, "blocked");
        assert!(install(home, "codex", "").is_err());
        assert_eq!(
            fs::read_to_string(root.join("SKILL.md")).unwrap(),
            "unrelated"
        );
    }
}
