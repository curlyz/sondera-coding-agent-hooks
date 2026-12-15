@id("forbid-exfil-model-check")
@description("Block a network command that a model judges to send local data to a remote host. The model is asked only when a network tool is present, and its verdict can only add a denial.")
forbid (
    principal,
    action == Sondera::Action::"ShellCommand",
    resource
) when {
    context has matched &&
    context has model &&
    context.matched.contains("forbid-exfil-model-check.network-tool") &&
    context.model.verdicts.contains("forbid-exfil-model-check.leaks=yes")
};
