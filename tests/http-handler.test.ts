import { describe, expect, it } from "vitest";
import healthHandler from "../api/health.js";
import mcpHandler from "../api/mcp.js";
import { AGRO_TOOL_NAMES, createHealthResponse, createMcpHttpHandler } from "../src/http-handler.js";

function mcpPostRequest(body: unknown): Request {
  return new Request("https://agro-mcp.example.com/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
}

describe("MCP Streamable HTTP handler", () => {
  it("responds 204 with CORS headers on OPTIONS preflight", async () => {
    const handler = createMcpHttpHandler();
    const res = await handler(new Request("https://agro-mcp.example.com/mcp", { method: "OPTIONS" }));

    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-methods")).toContain("POST");
  });

  it("responds 405 with Allow header on GET and DELETE in stateless mode", async () => {
    const handler = createMcpHttpHandler();

    for (const method of ["GET", "DELETE"]) {
      const res = await handler(new Request("https://agro-mcp.example.com/mcp", { method }));
      expect(res.status).toBe(405);
      expect(res.headers.get("allow")).toBe("POST, OPTIONS");
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      const body = (await res.json()) as { error?: { code?: number } };
      expect(body.error?.code).toBe(-32000);
    }
  });

  it("handles MCP initialize over POST and returns serverInfo with CORS headers", async () => {
    const handler = createMcpHttpHandler();
    const res = await handler(
      mcpPostRequest({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "http-test", version: "1.0.0" },
        },
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as {
      result?: { serverInfo?: { name: string; version: string } };
    };
    expect(body.result?.serverInfo).toEqual({
      name: "agro-mcp",
      version: "0.1.0",
    });
  });

  it("returns all 5 tools on tools/list", async () => {
    const handler = createMcpHttpHandler();
    const res = await handler(
      mcpPostRequest({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result?: { tools?: Array<{ name: string }> };
    };
    const names = (body.result?.tools ?? []).map((t) => t.name).sort();
    expect(names).toEqual([...AGRO_TOOL_NAMES].sort());
  });

  it("handles sequential stateless tools/call requests without transport reuse errors", async () => {
    const handler = createMcpHttpHandler();

    const firstRes = await handler(
      mcpPostRequest({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "calc_spray_dose",
          arguments: {
            hectares: 120,
            dosePerHa: 2,
            containerSize: 20,
            containerUnit: "L",
            pricePerContainerUsd: 80,
          },
        },
      }),
    );
    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as {
      result?: { content?: Array<{ type: string; text: string }> };
    };
    const firstParsed = JSON.parse(firstBody.result?.content?.[0]?.text ?? "{}") as {
      sealedContainers: number;
      totalCostUsd: number;
    };
    expect(firstParsed.sealedContainers).toBe(12);
    expect(firstParsed.totalCostUsd).toBe(960);

    const secondRes = await handler(
      mcpPostRequest({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: {
          name: "calc_spray_dose",
          arguments: {
            hectares: 50,
            dosePerHa: 1.5,
            containerSize: 10,
            containerUnit: "kg",
          },
        },
      }),
    );
    expect(secondRes.status).toBe(200);
    const secondBody = (await secondRes.json()) as {
      result?: { content?: Array<{ type: string; text: string }> };
    };
    const secondParsed = JSON.parse(secondBody.result?.content?.[0]?.text ?? "{}") as {
      sealedContainers: number;
      leftover: number;
    };
    expect(secondParsed.sealedContainers).toBe(8);
    expect(secondParsed.leftover).toBe(5);
  });

  it("createHealthResponse returns 200 JSON with status ok and all tool names", async () => {
    const res = createHealthResponse();
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as {
      status: string;
      name: string;
      version: string;
      transport: string;
      mode: string;
      endpoint: string;
      tools: string[];
    };
    expect(body.status).toBe("ok");
    expect(body.name).toBe("agro-mcp");
    expect(body.version).toBe("0.1.0");
    expect(body.transport).toBe("streamable-http");
    expect(body.mode).toBe("stateless");
    expect(body.endpoint).toBe("/mcp");
    expect(body.tools).toEqual([...AGRO_TOOL_NAMES]);
  });

  it("api/health.ts standalone fetch handler responds 200 OK with CORS", async () => {
    const res = healthHandler.fetch(new Request("https://agro-mcp.example.com/health"));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as { status: string; tools: string[] };
    expect(body.status).toBe("ok");
    expect(body.tools).toEqual([...AGRO_TOOL_NAMES]);
  });

  it("api/mcp.ts fetch handler handles initialize and bundled search_senasa call", async () => {
    const initRes = await mcpHandler.fetch(
      mcpPostRequest({
        jsonrpc: "2.0",
        id: 10,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "vercel-test", version: "1.0.0" },
        },
      }),
    );
    expect(initRes.status).toBe(200);

    const searchRes = await mcpHandler.fetch(
      mcpPostRequest({
        jsonrpc: "2.0",
        id: 11,
        method: "tools/call",
        params: {
          name: "search_senasa",
          arguments: { query: "glifosato" },
        },
      }),
    );
    expect(searchRes.status).toBe(200);
    const searchBody = (await searchRes.json()) as {
      result?: { content?: Array<{ type: string; text: string }> };
    };
    const parsed = JSON.parse(searchBody.result?.content?.[0]?.text ?? "{}") as {
      returnedCount: number;
      results: Array<{ nombreComercial: string }>;
    };
    expect(parsed.returnedCount).toBeGreaterThan(0);
    expect(parsed.results[0]?.nombreComercial).toBe("Roundup Full II");
  });
});
