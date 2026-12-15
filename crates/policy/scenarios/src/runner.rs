//! Running scenarios through the engine.

use super::{Scenario, ScenarioError};
use serde::Serialize;
use sondera_cedar_policy::CedarPolicyHarness;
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
            draft: scenario.draft,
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
