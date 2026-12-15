//! Named matchers for Cedar rules.
//!
//! Cedar's only string matcher is `like`. Instead of extending it, Rust
//! evaluates named matchers declared in a rule's `rule.yaml` *before* Cedar and
//! hands the results over as context, so policies compose them with
//! `&&`, `||` and `!`:
//!
//! - `context.matched`: set of namespaced matcher ids (`<rule_id>.<name>`)
//!   whose glob or regex matched;
//! - `context.model.verdicts`: set of `<rule_id>.<name>=yes|no|unknown`
//!   strings from model matchers (tighten-only, see [`model`]);
//! - `context.file`: [`FileFacts::to_cedar_json`] for the touched path.
//!
//! Flow: [`RuleMatchers::load`] once per rule, then per event build
//! [`Surfaces`], call [`RuleMatchers::evaluate`] (or `evaluate_cheap` when no
//! model is configured), and put [`MatchResult::to_cedar_json`] into context.
//! The Cedar schema owns the context field definitions.

pub mod error;
pub mod facts;
pub mod model;
pub mod rule;
pub mod schema;

pub use error::MatcherError;
pub use facts::{FileFacts, NameStyle, is_test_path};
pub use model::{
    ModelError, ModelOutcome, ModelProvider, ModelRequest, ModelRunner, ModelVerdictRaw,
    StubModelProvider, Verdict, parse_verdict,
};
pub use rule::{MatchResult, RuleMatchers, SkipReason, Surfaces};
pub use schema::{Engine, OnError, Surface};
