//! Per-event facts for Cedar context, and the repo-level policy overlay.
//!
//! Three things happen here, all keyed to one event:
//!
//! 1. **Matchers.** Every rule folder may carry a `rule.yaml` beside its
//!    `<id>.cedar` ([`sondera_matchers::RuleMatchers`]). At engine
//!    construction they are discovered and compiled once. At event time the
//!    event's surfaces (`shell.command`, `file.content`, ...) are built and
//!    only matchers whose surface exists run; the results become
//!    `context.matched` and `context.model.verdicts`.
//! 2. **Repo config.** A [`RepoConfigResolver`] resolves the per-event
//!    `.sondera` cascade (anchor: the file path for file operations, the
//!    working directory for shell commands) into `context.repo`.
//! 3. **Repo policies.** The resolved cascade's `policies/` and `rule_overrides`
//!    are applied to the decision as an *untrusted* overlay, see
//!    [`CedarPolicyHarness::decide`].
//!
//! # A model verdict can only tighten
//!
//! A model matcher's answer reaches Cedar only as a string in
//! `context.model.verdicts`. Rules use it inside `forbid` conditions, never to
//! grant a `permit`, so a slow, non-deterministic or injectable judge can add
//! a denial but cannot open one. With no provider configured (guardrails
//! off, and always in explain sandboxes) every model call fails and the
//! matcher yields what its `on_error` says, `unknown` by default.
//!
//! # Not dynamic yet
//!
//! - `rule.yaml` files are discovered at engine construction only; editing one
//!   needs a reload. Repo-level `policies/` are loaded per event (cached by
//!   file stamps), but a repo's own `rule.yaml` is never loaded: an untrusted
//!   repo must not be able to make the harness call a model.
//! - YARA rules from `signatures/` directories are process-global and built
//!   once ([`sondera_signature::set_extra_rules_dirs`]): only the directories
//!   resolved from the serve working directory at construction are registered,
//!   and only if nothing registered first.

use super::CedarPolicyHarness;
use super::explain::{ConfigRef, MatcherModel, MatchersStage};
use super::transform::adjudicated_from_response;
use anyhow::Result;
use async_trait::async_trait;
use cedar_policy::{Authorizer, Effect, Entities, PolicySet, Request, Schema, ValidationMode};
use cedar_policy::{Response, Validator};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sondera_matchers::{
    FileFacts, MatchResult, ModelError, ModelProvider, ModelRequest, ModelRunner, ModelVerdictRaw,
    RuleMatchers, StubModelProvider, Surfaces,
};
use sondera_provider::{AgentClientExt, Client, ClientConfig};
use sondera_settings::{RepoConfigResolver, ResolvedRepoConfig, RuleMode, Settings};
use sondera_types::{Action, Adjudicated, Decision, Event, Observation, TrajectoryEvent};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::SystemTime;
use tracing::{debug, warn};

/// File next to `<id>.cedar` that declares a rule's matchers.
pub const RULE_MATCHERS_FILE: &str = "rule.yaml";

const MAX_WALK_DEPTH: usize = 8;
const MAX_WALK_ENTRIES: usize = 5000;
const MAX_POLICY_FILE_BYTES: u64 = 256 * 1024;

/// Verdict shape the model is constrained to.
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
struct JudgeAnswer {
    /// `yes` or `no`.
    verdict: String,
    /// One short sentence.
    reason: Option<String>,
}

/// A [`ModelProvider`] over the shared provider backbone.
struct ProviderJudge {
    client: Client,
    model: String,
}

#[async_trait]
impl ModelProvider for ProviderJudge {
    async fn judge(&self, req: &ModelRequest) -> Result<ModelVerdictRaw, ModelError> {
        let extractor = self
            .client
            .extractor::<JudgeAnswer>(&self.model)
            .preamble(&req.system)
            .additional_params(json!({ "temperature": 0.0 }))
            .build();
        let answer = extractor
            .extract(req.user_message())
            .await
            .map_err(|e| ModelError::Provider(e.to_string()))?;
        Ok(ModelVerdictRaw(
            json!({ "verdict": answer.verdict, "reason": answer.reason }).to_string(),
        ))
    }
}

/// The provider used when no model is configured: every call fails, so each
/// model matcher yields its `on_error` verdict (`unknown` by default).
struct UnavailableJudge;

#[async_trait]
impl ModelProvider for UnavailableJudge {
    async fn judge(&self, _req: &ModelRequest) -> Result<ModelVerdictRaw, ModelError> {
        Err(ModelError::Provider(
            "no model provider is configured".to_string(),
        ))
    }
}

/// What gathering one event's facts produced.
#[derive(Debug, Clone, Default)]
pub(super) struct Gathered {
    pub repo: Option<ResolvedRepoConfig>,
    pub matches: MatchResult,
    pub has_rules: bool,
}

impl Gathered {
    /// Add `repo`, `matched` and `model` to a context object. `repo` is set
    /// only when a `.sondera` cascade applied; `matched` and `model` only when
    /// some rule declares matchers.
    pub(super) fn insert_into(&self, context: &mut Value) {
        if let Some(repo) = &self.repo {
            context["repo"] = repo.to_cedar_json();
        }
        if self.has_rules {
            let extra = self.matches.to_cedar_json();
            context["matched"] = extra["matched"].clone();
            context["model"] = extra["model"].clone();
        }
    }

    /// The `matchers` stage of the trace.
    pub(super) fn stage(&self) -> MatchersStage {
        MatchersStage {
            matched: self.matches.matched.iter().cloned().collect(),
            models: self
                .matches
                .model_outcomes
                .iter()
                .map(|(id, outcome)| MatcherModel {
                    id: id.clone(),
                    verdict: outcome.verdict.as_str().to_string(),
                    reason: outcome.reason.clone().unwrap_or_default(),
                })
                .collect(),
        }
    }

    /// The `configs` of the trace: each applied `.sondera` directory with the
    /// cascade digest.
    pub(super) fn configs(&self) -> Vec<ConfigRef> {
        self.repo
            .iter()
            .flat_map(|repo| {
                repo.dirs.iter().map(|dir| ConfigRef {
                    dir: dir.display().to_string(),
                    hash: repo.digest.clone(),
                })
            })
            .collect()
    }
}

/// The surfaces of one event, for the matchers.
pub(super) fn surfaces(event: &Event) -> Surfaces {
    let mut out = Surfaces::default();
    match &event.event {
        TrajectoryEvent::Action(Action::ShellCommand(sc)) => {
            out.shell_command = Some(sc.command.clone());
            out.shell_cwd = sc.working_dir.clone();
        }
        TrajectoryEvent::Action(Action::FileOperation(fo)) => {
            out = out.with_file_path(&fo.path);
            out.file_content = fo.content.clone();
            out.file_old_content = fo.old_content.clone();
        }
        TrajectoryEvent::Action(Action::WebFetch(wf)) => out.web_url = Some(wf.url.clone()),
        TrajectoryEvent::Observation(Observation::Prompt(p)) => {
            out.prompt_text = Some(p.content.clone());
        }
        _ => {}
    }
    out
}

/// `context.file` for a path.
pub(super) fn file_facts(path: &str) -> Value {
    FileFacts::from_path(path).to_cedar_json()
}

/// Untrusted repo policies that passed the overlay checks.
pub(super) struct RepoPolicies {
    set: PolicySet,
    /// Why a policy or file was refused, for logs.
    pub rejected: Vec<String>,
}

/// Matchers, repo resolution and the repo policy overlay for one engine.
#[derive(Clone)]
pub(super) struct Wiring {
    rules: Arc<Vec<RuleMatchers>>,
    runner: ModelRunner,
    resolver: Arc<RepoConfigResolver>,
    cedar_dir: Option<PathBuf>,
    /// Replaces the event's own anchor when set (explain sandboxes).
    anchor_override: Option<PathBuf>,
    overlay: Arc<Mutex<HashMap<String, Arc<RepoPolicies>>>>,
}

impl Wiring {
    fn new(
        rules: Vec<RuleMatchers>,
        provider: Arc<dyn ModelProvider>,
        resolver: RepoConfigResolver,
        cedar_dir: Option<PathBuf>,
    ) -> Self {
        Self {
            rules: Arc::new(rules),
            runner: ModelRunner::new(provider),
            resolver: Arc::new(resolver),
            cedar_dir,
            anchor_override: None,
            overlay: Arc::default(),
        }
    }

    /// Discover `rule.yaml` files under `cedar_dir` and build the wiring.
    ///
    /// `user_dir` is `Some` for a real deployment (`~/.sondera` is the trusted
    /// layer) and `None` for isolated engines. Model matchers get a real
    /// provider only when guardrails are enabled.
    pub(super) fn discover(
        cedar_dir: &Path,
        settings: &Settings,
        real_user_dir: bool,
    ) -> Result<Self> {
        let mut files = Vec::new();
        let mut budget = MAX_WALK_ENTRIES;
        collect_named(cedar_dir, RULE_MATCHERS_FILE, 0, &mut budget, &mut files);
        files.sort();
        let mut rules = Vec::new();
        for file in files {
            let id = file
                .parent()
                .and_then(Path::file_name)
                .and_then(|n| n.to_str())
                .map(ToString::to_string)
                .ok_or_else(|| anyhow::anyhow!("{} has no rule folder", file.display()))?;
            let yaml = fs::read_to_string(&file)
                .map_err(|e| anyhow::anyhow!("cannot read {}: {e}", file.display()))?;
            rules.push(
                RuleMatchers::load(&id, &yaml)
                    .map_err(|e| anyhow::anyhow!("{}: {e}", file.display()))?,
            );
        }

        let provider: Arc<dyn ModelProvider> = if settings.guardrails_enabled {
            let cfg = &settings.policy_model;
            let built = cfg.provider.client(
                &ClientConfig::new(cfg.api_key.expose())
                    .maybe_base_url(cfg.base_url.as_deref())
                    .maybe_project(cfg.project.as_deref())
                    .maybe_location(cfg.location.as_deref()),
            );
            match built {
                Ok(client) => Arc::new(ProviderJudge {
                    client,
                    model: cfg.model.clone(),
                }),
                Err(error) => {
                    warn!(%error, "model matchers have no provider; they yield `unknown`");
                    Arc::new(UnavailableJudge)
                }
            }
        } else {
            Arc::new(UnavailableJudge)
        };
        let resolver = if real_user_dir {
            RepoConfigResolver::new()
        } else {
            RepoConfigResolver::with_user_dir(None)
        };
        let wiring = Self::new(rules, provider, resolver, Some(cedar_dir.to_path_buf()));
        wiring.register_signature_dirs();
        Ok(wiring)
    }

    /// Register `signatures/` directories resolved from the serve working
    /// directory. Process-global and once-only; see the module docs.
    fn register_signature_dirs(&self) {
        let Ok(cwd) = std::env::current_dir() else {
            return;
        };
        let dirs = self.resolver.resolve(&cwd).extra_signature_dirs;
        if !dirs.is_empty() && !sondera_signature::set_extra_rules_dirs(dirs) {
            debug!("signature directories were already registered; keeping them");
        }
    }

    /// A copy for an explain sandbox: shared compiled matchers, a fresh verdict
    /// cache over a provider that always fails (`unknown` verdicts), and a
    /// resolver with no user directory.
    pub(super) fn sandbox(&self) -> Self {
        let mut copy = self.clone();
        copy.runner = ModelRunner::new(Arc::new(UnavailableJudge));
        copy.resolver = Arc::new(RepoConfigResolver::with_user_dir(None));
        copy
    }

    pub(super) fn use_models(&mut self, provider: Arc<dyn ModelProvider>) {
        self.runner = ModelRunner::new(provider);
    }

    pub(super) fn use_stub(&mut self, stub: StubModelProvider) {
        self.use_models(Arc::new(stub));
    }

    pub(super) fn anchor_at(&mut self, dir: PathBuf) {
        self.anchor_override = Some(dir);
    }

    /// Gather the matcher results and repo cascade for one event.
    pub(super) async fn gather(&self, event: &Event) -> Gathered {
        let surfaces = surfaces(event);
        let mut matches = MatchResult::default();
        for rule in self.rules.iter() {
            matches.merge(rule.evaluate(&surfaces, &self.runner).await);
        }
        let anchor = self.anchor_override.clone().or_else(|| anchor_of(event));
        let repo = anchor
            .map(|a| self.resolver.resolve(&a))
            .filter(|r| !r.dirs.is_empty() || !r.settings.is_empty());
        Gathered {
            repo,
            matches,
            has_rules: !self.rules.is_empty(),
        }
    }

    /// The repo policy overlay for a resolved cascade, loaded and cached by
    /// file stamps.
    fn overlay_for(
        &self,
        repo: &ResolvedRepoConfig,
        base: &PolicySet,
        schema: &Schema,
    ) -> Option<Arc<RepoPolicies>> {
        let mut files = Vec::new();
        let mut budget = MAX_WALK_ENTRIES;
        for dir in &repo.extra_policy_dirs {
            // The engine's own policy tree sits under its config directory's
            // `policies/`; reading it again would only collide with itself.
            if self
                .cedar_dir
                .as_deref()
                .is_some_and(|c| c.starts_with(dir))
            {
                continue;
            }
            collect_ext(dir, "cedar", 0, &mut budget, &mut files);
        }
        if files.is_empty() {
            return None;
        }
        let key = files
            .iter()
            .map(|f| {
                let stamp = fs::metadata(f)
                    .and_then(|m| m.modified().map(|t| (t, m.len())))
                    .ok()
                    .and_then(|(t, len)| {
                        t.duration_since(SystemTime::UNIX_EPOCH)
                            .ok()
                            .map(|d| format!("{}:{len}", d.as_nanos()))
                    })
                    .unwrap_or_default();
                format!("{}@{stamp}", f.display())
            })
            .collect::<Vec<_>>()
            .join("|");
        let mut cache = self.overlay.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(hit) = cache.get(&key) {
            return Some(Arc::clone(hit));
        }
        let loaded = Arc::new(load_repo_policies(&files, base, schema));
        for reason in &loaded.rejected {
            warn!(%reason, "repo policy refused");
        }
        if cache.len() > 64 {
            cache.clear();
        }
        cache.insert(key, Arc::clone(&loaded));
        Some(loaded)
    }
}

fn anchor_of(event: &Event) -> Option<PathBuf> {
    match &event.event {
        TrajectoryEvent::Action(Action::FileOperation(fo)) => Some(PathBuf::from(&fo.path)),
        TrajectoryEvent::Action(Action::ShellCommand(sc)) => sc
            .working_dir
            .as_deref()
            .filter(|d| !d.is_empty())
            .map(PathBuf::from),
        _ => None,
    }
}

fn collect_named(dir: &Path, name: &str, depth: usize, budget: &mut usize, out: &mut Vec<PathBuf>) {
    walk(dir, depth, budget, &mut |path| {
        if path.file_name().is_some_and(|n| n == name) {
            out.push(path.to_path_buf());
        }
    });
}

fn collect_ext(dir: &Path, ext: &str, depth: usize, budget: &mut usize, out: &mut Vec<PathBuf>) {
    walk(dir, depth, budget, &mut |path| {
        if path.extension().is_some_and(|e| e == ext) {
            out.push(path.to_path_buf());
        }
    });
    out.sort();
}

/// Walk regular files, never following symlinks, within depth and entry caps.
fn walk(dir: &Path, depth: usize, budget: &mut usize, visit: &mut dyn FnMut(&Path)) {
    if depth > MAX_WALK_DEPTH {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if *budget == 0 {
            return;
        }
        *budget -= 1;
        let path = entry.path();
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if kind.is_dir() {
            walk(&path, depth + 1, budget, visit);
        } else if kind.is_file() {
            visit(&path);
        }
    }
}

/// Load untrusted repo policies: `forbid` only, unique ids, valid against the
/// schema. Anything else is refused and reported, never fatal.
fn load_repo_policies(files: &[PathBuf], base: &PolicySet, schema: &Schema) -> RepoPolicies {
    let validator = Validator::new(schema.clone());
    let mut set = PolicySet::new();
    let mut rejected = Vec::new();
    for file in files {
        let parsed = fs::metadata(file)
            .map_err(|e| e.to_string())
            .and_then(|m| {
                if m.len() > MAX_POLICY_FILE_BYTES {
                    Err("file too large".to_string())
                } else {
                    Ok(())
                }
            })
            .and_then(|()| fs::read_to_string(file).map_err(|e| e.to_string()))
            .and_then(|text| text.parse::<PolicySet>().map_err(|e| e.to_string()));
        let parsed = match parsed {
            Ok(parsed) => parsed,
            Err(error) => {
                rejected.push(format!("{}: {error}", file.display()));
                continue;
            }
        };
        for policy in parsed.policies() {
            let id = policy
                .annotation("id")
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| policy.id().as_ref())
                .to_string();
            let here = format!("{} ({id})", file.display());
            if policy.effect() != Effect::Forbid {
                rejected.push(format!("{here}: a repo policy may only forbid"));
                continue;
            }
            let named = policy.new_id(cedar_policy::PolicyId::new(&id));
            if base.policy(named.id()).is_some() || set.policy(named.id()).is_some() {
                rejected.push(format!("{here}: id collides with an existing rule"));
                continue;
            }
            let mut single = PolicySet::new();
            if single.add(named.clone()).is_err() {
                continue;
            }
            let verdict = validator.validate(&single, ValidationMode::Strict);
            if !verdict.validation_passed() {
                let errors: Vec<String> = verdict
                    .validation_errors()
                    .map(ToString::to_string)
                    .collect();
                rejected.push(format!("{here}: {}", errors.join("; ")));
                continue;
            }
            if set.add(named).is_err() {
                rejected.push(format!("{here}: id collides with an existing rule"));
            }
        }
    }
    RepoPolicies { set, rejected }
}

/// The verdict of one request, with the overlay applied.
pub(super) struct Decided {
    pub adjudicated: Adjudicated,
    /// Policies that decided the outcome, base and overlay.
    pub determining: Vec<String>,
    /// The overlay evaluated, so explain can list its policies.
    pub overlay: Option<Arc<RepoPolicies>>,
}

impl RepoPolicies {
    pub(super) fn policy_set(&self) -> &PolicySet {
        &self.set
    }
}

impl CedarPolicyHarness {
    /// Authorize `request` and apply the repo overlay.
    ///
    /// The base policy set decides as before. For a request that resolved a
    /// repo cascade, two untrusted things then apply, and both can only
    /// tighten except where the trust model says otherwise:
    ///
    /// - the cascade's own `policies/`: `forbid` rules only (a `permit` is
    ///   refused), with ids that collide with an existing rule refused. A
    ///   matching overlay forbid turns the decision into a `Deny`;
    /// - `rule_overrides`: `Off`/`Monitor` lift a base forbid's block, exactly
    ///   as far as the resolver allowed (a `locked` rule never arrives here
    ///   loosened).
    pub(super) fn decide(
        &self,
        request: &Request,
        entities: &Entities,
        repo: Option<&ResolvedRepoConfig>,
    ) -> Decided {
        let response = self
            .authorizer
            .is_authorized(request, &self.policy_set, entities);
        let mut adjudicated = adjudicated_from_response(&response, &self.policy_set);
        let mut determining: Vec<String> = response
            .diagnostics()
            .reason()
            .map(ToString::to_string)
            .collect();

        let Some(repo) = repo else {
            return Decided {
                adjudicated,
                determining,
                overlay: None,
            };
        };

        apply_overrides(&mut adjudicated, &mut determining, &repo.rule_overrides);

        let overlay = self
            .wiring
            .overlay_for(repo, &self.policy_set, &self.schema);
        if let Some(overlay) = &overlay {
            let extra = Authorizer::new().is_authorized(request, overlay.policy_set(), entities);
            let hits = overlay_hits(&extra, &repo.rule_overrides);
            if !hits.is_empty() && adjudicated.decision != Decision::Deny {
                adjudicated.decision = Decision::Deny;
                adjudicated.reason = None;
                // The permits that had allowed it no longer decide anything.
                determining.clear();
            }
            for id in hits {
                adjudicated
                    .metadata
                    .push(sondera_types::PolicyMetadata::new().with_id(id.clone()));
                determining.push(id);
            }
        }
        Decided {
            adjudicated,
            determining,
            overlay,
        }
    }
}

fn overlay_hits(response: &Response, overrides: &BTreeMap<String, RuleMode>) -> Vec<String> {
    response
        .diagnostics()
        .reason()
        .map(ToString::to_string)
        .filter(|id| !lifted(overrides, id))
        .collect()
}

fn lifted(overrides: &BTreeMap<String, RuleMode>, id: &str) -> bool {
    matches!(overrides.get(id), Some(RuleMode::Off | RuleMode::Monitor))
}

/// Drop forbids a (trusted-checked) override lifted; recompute the decision.
fn apply_overrides(
    adjudicated: &mut Adjudicated,
    determining: &mut Vec<String>,
    overrides: &BTreeMap<String, RuleMode>,
) {
    if overrides.is_empty()
        || adjudicated.decision == Decision::Allow
        || adjudicated.reason.is_some()
    {
        return;
    }
    let before = adjudicated.metadata.len();
    adjudicated.metadata.retain(|m| {
        !m.policy_id
            .as_deref()
            .is_some_and(|id| lifted(overrides, id))
    });
    if adjudicated.metadata.len() == before {
        return;
    }
    determining.retain(|id| !lifted(overrides, id));
    adjudicated.decision = if adjudicated.metadata.is_empty() {
        Decision::Allow
    } else if adjudicated.metadata.iter().all(|m| m.escalate) {
        Decision::Escalate
    } else {
        Decision::Deny
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    fn forbid(id: &str) -> String {
        format!("@id(\"{id}\")\nforbid (principal, action, resource);\n")
    }

    #[test]
    fn overlay_refuses_permits_and_colliding_ids() {
        let dir = tempfile::tempdir().expect("temp dir");
        let schema_src = "namespace Sondera { entity Agent; entity Resource; action \"Act\" appliesTo { principal: [Agent], resource: [Resource] }; }";
        let (fragment, _) =
            cedar_policy::SchemaFragment::from_cedarschema_str(schema_src).expect("schema");
        let schema = Schema::from_schema_fragments([fragment]).expect("schema");
        let base: PolicySet = "@id(\"taken\")\nforbid (principal, action, resource);"
            .parse()
            .expect("base");
        let base = {
            let mut set = PolicySet::new();
            for p in base.policies() {
                set.add(p.new_id(cedar_policy::PolicyId::new("taken")))
                    .expect("add");
            }
            set
        };
        let file = dir.path().join("a.cedar");
        fs::write(
            &file,
            format!(
                "{}{}@id(\"granter\")\npermit (principal, action, resource);\n",
                forbid("fresh"),
                forbid("taken")
            ),
        )
        .expect("write");

        let loaded = load_repo_policies(&[file], &base, &schema);

        let ids: Vec<String> = loaded.set.policies().map(|p| p.id().to_string()).collect();
        assert_eq!(ids, vec!["fresh".to_string()]);
        assert_eq!(loaded.rejected.len(), 2, "{:?}", loaded.rejected);
    }

    #[test]
    fn an_off_override_lifts_a_deny() {
        let mut adjudicated = Adjudicated::new(Decision::Deny);
        adjudicated
            .metadata
            .push(sondera_types::PolicyMetadata::new().with_id("r".to_string()));
        let mut determining = vec!["r".to_string()];
        let overrides = BTreeMap::from([("r".to_string(), RuleMode::Off)]);

        apply_overrides(&mut adjudicated, &mut determining, &overrides);

        assert_eq!(adjudicated.decision, Decision::Allow);
        assert!(determining.is_empty());
    }
}
