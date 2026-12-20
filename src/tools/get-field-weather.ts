import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { WeatherClient } from "../clients/weather-client.js";
import { errorResponse, jsonResponse } from "./response.js";

export const getFieldWeatherInputShape = {
  latitude: z
    .number()
    .min(-90)
    .max(90)
    .describe("Latitud del lote en grados decimales (ej. -33.890 para Pergamino)."),
  longitude: z
    .number()
    .min(-180)
    .max(180)
    .describe("Longitud del lote en grados decimales (ej. -60.573 para Pergamino)."),
  days: z
    .number()
    .int()
    .min(1)
    .max(7)
    .optional()
    .default(3)
    .describe("Cantidad de días de pronóstico (1 a 7). Por defecto: 3."),
};

export const getFieldWeatherInputSchema = z.object(getFieldWeatherInputShape);
export type GetFieldWeatherInput = z.infer<typeof getFieldWeatherInputSchema>;

export function registerGetFieldWeatherTool(server: McpServer, weatherClient: WeatherClient): void {
  server.registerTool(
    "get_field_weather",
    {
      title: "Clima y ventana de pulverización por lote",
      description:
        "Consulta pronóstico en tiempo real desde Open-Meteo (sin API key) para latitud/longitud y evalúa sprayWindowOk (viento < 15 km/h, sin lluvia en próximas 3 h, temp < 28 °C, humedad > 45 %).",
      inputSchema: getFieldWeatherInputShape,
    },
    async (args) => {
      try {
        const result = await weatherClient.getFieldWeather(args.latitude, args.longitude, args.days);
        return jsonResponse(result);
      } catch (error) {
        return errorResponse("get_field_weather", error);
      }
    },
  );
}
