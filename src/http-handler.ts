import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { FxClient } from "./clients/fx-client.js";
import { GrainsClient } from "./clients/grains-client.js";
import { SenasaIndex } from "./clients/senasa-index.js";
import { WeatherClient } from "./clients/weather-client.js";
import { createAgroServer, SERVER_NAME, SERVER_VERSION, type AgroServerDeps } from "./server.js";

export const AGRO_TOOL_NAMES = [
  "get_exchange_rates",
  "get_field_weather",
  "get_grain_prices",
  "search_senasa",
  "calc_spray_dose",
] as const;

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonErrorResponse(status: number, code: number, message: string, extraHeaders?: Record<string, string>): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      error: { code, message },
      id: null,
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
        ...extraHeaders,
      },
    },
  );
}

export function createHealthResponse(): Response {
  return new Response(
    JSON.stringify({
      status: "ok",
      name: SERVER_NAME,
      version: SERVER_VERSION,
      transport: "streamable-http",
      mode: "stateless",
      endpoint: "/mcp",
      tools: AGRO_TOOL_NAMES,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
      },
    },
  );
}

export function createMcpHttpHandler(deps: AgroServerDeps = {}): (request: Request) => Promise<Response> {
  // Share client instances so in-memory TTL caches survive across warm invocations.
  const fxClient = deps.fxClient ?? new FxClient();
  const weatherClient = deps.weatherClient ?? new WeatherClient();
  const grainsClient = deps.grainsClient ?? new GrainsClient({ fxClient });
  const senasaIndex = deps.senasaIndex ?? new SenasaIndex();

  const sharedDeps: AgroServerDeps = {
    fxClient,
    weatherClient,
    grainsClient,
    senasaIndex,
  };

  return async (request: Request): Promise<Response> => {
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    if (method !== "POST") {
      return jsonErrorResponse(
        405,
        -32000,
        "Method not allowed. Use POST /mcp with MCP Streamable HTTP (stateless mode).",
        { Allow: "POST, OPTIONS" },
      );
    }

    const server = createAgroServer(sharedDeps);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request);
      return withCors(response);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return jsonErrorResponse(500, -32603, `Internal server error: ${detail}`);
    } finally {
      try {
        await transport.close();
      } catch {
        // Ignore transport close errors after handling request
      }
      try {
        await server.close();
      } catch {
        // Ignore server close errors after handling request
      }
    }
  };
}
