//! The adjudication trace: what the engine did to an event, stage by stage.
//!
//! [`CedarPolicyHarness::explain`] answers "why was this decision made" for the
//! `sondera policy` CLI, the scenario runner and, later, the web UI. Its JSON
//! shape is a contract with those consumers: stage ids, field names and the
//! top-level keys are fixed, and new stages append rather than rename.
//!
//! Explaining never touches real state. It runs on a sandbox: a copy of the
//! compiled policy set over a throwaway store in a temp directory, with both
//! model guardrails off. The real store, trajectory files and labels are not
//! opened, so an explain call can neither leave a trace of itself nor be
//! influenced by one.

use super::transform::Capture;
use super::{CedarPolicyHarness, Label, seed_label_entities};
use anyhow::{Context as _, Result, bail};
use cedar_policy::{Authorizer, Effect, Entities, PolicySet, Request, ValidationMode, Validator};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sondera_signature::SignatureContext;
use sondera_storage::TrajectoryStore;
use sondera_types::{Decision, EntityReaderWriter, Event, TrajectoryEvent};
use std::sync::Arc;

/// One policy directory that fed the policy set, with a content hash.
///
/// The `.sondera` directories the repo cascade merged for the event, each with
/// the cascade's digest (a hash over the applied `repo.toml` files).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConfigRef {
    pub dir: String,
    pub hash: String,
}

/// One step of the pipeline, in evaluation order.
///
/// `output` is stage-specific JSON; the typed shapes are [`SignatureStage`],
/// [`MatchersStage`], [`LabelStage`] and [`CedarStage`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Stage {
    pub id: String,
    pub label: String,
    pub output: Value,
}

/// A signature (YARA) rule that matched the scanned content.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SignatureMatch {
    pub rule: String,
    pub category: Option<String>,
    pub severity: Option<String>,
}

/// Output of the `signature` stage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SignatureStage {
    pub matches: Vec<SignatureMatch>,
    pub categories: Vec<String>,
    pub severity: i64,
}

/// A model-backed matcher's verdict.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatcherModel {
    pub id: String,
    pub verdict: String,
    pub reason: String,
}

/// Output of the `matchers` stage: matcher ids that matched, and model verdicts.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchersStage {
    pub matched: Vec<String>,
    pub models: Vec<MatcherModel>,
}

/// Output of the `label` stage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LabelStage {
    pub label: String,
}

/// One policy's standing against the event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PolicyVerdict {
    pub id: String,
    /// `"forbid"` or `"permit"`.
    pub effect: String,
    /// Whether this policy, evaluated alone, applies to the request.
    pub matched: bool,
    pub description: String,
}

/// Output of the `cedar` stage.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CedarStage {
    pub policies: Vec<PolicyVerdict>,
    pub decision: Decision,
    /// Policies the full-set evaluation named as the reason for the decision.
    pub determining: Vec<String>,
}

/// The full account of one adjudication.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Trace {
    /// The normalized event as the engine saw it.
    pub event: Value,
    pub configs: Vec<ConfigRef>,
    pub stages: Vec<Stage>,
    pub decision: Decision,
    /// The mode the policy set was compiled with, e.g. `"Govern"`.
    pub mode: String,
}

impl Trace {
    /// The stage with `id`, if the trace has it.
    pub fn stage(&self, id: &str) -> Option<&Stage> {
        self.stages.iter().find(|stage| stage.id == id)
    }

    /// The `cedar` stage, decoded.
    pub fn cedar(&self) -> Option<CedarStage> {
        serde_json::from_value(self.stage("cedar")?.output.clone()).ok()
    }
}

fn stage(id: &str, label: &str, output: impl Serialize) -> Result<Stage> {
    Ok(Stage {
        id: id.to_string(),
        label: label.to_string(),
        output: serde_json::to_value(output)?,
    })
}

fn signature_stage(sig: Option<&SignatureContext>) -> SignatureStage {
    let Some(sig) = sig else {
        return SignatureStage {
            matches: Vec::new(),
            categories: Vec::new(),
            severity: 0,
        };
    };
    let mut categories: Vec<String> = sig.categories.iter().cloned().collect();
    categories.sort();
    SignatureStage {
        matches: sig
            .matches
            .iter()
            .map(|m| SignatureMatch {
                rule: m.identifier.clone(),
                category: m.metadata.get("category").cloned(),
                severity: m.metadata.get("severity").cloned(),
            })
            .collect(),
        categories,
        severity: sig.severity.into(),
    }
}

/// The label id inside a context's `label` entity reference.
fn context_label(context: &Value) -> String {
    let reference = &context["label"];
    let entity = reference.get("__entity").unwrap_or(reference);
    entity["id"].as_str().unwrap_or("Unknown").to_string()
}

/// A throwaway engine for explaining events.
///
/// Holds a sandbox copy of the policy set over its own temp-dir store, so state
/// carries across the events explained through one session (a trajectory's
/// step count and raised label) while the real engine's state stays untouched.
/// Dropping the session deletes the store.
pub struct ExplainSession {
    harness: CedarPolicyHarness,
    // Held for its Drop: the store's files live in this directory.
    _storage: tempfile::TempDir,
}

impl CedarPolicyHarness {
    /// Open a sandbox over this engine's policy set. See [`ExplainSession`].
    ///
    /// # Errors
    ///
    /// Fails if the temp-dir store cannot be created.
    pub async fn explain_session(&self) -> Result<ExplainSession> {
        let storage = tempfile::tempdir().context("Failed to create explain sandbox directory")?;
        let store = TrajectoryStore::open(storage.path().join("trajectories.db"))
            .await
            .context("Failed to open explain sandbox store")?;
        seed_label_entities(&store).await?;
        Ok(ExplainSession {
            harness: CedarPolicyHarness {
                authorizer: Authorizer::new(),
                store: Arc::new(store),
                schema: self.schema.clone(),
                policy_set: self.policy_set.clone(),
                mode: self.mode,
                data_model: None,
                policy_model: None,
                pinned_label: None,
                wiring: self.wiring.sandbox(),
            },
            _storage: storage,
        })
    }

    /// Explain how this engine would adjudicate `event`, without side effects.
    ///
    /// The label is the deterministic default (`Public`): the sandbox calls no
    /// model. Use [`ExplainSession::explain`] to pin another label or to carry
    /// state across a sequence of events.
    ///
    /// # Errors
    ///
    /// Fails for events the engine does not adjudicate (control events) and for
    /// events whose request does not validate against the schema.
    pub async fn explain(&self, event: &Event) -> Result<Trace> {
        self.explain_session().await?.explain(event, None).await
    }

    /// Check the loaded policies against the loaded schema.
    ///
    /// Parsing alone accepts a policy that names an attribute the schema does
    /// not declare; such a policy errors on every request that reaches it,
    /// which fails the adjudication closed. Returns the validator's warnings.
    ///
    /// # Errors
    ///
    /// The validator's errors, one per line, if any policy is invalid.
    pub fn validate_policies(&self) -> Result<Vec<String>> {
        let result =
            Validator::new(self.schema.clone()).validate(&self.policy_set, ValidationMode::Strict);
        if !result.validation_passed() {
            let errors: Vec<String> = result
                .validation_errors()
                .map(ToString::to_string)
                .collect();
            bail!("policy validation failed:\n{}", errors.join("\n"));
        }
        Ok(result
            .validation_warnings()
            .map(ToString::to_string)
            .collect())
    }
}

impl ExplainSession {
    /// Answer model matchers from `stub` instead of failing them. For
    /// scenarios; the production engine never does this.
    pub fn use_stub_models(&mut self, stub: sondera_matchers::StubModelProvider) {
        self.harness.wiring.use_stub(stub);
    }

    /// Resolve the repo `.sondera` cascade from `dir` instead of from each
    /// event's own path, so a scenario's pinned paths stay as authored while
    /// its repo config comes from a temp directory.
    pub fn anchor_repo_at(&mut self, dir: std::path::PathBuf) {
        self.harness.wiring.anchor_at(dir);
    }

    /// Explain `event` against the sandbox.
    ///
    /// `label` pins the sensitivity label the classifier would otherwise
    /// choose; `None` yields `Public`. State from earlier events in this
    /// session applies.
    ///
    /// # Errors
    ///
    /// As [`CedarPolicyHarness::explain`].
    pub async fn explain(&mut self, event: &Event, label: Option<Label>) -> Result<Trace> {
        if matches!(event.event, TrajectoryEvent::Control(_)) {
            bail!("control events are lifecycle records and are not adjudicated");
        }
        let harness = &mut self.harness;
        harness.pinned_label = label;
        harness.ensure_agent_entity(&event.agent).await?;

        let mut capture = Capture::on();
        let request = harness.build_request_captured(event, &mut capture).await?;
        let entities = harness.store.entities(None).await?;
        let decided = harness.decide(&request, &entities, capture.gathered.repo.as_ref());
        let adjudicated = decided.adjudicated;

        let context = capture
            .context
            .context("request built without a captured context")?;
        let determining = decided.determining;
        let mut policies = per_policy(
            &harness.authorizer,
            &harness.policy_set,
            &request,
            &entities,
        );
        if let Some(overlay) = &decided.overlay {
            policies.extend(per_policy(
                &harness.authorizer,
                overlay.policy_set(),
                &request,
                &entities,
            ));
            policies.sort_by(|a, b| a.id.cmp(&b.id));
        }
        let event_json = serde_json::to_value(event)?;

        let stages = vec![
            stage("normalize", "Normalized event", &event_json)?,
            stage(
                "signature",
                "Signature scan",
                signature_stage(capture.signature.as_ref()),
            )?,
            stage("matchers", "Matchers", capture.gathered.stage())?,
            stage(
                "label",
                "Sensitivity label",
                LabelStage {
                    label: context_label(&context),
                },
            )?,
            stage("context", "Cedar context", &context)?,
            stage(
                "cedar",
                "Cedar policies",
                CedarStage {
                    policies,
                    decision: adjudicated.decision,
                    determining,
                },
            )?,
        ];

        Ok(Trace {
            event: event_json,
            configs: capture.gathered.configs(),
            stages,
            decision: adjudicated.decision,
            mode: format!("{:?}", harness.mode),
        })
    }
}

/// Evaluate each policy alone, so "did this rule apply" is answerable even when
/// another rule already decided the outcome.
fn per_policy(
    authorizer: &Authorizer,
    policy_set: &PolicySet,
    request: &Request,
    entities: &Entities,
) -> Vec<PolicyVerdict> {
    let mut verdicts: Vec<PolicyVerdict> = policy_set
        .policies()
        .map(|policy| {
            let mut alone = PolicySet::new();
            let matched = alone.add(policy.clone()).is_ok()
                && authorizer
                    .is_authorized(request, &alone, entities)
                    .diagnostics()
                    .reason()
                    .next()
                    .is_some();
            PolicyVerdict {
                id: policy.id().to_string(),
                effect: match policy.effect() {
                    Effect::Permit => "permit",
                    Effect::Forbid => "forbid",
                }
                .to_string(),
                matched,
                description: policy
                    .annotation("description")
                    .unwrap_or_default()
                    .to_string(),
            }
        })
        .collect();
    verdicts.sort_by(|a, b| a.id.cmp(&b.id));
    verdicts
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::euid;
    use sondera_types::{Action, Agent, ShellCommand};

    const SCHEMA: &str = include_str!("../../../../.sondera/policies/cedar/base.cedarschema");

    const RULES: &str = r#"
@id("allow-all")
@description("default permit")
permit (principal, action, resource);

@id("forbid-rm")
@description("no rm")
forbid (principal, action == Sondera::Action::"ShellCommand", resource)
when { context.command like "rm *" };
"#;

    fn shell_event(command: &str) -> Event {
        Event::new(
            Agent {
                id: "agent".to_string(),
                provider: "test".to_string(),
                platform: String::new(),
            },
            "trajectory",
            TrajectoryEvent::Action(Action::ShellCommand(
                ShellCommand::new(command).with_cwd("/work"),
            )),
        )
    }

    async fn engine() -> (CedarPolicyHarness, tempfile::TempDir) {
        let dir = tempfile::tempdir().expect("temp dir");
        let cedar = dir.path().join("policies/cedar");
        std::fs::create_dir_all(&cedar).expect("cedar dir");
        std::fs::write(cedar.join("base.cedarschema"), SCHEMA).expect("schema");
        std::fs::write(cedar.join("rules.cedar"), RULES).expect("rules");
        std::fs::write(dir.path().join("ifc.toml"), "").expect("ifc template");
        std::fs::write(dir.path().join("policies.toml"), "").expect("policy template");
        let storage = dir.path().join("store");
        std::fs::create_dir_all(&storage).expect("storage");
        let harness =
            CedarPolicyHarness::from_config_dir_isolated(dir.path().to_path_buf(), &storage)
                .await
                .expect("engine loads");
        (harness, dir)
    }

    #[tokio::test]
    async fn trace_names_the_forbid_that_decided() {
        let (engine, _dir) = engine().await;

        let trace = engine
            .explain(&shell_event("rm -r build"))
            .await
            .expect("trace");

        assert_eq!(trace.decision, Decision::Deny);
        let cedar = trace.cedar().expect("cedar stage");
        assert_eq!(cedar.determining, vec!["forbid-rm".to_string()]);
        let matched = |id: &str| {
            cedar
                .policies
                .iter()
                .find(|p| p.id == id)
                .expect("policy listed")
                .matched
        };
        assert!(matched("forbid-rm") && matched("allow-all"));
        assert_eq!(
            trace.stage("context").expect("stage").output["command"],
            "rm -r build"
        );
    }

    #[tokio::test]
    async fn explaining_leaves_the_engine_state_alone() {
        let (engine, _dir) = engine().await;
        let uid = euid("Trajectory", "trajectory").expect("uid");

        engine.explain(&shell_event("ls")).await.expect("trace");

        assert!(engine.get_entity(&uid).await.expect("lookup").is_none());
    }

    #[tokio::test]
    async fn a_session_pins_the_label_per_event() {
        let (engine, _dir) = engine().await;
        let mut session = engine.explain_session().await.expect("session");

        let first = session
            .explain(&shell_event("ls"), Some(Label::Confidential))
            .await
            .expect("first");
        let second = session
            .explain(&shell_event("ls"), None)
            .await
            .expect("second");

        let label = |trace: &Trace| trace.stage("label").expect("stage").output["label"].clone();
        assert_eq!(label(&first), "Confidential");
        assert_eq!(label(&second), "Public");
        assert_eq!(second.decision, Decision::Allow);
    }
}
