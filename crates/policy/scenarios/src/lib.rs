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
//! # Matchers, settings and models
//!
//! `config.settings` (`key=value` strings) become a temp repo's
//! `.sondera/repo.toml`, and repo resolution is anchored there, so a rule that
//! reads `context.repo.settings` sees them. `models` maps a model matcher id
//! (`<rule-id>.<name>`) to a canned `yes`/`no`/`unknown`; a matcher with no
//! entry fails and yields its `on_error` verdict. `expect.matched` lists
//! matcher ids that must have matched.

//! # Tools, results and stubs
//!
//! Beyond the Claude Code tool shapes, `WebFetch` input takes an optional
//! `prompt` next to `url` (the build-script rule reads it). Two tools express
//! the observation side, mapped by the Claude post-tool-use adapter so they are
//! exactly what a live hook sends: `WebFetchOutput` with `{url, content}` and
//! `FileResult` (a file operation's result) with `{file_path, content}`.
//!
//! A scenario with `todo: "..."` is a stub awaiting a real event: it is
//! reported like a `draft` and never fails a suite.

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
