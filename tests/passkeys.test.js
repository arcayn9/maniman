const test = require("node:test");
const assert = require("node:assert/strict");
const { createService } = require("../lib/passkeys.js");

const host = "maniman.example.test";
const id = "AQID";
const rawId = new Uint8Array([1, 2, 3]).buffer;
function credential({ prf = true, verified = true } = {}) {
  const data = new Uint8Array(37);
  data[32] = verified ? 5 : 1;
  return { id, rawId, type: "public-key", response: {
    clientDataJSON: new Uint8Array([5]).buffer, signature: new Uint8Array([6]).buffer,
    authenticatorData: data.buffer, attestationObject: new Uint8Array([7]).buffer
  }, getClientExtensionResults: () => prf ? { prf: { results: { first: new Uint8Array(32).fill(74).buffer } } } : {} };
}

function setup({ get = async () => credential(), create = async () => credential(), ownerId = "account-a" } = {}) {
  const assertions = [], registrations = [], verification = [];
  const client = { auth: { passkey: {
    startRegistration: async () => ({ data: { challenge_id: "registration", options: { challenge: "AQID",
      rp: { name: "Maniman", id: host }, user: { id: "AQID", name: "Synthetic" },
      excludeCredentials: [{ type: "public-key", id }] } } }),
    verifyRegistration: async request => { verification.push(request); return { data: { id: "record" } }; },
    startAuthentication: async () => ({ data: { challenge_id: "authentication", options: { challenge: "AQID", rpId: host } } }),
    verifyAuthentication: async request => { verification.push(request); return { data: { session: { user: { id: ownerId } } } }; }
  } } };
  const service = createService({ isSecureContext: true, PublicKeyCredential: function () {}, crypto, AbortController,
    location: { hostname: host }, navigator: { credentials: {
      get: options => { assertions.push(options); return get(options); },
      create: options => { registrations.push(options); return create(options); }
    } } });
  return { service, client, assertions, registrations, verification };
}

test("registration and sign-in request PRF but send only WebAuthn proof to Auth", async () => {
  const { service, client, assertions, registrations, verification } = setup();
  const enrolled = await service.enroll(client, { ownerId: "account-a", reuse: false, stillCurrent: () => true });
  assert.equal(enrolled.credentialId, id);
  const signedIn = await service.signIn(client);
  assert.equal(signedIn.session.user.id, "account-a");
  assert.deepEqual(signedIn.binding.prf, enrolled.prf);
  for (const call of [assertions[0], registrations[0]]) assert.ok(call.publicKey.extensions.prf.eval.first.byteLength);
  for (const call of verification) {
    assert.deepEqual(call.credential.clientExtensionResults, {});
    assert.equal(JSON.stringify(call).includes("prf"), false);
  }
  assert.equal(assertions[0].publicKey.userVerification, "required");
});

test("reuse restricts credential selection to the current account and rejects an unexpected owner", async () => {
  const { service, client, assertions, registrations } = setup({ ownerId: "account-b" });
  await assert.rejects(service.enroll(client, { ownerId: "account-a", reuse: true, stillCurrent: () => true }), /different.*account/);
  assert.equal(registrations.length, 0);
  assert.deepEqual([...assertions[0].publicKey.allowCredentials[0].id], [1, 2, 3]);
});

test("account passkeys without PRF can still sign in and local unlock falls back", async () => {
  const { service, client } = setup({ get: async () => credential({ prf: false }) });
  assert.equal((await service.signIn(client)).binding, null);
  await assert.rejects(service.unlock({ namespace: () => "user:account-a" }, { credentialId: id, rpId: host }), /passphrase or recovery key/);
});

test("local unlock checks the RP, user verification and current owner", async () => {
  const { service, assertions } = setup({ get: async () => credential({ verified: false }) });
  const manager = { namespace: () => "user:account-a", unlockDevicePasskey() { throw Error("unexpected unlock"); } };
  await assert.rejects(service.unlock(manager, { credentialId: id, rpId: "other.example.test" }), /different app address/);
  assert.equal(assertions.length, 0);
  await assert.rejects(service.unlock(manager, { credentialId: id, rpId: host }), /did not verify/);

  let owner = "user:account-a";
  manager.namespace = () => owner;
  const pending = setup({ get: async () => { owner = "user:account-b"; return credential(); } });
  await assert.rejects(pending.service.unlock(manager, { credentialId: id, rpId: host }), /account or vault changed/);
});

test("cancelling the platform prompt leaves the account service unverified", async () => {
  let started;
  const prompting = new Promise(resolve => { started = resolve; });
  let finish;
  const prompt = new Promise(resolve => { finish = resolve; });
  const { service, client, verification } = setup({ get: () => { started(); return prompt; } });
  const signIn = service.signIn(client);
  await prompting;
  service.abort();
  finish(credential());
  await assert.rejects(signIn, { name: "AbortError" });
  assert.equal(verification.length, 0);
});
