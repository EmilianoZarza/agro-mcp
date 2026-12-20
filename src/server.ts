import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FxClient } from "./clients/fx-client.js";
import { GrainsClient } from "./clients/grains-client.js";
import { SenasaIndex } from "./clients/senasa-index.js";
import { WeatherClient } from "./clients/weather-client.js";
import { registerCalcSprayDoseTool } from "./tools/calc-spray-dose.js";
import { registerGetExchangeRatesTool } from "./tools/get-exchange-rates.js";
import { registerGetFieldWeatherTool } from "./tools/get-field-weather.js";
import { registerGetGrainPricesTool } from "./tools/get-grain-prices.js";
import { registerSearchSenasaTool } from "./tools/search-senasa.js";

export const SERVER_NAME = "agro-mcp";
export const SERVER_VERSION = "0.1.0";

export interface AgroServerDeps {
  fxClient?: FxClient;
  weatherClient?: WeatherClient;
  grainsClient?: GrainsClient;
  senasaIndex?: SenasaIndex;
}

export function createAgroServer(deps: AgroServerDeps = {}): McpServer {
  const fxClient = deps.fxClient ?? new FxClient();
  const weatherClient = deps.weatherClient ?? new WeatherClient();
  const grainsClient = deps.grainsClient ?? new GrainsClient({ fxClient });
  const senasaIndex = deps.senasaIndex ?? new SenasaIndex();

  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  registerGetExchangeRatesTool(server, fxClient);
  registerGetFieldWeatherTool(server, weatherClient);
  registerGetGrainPricesTool(server, grainsClient);
  registerSearchSenasaTool(server, senasaIndex);
  registerCalcSprayDoseTool(server);

  return server;
}
