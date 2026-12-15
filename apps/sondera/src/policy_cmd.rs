//! `sondera policy`: explain one event, or check the whole policy set.
//!
//! Both subcommands run on the explain sandbox, so neither opens the real
//! trajectory store nor needs a running server.

use anyhow::{Context, Result, bail};
use clap::{Args, Subcommand};
use serde::Serialize;
use sondera_cedar_policy::{CedarPolicyHarness, Settings};
use sondera_scenarios::{Runner, Scenario, ScenarioEvent, ScenarioOutcome};
use sondera_types::Event;
use std::collections::BTreeSet;
use std::io::Read;
use std::path::{Path, PathBuf};

#[derive(Subcommand, Debug)]
pub enum PolicyCommand {
    /// Print the adjudication trace of one event as JSON.
    Explain(ExplainArgs),
    /// Validate the policy set, then run every scenario against it.
    Check(CheckArgs),
}

#[derive(Args, Debug)]
pub struct ExplainArgs {
    /// The event as JSON: a normalized event, or a scenario-style
    /// `{"tool": "Bash", "input": {...}}`. `-` reads stdin.
    #[arg(long)]
    event: String,

    /// The `.sondera` directory holding `policies/cedar/`.
    ///
    /// Defaults to the nearest `.sondera` at or above the working directory.
    #[arg(short, long)]
    config_dir: Option<PathBuf>,
}

#[derive(Args, Debug)]
pub struct CheckArgs {
    /// Directory searched for scenarios under any `tests/` folder.
    ///
    /// Defaults to `policies/` inside the config directory.
    #[arg(long)]
    dir: Option<PathBuf>,

    /// The `.sondera` directory holding `policies/cedar/`.
    ///
    /// Defaults to the nearest `.sondera` at or above the working directory.
    #[arg(short, long)]
    config_dir: Option<PathBuf>,

    /// Extra scenario file or directory; every YAML file in it counts.
    #[arg(long)]
    scenarios: Vec<PathBuf>,

    /// Print machine-readable JSON instead of the table.
    #[arg(long)]
    json: bool,
}

pub async fn run(command: PolicyCommand) -> Result<()> {
    match command {
        PolicyCommand::Explain(args) => explain(args).await,
        PolicyCommand::Check(args) => check(args).await,
    }
}

fn resolve_config_dir(explicit: Option<&Path>) -> Result<PathBuf> {
    let settings = Settings::load_with_config_dir(explicit)?;
    settings
        .config_dirs
        .first()
        .cloned()
        .context("no `.sondera` directory found; pass --config-dir")
}

/// Load the policy set under `config_dir` onto a sandbox store.
async fn load_engine(config_dir: &Path) -> Result<(CedarPolicyHarness, tempfile::TempDir)> {
    sondera_signature::set_extra_rules_dirs(vec![config_dir.join("signatures")]);
    let storage = tempfile::tempdir().context("failed to create a scratch directory")?;
    let engine =
        CedarPolicyHarness::from_config_dir_isolated(config_dir.to_path_buf(), storage.path())
            .await
            .with_context(|| format!("failed to load policies from {}", config_dir.display()))?;
    Ok((engine, storage))
}

fn read_event(source: &str) -> Result<Event> {
    let text = if source == "-" {
        let mut text = String::new();
        std::io::stdin()
            .read_to_string(&mut text)
            .context("failed to read the event from stdin")?;
        text
    } else {
        std::fs::read_to_string(source).with_context(|| format!("failed to read {source}"))?
    };
    let value: serde_json::Value =
        serde_json::from_str(&text).context("the event is not valid JSON")?;
    if value.get("event_id").is_some() {
        return serde_json::from_value(value).context("the event does not match the Event shape");
    }
    let shorthand: ScenarioEvent = serde_json::from_value(value)
        .context("the event is neither a normalized event nor {tool, input}")?;
    Ok(shorthand.to_event("explain", "explain")?)
}

async fn explain(args: ExplainArgs) -> Result<()> {
    let event = read_event(&args.event)?;
    let config_dir = resolve_config_dir(args.config_dir.as_deref())?;
    let (engine, _storage) = load_engine(&config_dir).await?;
    let trace = engine.explain(&event).await?;
    println!("{}", serde_json::to_string_pretty(&trace)?);
    Ok(())
}

#[derive(Serialize)]
struct FileResult {
    file: String,
    #[serde(flatten)]
    outcome: ScenarioOutcome,
    status: &'static str,
}

#[derive(Serialize, Default)]
struct Summary {
    total: usize,
    passed: usize,
    failed: usize,
    draft: usize,
}

#[derive(Serialize)]
struct Report {
    ok: bool,
    config_dir: String,
    policies: usize,
    warnings: Vec<String>,
    scenario_files: usize,
    results: Vec<FileResult>,
    summary: Summary,
}

fn status(outcome: &ScenarioOutcome) -> &'static str {
    match (outcome.passed, outcome.draft) {
        (true, false) => "pass",
        (false, false) => "FAIL",
        (true, true) => "draft-pass",
        (false, true) => "draft",
    }
}

/// A canned event the engine must be able to evaluate at all.
///
/// A policy set can parse and validate yet still error on every request of one
/// action; adjudication then fails closed and refuses everything. Scenarios
/// catch that only if someone wrote one for the action.
const PROBES: [(&str, &str); 3] = [
    (
        "Write",
        r#"{"file_path": "/workspace/probe.txt", "content": "probe"}"#,
    ),
    ("Read", r#"{"file_path": "/workspace/probe.txt"}"#),
    ("Bash", r#"{"command": "true"}"#),
];

async fn probe(engine: &CedarPolicyHarness) -> Result<()> {
    for (tool, input) in PROBES {
        let event = ScenarioEvent {
            tool: tool.to_string(),
            input: serde_json::from_str(input)?,
            cwd: None,
        }
        .to_event("probe", "probe")?;
        engine
            .explain(&event)
            .await
            .with_context(|| format!("the engine cannot evaluate a {tool} request"))?;
    }
    Ok(())
}

async fn check(args: CheckArgs) -> Result<()> {
    let config_dir = resolve_config_dir(args.config_dir.as_deref())?;

    // Validate before anything else: a set that loads but does not validate is
    // the one that once made the server reject every file write.
    let guard = async {
        let (engine, storage) = load_engine(&config_dir).await?;
        let warnings = engine.validate_policies()?;
        probe(&engine).await?;
        anyhow::Ok((engine, storage, warnings))
    };
    let (engine, _storage, warnings) = match guard.await {
        Ok(loaded) => loaded,
        Err(error) => {
            if args.json {
                println!(
                    "{}",
                    serde_json::json!({ "ok": false, "error": format!("{error:#}") })
                );
            } else {
                eprintln!("policy set INVALID: {error:#}");
            }
            std::process::exit(1);
        }
    };
    let policies = engine.policy_set().policies().count();

    let dir = args
        .dir
        .clone()
        .unwrap_or_else(|| config_dir.join("policies"));
    let mut files: BTreeSet<PathBuf> = sondera_scenarios::discover(&dir, true)?
        .into_iter()
        .collect();
    for extra in &args.scenarios {
        if !extra.exists() {
            bail!("--scenarios {} does not exist", extra.display());
        }
        files.extend(sondera_scenarios::discover(extra, false)?);
    }

    let runner = Runner::from_engine(engine);
    let mut results = Vec::new();
    for file in &files {
        let scenarios: Vec<Scenario> = match sondera_scenarios::load_file(file) {
            Ok(scenarios) => scenarios,
            Err(error) => {
                results.push(FileResult {
                    file: file.display().to_string(),
                    outcome: ScenarioOutcome {
                        name: "(unparseable file)".to_string(),
                        draft: false,
                        passed: false,
                        steps: Vec::new(),
                        error: Some(error.to_string()),
                    },
                    status: "FAIL",
                });
                continue;
            }
        };
        for scenario in &scenarios {
            let outcome = runner.run(scenario).await;
            let status = status(&outcome);
            results.push(FileResult {
                file: file.display().to_string(),
                outcome,
                status,
            });
        }
    }

    let mut summary = Summary {
        total: results.len(),
        ..Summary::default()
    };
    for result in &results {
        match (result.outcome.passed, result.outcome.draft) {
            (_, true) => summary.draft += 1,
            (true, false) => summary.passed += 1,
            (false, false) => summary.failed += 1,
        }
    }
    let report = Report {
        ok: summary.failed == 0,
        config_dir: config_dir.display().to_string(),
        policies,
        warnings,
        scenario_files: files.len(),
        results,
        summary,
    };

    if args.json {
        println!("{}", serde_json::to_string_pretty(&report)?);
    } else {
        print_table(&report);
    }
    if !report.ok {
        std::process::exit(1);
    }
    Ok(())
}

fn print_table(report: &Report) {
    println!(
        "policy set OK: {} policies from {} ({} validator warnings)",
        report.policies,
        report.config_dir,
        report.warnings.len()
    );
    if report.results.is_empty() {
        println!("no scenarios found (looked for tests/*.yaml; add --scenarios <path>)");
    }
    for result in &report.results {
        println!(
            "{:<10} {}  [{}]",
            result.status, result.outcome.name, result.file
        );
        if let Some(error) = &result.outcome.error {
            println!("           error: {error}");
        }
        for step in &result.outcome.steps {
            for failure in &step.failures {
                println!("           step {}: {failure}", step.index + 1);
            }
        }
    }
    let s = &report.summary;
    println!(
        "{} scenarios: {} passed, {} failed, {} draft",
        s.total, s.passed, s.failed, s.draft
    );
}
