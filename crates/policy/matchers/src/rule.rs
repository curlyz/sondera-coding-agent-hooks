//! Loading, validating and evaluating one rule's matchers.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::sync::Arc;
use std::time::Duration;

use globset::{GlobBuilder, GlobSet, GlobSetBuilder};
use serde::Serialize;
use serde_json::{Value, json};

use crate::error::MatcherError;
use crate::facts::FileFacts;
use crate::model::{CompiledModel, ModelOutcome, ModelRunner, hash_text};
use crate::schema::{Engine, MatcherKind, MatcherSpec, RuleSpec, Surface};

/// Backtracking budget for `engine: fancy`.
#[cfg(feature = "fancy")]
const FANCY_BACKTRACK_LIMIT: usize = 100_000;

/// Compiled-regex size cap for the linear engine, in bytes.
const REGEX_SIZE_LIMIT: usize = 1 << 20;

/// The strings of one hook event. `None` means the event has no such surface.
#[derive(Debug, Clone, Default)]
pub struct Surfaces {
    pub shell_command: Option<String>,
    pub shell_cwd: Option<String>,
    pub file_path: Option<String>,
    pub file_basename: Option<String>,
    pub file_content: Option<String>,
    pub file_old_content: Option<String>,
    pub prompt_text: Option<String>,
    pub web_url: Option<String>,
}

impl Surfaces {
    /// Set `file.path` and derive `file.basename` from it.
    pub fn with_file_path(mut self, path: &str) -> Self {
        self.file_basename = Some(FileFacts::from_path(path).basename);
        self.file_path = Some(path.to_string());
        self
    }

    /// The text of one surface, if present.
    pub fn get(&self, surface: Surface) -> Option<&str> {
        match surface {
            Surface::ShellCommand => &self.shell_command,
            Surface::ShellCwd => &self.shell_cwd,
            Surface::FilePath => &self.file_path,
            Surface::FileBasename => &self.file_basename,
            Surface::FileContent => &self.file_content,
            Surface::FileOldContent => &self.file_old_content,
            Surface::PromptText => &self.prompt_text,
            Surface::WebUrl => &self.web_url,
        }
        .as_deref()
    }
}

/// Why an id produced no result.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub enum SkipReason {
    /// The event has no text for the matcher's surface.
    SurfaceAbsent,
    /// A model's `only_if` gate was not satisfied; the call was not made.
    OnlyIfUnmet { missing: String },
    /// The fancy engine hit its backtrack limit; treated as no match.
    BacktrackLimit,
}

/// Everything one evaluation produced.
#[derive(Debug, Clone, Default, Serialize)]
pub struct MatchResult {
    /// Namespaced ids (`<rule_id>.<name>`) of cheap matchers that matched.
    pub matched: BTreeSet<String>,
    /// Ids that were not evaluated (or were inconclusive), with the reason.
    pub skipped: BTreeMap<String, SkipReason>,
    /// Audit record per model matcher that ran, keyed by namespaced id.
    pub model_outcomes: BTreeMap<String, ModelOutcome>,
}

impl MatchResult {
    /// `<id>=yes|no|unknown` strings for `context.model.verdicts`.
    pub fn verdict_strings(&self) -> Vec<String> {
        self.model_outcomes
            .iter()
            .map(|(id, o)| format!("{id}={}", o.verdict.as_str()))
            .collect()
    }

    /// Fold another rule's result into this one (ids are namespaced, so
    /// nothing collides).
    pub fn merge(&mut self, other: MatchResult) {
        self.matched.extend(other.matched);
        self.skipped.extend(other.skipped);
        self.model_outcomes.extend(other.model_outcomes);
    }

    /// The fields to put in Cedar context: `matched` and `model.verdicts`,
    /// both sets of strings.
    pub fn to_cedar_json(&self) -> Value {
        json!({
            "matched": self.matched,
            "model": { "verdicts": self.verdict_strings() },
        })
    }
}

enum Compiled {
    Glob {
        positive: GlobSet,
        has_positive: bool,
        negative: GlobSet,
    },
    Linear(regex::Regex),
    #[cfg(feature = "fancy")]
    Fancy(fancy_regex::Regex),
}

struct CompiledMatcher {
    id: String,
    surface: Surface,
    compiled: Compiled,
}

impl CompiledMatcher {
    /// `Err` only for a fancy-engine runtime failure.
    fn is_match(&self, text: &str) -> Result<bool, ()> {
        match &self.compiled {
            Compiled::Glob {
                positive,
                has_positive,
                negative,
            } => Ok((!has_positive || positive.is_match(text)) && !negative.is_match(text)),
            Compiled::Linear(re) => Ok(re.is_match(text)),
            #[cfg(feature = "fancy")]
            Compiled::Fancy(re) => re.is_match(text).map_err(|_| ()),
        }
    }
}

struct Inner {
    rule_id: String,
    severity: Option<String>,
    needs: Vec<String>,
    matchers: Vec<CompiledMatcher>,
    models: Vec<CompiledModel>,
}

/// One rule's compiled matchers. Compile once with [`RuleMatchers::load`];
/// cloning is an `Arc` bump and the value is `Send + Sync`.
#[derive(Clone)]
pub struct RuleMatchers {
    inner: Arc<Inner>,
}

fn valid_name(s: &str) -> bool {
    !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

impl RuleMatchers {
    /// Parse and validate `yaml` (the contents of a rule's `rule.yaml`; an
    /// empty string is a valid rule with no matchers) for the rule `rule_id`.
    pub fn load(rule_id: &str, yaml: &str) -> Result<Self, MatcherError> {
        let rule = rule_id.to_string();
        if !valid_name(rule_id) {
            return Err(MatcherError::InvalidName {
                rule,
                name: rule_id.to_string(),
            });
        }
        let spec: RuleSpec = if yaml.trim().is_empty() {
            RuleSpec::default()
        } else {
            serde_norway::from_str(yaml).map_err(|source| MatcherError::Parse {
                rule: rule.clone(),
                source,
            })?
        };
        if let Some(declared) = &spec.id
            && declared != rule_id
        {
            return Err(MatcherError::IdMismatch {
                rule,
                declared: declared.clone(),
            });
        }

        let mut seen = HashSet::new();
        let mut matchers = Vec::new();
        for (name, m) in &spec.matchers.entries {
            check_name(rule_id, name, &mut seen)?;
            let (surface, compiled) = compile_matcher(rule_id, name, m)?;
            matchers.push(CompiledMatcher {
                id: format!("{rule_id}.{name}"),
                surface,
                compiled,
            });
        }
        let matcher_names: HashSet<&str> = spec
            .matchers
            .entries
            .iter()
            .map(|(n, _)| n.as_str())
            .collect();

        let mut models = Vec::new();
        for (name, m) in &spec.models.entries {
            check_name(rule_id, name, &mut seen)?;
            let surface = parse_surface(rule_id, name, &m.on)?;
            if m.prompt.trim().is_empty() {
                return Err(shape(rule_id, name, "model `prompt` is empty"));
            }
            let mut only_if = Vec::new();
            for dep in &m.only_if {
                if !matcher_names.contains(dep.as_str()) {
                    return Err(MatcherError::UnknownOnlyIf {
                        rule,
                        model: name.clone(),
                        missing: dep.clone(),
                    });
                }
                only_if.push(format!("{rule_id}.{dep}"));
            }
            models.push(CompiledModel {
                name: name.clone(),
                id: format!("{rule_id}.{name}"),
                surface,
                prompt: m.prompt.clone(),
                prompt_hash: hash_text(&m.prompt),
                only_if,
                timeout: Duration::from_millis(m.timeout_ms),
                on_error: m.on_error,
            });
        }

        Ok(RuleMatchers {
            inner: Arc::new(Inner {
                rule_id: rule_id.to_string(),
                severity: spec.severity,
                needs: spec.needs,
                matchers,
                models,
            }),
        })
    }

    pub fn rule_id(&self) -> &str {
        &self.inner.rule_id
    }

    /// The `severity:` string from the YAML, uninterpreted.
    pub fn severity(&self) -> Option<&str> {
        self.inner.severity.as_deref()
    }

    /// The `needs:` list from the YAML, uninterpreted.
    pub fn needs(&self) -> &[String] {
        &self.inner.needs
    }

    /// Namespaced ids of the cheap matchers, in declaration order.
    pub fn matcher_ids(&self) -> Vec<&str> {
        self.inner.matchers.iter().map(|m| m.id.as_str()).collect()
    }

    /// Namespaced ids of the model matchers, in declaration order.
    pub fn model_ids(&self) -> Vec<&str> {
        self.inner.models.iter().map(|m| m.id.as_str()).collect()
    }

    /// Evaluate only the glob and regex matchers (sync, no model calls).
    pub fn evaluate_cheap(&self, surfaces: &Surfaces) -> MatchResult {
        let mut out = MatchResult::default();
        for m in &self.inner.matchers {
            let Some(text) = surfaces.get(m.surface) else {
                out.skipped.insert(m.id.clone(), SkipReason::SurfaceAbsent);
                continue;
            };
            match m.is_match(text) {
                Ok(true) => {
                    out.matched.insert(m.id.clone());
                }
                Ok(false) => {}
                Err(()) => {
                    out.skipped.insert(m.id.clone(), SkipReason::BacktrackLimit);
                }
            }
        }
        out
    }

    /// Evaluate cheap matchers, then the models whose surface is present and
    /// whose `only_if` matchers all matched. Model calls run concurrently.
    pub async fn evaluate(&self, surfaces: &Surfaces, runner: &ModelRunner) -> MatchResult {
        let mut out = self.evaluate_cheap(surfaces);
        let mut jobs = Vec::new();
        for model in &self.inner.models {
            let Some(text) = surfaces.get(model.surface) else {
                out.skipped
                    .insert(model.id.clone(), SkipReason::SurfaceAbsent);
                continue;
            };
            if let Some(missing) = model.only_if.iter().find(|id| !out.matched.contains(*id)) {
                out.skipped.insert(
                    model.id.clone(),
                    SkipReason::OnlyIfUnmet {
                        missing: missing.clone(),
                    },
                );
                continue;
            }
            jobs.push(async move {
                (
                    model.id.clone(),
                    runner.judge(&self.inner.rule_id, model, text).await,
                )
            });
        }
        out.model_outcomes
            .extend(futures::future::join_all(jobs).await);
        out
    }
}

fn check_name(rule: &str, name: &str, seen: &mut HashSet<String>) -> Result<(), MatcherError> {
    if !valid_name(name) {
        return Err(MatcherError::InvalidName {
            rule: rule.to_string(),
            name: name.to_string(),
        });
    }
    if !seen.insert(name.to_string()) {
        return Err(MatcherError::DuplicateName {
            rule: rule.to_string(),
            name: name.to_string(),
        });
    }
    Ok(())
}

fn parse_surface(rule: &str, name: &str, on: &str) -> Result<Surface, MatcherError> {
    Surface::parse(on).ok_or_else(|| MatcherError::UnknownSurface {
        rule: rule.to_string(),
        name: name.to_string(),
        surface: on.to_string(),
    })
}

fn shape(rule: &str, name: &str, reason: &str) -> MatcherError {
    MatcherError::InvalidShape {
        rule: rule.to_string(),
        name: name.to_string(),
        reason: reason.to_string(),
    }
}

fn compile_matcher(
    rule: &str,
    name: &str,
    m: &MatcherSpec,
) -> Result<(Surface, Compiled), MatcherError> {
    let surface = parse_surface(rule, name, &m.on)?;
    let compiled = match m.kind {
        MatcherKind::Glob => {
            if m.pattern.is_some() {
                return Err(shape(
                    rule,
                    name,
                    "glob matchers take `patterns`, not `pattern`",
                ));
            }
            if m.patterns.is_empty() {
                return Err(shape(
                    rule,
                    name,
                    "glob matcher needs a non-empty `patterns`",
                ));
            }
            if m.engine != Engine::Linear {
                return Err(shape(rule, name, "`engine` applies to regex matchers only"));
            }
            compile_glob(rule, name, &m.patterns, m.case_insensitive)?
        }
        MatcherKind::Regex => {
            if !m.patterns.is_empty() {
                return Err(shape(
                    rule,
                    name,
                    "regex matchers take `pattern`, not `patterns`",
                ));
            }
            let Some(pattern) = &m.pattern else {
                return Err(shape(rule, name, "regex matcher needs `pattern`"));
            };
            compile_regex(rule, name, pattern, m.engine, m.case_insensitive)?
        }
    };
    Ok((surface, compiled))
}

fn compile_glob(
    rule: &str,
    name: &str,
    patterns: &[String],
    case_insensitive: bool,
) -> Result<Compiled, MatcherError> {
    let mut positive = GlobSetBuilder::new();
    let mut negative = GlobSetBuilder::new();
    let mut has_positive = false;
    for p in patterns {
        let (is_neg, body) = match p.strip_prefix('!') {
            Some(b) => (true, b),
            None => (false, p.as_str()),
        };
        if body.is_empty() {
            return Err(shape(rule, name, "empty glob pattern"));
        }
        let bad = |source| MatcherError::BadGlob {
            rule: rule.to_string(),
            name: name.to_string(),
            pattern: p.clone(),
            source,
        };
        let glob = GlobBuilder::new(body)
            .case_insensitive(case_insensitive)
            .build()
            .map_err(bad)?;
        if is_neg {
            negative.add(glob);
        } else {
            has_positive = true;
            positive.add(glob);
        }
    }
    let build = |b: GlobSetBuilder| {
        b.build().map_err(|source| MatcherError::BadGlob {
            rule: rule.to_string(),
            name: name.to_string(),
            pattern: patterns.join(", "),
            source,
        })
    };
    // CONTEXT: a list of only negations means "everything except these"; requiring a positive would make `["!**/*.md"]` match nothing, which no rule author intends.
    Ok(Compiled::Glob {
        positive: build(positive)?,
        has_positive,
        negative: build(negative)?,
    })
}

fn compile_regex(
    rule: &str,
    name: &str,
    pattern: &str,
    engine: Engine,
    case_insensitive: bool,
) -> Result<Compiled, MatcherError> {
    let bad = |message: String| MatcherError::BadRegex {
        rule: rule.to_string(),
        name: name.to_string(),
        message,
    };
    match engine {
        Engine::Linear => regex::RegexBuilder::new(pattern)
            .case_insensitive(case_insensitive)
            .size_limit(REGEX_SIZE_LIMIT)
            .build()
            .map(Compiled::Linear)
            .map_err(|e| bad(e.to_string())),
        #[cfg(feature = "fancy")]
        Engine::Fancy => {
            let src = if case_insensitive {
                format!("(?i){pattern}")
            } else {
                pattern.to_string()
            };
            fancy_regex::RegexBuilder::new(&src)
                .backtrack_limit(FANCY_BACKTRACK_LIMIT)
                .build()
                .map(Compiled::Fancy)
                .map_err(|e| bad(e.to_string()))
        }
        #[cfg(not(feature = "fancy"))]
        Engine::Fancy => Err(MatcherError::FancyUnavailable {
            rule: rule.to_string(),
            name: name.to_string(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::model::{StubModelProvider, Verdict};

    fn load(yaml: &str) -> Result<RuleMatchers, MatcherError> {
        RuleMatchers::load("r", yaml)
    }

    fn cmd(s: &str) -> Surfaces {
        Surfaces {
            shell_command: Some(s.into()),
            ..Default::default()
        }
    }

    #[test]
    fn compiled_form_is_send_sync() {
        fn ok<T: Send + Sync + Clone>() {}
        ok::<RuleMatchers>();
        ok::<ModelRunner>();
    }

    #[test]
    fn glob_negation_and_braces() {
        let r = load(
            "matchers:\n  src:\n    type: glob\n    on: file.path\n    patterns: ['src/**/*.{ts,tsx}', '!**/*.test.*', '!**/gen/**']\n",
        )
        .unwrap();
        let hit = |p: &str| {
            r.evaluate_cheap(&Surfaces::default().with_file_path(p))
                .matched
                .contains("r.src")
        };
        assert!(hit("src/a/b.ts"));
        assert!(hit("src/x.tsx"));
        assert!(!hit("src/a/b.test.ts"));
        assert!(!hit("src/gen/b.ts"));
        assert!(!hit("lib/b.ts"));
    }

    #[test]
    fn glob_class_case_and_negation_only() {
        let r = load(
            "matchers:\n  c:\n    type: glob\n    on: file.basename\n    patterns: ['[ab]*.RS']\n    case_insensitive: true\n  n:\n    type: glob\n    on: file.basename\n    patterns: ['!*.md']\n",
        )
        .unwrap();
        let m = r.evaluate_cheap(&Surfaces::default().with_file_path("d/alpha.rs"));
        assert!(m.matched.contains("r.c") && m.matched.contains("r.n"));
        let m = r.evaluate_cheap(&Surfaces::default().with_file_path("d/zed.md"));
        assert!(m.matched.is_empty());
    }

    #[test]
    fn regex_linear_and_case() {
        let r = load(
            "matchers:\n  rm:\n    type: regex\n    on: shell.command\n    pattern: '\\brm\\s+-rf\\b'\n    case_insensitive: true\n",
        )
        .unwrap();
        assert!(r.evaluate_cheap(&cmd("RM -rf /")).matched.contains("r.rm"));
        assert!(r.evaluate_cheap(&cmd("echo hi")).matched.is_empty());
    }

    #[test]
    fn linear_engine_rejects_lookaround() {
        let e = load(
            "matchers:\n  a:\n    type: regex\n    on: shell.command\n    pattern: 'a(?=b)'\n",
        );
        assert!(matches!(e, Err(MatcherError::BadRegex { .. })));
    }

    #[cfg(feature = "fancy")]
    #[test]
    fn fancy_lookaround() {
        let r = load(
            "matchers:\n  a:\n    type: regex\n    on: shell.command\n    engine: fancy\n    pattern: 'curl(?!.*--proto)'\n",
        )
        .unwrap();
        assert!(
            r.evaluate_cheap(&cmd("curl http://x"))
                .matched
                .contains("r.a")
        );
        assert!(
            r.evaluate_cheap(&cmd("curl --proto =https x"))
                .matched
                .is_empty()
        );
    }

    #[test]
    fn absent_surface_is_skipped() {
        let r =
            load("matchers:\n  a:\n    type: regex\n    on: web.url\n    pattern: 'x'\n").unwrap();
        let m = r.evaluate_cheap(&cmd("x"));
        assert_eq!(m.skipped.get("r.a"), Some(&SkipReason::SurfaceAbsent));
    }

    #[test]
    fn validation_errors() {
        let case = |y: &str| load(y).err().unwrap();
        assert!(matches!(
            case("matchers:\n  a:\n    type: glob\n    on: shell.nope\n    patterns: ['x']\n"),
            MatcherError::UnknownSurface { .. }
        ));
        assert!(matches!(
            case("matchers:\n  a:\n    type: regex\n    on: shell.command\n    pattern: '('\n"),
            MatcherError::BadRegex { .. }
        ));
        assert!(matches!(
            case("matchers:\n  a:\n    type: glob\n    on: shell.command\n    patterns: ['[a']\n"),
            MatcherError::BadGlob { .. }
        ));
        assert!(matches!(
            case(
                "matchers:\n  a:\n    type: glob\n    on: shell.command\n    patterns: ['a']\nmodels:\n  m:\n    on: shell.command\n    prompt: q\n    only_if: [zzz]\n"
            ),
            MatcherError::UnknownOnlyIf { .. }
        ));
        assert!(matches!(
            case(
                "matchers:\n  a:\n    type: glob\n    on: shell.command\n    patterns: ['a']\n  a:\n    type: glob\n    on: shell.command\n    patterns: ['b']\n"
            ),
            MatcherError::DuplicateName { .. }
        ));
        assert!(matches!(
            case(
                "matchers:\n  a:\n    type: glob\n    on: shell.command\n    patterns: ['a']\nmodels:\n  a:\n    on: shell.command\n    prompt: q\n"
            ),
            MatcherError::DuplicateName { .. }
        ));
        assert!(matches!(
            case("matchers:\n  a:\n    type: glob\n    on: shell.command\n"),
            MatcherError::InvalidShape { .. }
        ));
        assert!(matches!(
            case("id: other\n"),
            MatcherError::IdMismatch { .. }
        ));
        assert!(matches!(case("bogus: 1\n"), MatcherError::Parse { .. }));
        let msg = case("id: other\n").to_string();
        assert!(msg.contains("rule `r`"));
        assert!(load("").is_ok());
    }

    const MODEL_RULE: &str = "matchers:\n  curl:\n    type: regex\n    on: shell.command\n    pattern: '^curl'\nmodels:\n  exfil:\n    on: shell.command\n    prompt: Does this send local data out?\n    only_if: [curl]\n    timeout_ms: 50\n";

    fn runner(stub: StubModelProvider) -> (ModelRunner, Arc<StubModelProvider>) {
        let stub = Arc::new(stub);
        (ModelRunner::new(stub.clone()), stub)
    }

    #[tokio::test]
    async fn only_if_gates_the_call() {
        let r = load(MODEL_RULE).unwrap();
        let (run, stub) =
            runner(StubModelProvider::new().answer("r.exfil", Verdict::Yes, "posts a file"));
        let m = r.evaluate(&cmd("ls"), &run).await;
        assert_eq!(stub.calls(), 0);
        assert!(matches!(
            m.skipped.get("r.exfil"),
            Some(SkipReason::OnlyIfUnmet { .. })
        ));
        let m = r.evaluate(&cmd("curl -d @f x"), &run).await;
        assert_eq!(stub.calls(), 1);
        assert_eq!(m.verdict_strings(), vec!["r.exfil=yes"]);
        let o = &m.model_outcomes["r.exfil"];
        assert_eq!(o.reason.as_deref(), Some("posts a file"));
        assert_eq!(o.prompt_hash.len(), 32);
        let ctx = m.to_cedar_json();
        assert_eq!(ctx["model"]["verdicts"][0], "r.exfil=yes");
        assert_eq!(ctx["matched"][0], "r.curl");
    }

    #[tokio::test]
    async fn cache_hits_and_bound() {
        let r = load(MODEL_RULE).unwrap();
        let stub = Arc::new(StubModelProvider::new().answer("r.exfil", Verdict::No, "ok"));
        let run = ModelRunner::with_capacity(stub.clone(), 2);
        let first = r.evaluate(&cmd("curl a"), &run).await;
        let second = r.evaluate(&cmd("curl a"), &run).await;
        assert!(!first.model_outcomes["r.exfil"].cached);
        assert!(second.model_outcomes["r.exfil"].cached);
        assert_eq!(stub.calls(), 1);
        r.evaluate(&cmd("curl b"), &run).await;
        r.evaluate(&cmd("curl c"), &run).await;
        assert_eq!(run.cache_len(), 2);
        r.evaluate(&cmd("curl a"), &run).await;
        assert_eq!(stub.calls(), 4);
    }

    #[tokio::test]
    async fn on_error_modes() {
        for (mode, want) in [
            ("unknown", Verdict::Unknown),
            ("fail_closed", Verdict::Yes),
            ("fail_open", Verdict::No),
        ] {
            let y = format!("{MODEL_RULE}    on_error: {mode}\n");
            let r = load(&y).unwrap();
            let (run, stub) = runner(StubModelProvider::new().fail("r.exfil", "boom"));
            let m = r.evaluate(&cmd("curl x"), &run).await;
            let o = &m.model_outcomes["r.exfil"];
            assert_eq!(o.verdict, want, "{mode}");
            assert!(o.error.is_some());
            r.evaluate(&cmd("curl x"), &run).await;
            assert_eq!(stub.calls(), 2, "errors are not cached");
        }
    }

    #[tokio::test]
    async fn timeout_and_garbage_follow_on_error() {
        let y = format!("{MODEL_RULE}    on_error: fail_closed\n");
        let r = load(&y).unwrap();
        let (run, _) = runner(
            StubModelProvider::new()
                .answer("r.exfil", Verdict::No, "ok")
                .with_delay(Duration::from_millis(500)),
        );
        let m = r.evaluate(&cmd("curl x"), &run).await;
        assert_eq!(m.model_outcomes["r.exfil"].verdict, Verdict::Yes);
        assert!(
            m.model_outcomes["r.exfil"]
                .error
                .as_deref()
                .unwrap()
                .contains("timed out")
        );
        let (run, _) = runner(StubModelProvider::new().raw("r.exfil", "lol what"));
        let m = r.evaluate(&cmd("curl x"), &run).await;
        assert_eq!(m.model_outcomes["r.exfil"].verdict, Verdict::Yes);
    }
}
