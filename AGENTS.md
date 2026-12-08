# Maniman working agreement

## Tracking

Use YouTrack for all Maniman work tracking by default, unless the user explicitly requests otherwise.

- Workspace: https://arcayn9-dev.youtrack.cloud
- Project: Maniman (`MAN`)
- Board: https://arcayn9-dev.youtrack.cloud/projects/MAN/agiles/204-2/current
- Documentation home: https://arcayn9-dev.youtrack.cloud/articles/MAN-A-1
- Workflow and backlog index: https://arcayn9-dev.youtrack.cloud/articles/MAN-A-26

Before starting substantive work, find the relevant existing issue or create one when needed. Record scope, decisions, progress, blockers, deferrals and completion evidence in YouTrack. Keep the issue state aligned with the work using To do, In Progress, Blocked and Done. Mark Done when the completion criteria are met. Resume deferred work when the user requests it.

Maintain durable product and project documentation in the Maniman YouTrack knowledge base. Keep repository documentation needed for development and operation consistent with it; do not create a separate competing backlog in repository files or another service.

If YouTrack is unavailable, disclose the tracking limitation and reconcile updates when access returns. Never claim an issue or article was updated without confirmation. Do not put private statements, financial outputs, vault backups or credentials in issues or articles.

## UI design and review

- Follow Maniman's approved Finance Workspace design in `DESIGN.md`. Reuse existing components, theme tokens and responsive layout patterns for new screens and changes to existing ones.
- Use the Impeccable skill to audit and verify UI changes. Check the affected screens on desktop and mobile, in light and dark themes, with synthetic data.
- UI/UX Pro Max informed the original Finance Workspace direction. Use it as supporting guidance when exploring a new visual direction at the user's request.

## Pull requests

Use a feature branch based on current `main`. Use a separate worktree when it helps preserve existing local edits. Verify the change, open a GitHub PR and link it to the YouTrack issue. Keep unrelated edits out of the PR. Merge or deploy when the user requests it.
