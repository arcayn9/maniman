# Maniman sign-in and per-device vault passkeys

Track the rollout and verification in [MAN-1](https://arcayn9-dev.youtrack.cloud/issue/MAN-1).

## Sign-in and unlock

Google connects to the existing Supabase account. Start with **Connect Google** in Settings while signed in. Maniman uses PKCE for the Google flow and checks the original account ID against the returning session and the verified Google identity. Once connected, use **Continue with Google**. On the installed app, verify that the provider redirect returns to the same installation.

In **Settings → Vault & sync**, open **Enable passkey on this device**, confirm your vault passphrase or recovery key, and create or reuse a Maniman passkey. Use **Unlock with passkey** after auto-lock. On the enrolled install, **Sign in with a passkey** can also unlock the vault in the same prompt when the compatible credential supplies a PRF result. A credential without PRF can still authenticate the account. Use the vault passphrase or recovery key for a new installation, an incompatible device or an unavailable passkey. Offline unlock requires a cached app, a saved vault and an account session available to the app.

## Storage and recovery

Derive a wrapping key with WebAuthn PRF and HKDF-SHA-256. The existing AES-GCM vault data key is wrapped with account namespace, vault ID, credential and relying party in the authenticated context. Store one wrapped-key record per account in IndexedDB on the enrolled app installation. The version 1 vault envelope, cloud revision and exported backup exclude that record. The passphrase, PRF output and unwrapped key are handled in memory. Auth receives only the WebAuthn proof.

**Remove vault unlock on this device** clears the local record. The account passkey is managed separately by the account provider. Use the vault passphrase and recovery key to recover a backup or enroll a new installation. The previous synced-wrapper draft is preserved in Git at `f1eebcdc692ba3b60a2f0059d00720c771f5c5eb`.

## Pilot configuration

- Configure passkeys on the pilot Supabase project and set the exact Maniman pilot hostname as the relying party ID. Allow its HTTPS origin. Use `MANIMAN_ENABLE_PASSKEYS=true` in the static build. Use the same hostname throughout the pilot so credentials stay usable.
- Configure Google OAuth and manual identity linking in the pilot Supabase project. Register the Supabase callback with Google and allow the Maniman callback URL in Supabase. Use `MANIMAN_ENABLE_GOOGLE_SIGN_IN=true` in the static build. Keep the Google client secret in the provider configuration.
- Both build flags default off. Enable each feature for wider use after a synthetic account passes the installed iPhone, Safari and desktop checks. Verify enrollment, lock and offline reopening, a saved transaction, Google linking to the original account, a new install, and passphrase and recovery-key fallback.

[Supabase passkeys](https://supabase.com/docs/guides/auth/passkeys) · [Google sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Identity linking](https://supabase.com/docs/guides/auth/auth-identity-linking) · [WebAuthn PRF](https://www.w3.org/TR/webauthn-3/#prf-extension)
