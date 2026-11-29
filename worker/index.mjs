import { DurableObject } from "cloudflare:workers";
import profile from "../services/statement_converter/profile.json" with { type: "json" };
import { conversionApi, JOB_MS, json, OVERALL_MS, readBounded } from "./conversion-api.mjs";

export default {
  fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (pathname.startsWith("/api/statements/")) return conversionApi(request, env);
    if (pathname.startsWith("/api/")) return new Response(null, { status: 404 });
    return env.ASSETS.fetch(request);
  }
};

export class StatementLimits extends DurableObject {
  fetch(request) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const path = new URL(request.url).pathname;
      const now = Date.now();
      const entries = (await this.ctx.storage.get("entries") || []).filter(item =>
        item.started + 60_000 > now || item.expires > now);
      if (path === "/release") {
        const id = await request.text();
        const entry = entries.find(item => item.requestId === id);
        if (entry) entry.expires = 0;
      } else if (path === "/reserve") {
        const { requestId, subject, ip } = await request.json();
        const active = entries.filter(item => item.expires > now);
        const recent = entries.filter(item => item.started + 60_000 > now);
        if (active.length >= 2 || active.some(item => item.subject === subject) ||
            recent.length >= 60 || recent.filter(item => item.subject === subject).length >= 6 ||
            recent.filter(item => item.ip === ip).length >= 12) return json({}, 429);
        entries.push({ requestId, subject, ip, started: now, expires: now + OVERALL_MS + 30_000 });
      } else {
        return json({}, 404);
      }
      await this.save(entries);
      return json({});
    });
  }

  async save(entries) {
    if (!entries.length) {
      await this.ctx.storage.delete("entries");
      await this.ctx.storage.deleteAlarm();
      return;
    }
    await this.ctx.storage.put("entries", entries);
    await this.ctx.storage.setAlarm(Math.min(...entries.map(item => Math.max(item.started + 60_000, item.expires))));
  }

  alarm() {
    return this.ctx.blockConcurrencyWhile(async () => {
      const now = Date.now();
      const entries = await this.ctx.storage.get("entries") || [];
      await this.save(entries.filter(item => Math.max(item.started + 60_000, item.expires) > now));
    });
  }
}

export class StatementJob extends DurableObject {
  async fetch(request) {
    if (request.method !== "POST" || new URL(request.url).pathname !== "/convert" || this.started) {
      return json({ code: "unavailable" }, 503);
    }
    this.started = true;
    const container = this.ctx.container;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(JOB_MS)]);
    let response;
    let startRequested = false;
    try {
      await this.ctx.storage.setAlarm(Date.now() + JOB_MS + 2_000);
      signal.throwIfAborted();
      startRequested = true;
      container.start({ image: container.images.base, instance: "basic", enableInternet: false });
      await container.setInactivityTimeout(JOB_MS + 2_000);
      const port = container.getTcpPort(8080);
      await waitForPort(port, signal);

      const upstream = await port.fetch(new Request(request, { signal }));
      const bytes = await readBounded(upstream.body, profile.maxResultBytes, signal, new Error("Result limit"));
      response = new Response(bytes, {
        status: upstream.status,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
      });
    } catch {
      response = signal.aborted ? json({ code: "timeout" }, 504) : json({ code: "unavailable" }, 503);
    } finally {
      if (startRequested) await container.destroy();
      await this.ctx.storage.deleteAlarm();
    }
    response.headers.set("X-Maniman-Job-Closed", "true");
    return response;
  }

  async alarm() {
    await this.ctx.container.destroy();
  }
}

async function waitForPort(port, signal) {
  while (!signal.aborted) {
    try {
      const ready = await port.fetch("http://container/ready", { signal });
      await ready.body?.cancel();
      if (ready.ok) return;
    } catch {
      signal.throwIfAborted();
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  signal.throwIfAborted();
}
