const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const base = "https://app.example/api/statements";
const profile = "hdfc-bank-columns-v1";
const type = "multipart/form-data; boundary=synthetic-test";

function setup({ status = 422, result = { code: "pdf_open_failed" }, closed = true, quota = 200, auth = 200 } = {}) {
  const calls = [];
  const env = {
    STATEMENT_CONVERSION_ENABLED: "true",
    SUPABASE_URL: "https://tenant.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
    STATEMENT_LIMITS: { getByName: () => ({
      async fetch(url, { body }) {
        const action = new URL(url).pathname;
        calls.push(action);
        if (action === "/reserve") {
          const lease = JSON.parse(body);
          assert.match(lease.subject, /^[0-9a-f]{64}$/);
          assert.match(lease.ip, /^[0-9a-f]{64}$/);
          return new Response(null, { status: quota });
        }
        return new Response(null);
      }
    }) },
    STATEMENT_JOBS: {
      newUniqueId: () => "fresh-job",
      get: id => ({
        async fetch(url, init) {
          assert.equal(id, "fresh-job");
          calls.push("job");
          assert.equal(new URL(url).pathname, "/convert");
          assert.equal(init.headers.Authorization, undefined);
          assert.equal(init.headers.Cookie, undefined);
          assert.equal(init.headers["Content-Length"], String(init.body.length));
          return new Response(JSON.stringify(result), {
            status,
            headers: closed ? { "X-Maniman-Job-Closed": "true" } : {}
          });
        }
      })
    }
  };
  const verify = async (url, init) => {
    calls.push("auth");
    assert.equal(String(url), "https://tenant.supabase.co/auth/v1/user");
    assert.equal(init.headers.authorization, "Bearer synthetic");
    return Response.json({ id: "12345678-1234-1234-1234-123456789abc", role: "authenticated" }, { status: auth });
  };
  return { env, verify, calls };
}

function request(overrides = {}) {
  const { headers = {}, ...options } = overrides;
  return new Request(base + "/convert", {
    method: "POST", body: "synthetic-document", ...options,
    headers: { Authorization: "Bearer synthetic", Cookie: "synthetic-cookie",
      "Content-Type": type, "X-Maniman-Profile": profile, ...headers }
  });
}

test("disabled, denied, invalid profile and quota requests never reach the PDF job", async () => {
  const { conversionApi } = await import("../worker/conversion-api.mjs");
  for (const [options, req, expected, calls] of [
    [{ auth: 401 }, request(), 401, ["auth"]],
    [{}, request({ headers: { Origin: "https://other.example" } }), 403, []],
    [{}, request({ headers: { "X-Maniman-Profile": "generic" } }), 422, ["auth"]],
    [{ quota: 429 }, request(), 429, ["auth", "/reserve"]]
  ]) {
    const mock = setup(options);
    const response = await conversionApi(req, mock.env, mock.verify);
    assert.equal(response.status, expected);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(mock.calls, calls);
  }
  const mock = setup();
  assert.equal((await conversionApi(request(), {}, mock.verify)).status, 503);
  assert.deepEqual(mock.calls, []);
  const registry = await conversionApi(new Request(base + "/profiles", {
    headers: { Authorization: "Bearer synthetic" }
  }), mock.env, mock.verify);
  assert.deepEqual((await registry.json()).profiles.map(item => item.id), [profile]);
});

test("actual upload size and conflicting Content-Length are checked before dispatch", async () => {
  const { conversionApi } = await import("../worker/conversion-api.mjs");
  const badLength = setup();
  assert.equal((await conversionApi(request({ headers: { "Content-Length": "3" } }), badLength.env, badLength.verify)).status, 400);
  assert.deepEqual(badLength.calls, ["auth", "/reserve", "/release"]);
  const large = setup();
  const body = new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array(26 * 1024 * 1024));
    controller.close();
  } });
  assert.equal((await conversionApi(request({ body, duplex: "half" }), large.env, large.verify)).status, 413);
  assert.deepEqual(large.calls, ["auth", "/reserve", "/release"]);
});

test("job errors are sanitized and a slot stays reserved if destruction is unconfirmed", async () => {
  const { conversionApi } = await import("../worker/conversion-api.mjs");
  for (const [options, status, code, released] of [
    [{ result: { code: "pdf_open_failed", message: "PRIVATE_TEST_CANARY" } }, 422, "pdf_open_failed", true],
    [{ status: 200, result: { invalid: true } }, 502, "failed", true],
    [{ closed: false }, 503, "unavailable", false]
  ]) {
    const mock = setup(options);
    const response = await conversionApi(request(), mock.env, mock.verify);
    assert.equal(response.status, status);
    const content = await response.text();
    assert.equal(JSON.parse(content).error.code, code);
    assert.doesNotMatch(content, /PRIVATE_TEST_CANARY/);
    assert.equal(mock.calls.includes("/release"), released);
  }
});

test("the gateway accepts a complete converter result with the original statement contract", async t => {
  const { conversionApi } = await import("../worker/conversion-api.mjs");
  const python = fs.existsSync(".venv-converter/bin/python") ? ".venv-converter/bin/python" : "python3";
  if (spawnSync(python, ["-c", "import pdfplumber"]).status !== 0) return t.skip("PDF dependency unavailable");
  const script = [
    "import json, sys",
    "from pathlib import Path",
    "sys.path.insert(0, 'tests')",
    "from helpers.hdfc_savings_pdf import render_pdf",
    "from tools.statement_converter.converter import convert_bytes",
    "layout = json.loads(Path('tests/fixtures/converter/hdfc-savings/layout.json').read_text())",
    "print(json.dumps(convert_bytes(render_pdf(layout), required_profile='hdfc-bank-columns-v1')))"
  ].join("\n");
  const fixture = spawnSync(python, ["-c", script], { encoding: "utf8" });
  assert.equal(fixture.status, 0, fixture.stderr);
  const result = JSON.parse(fixture.stdout);
  const mock = setup({ status: 200, result });
  const response = await conversionApi(request(), mock.env, mock.verify);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), result);
  const oracle = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/converter/hdfc-savings/expected.json")));
  assert.deepEqual(result.statements[0].transactions.map(row => row.amountMinor), oracle.transactions.map(row => row.amountMinor));
});
