"use strict";

const { LayoutError, limits, profiles, readStatement } = require("./layouts.cjs");
const { validateStatementDocument } = require("../../lib/statement-contract.js");

const identity = [1, 0, 0, 1, 0, 0];
function matrixProduct(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]
  ];
}

function pagePaths(operators, ops, height) {
  const paths = [], stack = [];
  let matrix = identity;
  for (const [index, op] of operators.fnArray.entries()) {
    const args = operators.argsArray[index];
    if (op === ops.save) stack.push(matrix);
    else if (op === ops.restore) matrix = stack.pop() || identity;
    else if (op === ops.transform) matrix = matrixProduct(matrix, args);
    else if (op === ops.constructPath && args?.[2]) {
      // A diagonal transform would turn a bounding box into apparent grid lines.
      if (Math.abs(matrix[1]) > 0.00001 || Math.abs(matrix[2]) > 0.00001) continue;
      const [x1, y1, x2, y2] = args[2];
      const x = [x1 * matrix[0] + matrix[4], x2 * matrix[0] + matrix[4]];
      const y = [height - (y1 * matrix[3] + matrix[5]), height - (y2 * matrix[3] + matrix[5])];
      if ([...x, ...y].every(Number.isFinite)) paths.push({
        left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y),
        fill: [ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke].includes(args[0])
      });
      if (paths.length > limits.paths) throw new LayoutError("PDF drawing geometry exceeds the local limit.");
    }
  }
  return paths;
}

async function readPage(pdf, ops, number) {
  const page = await pdf.getPage(number);
  try {
    const [left, bottom, width, height] = page.view;
    if (page.rotate || left || bottom || page.userUnit !== 1 || width < 100 || height < 100 || width > 2000 || height > 2000) {
      throw new LayoutError("The page orientation or dimensions do not match a supported statement layout.");
    }
    const [text, operators] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
    const items = [];
    for (const item of text.items) {
      const value = item.str?.trim().replace(/\s+/g, " ");
      if (!value) continue;
      if (value.includes("\uFFFD")) throw new LayoutError("The PDF contains text that could not be decoded.");
      const [a, b, c, d, x, y] = item.transform;
      if (![a, b, c, d, x, y, item.width].every(Number.isFinite) || Math.abs(b) > 0.001 || Math.abs(c) > 0.001 || a <= 0 || d <= 0) {
        throw new LayoutError("The PDF contains unsupported positioned text.");
      }
      items.push({ text: value, x, y: height - y, width: item.width });
    }
    return { width, height, items, paths: pagePaths(operators, ops, height) };
  } finally {
    page.cleanup();
  }
}

async function hexHash(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

function runtimeReady(worker) {
  return new Promise((resolve, reject) => {
    worker.addEventListener("error", () => reject(new Error("The local PDF engine could not start.")), { once: true });
    worker.addEventListener("message", function ready(event) {
      if (event.data?.type !== "maniman-worker-ready") return;
      worker.removeEventListener("message", ready);
      if (event.data.opaque !== true) reject(new Error("The PDF worker is outside the required isolated origin."));
      else resolve();
    });
  });
}

function newBlobScript(text) {
  return URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
}

async function startFrame(librarySource, workerSource) {
  const send = value => parent.postMessage(value, "*");
  let storageBlocked = false;
  try { void localStorage; } catch (_) { storageBlocked = true; }
  if (self.origin !== "null" || !storageBlocked || !isSecureContext || !crypto.subtle) {
    send({ type: "unavailable" });
    return;
  }
  const libraryUrl = newBlobScript(librarySource);
  const workerUrl = newBlobScript(workerSource);
  let worker;
  try {
    const { PDFWorker, getDocument, OPS } = await import(libraryUrl);
    worker = new Worker(workerUrl);
    const ready = runtimeReady(worker);
    const engine = PDFWorker.create({ port: worker });
    await ready;
    URL.revokeObjectURL(libraryUrl);
    URL.revokeObjectURL(workerUrl);
    let received = false;
    addEventListener("message", async event => {
      if (received || event.source !== parent || event.data?.type !== "read") return;
      received = true;
      const { bytes, profile, password } = event.data;
      let task;
      try {
        if (!(bytes instanceof ArrayBuffer) || bytes.byteLength < 6 || bytes.byteLength > limits.bytes
          || !Object.values(profiles).includes(profile) || typeof password !== "string" || password.length > 256) {
          throw new LayoutError("Choose a supported statement PDF within the local size limit.");
        }
        const data = new Uint8Array(bytes);
        if (String.fromCharCode(...data.subarray(0, 5)) !== "%PDF-") throw new LayoutError("The selected file is not a PDF.");
        const fingerprint = await hexHash(data);
        task = getDocument({ data, worker: engine, password, useWasm: false, stopAtErrors: true,
          disableAutoFetch: true, disableRange: true, disableStream: true, verbosity: 0 });
        const pdf = await task.promise;
        const value = await readStatement({ pageCount: pdf.numPages, profile, fingerprint,
          getPage: number => readPage(pdf, OPS, number) });
        if (!validateStatementDocument(value).valid) throw new LayoutError("The browser result does not match the statement format.");
        send({ type: "complete", value });
      } catch (error) {
        const message = error instanceof LayoutError ? error.message : error?.name === "PasswordException"
          ? (password ? "The PDF password is incorrect." : "This PDF requires a password.")
          : "The PDF could not be read. Check that it is complete and uses the selected layout.";
        send({ type: "failed", message });
      } finally {
        try { if (task) await task.destroy(); }
        finally { worker.terminate(); }
      }
    }, { passive: true });
    send({ type: "ready" });
  } catch (_) {
    worker?.terminate();
    URL.revokeObjectURL(libraryUrl);
    URL.revokeObjectURL(workerUrl);
    send({ type: "unavailable" });
  }
}

module.exports = { startFrame };

