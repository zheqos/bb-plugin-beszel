import { createServer } from "node:http";
import { once } from "node:events";
import { describe, expect, it } from "vitest";
import { BeszelClient } from "./lib/beszel-client.js";

const creds = {
  baseUrl: "https://hub.test",
  email: "test@example.test",
  password: "test",
};

describe("Beszel request lifecycle", () => {
  it("shares one password refresh across all four failed overview reads", async () => {
    let logins = 0;
    const client = new BeszelClient({
      fetchImpl: async (url, init) => {
        if (String(url).endsWith("auth-with-password")) {
          return Response.json({ token: ++logins === 1 ? "old" : "fresh" });
        }
        if (new Headers(init?.headers).get("authorization") === "Bearer old") {
          return new Response(null, { status: 401 });
        }
        return Response.json({ items: [{ id: "record" }] });
      },
    });
    const result = await client.fetchOverviewData(creds);
    expect(result.systems).toHaveLength(1);
    expect(result.alerts).toHaveLength(1);
    expect(logins).toBe(2); // initial login and one refresh
  });

  it("does not discard a new token on a late denial of the previous one", async () => {
    let logins = 0;
    let deny!: () => void;
    const delayed = new Promise<void>((resolve) => {
      deny = resolve;
    });
    const client = new BeszelClient({
      fetchImpl: async (url, init) => {
        if (String(url).endsWith("auth-with-password")) {
          return Response.json({ token: ++logins === 1 ? "old" : "fresh" });
        }
        if (new Headers(init?.headers).get("authorization") === "Bearer old") {
          if (String(url).includes("/alerts/")) await delayed;
          return new Response(null, { status: 401 });
        }
        return Response.json({ items: [] });
      },
    });
    const lateRead = client.listCollection(creds, "alerts", {});
    await client.listCollection(creds, "systems", {});
    deny();
    await lateRead;
    expect(logins).toBe(2);
  });

  it.each(["password", "static"])(
    "times out while reading a slow %s response body",
    async (mode) => {
      const server = createServer((_request, response) => {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.write("{");
        const end = setTimeout(
          () => response.end('"token":"value","items":[]}'),
          800,
        );
        response.once("close", () => clearTimeout(end));
      });
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Expected a local port");
      const baseUrl = "http://127.0.0.1:" + address.port;
      const identity =
        mode === "password" ? { ...creds, baseUrl } : { baseUrl, apiToken: "test" };
      const client = new BeszelClient({ timeoutMs: 200 });
      try {
        await expect(client.listCollection(identity, "systems", {})).rejects.toThrow(
          /timed out/i,
        );
      } finally {
        client.dispose();
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    },
  );

  it("does not cancel another caller's shared login", async () => {
    let logins = 0;
    let finish!: () => void;
    const client = new BeszelClient({
      fetchImpl: async (url, init) => {
        if (!String(url).endsWith("auth-with-password"))
          return Response.json({ items: [] });
        logins++;
        return new Promise<Response>((resolve, reject) => {
          finish = () => resolve(Response.json({ token: "fresh" }));
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        });
      },
    });
    const first = new AbortController();
    const firstRead = client.listCollection(creds, "systems", {}, first.signal);
    const other = client.listCollection(creds, "alerts", {});
    first.abort();
    finish();
    const results = await Promise.allSettled([firstRead, other]);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled"]);
    expect(logins).toBe(1);
  });

  it("aborts the login when the last caller leaves", async () => {
    const caller = new AbortController();
    let cancelled = false;
    const client = new BeszelClient({
      fetchImpl: (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => {
              cancelled = true;
              reject(new Error("aborted"));
            },
            { once: true },
          );
        }),
    });
    const read = client.listCollection(creds, "systems", {}, caller.signal);
    caller.abort();
    await expect(read).rejects.toThrow(/aborted/i);
    expect(cancelled).toBe(true);
  });
});
