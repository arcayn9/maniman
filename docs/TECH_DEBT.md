# Technical debt and deferred requirements

Use [Maniman's YouTrack technical debt register](https://arcayn9-dev.youtrack.cloud/articles/MAN-A-19) for status, resumption criteria and draft history.

| Item | Status | Details |
| --- | --- | --- |
| TD-001 · Account sign-in and vault passkeys | Deferred | The local draft covers passkey sign-in and WebAuthn PRF vault unlock. See [MAN-1](https://arcayn9-dev.youtrack.cloud/issue/MAN-1) and the [deferred design](PASSKEY_IMPLEMENTATION.md). |
| TD-002 · PDF table-edge limit and layout diagnostics | Deferred | The local draft adds edge normalization and a diagnostics mode. The original layout case was unresolved. See [MAN-2](https://arcayn9-dev.youtrack.cloud/issue/MAN-2). |

The code drafts are in local Git stashes on the development machine. The issue records identify those stashes. A fresh checkout of `main` contains the current app and converter code. Resume either draft when requested.
