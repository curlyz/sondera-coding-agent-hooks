@id("forbid-todo-without-issue")
@description("Block writing a bare TODO or FIXME that carries no issue number, such as TODO(#12). Rust test files are exempt.")
forbid (
    principal,
    action in [Sondera::Action::"FileWrite", Sondera::Action::"FileEdit"],
    resource
) when {
    context has matched &&
    context has file &&
    (context.matched.contains("forbid-todo-without-issue.bare-todo") ||
     context.matched.contains("forbid-todo-without-issue.bare-fixme")) &&
    !(context.file.is_test_file && context.file.extension == "rs")
};
