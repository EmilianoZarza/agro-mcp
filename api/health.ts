const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept",
};

const TOOL_NAMES = [
  "get_exchange_rates",
  "get_field_weather",
  "get_grain_prices",
  "search_senasa",
  "calc_spray_dose",
] as const;

export default {
  fetch(request: Request): Response {
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    if (method !== "GET") {
      return new Response(
        JSON.stringify({
          status: "error",
          message: "Method not allowed. Use GET /health.",
        }),
        {
          status: 405,
          headers: {
            "Content-Type": "application/json",
            Allow: "GET, OPTIONS",
            ...CORS_HEADERS,
          },
        },
      );
    }

    return new Response(
      JSON.stringify({
        status: "ok",
        name: "agro-mcp",
        version: "0.1.0",
        transport: "streamable-http",
        mode: "stateless",
        endpoint: "/mcp",
        tools: TOOL_NAMES,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          ...CORS_HEADERS,
        },
      },
    );
  },
};
