# agro-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-violet.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/Protocol-MCP-000000.svg)](https://modelcontextprotocol.io/)

Servidor **MCP (Model Context Protocol)** en TypeScript con datos del **agro argentino** para agentes de IA (Claude Desktop, Cursor, Gemini CLI, Windsurf).

[English version below](#english)

---

## Arquitectura

```mermaid
flowchart LR
    A["Agente IA (Claude / Cursor / Gemini CLI)"] -->|stdio JSON-RPC| B["agro-mcp (McpServer)"]
    B --> C["TtlCache (en memoria)"]
    B --> D["DolarApi (/v1/dolares)"]
    B --> E["Open-Meteo (/v1/forecast)"]
    B --> F["GrainsClient (referencia + FX)"]
    B --> G["data/senasa-sample.json"]
    B --> H["calc_spray_dose (cálculo puro)"]
```

## Herramientas disponibles (v0.1.0)

| Tool | Qué hace | Inputs principales | Fuente / Caché |
|---|---|---|---|
| `get_exchange_rates` | Cotizaciones de dólar **oficial**, **MEP** (`bolsa`), **blue** y **mayorista** con spread vs oficial | `types?: ("oficial" \| "mep" \| "blue" \| "mayorista")[]` | DolarApi (TTL 5 min) |
| `get_field_weather` | Pronóstico por coordenadas y bandera `sprayWindowOk` (viento < 15 km/h, sin lluvia en próx. 3 h, temp < 28 °C, humedad > 45 %) | `latitude`, `longitude`, `days?` (1..7) | Open-Meteo sin API key (TTL 10 min) |
| `get_grain_prices` | Precios de referencia de **soja**, **maíz**, **trigo** y **girasol** en `USD/tn` o `ARS/tn` | `crop`, `currency?` (`USD` \| `ARS`) | Referencia cacheada documentada + endpoint opcional `AGRO_MCP_GRAINS_API_URL` |
| `search_senasa` | Búsqueda insensible a mayúsculas y tildes sobre fitosanitarios curados (principio activo, cultivos, banda toxicológica y carencia) | `query`, `crop?`, `limit?` | `data/senasa-sample.json` (local) |
| `calc_spray_dose` | Calcula dosis total, redondea **siempre hacia arriba** (`Math.ceil`) a envases cerrados, sobrante y costo opcional USD / USD/ha | `hectares`, `dosePerHa`, `containerSize`, `containerUnit`, `pricePerContainerUsd?` | Cálculo local determinístico |

> **Nota sobre precios de granos y SENASA:** `get_grain_prices` devuelve valores de referencia cacheados claramente etiquetados (`dataStatus: "cached_reference"`, `isLive: false`) porque no existe una API pública sin autenticación y estable de pizarra Rosario. Si contás con un endpoint propio, podés configurarlo con la variable de entorno `AGRO_MCP_GRAINS_API_URL`. Por su parte, `data/senasa-sample.json` es un subconjunto curado para referencia: verificá siempre el marbete oficial y el registro vigente de SENASA antes de aplicar.

---

## Guía rápida (30 segundos)

> **Estado v0.1.0:** Este paquete todavía **no fue publicado en npm**. Mientras tanto, ejecutalo desde el build local:

```bash
npm ci
npm run build
```

Cuando esté publicado en npm podrás usar directamente `npx -y @emilianozarza/agro-mcp`.

### Claude Desktop

Archivo: `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) o `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "agro-mcp": {
      "command": "npx",
      "args": ["-y", "@emilianozarza/agro-mcp"]
    }
  }
}
```

Alternativa local (antes de publicar en npm):

```json
{
  "mcpServers": {
    "agro-mcp": {
      "command": "node",
      "args": ["/RUTA/ABSOLUTA/A/agro-mcp/dist/index.js"]
    }
  }
}
```

### Cursor

Archivo: `.cursor/mcp.json` en la raíz del proyecto (o configuración global de MCP en Cursor):

```json
{
  "mcpServers": {
    "agro-mcp": {
      "command": "npx",
      "args": ["-y", "@emilianozarza/agro-mcp"]
    }
  }
}
```

### Gemini CLI

Archivo: `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "agro-mcp": {
      "command": "npx",
      "args": ["-y", "@emilianozarza/agro-mcp"]
    }
  }
}
```

### Despliegue en Vercel (MCP Streamable HTTP)

El repositorio incluye soporte listo para producción en Vercel mediante transporte **Streamable HTTP stateless** (`api/mcp.ts` y `api/health.ts` + `vercel.json` + landing en `public/index.html`):

- **`/`** — Landing page con documentación y snippet dinámico de conexión.
- **`POST /mcp`** — Endpoint MCP Streamable HTTP (`sessionIdGenerator: undefined`, `enableJsonResponse: true`, CORS habilitado).
- **`GET /health`** — Estado del servidor, versión y listado de herramientas.

Conectar un cliente MCP remoto:

```json
{
  "mcpServers": {
    "agro-mcp": {
      "url": "https://TU-PROYECTO.vercel.app/mcp"
    }
  }
}
```

Para desplegar: importá `EmilianoZarza/agro-mcp` (`main`) en Vercel o ejecutá `npx vercel --prod` con `VERCEL_TOKEN`. `vercel.json` incluye `data/**` en las funciones serverless para que `search_senasa` funcione en producción.

---

## Ejemplos de prompts

- *"¿Cómo están el dólar oficial, MEP, blue y mayorista hoy y cuál es la brecha contra el oficial?"*
- *"¿Puedo pulverizar hoy en Pergamino (-33.890, -60.573)? Revisá viento, lluvia en las próximas 3 horas, temperatura y humedad."*
- *"Buscá en SENASA herbicidas habilitados para maíz con glifosato o atrazina y decime su banda toxicológica y carencia."*
- *"Tengo que aplicar 2,1 L/ha en 120 ha con bidones de 20 L a USD 95 cada uno. ¿Cuántos bidones cerrados compro, cuánto sobra y cuál es el costo por hectárea?"*
- *"¿Cuál es el precio de referencia de la soja en USD/tn y en ARS/tn usando el dólar oficial?"*

## Desarrollo

```bash
npm ci              # instalar dependencias
npm run typecheck   # tsc --noEmit
npm test            # vitest run (sin llamadas reales a red)
npm run build       # tsup -> dist/index.js
```

## Roadmap

- [x] Núcleo MCP + caché TTL + `calc_spray_dose` + `get_exchange_rates` + `get_field_weather`
- [x] `search_senasa` (dataset curado) + `get_grain_prices` (con fallback cacheado documentado)
- [x] Suite de tests unitarios (≥ 15 tests) y CI en GitHub Actions
- [x] README bilingüe (ES/EN) con configuración lista para Claude Desktop, Cursor y Gemini CLI
- [ ] Publicación `v0.1.0` en npm

---

<a id="english"></a>

## English

**`agro-mcp`** is a TypeScript **Model Context Protocol (MCP)** server that gives AI agents (Claude Desktop, Cursor, Gemini CLI, Windsurf) structured, verifiable data for **Argentine agriculture** — with zero mandatory API keys.

### Available Tools (v0.1.0)

| Tool | Description | Key Inputs | Source / Cache |
|---|---|---|---|
| `get_exchange_rates` | Argentine FX rates (**oficial**, **MEP** / `bolsa`, **blue**, **mayorista**) with spread vs official rate | `types?: ("oficial" \| "mep" \| "blue" \| "mayorista")[]` | DolarApi (5-min TTL) |
| `get_field_weather` | Field weather forecast by lat/lon plus `sprayWindowOk` flag (wind < 15 km/h, no rain in next 3 h, temp < 28 °C, humidity > 45 %) | `latitude`, `longitude`, `days?` (1..7) | Open-Meteo, no API key (10-min TTL) |
| `get_grain_prices` | Reference prices for **soybean** (`soja`), **corn** (`maiz`), **wheat** (`trigo`), and **sunflower** (`girasol`) in `USD/tn` or `ARS/tn` | `crop`, `currency?` (`USD` \| `ARS`) | Documented cached reference + optional `AGRO_MCP_GRAINS_API_URL` |
| `search_senasa` | Case- and accent-insensitive search over curated phytosanitary products (active ingredient, allowed crops, toxicological band, waiting period) | `query`, `crop?`, `limit?` | `data/senasa-sample.json` (local) |
| `calc_spray_dose` | Calculates total required volume/weight, always rounds up (`Math.ceil`) to sealed containers, computes leftover, and optional total / per-hectare USD cost | `hectares`, `dosePerHa`, `containerSize`, `containerUnit`, `pricePerContainerUsd?` | Pure deterministic local math |

### Quick Setup

> **Note:** `v0.1.0` is not published to npm yet. Build locally with `npm ci && npm run build` and point your MCP client to `node /ABSOLUTE/PATH/TO/agro-mcp/dist/index.js`, or use `npx -y @emilianozarza/agro-mcp` once published.

Use the JSON snippets above for **Claude Desktop**, **Cursor** (`.cursor/mcp.json`), and **Gemini CLI** (`~/.gemini/settings.json`).

### Vercel Deployment (Streamable HTTP)

This repository is ready for Vercel production deployments using **stateless MCP Streamable HTTP** (`api/mcp.ts`, `api/health.ts`, `vercel.json`, and `public/index.html`):

- **`/`** — Static landing page with dynamic connection snippet.
- **`POST /mcp`** — Stateless MCP Streamable HTTP endpoint (`enableJsonResponse: true`, CORS enabled).
- **`GET /health`** — Server status, version, and registered tool names.

Connect any remote MCP client using your deployed URL (`https://YOUR-PROJECT.vercel.app/mcp`). Deploy by importing `EmilianoZarza/agro-mcp` (`main`) in the Vercel Dashboard or running `npx vercel --prod`. `vercel.json` bundles `data/**` so `search_senasa` works inside serverless functions.

### Example Prompts

- *"Check today's Argentine official, MEP, blue, and wholesale USD rates and the spread against official."*
- *"Is it safe to spray today in Pergamino (-33.890, -60.573)? Show wind, next 3 h rain, temperature, and humidity."*
- *"Search SENASA for herbicides approved for corn containing atrazine and show their waiting period and toxicity band."*
- *"Calculate how many sealed 20 L jugs I need for 120 ha at 2.1 L/ha, leftover volume, and USD/ha cost at USD 95 per jug."*
- *"What is the reference soybean price in USD/tn and ARS/tn?"*

### Data Disclaimer

- `get_grain_prices` returns documented cached reference values (`isLive: false`, `dataStatus: "cached_reference"`) unless you configure `AGRO_MCP_GRAINS_API_URL`.
- `data/senasa-sample.json` is a curated reference subset; always verify official SENASA registrations and product labels before application.

## Licencia / License

MIT © 2026 Emiliano Zarza
