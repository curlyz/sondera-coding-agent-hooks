//! The scenario YAML schema.

use super::ScenarioError;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sondera_cedar_policy::Label;
use sondera_types::{Action, Agent, Decision, Event, Observation, Prompt, TrajectoryEvent};
use std::collections::BTreeMap;

const DEFAULT_CWD: &str = "/workspace";

/// One scenario: a single `event`/`expect` pair, or a sequence of `steps`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scenario {
    pub name: String,
    /// A draft documents a rule that is not installed yet. It runs and is
    /// reported, but its failure does not fail a suite.
    #[serde(default)]
    pub draft: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub config: Option<ScenarioConfig>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state: Option<ScenarioState>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub models: BTreeMap<String, ModelAnswer>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub event: Option<ScenarioEvent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expect: Option<Expect>,
    /// State carries across steps; each scenario starts fresh.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub steps: Vec<Step>,
}

/// Settings overrides, as `key=value` strings. Not yet enforced; see the crate docs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScenarioConfig {
    #[serde(default)]
    pub settings: Vec<String>,
}

/// Starting state for the scenario's trajectory.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScenarioState {
    /// The sensitivity label every event is classified as.
    pub label: Label,
}

/// A canned model answer. Not yet enforced; see the crate docs.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ModelAnswer {
    Yes,
    No,
    Unknown,
}

/// A Claude Code tool call.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ScenarioEvent {
    /// `Bash`, `Read`, `Write`, `Edit`, `WebFetch`, or `Prompt`; any other
    /// Claude Code tool name is adjudicated as the adapter maps it.
    pub tool: String,
    /// The tool's `tool_input` object (`Prompt`: `{prompt}`).
    #[serde(default)]
    pub input: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
}

/// What the engine must answer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Expect {
    pub decision: Decision,
    /// Policies that must be among those that decided the outcome.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub policies: Vec<String>,
    /// Matcher ids that must match. Not yet enforced; see the crate docs.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub matched: Vec<String>,
}

/// One event of a sequence, with its expected verdict.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Step {
    pub event: ScenarioEvent,
    pub expect: Expect,
}

impl Scenario {
    /// The scenario as a list of steps, whichever form it was written in.
    ///
    /// # Errors
    ///
    /// [`ScenarioError::Invalid`] unless exactly one of `event` + `expect` or
    /// `steps` is given.
    pub fn steps(&self) -> Result<Vec<Step>, ScenarioError> {
        let invalid = |message: &str| ScenarioError::Invalid {
            name: self.name.clone(),
            message: message.to_string(),
        };
        match (&self.event, &self.expect, self.steps.is_empty()) {
            (Some(event), Some(expect), true) => Ok(vec![Step {
                event: event.clone(),
                expect: expect.clone(),
            }]),
            (None, None, false) => Ok(self.steps.clone()),
            (None, None, true) => Err(invalid("needs `event` and `expect`, or `steps`")),
            (_, _, false) => Err(invalid("`steps` cannot be combined with `event`/`expect`")),
            _ => Err(invalid("`event` and `expect` go together")),
        }
    }
}

impl ScenarioEvent {
    /// Normalize into the event the engine adjudicates.
    ///
    /// Tool calls go through the Claude adapter's own mapping, so a scenario
    /// sees exactly what a live hook would send.
    ///
    /// # Errors
    ///
    /// [`ScenarioError::Invalid`] if `input` is not a mapping (or `Prompt`
    /// has no `prompt` string).
    pub fn to_event(&self, scenario: &str, trajectory_id: &str) -> Result<Event, ScenarioError> {
        let invalid = |message: String| ScenarioError::Invalid {
            name: scenario.to_string(),
            message,
        };
        let input = if self.input.is_null() {
            json!({})
        } else {
            self.input.clone()
        };
        if !input.is_object() {
            return Err(invalid(format!("{}: `input` must be a mapping", self.tool)));
        }
        let cwd = self.cwd.as_deref().unwrap_or(DEFAULT_CWD);
        let payload = if self.tool == "Prompt" {
            let prompt = input["prompt"]
                .as_str()
                .ok_or_else(|| invalid("Prompt: `input.prompt` must be a string".to_string()))?;
            TrajectoryEvent::Observation(Observation::Prompt(Prompt::user(prompt)))
        } else {
            let action: Action =
                sondera_claude::normalize_pre_tool_action(&self.tool, "scenario-call", cwd, &input);
            TrajectoryEvent::Action(action)
        };
        let agent = Agent {
            id: "scenario-agent".to_string(),
            provider: "anthropic".to_string(),
            platform: "claude-code".to_string(),
        };
        Ok(Event::new(agent, trajectory_id, payload))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_and_sequence_forms_parse_and_normalize() {
        let single: Scenario = serde_norway::from_str(
            "name: a\nevent: {tool: Bash, input: {command: ls}}\nexpect: {decision: Allow}\n",
        )
        .expect("parses");
        assert_eq!(single.steps().expect("steps").len(), 1);

        let seq: Scenario = serde_norway::from_str(
            "name: b\nsteps:\n- {event: {tool: Read, input: {file_path: /a}}, expect: {decision: Allow}}\n",
        )
        .expect("parses");
        assert_eq!(seq.steps().expect("steps").len(), 1);
    }

    #[test]
    fn a_scenario_needs_exactly_one_form() {
        let neither: Scenario = serde_norway::from_str("name: c\n").expect("parses");
        assert!(neither.steps().is_err());
    }

    #[test]
    fn bash_input_becomes_a_shell_command_in_the_cwd() {
        let event = ScenarioEvent {
            tool: "Bash".to_string(),
            input: json!({"command": "ls"}),
            cwd: Some("/w".to_string()),
        };
        let event = event.to_event("s", "t").expect("event");
        let TrajectoryEvent::Action(Action::ShellCommand(cmd)) = event.event else {
            panic!("expected a shell command");
        };
        assert_eq!(
            (cmd.command.as_str(), cmd.working_dir.as_deref()),
            ("ls", Some("/w"))
        );
    }
}
