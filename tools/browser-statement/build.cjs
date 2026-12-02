"use strict";

const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { buildSync } = require("esbuild");

function scriptFrom(result) {
  return result.outputFiles[0].text;
}

function buildBrowserPdf() {
  const root = join(__dirname, "../..");
  const dist = join(root, "node_modules/pdfjs-dist/build");
  const library = readFileSync(join(dist, "pdf.min.mjs"), "utf8");
  const worker = scriptFrom(buildSync({
    entryPoints: [join(dist, "pdf.worker.min.mjs")], bundle: true, platform: "browser", format: "iife",
    define: { "import.meta.url": "self.location.href" }, minify: true, legalComments: "inline", write: false
  })) + '\npostMessage({type:"maniman-worker-ready",opaque:self.origin==="null"});\n';
  const module = scriptFrom(buildSync({
    entryPoints: [join(__dirname, "frame.cjs")], bundle: true, platform: "browser", format: "iife",
    globalName: "ManimanPdfFrame", minify: true, write: false
  }));
  const script = (module + "\nvoid ManimanPdfFrame.startFrame(" + JSON.stringify(library) + "," + JSON.stringify(worker) + ");")
    .replace(/<\/script/gi, "<\\/script");
  const hash = createHash("sha256").update(script).digest("base64");
  const policy = "default-src 'none'; connect-src 'none'; script-src 'sha256-" + hash
    + "' blob:; worker-src blob:; form-action 'none'; base-uri 'none'";
  const frame = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy
    + '"><script>' + script + "</script>";
  return "const MANIMAN_PDF_FRAME = " + JSON.stringify(frame) + ";\n"
    + readFileSync(join(__dirname, "client.js"), "utf8");
}

module.exports = { buildBrowserPdf };

