import { createFakePluginHost } from "@get-bb/plugin-sdk/testing";
import { expect, it } from "vitest";
import { createBeszelPlugin } from "./server.js";

it("distinguishes a failed optional collection from an empty list", async () => {
  const { bb, harness } = createFakePluginHost({
    pluginId: "beszel",
    settings: { beszelUrl: "https://hub.test", apiToken: "test" },
  });
  try {
    let available = false;
    await createBeszelPlugin({
      clientOptions: {
        fetchImpl: async (input) => {
          const path = new URL(String(input)).pathname;
          if (path.includes("/systems/")) {
            return Response.json({
              items: [{ id: "sys1", name: "NAS", status: "up" }],
            });
          }
          if (!available && /\/(alerts|systemd_services)\//.test(path)) {
            return new Response(null, { status: 503 });
          }
          return Response.json({ items: [] });
        },
      },
    })(bb);
    const { callRpc } = harness.behavior;
    expect(await callRpc("overview", null)).toMatchObject({
      systems: [{ name: "NAS" }],
      unavailable: ["alerts"],
    });
    expect(await callRpc("system_detail", { systemId: "sys1" })).toMatchObject({
      unavailable: ["services"],
      containers: [],
    });
    available = true;
    expect(await callRpc("overview", null)).toMatchObject({
      alerts: [],
      unavailable: [],
    });
    expect(await callRpc("system_detail", { systemId: "sys1" })).toMatchObject({
      services: [],
      unavailable: [],
    });
  } finally {
    await harness.lifecycle.dispose();
  }
});
