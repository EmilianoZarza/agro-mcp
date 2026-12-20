import { z } from "zod";
import { TtlCache } from "../cache.js";
import { fetchJson, HttpClientError } from "./http.js";

export const FX_TYPES = ["oficial", "mep", "blue", "mayorista"] as const;
export type FxType = (typeof FX_TYPES)[number];

export const DEFAULT_DOLARAPI_URL = "https://dolarapi.com/v1/dolares";
export const FX_CACHE_TTL_MS = 5 * 60 * 1000;
const FX_CACHE_KEY = "dolarapi:dolares";

const DolarApiItemSchema = z.object({
  moneda: z.string().optional(),
  casa: z.string(),
  nombre: z.string(),
  compra: z.number().nullable(),
  venta: z.number().nullable(),
  fechaActualizacion: z.string(),
});

const DolarApiResponseSchema = z.array(DolarApiItemSchema);

export interface FxRate {
  type: FxType;
  label: string;
  buy: number | null;
  sell: number | null;
  spreadVsOficialPct: number | null;
  spreadVsOficialArs: number | null;
  updatedAt: string;
}

export interface FxRatesResult {
  source: string;
  cached: boolean;
  fetchedAt: string;
  ttlSeconds: number;
  rates: FxRate[];
}

interface CachedFxSnapshot {
  fetchedAt: string;
  ratesByType: Partial<Record<FxType, FxRate>>;
}

export interface FxClientOptions {
  cache?: TtlCache<CachedFxSnapshot>;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  apiUrl?: string;
  ttlMs?: number;
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function mapCasaToFxType(casa: string): FxType | null {
  const normalized = casa.trim().toLowerCase();
  if (normalized === "oficial") return "oficial";
  if (normalized === "bolsa" || normalized === "mep") return "mep";
  if (normalized === "blue") return "blue";
  if (normalized === "mayorista") return "mayorista";
  return null;
}

export class FxClient {
  private readonly cache: TtlCache<CachedFxSnapshot>;
  private readonly fetchFn?: typeof fetch;
  private readonly timeoutMs?: number;
  private readonly apiUrl: string;
  private readonly ttlMs: number;

  constructor(options: FxClientOptions = {}) {
    this.ttlMs = options.ttlMs ?? FX_CACHE_TTL_MS;
    this.cache = options.cache ?? new TtlCache<CachedFxSnapshot>(this.ttlMs);
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs;
    this.apiUrl = options.apiUrl ?? DEFAULT_DOLARAPI_URL;
  }

  async getExchangeRates(types?: FxType[]): Promise<FxRatesResult> {
    const requestedTypes: FxType[] =
      types && types.length > 0 ? Array.from(new Set(types)) : [...FX_TYPES];

    let cached = false;
    let snapshot = this.cache.get(FX_CACHE_KEY);

    if (snapshot) {
      cached = true;
    } else {
      snapshot = await this.fetchSnapshot();
      this.cache.set(FX_CACHE_KEY, snapshot, this.ttlMs);
    }

    const rates: FxRate[] = [];
    for (const type of requestedTypes) {
      const rate = snapshot.ratesByType[type];
      if (rate) {
        rates.push(rate);
      }
    }

    return {
      source: this.apiUrl,
      cached,
      fetchedAt: snapshot.fetchedAt,
      ttlSeconds: Math.round(this.ttlMs / 1000),
      rates,
    };
  }

  private async fetchSnapshot(): Promise<CachedFxSnapshot> {
    const raw = await fetchJson<unknown>(this.apiUrl, {
      fetchFn: this.fetchFn,
      timeoutMs: this.timeoutMs,
    });

    const parsed = DolarApiResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpClientError({
        code: "INVALID_RESPONSE",
        url: this.apiUrl,
        message: `El formato de respuesta de DolarApi no es válido: ${parsed.error.message}`,
      });
    }

    const rawByType: Partial<Record<FxType, z.infer<typeof DolarApiItemSchema>>> = {};
    for (const item of parsed.data) {
      const mapped = mapCasaToFxType(item.casa);
      if (mapped && !rawByType[mapped]) {
        rawByType[mapped] = item;
      }
    }

    const oficialSell = rawByType.oficial?.venta ?? null;
    const ratesByType: Partial<Record<FxType, FxRate>> = {};

    for (const type of FX_TYPES) {
      const item = rawByType[type];
      if (!item) continue;

      let spreadVsOficialPct: number | null = null;
      let spreadVsOficialArs: number | null = null;

      if (item.venta !== null && oficialSell !== null && oficialSell > 0) {
        spreadVsOficialArs = round2(item.venta - oficialSell);
        spreadVsOficialPct = round2(((item.venta - oficialSell) / oficialSell) * 100);
      }

      ratesByType[type] = {
        type,
        label: item.nombre,
        buy: item.compra,
        sell: item.venta,
        spreadVsOficialPct,
        spreadVsOficialArs,
        updatedAt: item.fechaActualizacion,
      };
    }

    if (Object.keys(ratesByType).length === 0) {
      throw new HttpClientError({
        code: "INVALID_RESPONSE",
        url: this.apiUrl,
        message: "DolarApi no devolvió cotizaciones reconocidas (oficial, mep/bolsa, blue, mayorista).",
      });
    }

    return {
      fetchedAt: new Date().toISOString(),
      ratesByType,
    };
  }
}
