import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { GRAIN_CROPS, GRAIN_CURRENCIES, type GrainsClient } from "../clients/grains-client.js";
import { errorResponse, jsonResponse } from "./response.js";

export const getGrainPricesInputShape = {
  crop: z
    .enum(GRAIN_CROPS)
    .describe("Cultivo a consultar: soja, maiz, trigo o girasol."),
  currency: z
    .enum(GRAIN_CURRENCIES)
    .optional()
    .default("USD")
    .describe("Moneda de salida: USD o ARS (convierte usando dólar oficial con fallback documentado)."),
};

export const getGrainPricesInputSchema = z.object(getGrainPricesInputShape);
export type GetGrainPricesInput = z.infer<typeof getGrainPricesInputSchema>;

export function registerGetGrainPricesTool(server: McpServer, grainsClient: GrainsClient): void {
  server.registerTool(
    "get_grain_prices",
    {
      title: "Precios de referencia de granos",
      description:
        "Devuelve precios de referencia de soja, maíz, trigo y girasol en USD/tn o ARS/tn, indicando fuente, fecha y si el dato es en vivo o referencia cacheada.",
      inputSchema: getGrainPricesInputShape,
    },
    async (args) => {
      try {
        const result = await grainsClient.getGrainPrice(args.crop, args.currency);
        return jsonResponse(result);
      } catch (error) {
        return errorResponse("get_grain_prices", error);
      }
    },
  );
}
