import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { FX_TYPES, type FxClient } from "../clients/fx-client.js";
import { errorResponse, jsonResponse } from "./response.js";

export const getExchangeRatesInputShape = {
  types: z
    .array(z.enum(FX_TYPES))
    .optional()
    .describe("Tipos de dólar a consultar (oficial, mep, blue, mayorista). Si se omite, devuelve los cuatro."),
};

export const getExchangeRatesInputSchema = z.object(getExchangeRatesInputShape);
export type GetExchangeRatesInput = z.infer<typeof getExchangeRatesInputSchema>;

export function registerGetExchangeRatesTool(server: McpServer, fxClient: FxClient): void {
  server.registerTool(
    "get_exchange_rates",
    {
      title: "Cotizaciones del dólar en Argentina",
      description:
        "Obtiene cotizaciones de dólar oficial, MEP (bolsa), blue y mayorista desde DolarApi con caché TTL de 5 minutos y cálculo de spread vs dólar oficial.",
      inputSchema: getExchangeRatesInputShape,
    },
    async (args) => {
      try {
        const result = await fxClient.getExchangeRates(args.types);
        return jsonResponse(result);
      } catch (error) {
        return errorResponse("get_exchange_rates", error);
      }
    },
  );
}
