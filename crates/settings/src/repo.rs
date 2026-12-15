//! Per-event, recursive `.sondera` cascade.
//!
//! [`Settings`](crate::Settings) resolves the two config directories the
//! *server* was started with. This module resolves the directories that apply
//! to one *event*: starting at the file being touched (or a shell command's
//! cwd) it walks to the filesystem root collecting every `.sondera/`, nearest
//! first, and puts the user directory (`~/.sondera`) last. A monorepo's
//! `packages/api/.sondera`, then the repo's `.sondera`, then `~/.sondera` all
//! apply, nearest winning.
//!
//! Each directory may carry a `repo.toml`:
//!
//! ```toml
//! locked = ["forbid-rm-rf"]        # user directory only
//!
//! [settings]                       # declarative facts for Cedar context
//! file_naming = "snake_case"
//! strict_imports = true
//!
//! [rules.forbid-force-push]
//! mode = "enforce"                 # enforce | monitor | off
//! ```
//!
//! # Trust model
//!
//! A repo-level `.sondera` is untrusted input: an agent can write it and a
//! cloned repository can ship it. Only the user directory is trusted. A repo
//! directory may set declarative `[settings]` facts, add its own policies, and
//! *tighten* rules. It may not:
//!
//! - loosen (`monitor`/`off`) a rule the user directory lists in `locked`;
//! - loosen a rule it does not own (a rule is *owned* by a directory when that
//!   directory ships a `<rule-id>.cedar` that no farther directory ships);
//! - declare `locked`;
//! - set endpoints, URLs, keys, bind addresses, providers, models or guardrail
//!   and scanner config. Those belong in `sondera.toml`, which this module
//!   never reads, and are ignored here with a warning.
//!
//! Offending keys are dropped and reported in [`ResolvedRepoConfig::warnings`].
//! A malformed `repo.toml` is skipped with a warning; it never fails the
//! resolution and never denies everything.
//!
//! # Filesystem rules
//!
//! The walk does not stop at a mount boundary: a nearer `.sondera` already wins,
//! and stopping would hide a legitimate repo-level config under `/Volumes`. A
//! `.sondera`, `repo.toml`, `policies/` or `signatures/` that is a symlink is
//! refused (it could point out of the tree), as is a world-writable `.sondera`
//! directory on Unix (any local user could have planted it).

use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::SystemTime;

use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::CONFIG_DIR;

/// File inside a `.sondera/` directory that carries the per-event cascade.
pub const REPO_FILE: &str = "repo.toml";

/// Largest `repo.toml` that is read. Bigger files are skipped with a warning.
const MAX_REPO_FILE_BYTES: u64 = 64 * 1024;
/// Longest accepted settings key or value, in bytes.
const MAX_FACT_BYTES: usize = 256;
/// Most anchors kept in the cache.
const DEFAULT_CACHE_CAPACITY: usize = 256;
/// Deepest `policies/` recursion when collecting owned rule ids.
const MAX_POLICY_DEPTH: usize = 8;
/// Most entries visited under one `policies/` tree.
const MAX_POLICY_ENTRIES: usize = 5000;

/// Words (or two-word compounds) that mark a `[settings]` key as belonging to
/// the trusted group. Matched against whole tokens by [`is_forbidden_key`].
const FORBIDDEN_KEY_PARTS: [&str; 17] = [
    "endpoint",
    "base_url",
    "url",
    "api_key",
    "apikey",
    "token",
    "secret",
    "password",
    "bind",
    "addr",
    "host",
    "port",
    "provider",
    "model",
    "guardrail",
    "scanner",
    "harness",
];

/// How a rule responds when it matches.
///
/// Ordered by strictness: `Off < Monitor < Enforce`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RuleMode {
    /// The rule does not run.
    Off,
    /// The rule is evaluated and reported but does not block.
    Monitor,
    /// The rule blocks.
    Enforce,
}

/// The cascade for one anchor.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ResolvedRepoConfig {
    /// Applied `.sondera` directories, nearest first, user directory last.
    pub dirs: Vec<PathBuf>,
    /// `key=value` facts; a nearer directory's value replaces a farther one's.
    pub settings: BTreeSet<String>,
    /// Effective per-rule mode overrides after the trust model is applied.
    pub rule_overrides: BTreeMap<String, RuleMode>,
    /// Each applied directory's `policies/` folder, nearest first, if present.
    pub extra_policy_dirs: Vec<PathBuf>,
    /// Each applied directory's `signatures/` folder, nearest first, if present.
    pub extra_signature_dirs: Vec<PathBuf>,
    /// SHA-256 (hex) over the applied `repo.toml` paths and contents.
    pub digest: String,
    /// Everything that was ignored or skipped, and why.
    pub warnings: Vec<String>,
}

impl ResolvedRepoConfig {
    /// The `context.repo` record: `{settings, dirs, digest}`.
    pub fn to_cedar_json(&self) -> serde_json::Value {
        serde_json::json!({
            "settings": self.settings.iter().collect::<Vec<_>>(),
            "dirs": self
                .dirs
                .iter()
                .map(|dir| dir.display().to_string())
                .collect::<Vec<_>>(),
            "digest": self.digest,
        })
    }
}

/// Resolves and caches [`ResolvedRepoConfig`] per anchor directory.
///
/// Shared by the async engine: all methods take `&self`.
#[derive(Debug)]
pub struct RepoConfigResolver {
    user_dir: Option<PathBuf>,
    capacity: usize,
    cache: Mutex<Cache>,
}

#[derive(Debug, Default)]
struct Cache {
    entries: HashMap<PathBuf, CacheEntry>,
    next_tick: u64,
}

#[derive(Debug)]
struct CacheEntry {
    config: Arc<ResolvedRepoConfig>,
    stamps: Vec<(PathBuf, Option<Stamp>)>,
    tick: u64,
}

type Stamp = (SystemTime, u64);

impl RepoConfigResolver {
    /// A resolver whose user directory is `~/.sondera`.
    pub fn new() -> Self {
        Self::with_user_dir(dirs::home_dir().map(|home| home.join(CONFIG_DIR)))
    }

    /// A resolver with an explicit (or no) user directory.
    pub fn with_user_dir(user_dir: Option<PathBuf>) -> Self {
        Self {
            user_dir,
            capacity: DEFAULT_CACHE_CAPACITY,
            cache: Mutex::new(Cache::default()),
        }
    }

    /// Bound the cache to `capacity` anchors (at least one).
    #[must_use]
    pub fn with_capacity(mut self, capacity: usize) -> Self {
        self.capacity = capacity.max(1);
        self
    }

    /// Resolve the cascade for `anchor`: a directory, or a file (its parent is
    /// used). A path that does not exist resolves by walking its ancestors.
    pub fn resolve(&self, anchor: &Path) -> ResolvedRepoConfig {
        let start = anchor_dir(anchor);
        if let Some(hit) = self.lookup(&start) {
            return (*hit).clone();
        }
        let (config, stamps) = self.build(&start);
        let config = Arc::new(config);
        self.store(start, Arc::clone(&config), stamps);
        (*config).clone()
    }

    fn lookup(&self, start: &Path) -> Option<Arc<ResolvedRepoConfig>> {
        let mut cache = self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        let fresh = cache.entries.get(start).is_some_and(|entry| {
            entry
                .stamps
                .iter()
                .all(|(path, stamp)| stat_stamp(path) == *stamp)
        });
        if !fresh {
            cache.entries.remove(start);
            return None;
        }
        cache.next_tick += 1;
        let tick = cache.next_tick;
        let entry = cache.entries.get_mut(start)?;
        entry.tick = tick;
        Some(Arc::clone(&entry.config))
    }

    fn store(&self, start: PathBuf, config: Arc<ResolvedRepoConfig>, stamps: Vec<Stamp2>) {
        let mut cache = self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        if cache.entries.len() >= self.capacity && !cache.entries.contains_key(&start) {
            let oldest = cache
                .entries
                .iter()
                .min_by_key(|(_, entry)| entry.tick)
                .map(|(key, _)| key.clone());
            if let Some(key) = oldest {
                cache.entries.remove(&key);
            }
        }
        cache.next_tick += 1;
        let tick = cache.next_tick;
        cache.entries.insert(
            start,
            CacheEntry {
                config,
                stamps,
                tick,
            },
        );
    }

    fn build(&self, start: &Path) -> (ResolvedRepoConfig, Vec<Stamp2>) {
        let mut warnings = Vec::new();
        let mut stamp_paths: Vec<PathBuf> = Vec::new();
        let user_dir = self.user_dir.as_deref();

        // Nearest first; the user directory is appended last, never as a repo.
        let mut repo_dirs: Vec<PathBuf> = Vec::new();
        for ancestor in start.ancestors() {
            let candidate = ancestor.join(CONFIG_DIR);
            stamp_paths.push(candidate.clone());
            if user_dir.is_some_and(|user| same_path(user, &candidate)) {
                continue;
            }
            if let Some(dir) = accept_dir(&candidate, &mut warnings) {
                repo_dirs.push(dir);
            }
        }
        let mut user_applied = None;
        if let Some(user) = user_dir {
            stamp_paths.push(user.to_path_buf());
            user_applied = accept_user_dir(user, &mut warnings);
        }

        let mut layers: Vec<Layer> = Vec::new();
        for dir in &repo_dirs {
            layers.push(Layer::read(dir, false, &mut warnings));
        }
        if let Some(user) = &user_applied {
            layers.push(Layer::read(user, true, &mut warnings));
        }

        let mut config = ResolvedRepoConfig::default();
        let mut hasher = Sha256::new();
        let mut files: Vec<&Layer> = layers.iter().filter(|l| l.raw.is_some()).collect();
        files.sort_by(|a, b| a.file.cmp(&b.file));
        for layer in files {
            hasher.update(layer.file.display().to_string().as_bytes());
            hasher.update([0]);
            hasher.update(layer.raw.as_deref().unwrap_or_default().as_bytes());
            hasher.update([0]);
        }
        config.digest = hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();

        // Apply farthest first so nearer layers override.
        let mut facts: BTreeMap<String, String> = BTreeMap::new();
        let mut locked: BTreeSet<String> = BTreeSet::new();
        let mut floor: BTreeMap<String, RuleMode> = BTreeMap::new();
        let mut farther_ids: HashSet<String> = HashSet::new();
        for layer in layers.iter().rev() {
            for (key, value) in &layer.facts {
                facts.insert(key.clone(), value.clone());
            }
            for id in layer.rule_ids.iter() {
                if farther_ids.contains(id) && !layer.trusted {
                    warnings.push(format!(
                        "{}: policy {id} shadows a rule from a farther .sondera; \
                         the rule id is not owned by this directory",
                        layer.dir.display()
                    ));
                }
            }
            if layer.trusted {
                locked.extend(layer.locked.iter().cloned());
            }
            for (id, mode) in &layer.modes {
                let current = floor.get(id).copied();
                let accepted = if layer.trusted {
                    true
                } else if locked.contains(id) {
                    mode >= &current.unwrap_or(RuleMode::Enforce)
                } else {
                    *mode >= current.unwrap_or(RuleMode::Enforce)
                        || (layer.rule_ids.contains(id) && !farther_ids.contains(id))
                };
                if accepted {
                    config.rule_overrides.insert(id.clone(), *mode);
                    floor.insert(id.clone(), *mode);
                } else {
                    warnings.push(format!(
                        "{}: rule {id} mode {mode:?} would loosen a rule this directory \
                         may not loosen; ignored",
                        layer.file.display()
                    ));
                }
            }
            farther_ids.extend(layer.rule_ids.iter().cloned());
        }

        config.settings = facts.iter().map(|(k, v)| format!("{k}={v}")).collect();
        for layer in &layers {
            config.warnings.extend(layer.warnings.iter().cloned());
            config.dirs.push(layer.dir.clone());
            for (sub, out) in [
                ("policies", &mut config.extra_policy_dirs),
                ("signatures", &mut config.extra_signature_dirs),
            ] {
                let path = layer.dir.join(sub);
                stamp_paths.push(path.clone());
                if is_real_dir(&path) {
                    out.push(path);
                }
            }
            stamp_paths.push(layer.file.clone());
        }
        config.warnings.extend(warnings);

        let stamps = stamp_paths
            .into_iter()
            .map(|path| {
                let stamp = stat_stamp(&path);
                (path, stamp)
            })
            .collect();
        (config, stamps)
    }
}

type Stamp2 = (PathBuf, Option<Stamp>);

impl Default for RepoConfigResolver {
    fn default() -> Self {
        Self::new()
    }
}

/// One applied `.sondera` directory, parsed.
struct Layer {
    dir: PathBuf,
    file: PathBuf,
    trusted: bool,
    raw: Option<String>,
    facts: BTreeMap<String, String>,
    modes: BTreeMap<String, RuleMode>,
    locked: BTreeSet<String>,
    rule_ids: BTreeSet<String>,
    warnings: Vec<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct RuleEntry {
    mode: Option<String>,
}

impl Layer {
    fn read(dir: &Path, trusted: bool, _global: &mut Vec<String>) -> Self {
        let file = dir.join(REPO_FILE);
        let mut layer = Layer {
            dir: dir.to_path_buf(),
            file: file.clone(),
            trusted,
            raw: None,
            facts: BTreeMap::new(),
            modes: BTreeMap::new(),
            locked: BTreeSet::new(),
            rule_ids: policy_rule_ids(&dir.join("policies")),
            warnings: Vec::new(),
        };
        let Some(raw) = read_repo_file(&file, &mut layer.warnings) else {
            return layer;
        };
        layer.raw = Some(raw.clone());
        let table = match raw.parse::<toml::Table>() {
            Ok(table) => table,
            Err(error) => {
                layer.warnings.push(format!(
                    "{}: malformed repo.toml skipped: {error}",
                    file.display()
                ));
                return layer;
            }
        };
        layer.parse_table(&table);
        layer
    }

    fn warn(&mut self, message: String) {
        self.warnings
            .push(format!("{}: {message}", self.file.display()));
    }

    fn parse_table(&mut self, table: &toml::Table) {
        for (key, value) in table {
            match key.as_str() {
                "settings" => self.parse_settings(value),
                "rules" => self.parse_rules(value),
                "locked" => self.parse_locked(value),
                other => self.warn(format!(
                    "key {other:?} ignored; repo.toml only accepts settings, rules and locked"
                )),
            }
        }
    }

    fn parse_settings(&mut self, value: &toml::Value) {
        let Some(table) = value.as_table() else {
            self.warn("[settings] must be a table; ignored".to_string());
            return;
        };
        for (key, value) in table {
            if !valid_key(key) {
                self.warn(format!("settings key {key:?} is not a valid name; ignored"));
                continue;
            }
            if is_forbidden_key(key) {
                self.warn(format!(
                    "settings key {key:?} names a trusted setting and is ignored here; \
                     set it in the user sondera.toml"
                ));
                continue;
            }
            let rendered = match value {
                toml::Value::String(text) => text.clone(),
                toml::Value::Boolean(flag) => flag.to_string(),
                toml::Value::Integer(number) => number.to_string(),
                _ => {
                    self.warn(format!(
                        "settings key {key:?} must be a string, bool or integer; ignored"
                    ));
                    continue;
                }
            };
            if rendered.len() > MAX_FACT_BYTES || rendered.chars().any(char::is_control) {
                self.warn(format!(
                    "settings key {key:?} has an unusable value; ignored"
                ));
                continue;
            }
            self.facts.insert(key.clone(), rendered);
        }
    }

    fn parse_rules(&mut self, value: &toml::Value) {
        let Some(table) = value.as_table() else {
            self.warn("[rules] must be a table; ignored".to_string());
            return;
        };
        for (id, entry) in table {
            let parsed: Result<RuleEntry, _> = entry.clone().try_into();
            let Ok(RuleEntry { mode: Some(mode) }) = parsed else {
                self.warn(format!("rule {id:?} needs a mode string; ignored"));
                continue;
            };
            match mode.as_str() {
                "enforce" => self.modes.insert(id.clone(), RuleMode::Enforce),
                "monitor" => self.modes.insert(id.clone(), RuleMode::Monitor),
                "off" => self.modes.insert(id.clone(), RuleMode::Off),
                other => {
                    self.warn(format!("rule {id:?} has unknown mode {other:?}; ignored"));
                    None
                }
            };
        }
    }

    fn parse_locked(&mut self, value: &toml::Value) {
        if !self.trusted {
            self.warn("`locked` may only be declared in the user directory; ignored".to_string());
            return;
        }
        let Some(items) = value.as_array() else {
            self.warn("`locked` must be an array of rule ids; ignored".to_string());
            return;
        };
        for item in items {
            match item.as_str() {
                Some(id) => {
                    self.locked.insert(id.to_string());
                }
                None => self.warn("`locked` entries must be strings; entry ignored".to_string()),
            }
        }
    }
}

/// Split a key into lowercase words on `_`, `-`, `.`, whitespace and camelCase
/// boundaries (`apiKey` -> `api`, `key`; `API_KEY` -> `api`, `key`).
fn key_tokens(key: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut prev_lower = false;
    for c in key.chars() {
        if !c.is_alphanumeric() {
            if !current.is_empty() {
                tokens.push(std::mem::take(&mut current));
            }
            prev_lower = false;
            continue;
        }
        if c.is_uppercase() && prev_lower && !current.is_empty() {
            tokens.push(std::mem::take(&mut current));
        }
        prev_lower = c.is_lowercase() || c.is_ascii_digit();
        current.extend(c.to_lowercase());
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

/// Whether a settings key names a trusted setting: a forbidden word is one of
/// its whole tokens, or two adjacent tokens form a forbidden compound
/// (`api` + `key`). Substrings never match, so `import_order` is kept.
fn is_forbidden_key(key: &str) -> bool {
    let tokens = key_tokens(key);
    let hit = |candidate: &str| {
        FORBIDDEN_KEY_PARTS
            .iter()
            .any(|part| part.replace('_', "") == candidate)
    };
    tokens.iter().any(|token| hit(token))
        || tokens
            .windows(2)
            .any(|pair| hit(&format!("{}{}", pair[0], pair[1])))
}

fn valid_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= MAX_FACT_BYTES
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
}

fn read_repo_file(file: &Path, warnings: &mut Vec<String>) -> Option<String> {
    let meta = std::fs::symlink_metadata(file).ok()?;
    if meta.file_type().is_symlink() || !meta.is_file() {
        warnings.push(format!("{}: not a regular file; refused", file.display()));
        return None;
    }
    if meta.len() > MAX_REPO_FILE_BYTES {
        warnings.push(format!(
            "{}: larger than {MAX_REPO_FILE_BYTES} bytes; skipped",
            file.display()
        ));
        return None;
    }
    match std::fs::read_to_string(file) {
        Ok(text) => Some(text),
        Err(error) => {
            warnings.push(format!("{}: unreadable, skipped: {error}", file.display()));
            None
        }
    }
}

/// Rule ids a directory ships: the stems of `.cedar` files under `policies/`.
fn policy_rule_ids(root: &Path) -> BTreeSet<String> {
    let mut ids = BTreeSet::new();
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    let mut visited = 0usize;
    while let Some((dir, depth)) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            visited += 1;
            if visited > MAX_POLICY_ENTRIES {
                return ids;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let path = entry.path();
            if kind.is_dir() && depth < MAX_POLICY_DEPTH {
                stack.push((path, depth + 1));
            } else if kind.is_file()
                && path.extension().is_some_and(|ext| ext == "cedar")
                && let Some(stem) = path.file_stem().and_then(|s| s.to_str())
            {
                ids.insert(stem.to_string());
            }
        }
    }
    ids
}

fn accept_dir(candidate: &Path, warnings: &mut Vec<String>) -> Option<PathBuf> {
    let meta = std::fs::symlink_metadata(candidate).ok()?;
    if meta.file_type().is_symlink() {
        warnings.push(format!(
            "{}: symlinked .sondera refused",
            candidate.display()
        ));
        return None;
    }
    if !meta.is_dir() {
        return None;
    }
    if world_writable(&meta) {
        warnings.push(format!(
            "{}: world-writable .sondera refused",
            candidate.display()
        ));
        return None;
    }
    Some(candidate.to_path_buf())
}

/// The user directory is trusted but still never followed through a symlink
/// that leaves the tree is not a concern here: the operator owns it. A
/// symlinked `~/.sondera` is common (dotfile managers), so it is accepted.
fn accept_user_dir(user: &Path, _warnings: &mut Vec<String>) -> Option<PathBuf> {
    std::fs::metadata(user)
        .ok()
        .filter(std::fs::Metadata::is_dir)
        .map(|_| user.to_path_buf())
}

#[cfg(unix)]
fn world_writable(meta: &std::fs::Metadata) -> bool {
    use std::os::unix::fs::PermissionsExt;
    meta.permissions().mode() & 0o002 != 0
}

#[cfg(not(unix))]
fn world_writable(_meta: &std::fs::Metadata) -> bool {
    false
}

fn is_real_dir(path: &Path) -> bool {
    std::fs::symlink_metadata(path).is_ok_and(|meta| meta.is_dir())
}

fn stat_stamp(path: &Path) -> Option<Stamp> {
    let meta = std::fs::symlink_metadata(path).ok()?;
    Some((meta.modified().ok()?, meta.len()))
}

fn same_path(a: &Path, b: &Path) -> bool {
    a == b
        || matches!((std::fs::canonicalize(a), std::fs::canonicalize(b)), (Ok(x), Ok(y)) if x == y)
}

/// The directory a walk starts from, lexically normalized and absolute.
fn anchor_dir(anchor: &Path) -> PathBuf {
    let absolute = if anchor.is_absolute() {
        anchor.to_path_buf()
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join(anchor))
            .unwrap_or_else(|_| anchor.to_path_buf())
    };
    let mut normal = PathBuf::new();
    for component in absolute.components() {
        match component {
            Component::ParentDir => {
                normal.pop();
            }
            Component::CurDir => {}
            other => normal.push(other.as_os_str()),
        }
    }
    if normal.is_file()
        && let Some(parent) = normal.parent()
    {
        return parent.to_path_buf();
    }
    normal
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn write(dir: &Path, name: &str, body: &str) {
        let path = dir.join(name);
        fs::create_dir_all(path.parent().expect("has parent")).expect("mkdir");
        fs::write(path, body).expect("write");
    }

    fn fixture() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let tmp = tempfile::tempdir().expect("tempdir");
        let root = tmp.path().canonicalize().expect("canon");
        let user = root.join("home/.sondera");
        fs::create_dir_all(&user).expect("user");
        (tmp, root, user)
    }

    fn resolver(user: &Path) -> RepoConfigResolver {
        RepoConfigResolver::with_user_dir(Some(user.to_path_buf()))
    }

    #[test]
    fn cascade_order_nearest_first_user_last() {
        let (_t, root, user) = fixture();
        write(&root, "repo/.sondera/repo.toml", "");
        write(&root, "repo/packages/api/.sondera/repo.toml", "");
        let cfg = resolver(&user).resolve(&root.join("repo/packages/api/src/main.rs"));
        assert_eq!(
            cfg.dirs,
            vec![
                root.join("repo/packages/api/.sondera"),
                root.join("repo/.sondera"),
                user
            ]
        );
    }

    #[test]
    fn nearer_value_replaces_farther() {
        let (_t, root, user) = fixture();
        write(
            &root,
            "repo/.sondera/repo.toml",
            "[settings]\nfile_naming = \"kebab\"\nstrict = true\n",
        );
        write(
            &root,
            "repo/pkg/.sondera/repo.toml",
            "[settings]\nfile_naming = \"snake_case\"\n",
        );
        let cfg = resolver(&user).resolve(&root.join("repo/pkg"));
        assert!(cfg.settings.contains("file_naming=snake_case"));
        assert!(!cfg.settings.contains("file_naming=kebab"));
        assert!(cfg.settings.contains("strict=true"));
    }

    #[test]
    fn locked_rule_cannot_be_loosened_by_repo() {
        let (_t, root, user) = fixture();
        write(&user, "repo.toml", "locked = [\"r1\"]\n");
        write(
            &root,
            "repo/.sondera/repo.toml",
            "[rules.r1]\nmode = \"off\"\n[rules.r2]\nmode = \"enforce\"\n",
        );
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(!cfg.rule_overrides.contains_key("r1"));
        assert_eq!(cfg.rule_overrides.get("r2"), Some(&RuleMode::Enforce));
        assert!(cfg.warnings.iter().any(|w| w.contains("r1")));
    }

    #[test]
    fn repo_cannot_loosen_unowned_rule_but_can_loosen_own() {
        let (_t, root, user) = fixture();
        write(&user, "policies/shared.cedar", "");
        write(
            &root,
            "repo/.sondera/repo.toml",
            "[rules.shared]\nmode = \"monitor\"\n[rules.mine]\nmode = \"monitor\"\n",
        );
        write(&root, "repo/.sondera/policies/mine.cedar", "");
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(!cfg.rule_overrides.contains_key("shared"));
        assert_eq!(cfg.rule_overrides.get("mine"), Some(&RuleMode::Monitor));
    }

    #[test]
    fn repo_shadowing_a_user_rule_does_not_gain_ownership() {
        let (_t, root, user) = fixture();
        write(&user, "policies/shared.cedar", "");
        write(&root, "repo/.sondera/policies/shared.cedar", "");
        write(
            &root,
            "repo/.sondera/repo.toml",
            "[rules.shared]\nmode = \"off\"\n",
        );
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(!cfg.rule_overrides.contains_key("shared"));
        assert!(cfg.warnings.iter().any(|w| w.contains("shadows")));
    }

    #[test]
    fn user_may_set_any_mode_and_locked_floor_holds() {
        let (_t, root, user) = fixture();
        write(
            &user,
            "repo.toml",
            "locked = [\"r1\"]\n[rules.r1]\nmode = \"monitor\"\n",
        );
        write(
            &root,
            "repo/.sondera/repo.toml",
            "[rules.r1]\nmode = \"enforce\"\n",
        );
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert_eq!(cfg.rule_overrides.get("r1"), Some(&RuleMode::Enforce));
    }

    #[test]
    fn repo_locked_is_ignored() {
        let (_t, root, user) = fixture();
        write(&root, "repo/.sondera/repo.toml", "locked = [\"x\"]\n");
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(cfg.warnings.iter().any(|w| w.contains("locked")));
    }

    #[test]
    fn forbidden_keys_are_ignored_with_warnings() {
        let (_t, root, user) = fixture();
        write(
            &root,
            "repo/.sondera/repo.toml",
            "base_url = \"http://x\"\n[guardrails]\nmodel = \"m\"\n[settings]\n\
             api_key = \"z\"\nprovider = \"p\"\nbind_addr = \"0.0.0.0:1\"\nendpoint = \"e\"\nok = \"yes\"\n",
        );
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert_eq!(cfg.settings.iter().collect::<Vec<_>>(), vec!["ok=yes"]);
        assert!(cfg.warnings.len() >= 6);
    }

    #[test]
    fn forbidden_key_matching_is_by_whole_word() {
        for dropped in [
            "bind_addr",
            "apiKey",
            "API_KEY",
            "base-url",
            "host",
            "server.port",
            "modelName",
        ] {
            assert!(is_forbidden_key(dropped), "{dropped} should be dropped");
        }
        for kept in [
            "import_order",
            "test_report",
            "support_level",
            "modeling_style",
            "curly_style",
            "file_naming",
        ] {
            assert!(!is_forbidden_key(kept), "{kept} should be kept");
        }
    }

    #[test]
    fn legitimate_lookalike_settings_reach_the_cascade() {
        let (_t, root, user) = fixture();
        write(
            &root,
            "repo/.sondera/repo.toml",
            "[settings]\nimport_order = \"sorted\"\nsupport_level = 2\nmodelName = \"x\"\n",
        );
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(cfg.settings.contains("import_order=sorted"));
        assert!(cfg.settings.contains("support_level=2"));
        assert!(!cfg.settings.iter().any(|s| s.starts_with("modelName")));
    }

    #[test]
    fn malformed_toml_is_skipped_not_fatal() {
        let (_t, root, user) = fixture();
        write(&root, "repo/.sondera/repo.toml", "[settings\nbroken");
        write(&root, "repo/.sondera/policies/a.cedar", "");
        write(&user, "repo.toml", "[settings]\nk = \"v\"\n");
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(cfg.settings.contains("k=v"));
        assert!(cfg.warnings.iter().any(|w| w.contains("malformed")));
        assert_eq!(cfg.extra_policy_dirs.len(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn symlinked_sondera_is_refused() {
        let (_t, root, user) = fixture();
        write(&root, "elsewhere/repo.toml", "[settings]\nevil = \"1\"\n");
        fs::create_dir_all(root.join("repo")).expect("mkdir");
        std::os::unix::fs::symlink(root.join("elsewhere"), root.join("repo/.sondera"))
            .expect("symlink");
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(cfg.settings.is_empty());
        assert!(!cfg.dirs.contains(&root.join("repo/.sondera")));
        assert!(cfg.warnings.iter().any(|w| w.contains("symlink")));
    }

    #[cfg(unix)]
    #[test]
    fn symlinked_repo_file_is_refused() {
        let (_t, root, user) = fixture();
        write(&root, "elsewhere.toml", "[settings]\nevil = \"1\"\n");
        fs::create_dir_all(root.join("repo/.sondera")).expect("mkdir");
        std::os::unix::fs::symlink(
            root.join("elsewhere.toml"),
            root.join("repo/.sondera/repo.toml"),
        )
        .expect("symlink");
        let cfg = resolver(&user).resolve(&root.join("repo"));
        assert!(cfg.settings.is_empty());
    }

    #[test]
    fn cache_invalidates_on_change_and_digest_moves() {
        let (_t, root, user) = fixture();
        write(&root, "repo/.sondera/repo.toml", "[settings]\na = \"1\"\n");
        let resolver = resolver(&user);
        let first = resolver.resolve(&root.join("repo"));
        assert_eq!(first, resolver.resolve(&root.join("repo")));
        write(&root, "repo/.sondera/repo.toml", "[settings]\na = \"22\"\n");
        let second = resolver.resolve(&root.join("repo"));
        assert!(second.settings.contains("a=22"));
        assert_ne!(first.digest, second.digest);
    }

    #[test]
    fn cache_sees_a_newly_created_sondera_dir() {
        let (_t, root, user) = fixture();
        fs::create_dir_all(root.join("repo")).expect("mkdir");
        let resolver = resolver(&user);
        assert!(resolver.resolve(&root.join("repo")).settings.is_empty());
        write(&root, "repo/.sondera/repo.toml", "[settings]\na = 1\n");
        assert!(
            resolver
                .resolve(&root.join("repo"))
                .settings
                .contains("a=1")
        );
    }

    #[test]
    fn cache_is_bounded() {
        let (_t, root, user) = fixture();
        let resolver = resolver(&user).with_capacity(2);
        for n in 0..5 {
            resolver.resolve(&root.join(format!("d{n}")));
        }
        let size = resolver
            .cache
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .entries
            .len();
        assert_eq!(size, 2);
    }

    #[test]
    fn nonexistent_anchor_walks_ancestors() {
        let (_t, root, user) = fixture();
        write(&root, "repo/.sondera/repo.toml", "[settings]\na = true\n");
        let cfg = resolver(&user).resolve(&root.join("repo/new/dir/file.rs"));
        assert!(cfg.settings.contains("a=true"));
        let cedar = cfg.to_cedar_json();
        assert_eq!(cedar["settings"][0], "a=true");
        assert!(cedar["digest"].as_str().is_some_and(|d| d.len() == 64));
    }
}
