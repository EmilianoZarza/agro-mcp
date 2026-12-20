import { z } from "zod";
import { TtlCache } from "../cache.js";
import { FxClient } from "./fx-client.js";
import { fetchJson } from "./http.js";

export const GRAIN_CROPS = ["soja", "maiz", "trigo", "girasol"] as const;
export type GrainCrop = (typeof GRAIN_CROPS)[number];

export const GRAIN_CURRENCIES = ["USD", "ARS"] as const;
export type GrainCurrency = (typeof GRAIN_CURRENCIES)[number];

export const GRAINS_CACHE_TTL_MS = 15 * 60 * 1000;
export const FALLBACK_OFICIAL_FX_RATE = 1050;

interface GrainReferenceEntry {
  crop: GrainCrop;
  priceUsdPerTon: number;
  date: string;
  source: string;
}

const REFERENCE_PRICES: Record<GrainCrop, GrainReferenceEntry> = {
  soja: {
    crop: "soja",
    priceUsdPerTon: 295,
    date: "2026-12-01",
    source: "Referencia cacheada Pizarra Rosario (CAC)",
  },
  maiz: {
    crop: "maiz",
    priceUsdPerTon: 185,
    date: "2026-12-01",
    source: "Referencia cacheada Pizarra Rosario (CAC)",
  },
  trigo: {
    crop: "trigo",
    priceUsdPerTon: 205,
    date: "2026-12-01",
    source: "Referencia cacheada Pizarra Rosario (CAC)",
  },
  girasol: {
    crop: "girasol",
    priceUsdPerTon: 330,
    date: "2026-12-01",
    source: "Referencia cacheada Pizarra Rosario (CAC)",
  },
};

const LiveGrainResponseSchema = z.object({
  priceUsdPerTon: z.number().positive(),
  date: z.string(),
  source: z.string().optional(),
});

export interface GrainPriceResult {
  crop: GrainCrop;
  currency: GrainCurrency;
  price: number;
  unit: string;
  referencePriceUsd: number;
  source: string;
  date: string;
  isLive: boolean;
  dataStatus: "live" | "cached_reference";
  fxRateUsed?: {
    type: "oficial" | "oficial_referencia";
    rate: number;
    isLive: boolean;
  };
  note: string;
}

export interface GrainsClientOptions {
  fxClient?: FxClient;
  cache?: TtlCache<{ priceUsdPerTon: number; date: string; source: string }>;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  liveEndpointUrl?: string;
  ttlMs?: number;
  fallbackFxRate?: number;
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

export class GrainsClient {
  private readonly fxClient: FxClient;
  private readonly cache: TtlCache<{ priceUsdPerTon: number; date: string; source: string }>;
  private readonly fetchFn?: typeof fetch;
  private readonly timeoutMs?: number;
  private readonly liveEndpointUrl?: string;
  private readonly ttlMs: number;
  private readonly fallbackFxRate: number;

  constructor(options: GrainsClientOptions = {}) {
    this.fxClient = options.fxClient ?? new FxClient({ fetchFn: options.fetchFn, timeoutMs: options.timeoutMs });
    this.ttlMs = options.ttlMs ?? GRAINS_CACHE_TTL_MS;
    this.cache =
      options.cache ??
      new TtlCache<{ priceUsdPerTon: number; date: string; source: string }>(this.ttlMs);
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs;
    this.liveEndpointUrl = options.liveEndpointUrl ?? process.env.AGRO_MCP_GRAINS_API_URL;
    this.fallbackFxRate = options.fallbackFxRate ?? FALLBACK_OFICIAL_FX_RATE;
  }

  async getGrainPrice(crop: GrainCrop, currency: GrainCurrency = "USD"): Promise<GrainPriceResult> {
    const base = await this.resolveUsdReference(crop);
    const notes: string[] = [];

    if (base.isLive) {
      notes.push("Precio obtenido desde el endpoint en vivo configurado (AGRO_MCP_GRAINS_API_URL).");
    } else if (base.liveFailed) {
      notes.push(
        "No se pudo consultar el endpoint en vivo configurado; se devuelve la referencia cacheada documentada.",
      );
    } else {
      notes.push(
        "Dato de referencia cacheado: no existe una API pública sin autenticación y estable para pizarra Rosario en tiempo real.",
      );
    }

    if (currency === "USD") {
      return {
        crop,
        currency: "USD",
        price: round2(base.priceUsdPerTon),
        unit: "USD/tn",
        referencePriceUsd: round2(base.priceUsdPerTon),
        source: base.source,
        date: base.date,
        isLive: base.isLive,
        dataStatus: base.isLive ? "live" : "cached_reference",
        note: notes.join(" "),
      };
    }

    let fxRate = this.fallbackFxRate;
    let fxType: "oficial" | "oficial_referencia" = "oficial_referencia";
    let fxIsLive = false;

    try {
      const fxResponse = await this.fxClient.getExchangeRates(["oficial"]);
      const oficial = fxResponse.rates.find((r) => r.type === "oficial");
      if (oficial && oficial.sell !== null && oficial.sell > 0) {
        fxRate = oficial.sell;
        fxType = "oficial";
        fxIsLive = true;
      } else {
        notes.push(
          `Tipo de cambio oficial no disponible; se utilizó tipo de cambio de referencia (${this.fallbackFxRate} ARS/USD).`,
        );
      }
    } catch {
      notes.push(
        `No se pudo consultar el dólar oficial en vivo; se utilizó tipo de cambio de referencia (${this.fallbackFxRate} ARS/USD).`,
      );
    }

    return {
      crop,
      currency: "ARS",
      price: round2(base.priceUsdPerTon * fxRate),
      unit: "ARS/tn",
      referencePriceUsd: round2(base.priceUsdPerTon),
      source: base.source,
      date: base.date,
      isLive: base.isLive && fxIsLive,
      dataStatus: base.isLive ? "live" : "cached_reference",
      fxRateUsed: {
        type: fxType,
        rate: fxRate,
        isLive: fxIsLive,
      },
      note: notes.join(" "),
    };
  }

  private async resolveUsdReference(crop: GrainCrop): Promise<{
    priceUsdPerTon: number;
    date: string;
    source: string;
    isLive: boolean;
    liveFailed: boolean;
  }> {
    if (this.liveEndpointUrl) {
      const cacheKey = `grain:live:${crop}`;
      const cached = this.cache.get(cacheKey);
      if (cached) {
        return {
          ...cached,
          isLive: true,
          liveFailed: false,
        };
      }

      try {
        const separator = this.liveEndpointUrl.includes("?") ? "&" : "?";
        const url = `${this.liveEndpointUrl}${separator}crop=${encodeURIComponent(crop)}`;
        const raw = await fetchJson<unknown>(url, {
          fetchFn: this.fetchFn,
          timeoutMs: this.timeoutMs,
        });
        const parsed = LiveGrainResponseSchema.safeParse(raw);
        if (parsed.success) {
          const liveEntry = {
            priceUsdPerTon: parsed.data.priceUsdPerTon,
            date: parsed.data.date,
            source: parsed.data.source ?? this.liveEndpointUrl,
          };
          this.cache.set(cacheKey, liveEntry, this.ttlMs);
          return {
            ...liveEntry,
            isLive: true,
            liveFailed: false,
          };
        }
      } catch {
        const fallback = REFERENCE_PRICES[crop];
        return {
          priceUsdPerTon: fallback.priceUsdPerTon,
          date: fallback.date,
          source: fallback.source,
          isLive: false,
          liveFailed: true,
        };
      }
    }

    const fallback = REFERENCE_PRICES[crop];
    return {
      priceUsdPerTon: fallback.priceUsdPerTon,
      date: fallback.date,
      source: fallback.source,
      isLive: false,
      liveFailed: false,
    };
  }
}
