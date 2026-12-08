const assert = require("node:assert/strict");
const catalogue = require("../game-mode/catalogue-v1.json");
const { createEngine } = require("../game-mode/progress.js");

async function publish({ environment = process.env, request = fetch } = {}) {
  createEngine(catalogue);
  const url = new URL(environment.SUPABASE_URL || "");
  const credential = environment.SUPABASE_SERVICE_ROLE_KEY || "";
  if (url.protocol !== "https:" || url.pathname !== "/" || url.username || url.password || url.search || url.hash ||
      !/^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$/.test(credential)) {
    throw new Error("Set SUPABASE_URL and a legacy SUPABASE_SERVICE_ROLE_KEY in the environment.");
  }
  let role;
  try { role = JSON.parse(Buffer.from(credential.split(".")[1], "base64url").toString("utf8")).role; }
  catch (_) { /* Only the dedicated admin credential can publish. */ }
  if (role !== "service_role") throw new Error("Publishing requires a service-role key.");
  const endpoint = new URL("rest/v1/game_catalogues", url);
  const headers = { apikey: credential, Authorization: `Bearer ${credential}`, "Content-Type": "application/json" };
  const published = await request(endpoint, {
    method: "POST", headers, redirect: "error",
    body: JSON.stringify({ version: catalogue.version, payload: catalogue, published_at: new Date().toISOString() })
  });
  // A retry may inspect an existing immutable revision. Never overwrite it.
  if (!published.ok && published.status !== 409) throw new Error(`Catalogue publish failed (HTTP ${published.status}).`);
  const lookup = new URL(endpoint);
  lookup.search = new URLSearchParams({ select: "payload,published_at", version: `eq.${catalogue.version}` });
  const response = await request(lookup, { headers, redirect: "error" });
  if (!response.ok) throw new Error(`Published catalogue verification failed (HTTP ${response.status}).`);
  const rows = await response.json();
  if (rows.length !== 1 || !rows[0].published_at || Date.parse(rows[0].published_at) > Date.now()) {
    throw new Error("Catalogue revision is not published.");
  }
  try { assert.deepEqual(rows[0].payload, catalogue); }
  catch (_) { throw new Error("The published revision differs from the app bundle. Publish a new revision."); }
  return catalogue.version;
}

if (require.main === module) publish().then(version => console.log(`Published and verified Game Mode catalogue v${version}.`)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
module.exports = { publish };
