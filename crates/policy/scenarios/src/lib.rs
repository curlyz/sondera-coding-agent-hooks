//! Scenarios: pinned events with the decision the policy set must reach.
//!
//! A scenario is a YAML file under a rule's `tests/` folder. It names one event
//! (or a sequence of steps) in Claude Code tool shapes and the verdict the
//! engine must return:
//!
//! ```yaml
//! name: a recursive remove of build output is allowed
//! event: { tool: Bash, input: { command: "ls -la" } }
//! expect: { decision: Allow }
//! ```
//!
//! [`Scenario`] is the schema, [`discover`] and [`load_file`] find and parse
//! files, and [`Runner`] evaluates a scenario through the real policy set on
//! the explain sandbox, so running scenarios never writes real state.
//!
//! The label classifier is an LLM, so a scenario pins the label with
//! `state.label` and the runner never calls a model.
//!
//! # Accepted but not yet enforced
//!
//! `config.settings`, `models` and `expect.matched` parse and round-trip but
//! the runner does not act on them: they belong to the settings-override and
//! matcher workstreams. A scenario that sets them is judged on `decision` and
//! `policies` alone until those land. Tracked as a note here rather than a
//! `TODO`, which would need an issue number.

mod discover;
mod runner;
mod schema;

pub use discover::{discover, load_file};
pub use runner::{Runner, ScenarioOutcome, StepOutcome};
pub use schema::{
    Expect, ModelAnswer, Scenario, ScenarioConfig, ScenarioEvent, ScenarioState, Step,
};

/// Why a scenario could not be loaded or run.
#[derive(Debug, thiserror::Error)]
pub enum ScenarioError {
    #[error("cannot read {path}: {source}")]
    Io {
        path: std::path::PathBuf,
        source: std::io::Error,
    },
    #[error("{path}: {message}")]
    Parse {
        path: std::path::PathBuf,
        message: String,
    },
    #[error("scenario {name:?}: {message}")]
    Invalid { name: String, message: String },
    #[error("engine: {0:#}")]
    Engine(#[from] anyhow::Error),
}
