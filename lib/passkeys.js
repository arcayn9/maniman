(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = { createService: factory };
  else root.ManimanPasskeys = factory(root);
})(globalThis, function (env) {
  "use strict";
  const prfInput = new TextEncoder().encode("Maniman device vault unlock v1");
  const supported = () => Boolean(env.isSecureContext && env.PublicKeyCredential && env.navigator?.credentials && env.crypto?.subtle);
  const rpAllowed = rpId => Boolean(rpId && rpId === env.location?.hostname);
  let active;

  function encode(value) {
    return btoa(Array.from(new Uint8Array(value), byte => String.fromCharCode(byte)).join(""))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function decode(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,16384}$/.test(value)) throw new Error("Invalid passkey options.");
    const bytes = Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
    if (encode(bytes) !== value) throw new Error("Invalid passkey encoding.");
    return bytes;
  }

  function response(result) {
    if (result.error) throw result.error;
    if (!result.data) throw new Error("The account service returned no passkey details.");
    return result.data;
  }

  function checkCredential(credential) {
    if (credential?.type !== "public-key" || typeof credential.id !== "string" || credential.id.length > 1400
      || credential.id !== encode(credential.rawId)) {
      throw new Error("Invalid passkey response.");
    }
  }

  function serialize(credential, registration = false) {
    checkCredential(credential);
    const binary = credential.response;
    const encoded = { clientDataJSON: encode(binary.clientDataJSON) };
    if (registration) {
      encoded.attestationObject = encode(binary.attestationObject);
      encoded.transports = binary.getTransports?.() || [];
    } else {
      encoded.authenticatorData = encode(binary.authenticatorData);
      encoded.signature = encode(binary.signature);
      encoded.userHandle = binary.userHandle ? encode(binary.userHandle) : null;
    }
    // Allowlist the WebAuthn proof. In particular, PRF results never leave this browser.
    return { id: credential.id, rawId: credential.id, type: "public-key", response: encoded, clientExtensionResults: {} };
  }

  function vaultBinding(credential, rpId) {
    const value = credential.getClientExtensionResults?.().prf?.results?.first;
    if (!(value instanceof ArrayBuffer) || value.byteLength !== 32) return null;
    const bytes = new Uint8Array(value);
    const binding = { credentialId: credential.id, rpId, prf: bytes.slice() };
    bytes.fill(0);
    return binding;
  }

  async function operation(run) {
    if (!supported()) throw new Error("Passkeys require a supported browser over HTTPS or localhost.");
    if (active) throw new Error("Finish the current passkey request first.");
    const controller = new env.AbortController();
    active = controller;
    try { return await run(controller.signal); }
    finally { if (active === controller) active = null; }
  }

  function abort() { active?.abort(); }

  function assertCurrent(signal, stillCurrent = () => true) {
    signal.throwIfAborted();
    if (!stillCurrent()) throw new Error("The account or vault changed. Retry from the active account.");
  }

  async function requestAssertion(options, signal) {
    if (!rpAllowed(options.rpId)) throw new Error("Passkeys are configured for a different app address.");
    const credential = await env.navigator.credentials.get({
      publicKey: { ...options, userVerification: "required", extensions: { prf: { eval: { first: prfInput } } } },
      signal
    });
    assertCurrent(signal);
    checkCredential(credential);
    if (!(new Uint8Array(credential.response.authenticatorData)[32] & 4)) throw new Error("The passkey did not verify your device identity.");
    if (options.allowCredentials?.length && !options.allowCredentials.some(item => encode(item.id) === credential.id)) {
      throw new Error("This passkey does not match the active setup.");
    }
    return credential;
  }

  const descriptors = entries => entries?.map(item => ({ ...item, id: decode(item.id) }));

  async function authenticate(api, signal, { allowed, stillCurrent, ownerId } = {}) {
    const started = response(await api.startAuthentication());
    assertCurrent(signal, stillCurrent);
    const options = started.options;
    const rpId = options.rpId || env.location.hostname;
    const credential = await requestAssertion({ ...options, challenge: decode(options.challenge), rpId,
      allowCredentials: descriptors(allowed || options.allowCredentials) }, signal);
    assertCurrent(signal, stillCurrent);
    const result = response(await api.verifyAuthentication({ challengeId: started.challenge_id, credential: serialize(credential) }));
    assertCurrent(signal, stillCurrent);
    const user = result.session?.user;
    if (!user?.id || (result.user && result.user.id !== user.id) || (ownerId && ownerId !== user.id)) {
      throw new Error("The passkey returned a different or missing account session.");
    }
    return { session: result.session, binding: vaultBinding(credential, rpId) };
  }

  function signIn(client) {
    return operation(signal => authenticate(client.auth.passkey, signal));
  }

  function enroll(client, { ownerId, reuse, stillCurrent }) {
    return operation(async signal => {
      assertCurrent(signal, stillCurrent);
      const api = client.auth.passkey;
      const started = response(await api.startRegistration());
      assertCurrent(signal, stillCurrent);
      const options = started.options;
      const rpId = options.rp?.id || env.location.hostname;
      if (!rpAllowed(rpId)) throw new Error("Passkeys are configured for a different app address.");
      if (reuse) {
        if (!options.excludeCredentials?.length) throw new Error("No account passkey was found. Choose Create passkey.");
        return (await authenticate(api, signal, { allowed: options.excludeCredentials, stillCurrent, ownerId })).binding;
      }
      const credential = await env.navigator.credentials.create({ signal, publicKey: {
        ...options, challenge: decode(options.challenge), rp: { ...options.rp, id: rpId },
        user: { ...options.user, id: decode(options.user.id) }, excludeCredentials: descriptors(options.excludeCredentials),
        authenticatorSelection: { ...options.authenticatorSelection, residentKey: "required", userVerification: "required" },
        attestation: "none", extensions: { prf: { eval: { first: prfInput } } }
      } });
      assertCurrent(signal, stillCurrent);
      response(await api.verifyRegistration({ challengeId: started.challenge_id, credential: serialize(credential, true) }));
      assertCurrent(signal, stillCurrent);
      return vaultBinding(credential, rpId) || await localBinding({ credentialId: credential.id, rpId }, signal);
    });
  }

  async function localBinding(slot, signal) {
    const credential = await requestAssertion({ rpId: slot.rpId,
      challenge: env.crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: "public-key", id: decode(slot.credentialId) }], timeout: 120000 }, signal);
    return vaultBinding(credential, slot.rpId);
  }

  function unlock(manager, slot) {
    return operation(async signal => {
      const namespace = manager.namespace();
      const binding = await localBinding(slot, signal);
      if (!binding) throw new Error("This device did not provide vault unlock. Use your vault passphrase or recovery key.");
      try {
        assertCurrent(signal, () => manager.namespace() === namespace);
        return await manager.unlockDevicePasskey(binding);
      } finally { binding.prf.fill(0); }
    });
  }

  function errorMessage(error, fallback) {
    if (error?.code === "passkey_disabled") return "Passkeys are unavailable on this host. " + fallback;
    if (error?.name === "NotAllowedError" || error?.name === "AbortError") return "The passkey request ended. Try again, or " + fallback.charAt(0).toLowerCase() + fallback.slice(1);
    if (error?.name === "InvalidStateError") return "A matching passkey may already exist. Choose Use existing passkey.";
    if (error?.name === "SecurityError" || error?.name === "NotSupportedError") return "This browser or app address could not use the passkey. " + fallback;
    return error?.name === "Error" && error.message ? error.message : "The passkey could not be used. " + fallback;
  }

  return { supported, rpAllowed, abort, signIn, enroll, unlock, errorMessage };
});
