//! The `rule.yaml` schema. Pure data; validation and compilation live in
//! [`crate::rule`].

use std::marker::PhantomData;

use serde::de::{MapAccess, Visitor};
use serde::{Deserialize, Deserializer, Serialize};

/// Where a matcher looks. One string of the hook event, if the event has it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize)]
pub enum Surface {
    ShellCommand,
    ShellCwd,
    FilePath,
    FileBasename,
    FileContent,
    FileOldContent,
    PromptText,
    WebUrl,
}

impl Surface {
    /// Every surface, in schema order.
    pub const ALL: [Surface; 8] = [
        Surface::ShellCommand,
        Surface::ShellCwd,
        Surface::FilePath,
        Surface::FileBasename,
        Surface::FileContent,
        Surface::FileOldContent,
        Surface::PromptText,
        Surface::WebUrl,
    ];

    /// The name used in `rule.yaml`, e.g. `shell.command`.
    pub fn as_str(self) -> &'static str {
        match self {
            Surface::ShellCommand => "shell.command",
            Surface::ShellCwd => "shell.cwd",
            Surface::FilePath => "file.path",
            Surface::FileBasename => "file.basename",
            Surface::FileContent => "file.content",
            Surface::FileOldContent => "file.old_content",
            Surface::PromptText => "prompt.text",
            Surface::WebUrl => "web.url",
        }
    }

    /// Parse a `rule.yaml` surface name.
    pub fn parse(s: &str) -> Option<Surface> {
        Surface::ALL.into_iter().find(|v| v.as_str() == s)
    }
}

impl std::fmt::Display for Surface {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Matcher kind (`type:`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MatcherKind {
    Glob,
    Regex,
}

/// Regex engine (`engine:`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    /// The `regex` crate: guaranteed linear time.
    #[default]
    Linear,
    /// `fancy-regex`: lookaround and backreferences, bounded backtracking.
    Fancy,
}

/// What a model matcher yields when the call fails or times out.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OnError {
    /// Verdict `unknown`.
    #[default]
    Unknown,
    /// Verdict `yes`: assume the risky answer.
    FailClosed,
    /// Verdict `no`: assume the safe answer.
    FailOpen,
}

/// One entry of `matchers:`.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MatcherSpec {
    #[serde(rename = "type")]
    pub kind: MatcherKind,
    /// Surface name; validated at load so the error is typed.
    pub on: String,
    #[serde(default)]
    pub patterns: Vec<String>,
    #[serde(default)]
    pub pattern: Option<String>,
    #[serde(default)]
    pub engine: Engine,
    #[serde(default)]
    pub case_insensitive: bool,
}

fn default_timeout_ms() -> u64 {
    3000
}

/// One entry of `models:`.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ModelSpec {
    pub on: String,
    pub prompt: String,
    #[serde(default)]
    pub only_if: Vec<String>,
    #[serde(default = "default_timeout_ms")]
    pub timeout_ms: u64,
    #[serde(default)]
    pub on_error: OnError,
}

/// An ordered YAML map that keeps duplicates so validation can report them
/// (a `BTreeMap` would silently keep the last one).
#[derive(Debug, Clone)]
pub struct NamedMap<T> {
    pub entries: Vec<(String, T)>,
}

impl<T> Default for NamedMap<T> {
    fn default() -> Self {
        NamedMap {
            entries: Vec::new(),
        }
    }
}

impl<'de, T: Deserialize<'de>> Deserialize<'de> for NamedMap<T> {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        struct V<T>(PhantomData<T>);
        impl<'de, T: Deserialize<'de>> Visitor<'de> for V<T> {
            type Value = NamedMap<T>;
            fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                f.write_str("a map of names to definitions")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Self::Value, A::Error> {
                let mut entries = Vec::new();
                while let Some((k, v)) = map.next_entry::<String, T>()? {
                    entries.push((k, v));
                }
                Ok(NamedMap { entries })
            }
        }
        d.deserialize_map(V(PhantomData))
    }
}

/// The whole `rule.yaml`. Every field is optional; an empty file is valid.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RuleSpec {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub severity: Option<String>,
    #[serde(default)]
    pub needs: Vec<String>,
    #[serde(default)]
    pub matchers: NamedMap<MatcherSpec>,
    #[serde(default)]
    pub models: NamedMap<ModelSpec>,
}
