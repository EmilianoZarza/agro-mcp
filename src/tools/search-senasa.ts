import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { SenasaIndex } from "../clients/senasa-index.js";
import { errorResponse, jsonResponse } from "./response.js";

export const searchSenasaInputShape = {
  query: z
    .string()
    .trim()
    .min(1)
    .describe("Nombre comercial, principio activo, clase de uso o número de registro SENASA."),
  crop: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Filtro opcional por cultivo habilitado (ej. soja, maíz, trigo, girasol)."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .default(10)
    .describe("Cantidad máxima de resultados a devolver (1 a 50). Por defecto: 10."),
};

export const searchSenasaInputSchema = z.object(searchSenasaInputShape);
export type SearchSenasaInput = z.infer<typeof searchSenasaInputSchema>;

export function registerSearchSenasaTool(server: McpServer, senasaIndex: SenasaIndex): void {
  server.registerTool(
    "search_senasa",
    {
      title: "Búsqueda en índice curado SENASA",
      description:
        "Busca fitosanitarios en el dataset curado local (data/senasa-sample.json) por nombre comercial o principio activo, con concentración, cultivos habilitados, banda toxicológica y carencia.",
      inputSchema: searchSenasaInputShape,
    },
    async (args) => {
      try {
        const result = senasaIndex.search({
          query: args.query,
          crop: args.crop,
          limit: args.limit,
        });
        return jsonResponse(result);
      } catch (error) {
        return errorResponse("search_senasa", error);
      }
    },
  );
}
