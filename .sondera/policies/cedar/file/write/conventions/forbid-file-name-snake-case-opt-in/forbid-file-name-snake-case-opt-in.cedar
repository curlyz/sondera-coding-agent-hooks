@id("forbid-file-name-snake-case-opt-in")
@description("In a repo that sets file_naming=snake_case, block writing a file whose name is kebab-case, camelCase or PascalCase.")
forbid (
    principal,
    action == Sondera::Action::"FileWrite",
    resource
) when {
    context has repo &&
    context has file &&
    context.repo.settings.contains("file_naming=snake_case") &&
    (context.file.name_style == "kebab" ||
     context.file.name_style == "camel" ||
     context.file.name_style == "pascal")
};
