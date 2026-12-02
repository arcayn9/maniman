"use strict";

const { cpSync, mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createServer } = require("../../server.js");
const { buildStaticSite } = require("../build-static.cjs");

const host = "127.0.0.1";
const port = Number(process.env.PORT || 4180);
const { directory } = buildStaticSite({ env: { MANIMAN_ENABLE_BROWSER_PDF_PREVIEW: "true" } });
const vaultDirectory = mkdtempSync(join(tmpdir(), "maniman-browser-pdf-"));
const previewAssets = join(vaultDirectory, "assets");
cpSync(directory, previewAssets, { recursive: true });
createServer({ rootDir: previewAssets, browserPdfPreview: true, dataFile: join(vaultDirectory, "vault.json"), token: "" })
  .listen(port, host, () => console.log("Maniman PDF preview: http://" + host + ":" + port + "/ (local test vault)"));
