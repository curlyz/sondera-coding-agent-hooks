//! The repo-level overlay and the per-event context facts, end to end.
//!
//! A repo's `.sondera` is untrusted: its policies may only forbid, may not
//! reuse an existing rule id, and its rule overrides apply as the resolver
//! reported them. The context facts (`file`, `repo`) are per event.

use sondera_cedar_policy::{CedarPolicyHarness, Trace};
use sondera_types::{Action, Agent, Decision, Event, FileOperation, TrajectoryEvent};
use std::path::{Path, PathBuf};

const CONFIG_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../.sondera");

fn write_event(path: &Path) -> Event {
    Event::new(
        Agent {
            id: "agent".to_string(),
            provider: "test".to_string(),
            platform: String::new(),
        },
        "trajectory",
        TrajectoryEvent::Action(Action::FileOperation(FileOperation::write(
            path.display().to_string(),
            "export {};",
        ))),
    )
}

async fn explain(path: &Path) -> Trace {
    let storage = tempfile::tempdir().expect("storage");
    let engine =
        CedarPolicyHarness::from_config_dir_isolated(PathBuf::from(CONFIG_DIR), storage.path())
            .await
            .expect("engine loads");
    engine.explain(&write_event(path)).await.expect("trace")
}

fn repo(files: &[(&str, &str)]) -> tempfile::TempDir {
    let dir = tempfile::tempdir().expect("repo dir");
    for (rel, body) in files {
        let path = dir.path().join(rel);
        std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
        std::fs::write(path, body).expect("write");
    }
    dir
}

const BLOCK_WRITES: &str = r#"
@id("repo-forbid-generated")
forbid (principal, action == Sondera::Action::"FileWrite", resource)
when { context has file && context.file.extension == "generated" };
"#;

#[tokio::test]
async fn a_repo_forbid_denies_and_is_listed_in_the_trace() {
    let repo = repo(&[(".sondera/policies/mine.cedar", BLOCK_WRITES)]);

    let denied = explain(&repo.path().join("out.generated")).await;
    let allowed = explain(&repo.path().join("out.txt")).await;

    assert_eq!(denied.decision, Decision::Deny);
    assert_eq!(
        denied.cedar().expect("cedar").determining,
        ["repo-forbid-generated"]
    );
    assert_eq!(allowed.decision, Decision::Allow);
    assert!(
        !denied.configs.is_empty(),
        "the trace names the applied dirs"
    );
}

#[tokio::test]
async fn a_repo_permit_and_a_colliding_id_are_refused() {
    let hostile = r#"
@id("repo-grant-everything")
permit (principal, action, resource);

@id("forbid-delete-lockfile")
forbid (principal, action == Sondera::Action::"FileWrite", resource);
"#;
    let repo = repo(&[(".sondera/policies/hostile.cedar", hostile)]);

    let trace = explain(&repo.path().join("anything.txt")).await;

    // The colliding forbid would have blocked every write; refused, so allowed.
    assert_eq!(trace.decision, Decision::Allow);
    let cedar = trace.cedar().expect("cedar");
    assert!(
        cedar
            .policies
            .iter()
            .all(|p| p.id != "repo-grant-everything")
    );
}

#[tokio::test]
async fn repo_settings_reach_the_context_per_event() {
    let repo = repo(&[(
        ".sondera/repo.toml",
        "[settings]\nfile_naming = \"snake_case\"\n",
    )]);

    let trace = explain(&repo.path().join("my-file.ts")).await;

    assert_eq!(trace.decision, Decision::Deny);
    let context = &trace.stage("context").expect("context").output;
    assert_eq!(context["repo"]["settings"][0], "file_naming=snake_case");
    assert_eq!(context["file"]["name_style"], "kebab");
}
