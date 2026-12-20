import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorResponse, jsonResponse } from "./response.js";

export const CONTAINER_UNITS = ["L", "kg", "bolsa"] as const;
export type ContainerUnit = (typeof CONTAINER_UNITS)[number];

export const calcSprayDoseInputShape = {
  hectares: z
    .number()
    .positive()
    .describe("Superficie a tratar en hectáreas (> 0)."),
  dosePerHa: z
    .number()
    .positive()
    .describe("Dosis por hectárea en la misma unidad del envase (> 0)."),
  containerSize: z
    .number()
    .positive()
    .describe("Contenido neto por envase cerrado (> 0)."),
  containerUnit: z
    .enum(CONTAINER_UNITS)
    .describe("Unidad del envase: L, kg o bolsa."),
  pricePerContainerUsd: z
    .number()
    .nonnegative()
    .optional()
    .describe("Precio unitario opcional por envase cerrado en USD."),
};

export const calcSprayDoseInputSchema = z.object(calcSprayDoseInputShape);
export type CalcSprayDoseInput = z.infer<typeof calcSprayDoseInputSchema>;

export interface CalcSprayDoseResult {
  hectares: number;
  dosePerHa: number;
  containerSize: number;
  containerUnit: ContainerUnit;
  totalRequired: number;
  sealedContainers: number;
  totalPurchased: number;
  leftover: number;
  pricePerContainerUsd?: number;
  totalCostUsd?: number;
  costPerHaUsd?: number;
}

export function calculateSprayDose(input: CalcSprayDoseInput): CalcSprayDoseResult {
  const parsed = calcSprayDoseInputSchema.parse(input);
  const { hectares, dosePerHa, containerSize, containerUnit, pricePerContainerUsd } = parsed;

  const totalRequired = Number((hectares * dosePerHa).toFixed(6));
  const rawContainers = Number((totalRequired / containerSize).toFixed(9));
  const sealedContainers = Math.ceil(rawContainers);
  const totalPurchased = Number((sealedContainers * containerSize).toFixed(6));
  const leftover = Math.max(0, Number((totalPurchased - totalRequired).toFixed(6)));

  const result: CalcSprayDoseResult = {
    hectares,
    dosePerHa,
    containerSize,
    containerUnit,
    totalRequired,
    sealedContainers,
    totalPurchased,
    leftover,
  };

  if (pricePerContainerUsd !== undefined) {
    const totalCostUsd = Number((sealedContainers * pricePerContainerUsd).toFixed(2));
    const costPerHaUsd = Number((totalCostUsd / hectares).toFixed(2));
    result.pricePerContainerUsd = pricePerContainerUsd;
    result.totalCostUsd = totalCostUsd;
    result.costPerHaUsd = costPerHaUsd;
  }

  return result;
}

export function registerCalcSprayDoseTool(server: McpServer): void {
  server.registerTool(
    "calc_spray_dose",
    {
      title: "Calculadora de dosis y envases cerrados",
      description:
        "Calcula el total de producto requerido, redondea siempre hacia arriba (Math.ceil) a envases cerrados, informa sobrante y opcionalmente costo total y USD/ha.",
      inputSchema: calcSprayDoseInputShape,
    },
    async (args) => {
      try {
        const result = calculateSprayDose(args);
        return jsonResponse(result);
      } catch (error) {
        return errorResponse("calc_spray_dose", error);
      }
    },
  );
}
