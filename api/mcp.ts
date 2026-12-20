import { CORS_HEADERS, createMcpHttpHandler } from "../src/http-handler.js";

let handler: ((request: Request) => Promise<Response>) | undefined;

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      if (!handler) {
        handler = createMcpHttpHandler();
      }
      return await handler(request);
    } catch (error) {
      console.error("[agro-mcp] Unhandled error in /api/mcp:", error);
      const detail = error instanceof Error ? error.message : String(error);
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: `Internal server error: ${detail}`,
          },
          id: null,
        }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json",
            ...CORS_HEADERS,
          },
        },
      );
    }
  },
};
