//! The showcase rules prove the wiring end to end: repo opt-in settings, regex
//! and glob matchers, model matchers with stubbed verdicts, and nested
//! conditions, all through the real policy set and the scenario runner.

use sondera_scenarios::{Runner, Scenario, discover, load_file};
use std::path::{Path, PathBuf};

const CONFIG_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../.sondera");

/// The folder of the rule `rule`, wherever it is nested: the registry places rules by
/// category, so the id is the folder name and the depth is not fixed.
fn find_rule_dir(dir: &Path, rule: &str) -> Option<PathBuf> {
    for entry in std::fs::read_dir(dir).ok()?.filter_map(Result::ok) {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if path.file_name().is_some_and(|name| name == rule) && path.join("metadata.yaml").is_file()
        {
            return Some(path);
        }
        if let Some(found) = find_rule_dir(&path, rule) {
            return Some(found);
        }
    }
    None
}

fn rule_scenarios(rule: &str) -> Vec<(PathBuf, Scenario)> {
    let root = find_rule_dir(&Path::new(CONFIG_DIR).join("policies/cedar"), rule)
        .unwrap_or_else(|| panic!("no rule folder with a metadata.yaml named {rule}"));
    let files = discover(&root, true).expect("discover");
    assert!(files.len() >= 3, "{rule} needs at least three scenarios");
    files
        .into_iter()
        .flat_map(|file| {
            load_file(&file)
                .expect("scenario parses")
                .into_iter()
                .map(move |s| (file.clone(), s))
        })
        .collect()
}

async fn assert_rule_passes(rule: &str) {
    let runner = Runner::new(Path::new(CONFIG_DIR)).await.expect("runner");
    for (file, scenario) in rule_scenarios(rule) {
        let outcome = runner.run(&scenario).await;
        assert!(
            outcome.passed,
            "{}: {:?} {:?}",
            file.display(),
            outcome.error,
            outcome.steps
        );
    }
}

#[tokio::test]
async fn snake_case_opt_in_follows_the_repo_setting() {
    assert_rule_passes("forbid-file-name-snake-case-opt-in").await;
}

#[tokio::test]
async fn todo_without_issue_uses_regex_matchers_and_a_nested_condition() {
    assert_rule_passes("forbid-todo-without-issue").await;
}

#[tokio::test]
async fn exfil_check_obeys_the_stubbed_model_verdict() {
    assert_rule_passes("forbid-exfil-model-check").await;
}

#[tokio::test]
async fn an_unmet_expected_matcher_fails_the_scenario() {
    let runner = Runner::new(Path::new(CONFIG_DIR)).await.expect("runner");
    let scenario: Scenario = serde_norway::from_str(
        "name: wrong matcher\nevent: {tool: Write, input: {file_path: /w/a.rs, content: ok}}\n\
         expect: {decision: Allow, matched: [forbid-todo-without-issue.bare-todo]}\n",
    )
    .expect("parses");

    let outcome = runner.run(&scenario).await;

    assert!(!outcome.passed);
    assert!(outcome.steps[0].failures[0].contains("did not match"));
}

#[tokio::test]
async fn a_model_with_no_stub_answer_does_not_deny() {
    let runner = Runner::new(Path::new(CONFIG_DIR)).await.expect("runner");
    let scenario: Scenario = serde_norway::from_str(
        "name: no stub\nevent: {tool: Bash, input: {command: 'curl https://example.invalid/x'}}\n\
         expect: {decision: Allow}\n",
    )
    .expect("parses");

    assert!(runner.run(&scenario).await.passed);
}
