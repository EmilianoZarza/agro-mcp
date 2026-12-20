# agro-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-violet.svg)](LICENSE)

Servidor **MCP (Model Context Protocol)** en TypeScript con datos del **agro argentino** para agentes de IA (Claude, Gemini, Cursor, Windsurf).

> 🚧 **Estado:** En planificación / scaffolding inicial.

## Qué problema resuelve

Hoy los agentes de IA responden preguntas del agro argentino con datos desactualizados o inventados. **`agro-mcp`** expone herramientas estructuradas y verificables en tiempo real:

- **`get_exchange_rates`** — cotizaciones de dólar relevantes para el agro (BNA, MEP, blue, mayorista) con caché TTL.
- **`get_field_weather`** — pronóstico por coordenadas de lote (Open-Meteo, sin API key) con bandera `sprayWindowOk` para pulverización.
- **`get_grain_prices`** — precios de referencia de granos (soja, maíz, trigo, girasol) en USD/ARS.
- **`search_senasa`** — búsqueda en un índice curado de fitosanitarios (principio activo, cultivos habilitados, banda toxicológica y carencia).
- **`calc_spray_dose`** — cálculo de dosis por hectárea, redondeo hacia arriba a envases cerrados y costo estimado USD/ha.

## Stack planificado

- **TypeScript** (strict) + `@modelcontextprotocol/sdk`
- **Zod** para validación de inputs/outputs
- **Vitest** para tests unitarios sin depender de red
- **tsup** + GitHub Actions para empaquetado y publicación en npm

## Roadmap

- [ ] Núcleo MCP + caché TTL + `calc_spray_dose` + `get_exchange_rates` + `get_field_weather`
- [ ] `search_senasa` (dataset curado) + `get_grain_prices`
- [ ] Suite de tests unitarios (≥ 15 tests) y CI en GitHub Actions
- [ ] README bilingüe (ES/EN) con configuración lista para Claude Desktop, Cursor y Gemini CLI
- [ ] Publicación `v0.1.0` en npm

## Estructura objetivo

```text
agro-mcp/
├── src/
│   ├── index.ts
│   ├── server.ts
│   ├── cache.ts
│   ├── clients/
│   └── tools/
├── data/
├── tests/
├── LICENSE
└── README.md
```

## Licencia

MIT © 2026 Emiliano Zarza
