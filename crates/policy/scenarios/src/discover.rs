//! Finding and parsing scenario files.

use super::{Scenario, ScenarioError};
use std::path::{Path, PathBuf};

/// A file holds one scenario or a list of them.
#[derive(serde::Deserialize)]
#[serde(untagged)]
enum OneOrMany {
    Many(Vec<Scenario>),
    One(Box<Scenario>),
}

/// Parse every scenario in a YAML file.
///
/// # Errors
///
/// [`ScenarioError::Io`] or [`ScenarioError::Parse`], naming the file.
pub fn load_file(path: &Path) -> Result<Vec<Scenario>, ScenarioError> {
    let text = std::fs::read_to_string(path).map_err(|source| ScenarioError::Io {
        path: path.to_path_buf(),
        source,
    })?;
    let parsed: OneOrMany = serde_norway::from_str(&text).map_err(|e| ScenarioError::Parse {
        path: path.to_path_buf(),
        message: e.to_string(),
    })?;
    Ok(match parsed {
        OneOrMany::Many(many) => many,
        OneOrMany::One(one) => vec![*one],
    })
}

/// The scenario files under `root`, sorted.
///
/// With `tests_dirs_only`, only `.yaml`/`.yml` files inside a directory named
/// `tests` count (the layout for a rule folder's own scenarios); without it,
/// every YAML file does, for an explicit scenarios directory. A rule's
/// `rule.yaml` (matcher declarations) and `metadata.yaml` (the registry entry that points
/// at the scenarios) are not scenarios and are never returned. A `root` that is
/// itself a file is returned as is, and one that does not exist yields nothing.
///
/// # Errors
///
/// [`ScenarioError::Io`] if a directory cannot be read.
pub fn discover(root: &Path, tests_dirs_only: bool) -> Result<Vec<PathBuf>, ScenarioError> {
    let mut found = Vec::new();
    if root.is_file() {
        found.push(root.to_path_buf());
    } else if root.is_dir() {
        walk(root, !tests_dirs_only, &mut found)?;
    }
    found.sort();
    Ok(found)
}

fn walk(dir: &Path, in_scope: bool, out: &mut Vec<PathBuf>) -> Result<(), ScenarioError> {
    let io = |source| ScenarioError::Io {
        path: dir.to_path_buf(),
        source,
    };
    for entry in std::fs::read_dir(dir).map_err(io)? {
        let path = entry.map_err(io)?.path();
        if path.is_dir() {
            let scope = in_scope || path.file_name().is_some_and(|name| name == "tests");
            walk(&path, scope, out)?;
        } else if in_scope
            && !path.file_name().is_some_and(|name| {
                name == "rule.yaml"
                    || name == "rule.yml"
                    || name == "metadata.yaml"
                    || name == "metadata.yml"
            })
            && path
                .extension()
                .is_some_and(|ext| ext == "yaml" || ext == "yml")
        {
            out.push(path);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_files_under_a_tests_folder_are_discovered() {
        let dir = tempfile::tempdir().expect("temp dir");
        let write = |rel: &str| {
            let path = dir.path().join(rel);
            std::fs::create_dir_all(path.parent().expect("parent")).expect("mkdir");
            std::fs::write(path, "name: x\n").expect("write");
        };
        write("rule-a/tests/one.yaml");
        write("rule-a/tests/deep/two.yml");
        write("rule-a/rule.yaml");
        write("rule-a/metadata.yaml");
        write("tests/suite.yaml");
        write("tests/rule.yaml");
        write("tests/metadata.yaml");

        let found = discover(dir.path(), true).expect("discover");

        assert_eq!(found.len(), 3);
        assert_eq!(discover(dir.path(), false).expect("all").len(), 3);
    }
}
