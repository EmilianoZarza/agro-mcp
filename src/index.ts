#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAgroServer } from "./server.js";

async function main(): Promise<void> {
  const server = createAgroServer();
  const transport = new StdioServerTransport();

  const shutdown = async (signal: string): Promise<void> => {
    console.error(`[agro-mcp] Recibida señal ${signal}, cerrando servidor...`);
    try {
      await server.close();
    } catch (error) {
      console.error("[agro-mcp] Error al cerrar el servidor:", error);
    } finally {
      process.exit(0);
    }
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  await server.connect(transport);
  console.error("[agro-mcp] Servidor MCP v0.1.0 iniciado por stdio.");
}

main().catch((error: unknown) => {
  console.error("[agro-mcp] Error fatal al iniciar:", error);
  process.exit(1);
});
