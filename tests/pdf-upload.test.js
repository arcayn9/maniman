const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function element(properties = {}) {
  return { ...properties, addEventListener(event, callback) { this[event] = callback; } };
}

async function setup({ local = false } = {}) {
  const controls = {
    "#pdfConversionProfile": element({ options: [{}], value: "hdfc-bank-columns-v1" }),
    "#pdfConversionFile": element({ files: [new Blob(["synthetic"])], value: "synthetic.pdf" }),
    "#pdfConversionPassword": element({ value: "synthetic password" }),
    "#pdfConversionSubmit": element({ disabled: true }),
    "#pdfConversionCancel": element({ hidden: true }),
    "#pdfConversionStatus": element()
  };
  const form = element({ isConnected: true, querySelector: selector => controls[selector] });
  let finishUpload;
  let upload;
  let start;
  let requests = 0;
  const context = vm.createContext({
    AbortSignal, AbortController, FormData, TextDecoder,
    document: { addEventListener() {}, querySelector: selector =>
      selector === "#pdfConversionForm" ? form : controls[selector] },
    fetch: async (url, options) => {
      requests++;
      if (url.endsWith("/profiles")) return Response.json({ profiles: [{ id: "hdfc-bank-columns-v1", maxPdfBytes: 1024 }] });
      upload = { url, options, fields: Array.from(options.body.keys()) };
      return new Promise(resolve => { finishUpload = resolve; });
    },
    staged: []
  });
  context.window = context;
  if (local) context.ManimanBrowserPdf = { maxPdfBytes: 1024, start(file, profile, password, signal) {
    start = { file, profile, password, signal };
    return new Promise(resolve => { finishUpload = resolve; });
  } };
  vm.runInContext(fs.readFileSync("app.js", "utf8"), context);
  vm.runInContext(`
    cloud.user = {id:"synthetic-owner"};
    cloud.client = {auth:{getSession: async () => ({
      data:{session:{user:cloud.user, access_token:"synthetic-token"}}
    })}};
    window.ManimanSecureStorage = {namespace: () => "user:synthetic-owner", isUnlocked: () => true};
    window.ManimanStatement = {validateStatementDocument: () => ({valid:true})};
    stageStatementImport = (value, options) => staged.push({value, options});
    render = () => {};
    bindPdfConversion();
  `, context);
  await new Promise(resolve => setImmediate(resolve));
  return { controls, form, context, getUpload: () => upload, getLocalStart: () => start,
    getRequests: () => requests,
    finish: response => finishUpload(response) };
}

test("PDF submission clears form secrets and stages the response for review", async () => {
  const app = await setup();
  assert.equal(app.controls["#pdfConversionSubmit"].disabled, false);
  const submitted = app.form.submit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  const upload = app.getUpload();
  assert.deepEqual(upload.fields, ["statement", "pdfPassword"]);
  assert.equal(upload.options.headers.Authorization, "Bearer synthetic-token");
  assert.equal(app.controls["#pdfConversionPassword"].value, "");
  assert.equal(app.controls["#pdfConversionFile"].value, "");
  assert.equal(app.context.staged.length, 0);
  app.finish(Response.json({ issues: [], statements: [] }));
  await submitted;
  assert.equal(app.context.staged.length, 1);
  assert.equal(app.context.staged[0].options.createCheckpoint, false);
  assert.deepEqual(Array.from(upload.options.body.keys()), []);
});

test("in-app PDF selection invokes the local reader with no requests and stages only for review", async () => {
  const app = await setup({ local: true });
  const submitted = app.form.submit({ preventDefault() {} });
  assert.equal(app.getLocalStart().profile, "hdfc-bank-columns-v1");
  assert.equal(app.getLocalStart().password, "synthetic password");
  assert.equal(app.controls["#pdfConversionPassword"].value, "");
  assert.equal(app.getRequests(), 0);
  const output = { issues: [], statements: [] };
  app.finish(output);
  await submitted;
  assert.equal(app.context.staged[0].value, output);
  assert.equal(app.context.staged[0].options.createCheckpoint, false);
  assert.equal(app.getRequests(), 0);
});

test("an aborted local PDF operation cannot stage a late result", async () => {
  const app = await setup({ local: true });
  const submitted = app.form.submit({ preventDefault() {} });
  vm.runInContext("cancelPdfConversion()", app.context);
  assert.equal(app.getLocalStart().signal.aborted, true);
  app.finish({ issues: [], statements: [] });
  await submitted;
  assert.equal(app.context.staged.length, 0);
  assert.equal(app.getRequests(), 0);
});

test("a late conversion result after a vault owner change never opens review", async () => {
  const app = await setup();
  const submitted = app.form.submit({ preventDefault() {} });
  await new Promise(resolve => setImmediate(resolve));
  vm.runInContext('secureAuthEpoch += 1; cancelPdfConversion()', app.context);
  assert.equal(app.getUpload().options.signal.aborted, true);
  app.finish(Response.json({ issues: [], statements: [] }));
  await submitted;
  assert.equal(app.context.staged.length, 0);
  assert.deepEqual(Array.from(app.getUpload().options.body.keys()), []);
});
