"use strict";

const { LayoutError, limits, profiles, readStatement } = require("./layouts.cjs");
const { validateStatementDocument } = require("../../lib/statement-contract.js");
const { pagePaths } = require("./geometry.cjs");

function textBounds(x, y, a, b, c, d, width, pageHeight) {
  const scale = Math.hypot(a, b);
  if (!scale) throw new LayoutError("The PDF contains unsupported positioned text.");
  const right = x + width * a / scale;
  const end = y + width * b / scale;
  const horizontal = [x, right].flatMap(value => [value - c / 4, value + c]);
  const vertical = [y, end].flatMap(value => [value - d / 4, value + d]);
  return { left: Math.min(...horizontal), right: Math.max(...horizontal),
    top: pageHeight - Math.max(...vertical), bottom: pageHeight - Math.min(...vertical) };
}

async function readPage(pdf, ops, number) {
  const page = await pdf.getPage(number);
  try {
    const [left, bottom, width, height] = page.view;
    if (page.rotate || left || bottom || page.userUnit !== 1 || width < 100 || height < 100 || width > 2000 || height > 2000) {
      throw new LayoutError("The page orientation or dimensions do not match a supported statement layout.");
    }
    const [text, operators] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
    const items = [], unplacedText = [];
    let characters = 0;
    for (const item of text.items) {
      const value = item.str?.trim().replace(/\s+/g, " ");
      if (!value) continue;
      characters += value.length;
      if (value.includes("\uFFFD")) throw new LayoutError("The PDF contains text that could not be decoded.");
      const [a, b, c, d, x, y] = item.transform;
      if (![a, b, c, d, x, y, item.width].every(Number.isFinite) || item.width < 0) {
        throw new LayoutError("The PDF contains unsupported positioned text.");
      }
      // Italic glyphs can have a sheared outline while their baseline stays horizontal.
      if (a <= 0 || d <= 0 || a * d - b * c <= 0 || (Math.abs(b) > 0.001 && Math.abs(b / a) * item.width > 0.4)) {
        unplacedText.push(textBounds(x, y, a, b, c, d, item.width, height));
        continue;
      }
      const baseline = height - y;
      const font = text.styles?.[item.fontName];
      const ascent = font?.ascent > 0 && font.ascent <= 1.5 ? font.ascent : 0.8;
      const descent = font?.descent <= 0 && font.descent >= -0.5 ? font.descent : -0.2;
      items.push({ text: value, x, y: baseline, width: item.width,
        top: baseline - d * ascent, bottom: baseline - d * descent });
    }
    return { width, height, items, unplacedText, characters, paths: pagePaths(operators, ops, height) };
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

module.exports = { startFrame, readPage };

