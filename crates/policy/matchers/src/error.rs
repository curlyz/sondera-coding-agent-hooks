//! Typed load-time errors. Every variant carries the rule id so a bad
//! `rule.yaml` is attributable without reading logs.

use thiserror::Error;

/// A `rule.yaml` failed to load or validate.
#[derive(Debug, Error)]
pub enum MatcherError {
    /// The YAML did not deserialize into the schema (also covers unknown
    /// fields, unknown `type`, `engine` and `on_error` values).
    #[error("rule `{rule}`: invalid rule.yaml: {source}")]
    Parse {
        rule: String,
        #[source]
        source: serde_norway::Error,
    },
    /// The rule id or a matcher name is empty or has characters outside
    /// `[A-Za-z0-9_-]` (ids are embedded in `id=verdict` strings).
    #[error("rule `{rule}`: invalid name `{name}` (allowed: letters, digits, `-`, `_`)")]
    InvalidName { rule: String, name: String },
    /// The `id:` inside the YAML disagrees with the id the caller loaded it as.
    #[error("rule `{rule}`: rule.yaml declares a different id `{declared}`")]
    IdMismatch { rule: String, declared: String },
    /// Two matchers/models share a name (names are one namespace per rule).
    #[error("rule `{rule}`: duplicate matcher or model name `{name}`")]
    DuplicateName { rule: String, name: String },
    /// `on:` is not one of the known surfaces.
    #[error("rule `{rule}`: `{name}` uses unknown surface `{surface}`")]
    UnknownSurface {
        rule: String,
        name: String,
        surface: String,
    },
    /// Field combination is wrong (missing `patterns`, `pattern` on a glob, ...).
    #[error("rule `{rule}`: `{name}`: {reason}")]
    InvalidShape {
        rule: String,
        name: String,
        reason: String,
    },
    /// A regex failed to compile.
    #[error("rule `{rule}`: `{name}`: bad regex: {message}")]
    BadRegex {
        rule: String,
        name: String,
        message: String,
    },
    /// A glob failed to compile.
    #[error("rule `{rule}`: `{name}`: bad glob `{pattern}`: {source}")]
    BadGlob {
        rule: String,
        name: String,
        pattern: String,
        #[source]
        source: globset::Error,
    },
    /// A model's `only_if` names a matcher that is not declared.
    #[error("rule `{rule}`: model `{model}` only_if references missing matcher `{missing}`")]
    UnknownOnlyIf {
        rule: String,
        model: String,
        missing: String,
    },
    /// `engine: fancy` was requested but the crate was built without `fancy`.
    #[error("rule `{rule}`: `{name}` needs engine `fancy`, but the `fancy` feature is disabled")]
    FancyUnavailable { rule: String, name: String },
}
