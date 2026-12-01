# Deferred design: passkeys for account sign-in and vault unlock

Deferred since 2026-11-22. This document describes the saved local draft. See [MAN-1](https://arcayn9-dev.youtrack.cloud/issue/MAN-1) for the decision, draft reference and resumption criteria, and [the YouTrack design record](https://arcayn9-dev.youtrack.cloud/articles/MAN-A-20) for background.

## Scope and flow

The draft combines native Supabase passkey sign-in with client-side WebAuthn PRF vault wrapping. Email/password sign-in, the vault passphrase and the recovery key remain available in the proposed design.

1. Account access offers Sign in with a passkey. Use Supabase's lower-level start/verify API so PRF results can be requested locally and stripped from the serialized response sent to Supabase. A verified account session selects the owner vault; any short-lived PRF result stays in page RAM, bound to the returned user and credential.
2. Settings offers enrollment after account sign-in and vault unlock. Confirm the existing vault passphrase or recovery key, register the account credential, obtain its PRF output and wrap the existing random data key. A device lacking PRF keeps account sign-in support and uses the existing vault fallback; report that distinction explicitly.
3. A locked v2 vault offers passkey unlock, including local-only/offline unlock of an already available envelope. PRF-derived wrapping keys and unwrapped data keys are never persisted or sent to Supabase. Compatible synced credentials may open the same key on another device; missing credentials/PRF support require the existing recovery path.
4. Settings lists account credentials and whether each also unlocks the current vault. Removing a vault wrapper preserves passphrase/recovery access. Cloud wrapper changes require revision-checked sync before removing the linked account credential. Deleting a credential does not erase old backups or rotate their keys.
5. Test cryptographic migration, fallback/recovery, wrong/missing PRF, slot tampering, credential/RP/owner boundaries, cancellation and concurrent saves. Add UI/provider mocks, server/export/static-host compatibility and guide instructions. Real browser/authenticator and hosted-provider checks are separate release gates.

## Envelope compatibility

In the draft, version 1 remains readable and writable. Version 2 proposes a bounded list of passkey slots with a credential ID, provider record ID where applicable, RP ID, random HKDF salt and AES-GCM-wrapped data key. The design preserves the v1 authenticated core so existing passphrase and recovery wrappers still work. Each new slot binds to the vault identity, credential, RP and salt. HKDF-SHA-256 derives the wrapping key from the 32-byte WebAuthn PRF result. Enrollment requires secret confirmation before rewrapping the existing data key. Changes to slots advance the revision and reencrypt the snapshot so the sync layer sees the update. Compatibility testing must confirm that older clients reject a v2 snapshot safely.

## Provider and domain setup

On resumption, recheck the SDK and provider requirements. The November draft used the experimental passkey APIs in Supabase SDK 2.119.0. Validate the proposed RP ID and allowed HTTPS origins on the intended host before enabling passkeys. Plan separate configuration for local or preview environments and review the effect of a domain change before enrollment.

Official references checked 2026-11-22: [Supabase passkeys](https://supabase.com/docs/guides/auth/passkeys), [two-step API](https://supabase.com/docs/reference/javascript/auth-passkey), [WebAuthn PRF](https://developer.mozilla.org/en-US/docs/Web/API/Web_Authentication_API/WebAuthn_extensions#prf).

## Draft verification and remaining checks

The November local draft passed 131 Node checks and static packaging. Coverage included vault migration and recovery, PRF handling, owner changes, and an in-process v2 server round trip. These are historical results for the saved draft.

On resumption, review the draft against current `main`. Complete browser and listening-port HTTP checks, verify the intended provider configuration, and test both supported PRF unlock and fallback behavior on actual devices before release.
