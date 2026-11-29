import contract from "../lib/statement-contract.js";
import profile from "../services/statement_converter/profile.json" with { type: "json" };

const BASE = "/api/statements";
export const OVERALL_MS = 90_000;
export const JOB_MS = 45_000;
const messages = {
  invalid_request: "Choose one PDF and try again.",
  sign_in: "Sign in again to convert your statement.",
  forbidden: "This request cannot access statement conversion.",
  unavailable: "PDF conversion is temporarily unavailable. You can still import statement JSON.",
  unsupported_profile: "This statement does not match the supported HDFC Bank Savings layout.",
  not_pdf: "Choose a PDF file.",
  input_limit: "This upload exceeds the conversion size limit.",
  output_limit: "This statement exceeds the conversion result limit.",
  pdf_open_failed: "The PDF could not be opened. Check the file and its password.",
  extraction_failed: "The statement could not be fully verified. Check the PDF or convert it locally.",
  quota: "Too many conversion requests. Wait a minute and try again.",
  timeout: "Conversion timed out. Select the file again to retry.",
  failed: "Conversion failed. Try again or import statement JSON."
};

export function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export async function readBounded(stream, maxBytes, signal, limitError) {
  if (!stream) throw new ApiError(400, "invalid_request");
  signal.throwIfAborted();
  const reader = stream.getReader();
  const chunks = [];
  let length = 0;
  let complete = false;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", abort, { once: true });
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) throw limitError;
      chunks.push(value);
    }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    complete = true;
    return body;
  } finally {
    signal.removeEventListener("abort", abort);
    if (!complete) abort();
    reader.releaseLock();
  }
}

const decode = bytes => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

async function getSubject(request, env, signal, fetchAuth) {
  const authorization = request.headers.get("Authorization") || "";
  if (!/^Bearer [\w.-]{1,4096}$/.test(authorization)) throw new ApiError(401, "sign_in");
  let response;
  try {
    const project = new URL(env.SUPABASE_URL);
    if (project.protocol !== "https:" || project.username || project.password ||
        !/^sb_publishable_[\w-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY || "")) throw new Error();
    response = await fetchAuth(new URL("/auth/v1/user", project), {
      headers: { authorization, apikey: env.SUPABASE_PUBLISHABLE_KEY },
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)])
    });
  } catch {
    throw new ApiError(503, "unavailable");
  }
  if ([401, 403].includes(response.status)) throw new ApiError(401, "sign_in");
  if (!response.ok) throw new ApiError(503, "unavailable");
  const user = decode(await readBounded(response.body, 64 * 1024, signal, new ApiError(503, "unavailable")));
  if (user.role !== "authenticated" || user.is_anonymous || !/^[0-9a-f-]{36}$/i.test(user.id || "")) {
    throw new ApiError(403, "forbidden");
  }
  return user.id;
}

async function subjectKey(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function verifyResult(document) {
  const validation = contract.validateStatementDocument(document);
  if (!validation.valid || document.source.profile !== profile.id ||
      document.source.extractionMethod !== "pdf_text" || document.source.pageCount > profile.maxPages ||
      document.statements.length !== 1) throw new ApiError(502, "failed");
  const section = document.statements[0];
  const issues = [...document.issues, ...(section.extraction?.issues || []),
    ...section.transactions.flatMap(row => row.issues || [])];
  if (section.extraction?.status !== "complete" || section.extraction.excludedRows?.length ||
      !section.transactions.length || issues.some(issue => issue.severity === "error")) {
    throw new ApiError(422, "extraction_failed");
  }
}

export async function conversionApi(request, env, fetchAuth = fetch) {
  const requestId = crypto.randomUUID();
  const url = new URL(request.url);
  const overall = AbortSignal.any([request.signal, AbortSignal.timeout(OVERALL_MS)]);
  let phaseSignal = overall;
  try {
    if (env.STATEMENT_CONVERSION_ENABLED !== "true") throw new ApiError(503, "unavailable");
    if (request.headers.has("Origin") && request.headers.get("Origin") !== url.origin) throw new ApiError(403, "forbidden");
    if (url.search) throw new ApiError(400, "invalid_request");
    const profiles = url.pathname === BASE + "/profiles" && request.method === "GET";
    if (!profiles && (url.pathname !== BASE + "/convert" || request.method !== "POST")) {
      throw new ApiError(404, "invalid_request");
    }
    const subject = await getSubject(request, env, overall, fetchAuth);
    if (profiles) return json({ profiles: [profile] });
    if (request.headers.get("X-Maniman-Profile") !== profile.id) throw new ApiError(422, "unsupported_profile");
    const type = request.headers.get("Content-Type") || "";
    if (type.length > 256 || !/^multipart\/form-data;\s*boundary=[a-zA-Z0-9'()+_,./:=?-]{1,70}$/i.test(type)) {
      throw new ApiError(415, "invalid_request");
    }
    if (request.headers.has("Content-Encoding")) throw new ApiError(415, "invalid_request");
    const declared = request.headers.get("Content-Length");
    if (declared !== null && !/^\d{1,10}$/.test(declared)) throw new ApiError(400, "invalid_request");
    if (Number(declared) > profile.maxRequestBytes) throw new ApiError(413, "input_limit");

    const limiter = env.STATEMENT_LIMITS.getByName("v1");
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const quota = await limiter.fetch("https://limits/reserve", {
      method: "POST", body: JSON.stringify({ requestId, subject: await subjectKey(subject), ip: await subjectKey(ip) })
    });
    if (quota.status === 429) throw new ApiError(429, "quota");
    if (!quota.ok) throw new ApiError(503, "unavailable");

    let release = true;
    try {
      phaseSignal = AbortSignal.any([overall, AbortSignal.timeout(30_000)]);
      const body = await readBounded(request.body, profile.maxRequestBytes, phaseSignal, new ApiError(413, "input_limit"));
      if (declared !== null && Number(declared) !== body.length) throw new ApiError(400, "invalid_request");
      phaseSignal = AbortSignal.any([overall, AbortSignal.timeout(JOB_MS + 5_000)]);
      phaseSignal.throwIfAborted();
      const worker = env.STATEMENT_JOBS.get(env.STATEMENT_JOBS.newUniqueId());
      release = false;
      const result = await worker.fetch("https://job/convert", {
        method: "POST", body, signal: phaseSignal,
        headers: { "Content-Type": type, "Content-Length": String(body.length), "X-Maniman-Profile": profile.id }
      });
      // Only the trusted supervisor can confirm destruction before releasing a slot.
      release = result.headers.get("X-Maniman-Job-Closed") === "true";
      if (!release) throw new ApiError(503, "unavailable");
      const bytes = await readBounded(result.body, profile.maxResultBytes, phaseSignal, new ApiError(502, "failed"));
      const document = decode(bytes);
      if (!result.ok) {
        const code = ({ 400: ["invalid_request"], 413: ["input_limit"], 415: ["not_pdf"],
          422: ["unsupported_profile", "pdf_open_failed", "extraction_failed", "output_limit"],
          504: ["timeout"], 503: ["unavailable"] })[result.status]?.includes(document?.code) ? document.code : "failed";
        throw new ApiError(code === "failed" ? 502 : result.status, code);
      }
      verifyResult(document);
      return json(document);
    } finally {
      if (release) await limiter.fetch("https://limits/release", { method: "POST", body: requestId }).catch(() => {});
    }
  } catch (error) {
    const failure = phaseSignal.aborted ? new ApiError(504, "timeout")
      : error instanceof ApiError ? error : new ApiError(500, "failed");
    return json({ error: { code: failure.code, message: messages[failure.code] }, requestId }, failure.status);
  }
}
