//! Running scenarios through the engine.

use super::{ModelAnswer, Scenario, ScenarioError};
use serde::Serialize;
use sondera_cedar_policy::CedarPolicyHarness;
use sondera_matchers::{StubModelProvider, Verdict};
use sondera_types::Decision;
use std::path::Path;

/// What one step returned, and how it differed from what was expected.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct StepOutcome {
    pub index: usize,
    pub decision: Decision,
    pub expected: Decision,
    /// Policies that decided the outcome.
    pub determining: Vec<String>,
    /// One line per unmet expectation; empty when the step passed.
    pub failures: Vec<String>,
}

/// The result of running one scenario.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ScenarioOutcome {
    pub name: String,
    pub draft: bool,
    pub passed: bool,
    pub steps: Vec<StepOutcome>,
    /// Set when the scenario could not run at all (malformed, or the engine errored).
    pub error: Option<String>,
}

/// Runs scenarios against one loaded policy set.
///
/// Each scenario gets its own sandbox, so it starts fresh and leaves nothing
/// behind; steps within a scenario share it.
pub struct Runner {
    engine: CedarPolicyHarness,
    // Held for its Drop: the engine's own store lives here.
    _storage: Option<tempfile::TempDir>,
}

impl Runner {
    /// Load the policy set under `config_dir` (a `.sondera` directory).
    ///
    /// # Errors
    ///
    /// [`ScenarioError::Engine`] if the policies or schema do not load.
    pub async fn new(config_dir: &Path) -> Result<Self, ScenarioError> {
        let storage = tempfile::tempdir().map_err(|source| ScenarioError::Io {
            path: std::env::temp_dir(),
            source,
        })?;
        let engine =
            CedarPolicyHarness::from_config_dir_isolated(config_dir.to_path_buf(), storage.path())
                .await?;
        Ok(Self {
            engine,
            _storage: Some(storage),
        })
    }

    /// Wrap an engine the caller already loaded.
    pub fn from_engine(engine: CedarPolicyHarness) -> Self {
        Self {
            engine,
            _storage: None,
        }
    }

    /// The engine under test.
    pub fn engine(&self) -> &CedarPolicyHarness {
        &self.engine
    }

    /// Run one scenario. Never errors: a scenario that cannot run reports it in
    /// [`ScenarioOutcome::error`] and counts as not passed.
    pub async fn run(&self, scenario: &Scenario) -> ScenarioOutcome {
        let mut outcome = ScenarioOutcome {
            name: scenario.name.clone(),
            draft: scenario.draft || scenario.todo.is_some(),
            passed: false,
            steps: Vec::new(),
            error: None,
        };
        match self.run_steps(scenario, &mut outcome).await {
            Ok(()) => outcome.passed = outcome.steps.iter().all(|s| s.failures.is_empty()),
            Err(error) => outcome.error = Some(error.to_string()),
        }
        outcome
    }

    async fn run_steps(
        &self,
        scenario: &Scenario,
        outcome: &mut ScenarioOutcome,
    ) -> Result<(), ScenarioError> {
        let steps = scenario.steps()?;
        let label = scenario.state.as_ref().map(|state| state.label);
        let mut session = self.engine.explain_session().await?;

        // CONTEXT: repo config is resolved from a temp directory rather than the
        // event's own path, so a scenario never inherits the `.sondera` of
        // whatever checkout it runs from, and its pinned paths stay as written.
        let repo_dir = tempfile::tempdir().map_err(|source| ScenarioError::Io {
            path: std::env::temp_dir(),
            source,
        })?;
        write_repo_settings(scenario, repo_dir.path())?;
        session.anchor_repo_at(repo_dir.path().to_path_buf());

        if !scenario.models.is_empty() {
            let mut stub = StubModelProvider::new();
            for (id, answer) in &scenario.models {
                let verdict = match answer {
                    ModelAnswer::Yes => Verdict::Yes,
                    ModelAnswer::No => Verdict::No,
                    ModelAnswer::Unknown => Verdict::Unknown,
                };
                stub = stub.answer(id, verdict, "scenario answer");
            }
            session.use_stub_models(stub);
        }
        let trajectory_id = format!("scenario-{}", scenario.name);

        for (index, step) in steps.iter().enumerate() {
            let event = step.event.to_event(&scenario.name, &trajectory_id)?;
            let trace = session.explain(&event, label).await?;
            let determining = trace.cedar().map(|c| c.determining).unwrap_or_default();

            let mut failures = Vec::new();
            if trace.decision != step.expect.decision {
                failures.push(format!(
                    "decision {:?}, expected {:?}",
                    trace.decision, step.expect.decision
                ));
            }
            for policy in &step.expect.policies {
                if !determining.contains(policy) {
                    failures.push(format!(
                        "policy {policy} did not decide (decided: [{}])",
                        determining.join(", ")
                    ));
                }
            }
            let matched: Vec<String> = trace
                .stage("matchers")
                .and_then(|stage| stage.output["matched"].as_array())
                .map(|ids| {
                    ids.iter()
                        .filter_map(|id| id.as_str().map(ToString::to_string))
                        .collect()
                })
                .unwrap_or_default();
            for id in &step.expect.matched {
                if !matched.contains(id) {
                    failures.push(format!(
                        "matcher {id} did not match (matched: [{}])",
                        matched.join(", ")
                    ));
                }
            }
            outcome.steps.push(StepOutcome {
                index,
                decision: trace.decision,
                expected: step.expect.decision,
                determining,
                failures,
            });
        }
        Ok(())
    }
}

/// Write the scenario's `config.settings` as `<dir>/.sondera/repo.toml`.
fn write_repo_settings(scenario: &Scenario, dir: &Path) -> Result<(), ScenarioError> {
    let Some(config) = &scenario.config else {
        return Ok(());
    };
    if config.settings.is_empty() {
        return Ok(());
    }
    let mut toml = String::from("[settings]\n");
    for setting in &config.settings {
        let Some((key, value)) = setting.split_once('=') else {
            return Err(ScenarioError::Invalid {
                name: scenario.name.clone(),
                message: format!("config.settings entry {setting:?} is not `key=value`"),
            });
        };
        // JSON strings are valid TOML basic strings.
        toml.push_str(&format!(
            "{} = {}\n",
            serde_json::Value::from(key.trim()),
            serde_json::Value::from(value.trim())
        ));
    }
    let io = |path: &Path| {
        let path = path.to_path_buf();
        move |source| ScenarioError::Io { path, source }
    };
    let sondera = dir.join(".sondera");
    std::fs::create_dir_all(&sondera).map_err(io(&sondera))?;
    let file = sondera.join("repo.toml");
    std::fs::write(&file, toml).map_err(io(&file))?;
    Ok(())
}
