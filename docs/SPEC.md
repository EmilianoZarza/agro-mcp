# Proyecto 1: `agro-mcp` — Servidor MCP con datos del agro argentino

> **Objetivo en tu perfil:** Demostrar ingeniería de **IA agéntica** (protocolo MCP), TypeScript estricto, consumo de APIs con caché, tests y publicación **open source en npm**. Es el proyecto más corto y con mayor potencial de ganar estrellas ⭐ y visibilidad en LinkedIn.

---

## 1. Qué problema resuelve

Hoy cualquier agente de IA (Claude, Gemini, Cursor, Windsurf, ChatGPT con MCP) responde preguntas del agro argentino con datos desactualizados o inventados.

**`agro-mcp`** expone herramientas estructuradas y verificables que cualquier agente puede invocar en tiempo real:
- cotizaciones de dólar relevantes para el agro (BNA, MEP, blue, mayorista),
- precios de referencia de granos (pizarra Rosario / futuros),
- clima y pronóstico por coordenadas de lote (lluvia, viento, humedad, ΔT para pulverización),
- búsqueda en el registro de fitosanitarios de SENASA (principio activo, cultivo habilitado, carencia),
- conversor y calculadora de dosis por hectárea y redondeo a envases cerrados.

---

## 2. Stack técnico

| Capa | Tecnología | Motivo |
|---|---|---|
| Lenguaje | TypeScript (strict) | Consistencia con tu stack y tipado de esquemas |
| Protocolo | `@modelcontextprotocol/sdk` | SDK oficial de MCP (stdio + Streamable HTTP) |
| Validación | `zod` | Validación de inputs/outputs de cada tool |
| Tests | `vitest` + mocks HTTP (`msw` o `vi.fn`) | Tests rápidos sin depender de APIs externas |
| Build / Release | `tsup` + GitHub Actions → npm | Empaquetado ESM limpio y publicación automática |
| Caché | Caché en memoria con TTL configurable | Evita rate limits y acelera respuestas |

---

## 3. Arquitectura de carpetas

```text
agro-mcp/
├── .github/workflows/
│   ├── ci.yml                # lint + typecheck + test + build
│   └── release.yml           # publish a npm al pushear tag v*
├── src/
│   ├── index.ts              # entrypoint bin (#!/usr/bin/env node)
│   ├── server.ts             # creación del McpServer y registro de tools
│   ├── cache.ts              # caché TTL simple en memoria
│   ├── clients/
│   │   ├── fx-client.ts      # dólar BNA / MEP / blue / mayorista
│   │   ├── weather-client.ts # Open-Meteo (sin API key)
│   │   ├── grains-client.ts  # precios de granos (con fallback/seed)
│   │   └── senasa-index.ts   # índice local JSON de fitosanitarios
│   └── tools/
│       ├── get-exchange-rates.ts
│       ├── get-field-weather.ts
│       ├── get-grain-prices.ts
│       ├── search-senasa.ts
│       └── calc-spray-dose.ts
├── data/
│   └── senasa-sample.json    # dataset curado + script para actualizarlo
├── tests/
│   ├── cache.test.ts
│   ├── calc-spray-dose.test.ts
│   ├── search-senasa.test.ts
│   └── weather-client.test.ts
├── package.json
├── tsconfig.json
├── LICENSE                   # MIT
└── README.md                 # instalación en Claude/Cursor/Gemini en 1 min
```

---

## 4. Contrato de las 5 herramientas (tools)

### `get_exchange_rates`
- **Input:** `{ types?: Array<"oficial" | "mep" | "blue" | "mayorista"> }`
- **Output:** compra, venta, spread vs oficial y timestamp de cada cotización.
- **Fuente recomendada:** API pública de DolarApi (`dolarapi.com/v1/dolares`) con TTL de 5 min.

### `get_field_weather`
- **Input:** `{ latitude: number, longitude: number, days?: 1..7 }`
- **Output:** temperatura, lluvia esperada (mm), viento (km/h), humedad relativa y una bandera `sprayWindowOk` (ejemplo: viento < 15 km/h, sin lluvia en próximas 3 h, temperatura < 28 °C, humedad > 45 %).
- **Fuente recomendada:** Open-Meteo (gratis, sin API key).

### `get_grain_prices`
- **Input:** `{ crop: "soja" | "maiz" | "trigo" | "girasol", currency?: "USD" | "ARS" }`
- **Output:** precio de referencia, fuente, fecha y aclaración si es dato en vivo o referencia cacheada.

### `search_senasa`
- **Input:** `{ query: string, crop?: string, limit?: number }`
- **Output:** coincidencias por nombre comercial o principio activo, concentración, cultivos habilitados, banda toxicológica y tiempo de carencia.

### `calc_spray_dose`
- **Input:** `{ hectares: number, dosePerHa: number, containerSize: number, containerUnit: "L" | "kg" | "bolsa", pricePerContainerUsd?: number }`
- **Output:** `totalRequired`, `sealedContainers` (siempre `Math.ceil`), `leftover`, y si se pasa precio: `totalCostUsd` y `costPerHaUsd`.

---

## 5. Plan de implementación (2 semanas)

### Semana 1: Núcleo funcional
- [ ] Inicializar repo con TypeScript, `tsup`, `vitest`, `zod` y `@modelcontextprotocol/sdk`.
- [ ] Implementar `cache.ts` + `calc_spray_dose` + `get_exchange_rates` + `get_field_weather`.
- [ ] Probar el servidor en local con MCP Inspector (`npx @modelcontextprotocol/inspector`).
- [ ] Escribir los primeros 15+ tests unitarios (cero llamadas reales a red).

### Semana 2: Datos agro, calidad y lanzamiento
- [ ] Agregar `search_senasa` (dataset curado y documentado) y `get_grain_prices`.
- [ ] Configurar GitHub Actions (`ci.yml` + `release.yml`).
- [ ] Escribir un README bilingüe (ES/EN) con instrucciones de copia y pega para Claude Desktop, Cursor y Gemini CLI.
- [ ] Publicar `v0.1.0` en npm (`npx @emilianozarza/agro-mcp`).
- [ ] Grabar un GIF de 20 segundos mostrando un agente preguntando *"¿Puedo pulverizar 120 ha en Pergamino hoy y cuántos bidones de Glifosato necesito?"*.
- [ ] Compartirlo en LinkedIn y conectar el link en el README de tu perfil.

---

## 6. Criterios de éxito ("Terminado")

- Funciona con `npx` sin configuración previa ni API keys obligatorias.
- Tiene ≥ 15 tests verdes en GitHub Actions.
- Maneja errores de red y timeouts devolviendo mensajes útiles al agente (nunca crashea el proceso).
- README incluye diagrama simple, ejemplos de prompts y guía de uso en 30 segundos.
