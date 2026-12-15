//! Pure facts about a file path, handed to Cedar as `context.file`.
//!
//! Cedar cannot split paths or classify naming styles, so Rust computes the
//! facts and policies compare them (`context.file.name_style == "kebab"`).
//!
//! Rules, each with examples:
//!
//! - Separators: `\` is treated as `/`; trailing `/` is ignored.
//!   `src\a.rs` and `src/a.rs/` give basename `a.rs`.
//! - `basename`: last component. `src/foo.test.ts` -> `foo.test.ts`.
//! - `stem`: basename minus the last extension (like `Path::file_stem`).
//!   `foo.test.ts` -> `foo.test`; `.gitignore` -> `.gitignore`.
//! - `extension`: text after the last dot, lowercase, no dot; empty when
//!   there is none. `Foo.TS` -> `ts`; `.gitignore` -> ``; `Makefile` -> ``.
//! - `dir`: everything before the basename, `""` for a bare name, `/` for a
//!   root file. `src/a/b.ts` -> `src/a`.
//! - `depth`: count of non-empty, non-`.` components of `dir`.
//!   `src/a/b.ts` -> 2; `/x.rs` -> 0; `./a.rs` -> 0.
//! - `is_dotfile`: basename starts with `.` (and is not `.` or `..`).
//! - `name_style`: classified on the *style stem*: the basename with leading
//!   dots removed, cut at the first remaining dot. So `foo.test.ts` is judged
//!   on `foo`, and `.eslintrc.json` on `eslintrc`. See [`NameStyle`].
//! - `is_test_file`: see [`is_test_path`].

use serde_json::{Value, json};

/// Naming convention of a file name (judged on its style stem).
///
/// | stem            | style            |
/// |-----------------|------------------|
/// | `readme`, `v2`  | `Lower` (single lowercase word: fits kebab and snake) |
/// | `user-card`     | `Kebab`          |
/// | `user_card`     | `Snake`          |
/// | `userCard`      | `Camel`          |
/// | `UserCard`, `Makefile` | `Pascal`  |
/// | `README`, `MAX_RETRIES` | `ScreamingSnake` (all caps wins over Pascal, so `README.md` is consistent) |
/// | `Mixed_Case`, `a-b_c`, `my file`, `` | `Other` |
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NameStyle {
    Kebab,
    Snake,
    Camel,
    Pascal,
    ScreamingSnake,
    Lower,
    Other,
}

impl NameStyle {
    /// Tag used in Cedar context.
    pub fn as_str(self) -> &'static str {
        match self {
            NameStyle::Kebab => "kebab",
            NameStyle::Snake => "snake",
            NameStyle::Camel => "camel",
            NameStyle::Pascal => "pascal",
            NameStyle::ScreamingSnake => "screaming_snake",
            NameStyle::Lower => "lower",
            NameStyle::Other => "other",
        }
    }

    /// Classify a style stem.
    pub fn classify(s: &str) -> NameStyle {
        if s.is_empty()
            || !s
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
        {
            return NameStyle::Other;
        }
        let has_dash = s.contains('-');
        let has_under = s.contains('_');
        let lower_part = |p: &str| {
            !p.is_empty()
                && p.chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        };
        let upper_part = |p: &str| {
            !p.is_empty()
                && p.chars()
                    .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
        };
        let has_letter = s.chars().any(|c| c.is_ascii_alphabetic());
        if !has_letter {
            return NameStyle::Other;
        }
        match (has_dash, has_under) {
            (true, true) => NameStyle::Other,
            (true, false) if s.split('-').all(lower_part) => NameStyle::Kebab,
            (false, true) if s.split('_').all(lower_part) => NameStyle::Snake,
            (false, true) if s.split('_').all(upper_part) => NameStyle::ScreamingSnake,
            (false, false) => {
                let first = s.chars().next().unwrap_or(' ');
                let has_upper = s.chars().any(|c| c.is_ascii_uppercase());
                let has_lower = s.chars().any(|c| c.is_ascii_lowercase());
                if lower_part(s) {
                    NameStyle::Lower
                } else if upper_part(s) {
                    NameStyle::ScreamingSnake
                } else if first.is_ascii_lowercase() && has_upper {
                    NameStyle::Camel
                } else if first.is_ascii_uppercase() && has_lower {
                    NameStyle::Pascal
                } else {
                    NameStyle::Other
                }
            }
            _ => NameStyle::Other,
        }
    }
}

/// Facts about one path. Build with [`FileFacts::from_path`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileFacts {
    pub basename: String,
    pub stem: String,
    pub extension: String,
    pub dir: String,
    pub depth: i64,
    pub name_style: NameStyle,
    pub is_test_file: bool,
    pub is_dotfile: bool,
}

impl FileFacts {
    /// Compute the facts for `path`. Never fails; an empty path yields empty
    /// strings, depth 0 and style `Other`.
    pub fn from_path(path: &str) -> FileFacts {
        let norm = path.replace('\\', "/");
        let trimmed = if norm.len() > 1 {
            norm.trim_end_matches('/')
        } else {
            norm.as_str()
        };
        let (dir, basename) = match trimmed.rfind('/') {
            Some(0) => ("/", &trimmed[1..]),
            Some(i) => (&trimmed[..i], &trimmed[i + 1..]),
            None => ("", trimmed),
        };
        let basename = if basename == "/" { "" } else { basename };
        let (stem, extension) = match basename.rfind('.') {
            Some(i) if i > 0 => (&basename[..i], basename[i + 1..].to_ascii_lowercase()),
            _ => (basename, String::new()),
        };
        let depth = dir
            .split('/')
            .filter(|c| !c.is_empty() && *c != ".")
            .count() as i64;
        let is_dotfile = basename.starts_with('.') && basename != "." && basename != "..";
        let name_style = NameStyle::classify(style_stem(basename));
        FileFacts {
            basename: basename.to_string(),
            stem: stem.to_string(),
            extension,
            dir: dir.to_string(),
            depth,
            name_style,
            is_test_file: is_test_path(trimmed),
            is_dotfile,
        }
    }

    /// The value for `context.file`. Field names are owned by the Cedar
    /// schema, which the policy crate maintains.
    pub fn to_cedar_json(&self) -> Value {
        json!({
            "basename": self.basename,
            "stem": self.stem,
            "extension": self.extension,
            "dir": self.dir,
            "depth": self.depth,
            "name_style": self.name_style.as_str(),
            "is_test_file": self.is_test_file,
            "is_dotfile": self.is_dotfile,
        })
    }
}

/// Basename with leading dots removed, cut at the next dot.
fn style_stem(basename: &str) -> &str {
    let b = basename.trim_start_matches('.');
    b.split('.').next().unwrap_or("")
}

/// Whether a path looks like a test file.
///
/// True when any holds (case-insensitive unless noted):
/// - a directory component is `test`, `tests`, `__tests__` or `e2e`
///   (`src/__tests__/a.ts`);
/// - a middle dot-segment of the basename is `test` or `spec`
///   (`foo.test.ts`, `foo.spec.js`);
/// - the style stem is `test`, `tests` or `conftest`, starts with `test_`, or
///   ends with `_test`, `_spec`, `-test`, `-spec` (`test_a.py`, `a_test.go`);
/// - the style stem ends with `Test`/`Tests` after a lowercase letter or digit
///   and the extension is `java`, `kt`, `cs`, `scala` or `swift`
///   (`UserServiceTest.java`; case-sensitive).
pub fn is_test_path(path: &str) -> bool {
    let norm = path.replace('\\', "/");
    let mut parts: Vec<&str> = norm.split('/').filter(|p| !p.is_empty()).collect();
    let Some(base) = parts.pop() else {
        return false;
    };
    if parts.iter().any(|d| {
        let d = d.to_ascii_lowercase();
        matches!(d.as_str(), "test" | "tests" | "__tests__" | "e2e")
    }) {
        return true;
    }
    let segs: Vec<&str> = base.trim_start_matches('.').split('.').collect();
    if segs.len() > 2
        && segs[1..segs.len() - 1]
            .iter()
            .any(|s| matches!(s.to_ascii_lowercase().as_str(), "test" | "spec"))
    {
        return true;
    }
    let stem = style_stem(base);
    let lower = stem.to_ascii_lowercase();
    if matches!(lower.as_str(), "test" | "tests" | "conftest")
        || lower.starts_with("test_")
        || ["_test", "_spec", "-test", "-spec"]
            .iter()
            .any(|s| lower.ends_with(s))
    {
        return true;
    }
    let ext = base.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    if matches!(ext.as_str(), "java" | "kt" | "cs" | "scala" | "swift") {
        for suffix in ["Tests", "Test"] {
            if let Some(head) = stem.strip_suffix(suffix)
                && head
                    .chars()
                    .last()
                    .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
            {
                return true;
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn name_style_table() {
        let cases = [
            ("readme", NameStyle::Lower),
            ("v2", NameStyle::Lower),
            ("user-card", NameStyle::Kebab),
            ("v2-api", NameStyle::Kebab),
            ("user_card", NameStyle::Snake),
            ("userCard", NameStyle::Camel),
            ("UserCard", NameStyle::Pascal),
            ("Makefile", NameStyle::Pascal),
            ("README", NameStyle::ScreamingSnake),
            ("MAX_RETRIES", NameStyle::ScreamingSnake),
            ("Mixed_Case", NameStyle::Other),
            ("a-b_c", NameStyle::Other),
            ("my file", NameStyle::Other),
            ("-lead", NameStyle::Other),
            ("trail-", NameStyle::Other),
            ("2024", NameStyle::Other),
            ("", NameStyle::Other),
        ];
        for (input, want) in cases {
            assert_eq!(NameStyle::classify(input), want, "{input}");
        }
    }

    #[test]
    fn path_parts() {
        let f = FileFacts::from_path("src/a/Foo.test.TS");
        assert_eq!(f.basename, "Foo.test.TS");
        assert_eq!(f.stem, "Foo.test");
        assert_eq!(f.extension, "ts");
        assert_eq!(f.dir, "src/a");
        assert_eq!(f.depth, 2);
        assert_eq!(f.name_style, NameStyle::Pascal);
        assert!(f.is_test_file);
        assert!(!f.is_dotfile);
    }

    #[test]
    fn multi_extension_style_uses_first_segment() {
        assert_eq!(
            FileFacts::from_path("a/user-card.test.tsx").name_style,
            NameStyle::Kebab
        );
        assert_eq!(
            FileFacts::from_path("README.md").name_style,
            NameStyle::ScreamingSnake
        );
    }

    #[test]
    fn dotfiles_and_edges() {
        let f = FileFacts::from_path(".gitignore");
        assert!(f.is_dotfile);
        assert_eq!(f.extension, "");
        assert_eq!(f.name_style, NameStyle::Lower);
        let f = FileFacts::from_path("/x.rs");
        assert_eq!((f.dir.as_str(), f.depth), ("/", 0));
        assert_eq!(FileFacts::from_path("./a.rs").depth, 0);
        assert_eq!(FileFacts::from_path("src\\a.rs/").basename, "a.rs");
        let e = FileFacts::from_path("");
        assert_eq!(e.name_style, NameStyle::Other);
        assert!(!e.is_test_file);
    }

    #[test]
    fn test_file_detection() {
        for yes in [
            "foo.test.ts",
            "a/foo.spec.js",
            "src/__tests__/a.ts",
            "tests/helper.py",
            "test_a.py",
            "pkg/a_test.go",
            "conftest.py",
            "UserServiceTest.java",
            "e2e/login.ts",
        ] {
            assert!(is_test_path(yes), "{yes}");
        }
        for no in ["src/main.rs", "latest.ts", "contest.py", "docs/specs/a.md"] {
            assert!(!is_test_path(no), "{no}");
        }
    }

    #[test]
    fn cedar_json_shape() {
        let v = FileFacts::from_path("a/b-c.rs").to_cedar_json();
        assert_eq!(v["name_style"], "kebab");
        assert_eq!(v["depth"], 1);
        assert_eq!(v["is_test_file"], false);
    }
}
