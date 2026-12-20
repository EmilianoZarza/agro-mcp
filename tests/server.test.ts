import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";
import { FxClient } from "../src/clients/fx-client.js";
import { createAgroServer } from "../src/server.js";

describe("createAgroServer", () => {
  it("registers all 5 agro-mcp tools over MCP transport", async () => {
    const server = createAgroServer();
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const list = await client.listTools();
      const toolNames = list.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        "calc_spray_dose",
        "get_exchange_rates",
        "get_field_weather",
        "get_grain_prices",
        "search_senasa",
      ]);

      const calcResult = await client.callTool({
        name: "calc_spray_dose",
        arguments: {
          hectares: 120,
          dosePerHa: 2,
          containerSize: 20,
          containerUnit: "L",
          pricePerContainerUsd: 80,
        },
      });
      expect(calcResult.isError).toBeFalsy();
      const firstBlock = (calcResult.content as Array<{ type: string; text?: string }>)[0];
      expect(firstBlock?.type).toBe("text");
      const parsed = JSON.parse(firstBlock?.text ?? "{}") as {
        sealedContainers: number;
        totalCostUsd: number;
        costPerHaUsd: number;
      };
      expect(parsed.sealedContainers).toBe(12);
      expect(parsed.totalCostUsd).toBe(960);
      expect(parsed.costPerHaUsd).toBe(8);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });

  it("returns isError=true without crashing when an upstream HTTP client fails", async () => {
    const failingFetch = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const server = createAgroServer({
      fxClient: new FxClient({ fetchFn: failingFetch }),
    });
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      const result = await client.callTool({
        name: "get_exchange_rates",
        arguments: {},
      });
      expect(result.isError).toBe(true);
      const firstBlock = (result.content as Array<{ type: string; text?: string }>)[0];
      expect(firstBlock?.text).toContain("Error ejecutando get_exchange_rates");
      expect(firstBlock?.text).toContain("ECONNREFUSED");
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });
});
