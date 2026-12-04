(() => {
  "use strict";

  const maxPdfBytes = 25 * 1024 * 1024;
  const profiles = Object.freeze([
    Object.freeze({ id: "hdfc-bank-columns-v1", label: "HDFC Bank · Savings" }),
    Object.freeze({ id: "icici-savings-mode-columns-v1", label: "ICICI Bank · Savings (six columns)" }),
    Object.freeze({ id: "sbi-savings-columns-v1", label: "SBI · Savings" }),
    Object.freeze({ id: "hdfc-credit-card-billing-v1", label: "HDFC Bank · Credit Card" })
  ]);

  function start(file, profile, password, signal) {
    if (!isSecureContext || !crypto.subtle || file.size > maxPdfBytes
      || !profiles.some(item => item.id === profile) || password.length > 256) {
      return Promise.reject(new Error("Choose a supported PDF up to 25 MiB in a secure browser context."));
    }
    if (signal.aborted) return Promise.reject(new Error("Conversion cancelled."));
    return new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      frame.hidden = true;
      frame.setAttribute("sandbox", "allow-scripts");
      frame.srcdoc = MANIMAN_PDF_FRAME;
      let closed = false;
      let sent = false;
      const abort = () => finish("Conversion cancelled.");
      const timer = setTimeout(() => finish("Conversion took too long and was stopped."), 60_000);
      function finish(error, result) {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        removeEventListener("message", receive);
        frame.remove();
        password = "";
        if (error) reject(new Error(error));
        else resolve(result);
      }
      async function receive(event) {
        if (event.source !== frame.contentWindow || event.origin !== "null") return;
        const message = event.data;
        switch (message?.type) {
          case "ready":
            if (sent) return;
            sent = true;
            try {
              const bytes = await file.arrayBuffer();
              if (!closed) frame.contentWindow.postMessage({ type: "read", bytes, profile, password }, "*", [bytes]);
            } catch (_) {
              finish("The PDF could not be opened. Choose the file again.");
            } finally {
              password = "";
            }
            break;
          case "complete":
            if (!sent || message.value?.source?.profile !== profile) finish("The local conversion result could not be verified.");
            else finish(null, message.value);
            break;
          case "failed":
            finish(typeof message.message === "string" && message.message.length <= 200
              ? message.message : "The statement could not be read.");
            break;
          case "unavailable":
            finish("The isolated PDF reader could not start in this browser.");
            break;
        }
      }
      signal.addEventListener("abort", abort, { once: true });
      addEventListener("message", receive);
      document.body.append(frame);
    });
  }

  window.ManimanBrowserPdf = Object.freeze({ profiles, maxPdfBytes, start });
})();

