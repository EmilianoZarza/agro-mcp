import { z } from "zod";
import { TtlCache } from "../cache.js";
import { fetchJson, HttpClientError } from "./http.js";

export const DEFAULT_OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast";
export const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000;

export const SPRAY_THRESHOLDS = {
  maxWindSpeedKmh: 15,
  maxTemperatureC: 28,
  minHumidityPct: 45,
  rainLookaheadHours: 3,
} as const;

const OpenMeteoResponseSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string(),
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number(),
    precipitation: z.number(),
    wind_speed_10m: z.number(),
  }),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: z.array(z.number()),
    relative_humidity_2m: z.array(z.number()),
    precipitation: z.array(z.number()),
    wind_speed_10m: z.array(z.number()),
  }),
  daily: z.object({
    time: z.array(z.string()),
    temperature_2m_max: z.array(z.number()),
    temperature_2m_min: z.array(z.number()),
    precipitation_sum: z.array(z.number()),
    wind_speed_10m_max: z.array(z.number()),
  }),
});

export interface DailyForecastItem {
  date: string;
  tempMinC: number;
  tempMaxC: number;
  precipitationMm: number;
  windMaxKmh: number;
}

export interface WeatherResult {
  source: string;
  cached: boolean;
  fetchedAt: string;
  location: {
    latitude: number;
    longitude: number;
    timezone: string;
  };
  current: {
    time: string;
    temperatureC: number;
    humidityPct: number;
    precipitationMm: number;
    windSpeedKmh: number;
    next3HoursRainMm: number;
  };
  sprayWindowOk: boolean;
  sprayReasons: string[];
  sprayThresholds: typeof SPRAY_THRESHOLDS;
  dailyForecast: DailyForecastItem[];
}

export interface WeatherClientOptions {
  cache?: TtlCache<Omit<WeatherResult, "cached">>;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  apiUrl?: string;
  ttlMs?: number;
}

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function findCurrentHourIndex(hourlyTimes: string[], currentTime: string): number {
  const exactIndex = hourlyTimes.indexOf(currentTime);
  if (exactIndex !== -1) {
    return exactIndex;
  }

  const hourPrefix = currentTime.slice(0, 13);
  const prefixIndex = hourlyTimes.findIndex((time) => time.startsWith(hourPrefix));
  if (prefixIndex !== -1) {
    return prefixIndex;
  }

  return 0;
}

export class WeatherClient {
  private readonly cache: TtlCache<Omit<WeatherResult, "cached">>;
  private readonly fetchFn?: typeof fetch;
  private readonly timeoutMs?: number;
  private readonly apiUrl: string;
  private readonly ttlMs: number;

  constructor(options: WeatherClientOptions = {}) {
    this.ttlMs = options.ttlMs ?? WEATHER_CACHE_TTL_MS;
    this.cache = options.cache ?? new TtlCache<Omit<WeatherResult, "cached">>(this.ttlMs);
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs;
    this.apiUrl = options.apiUrl ?? DEFAULT_OPEN_METEO_URL;
  }

  async getFieldWeather(latitude: number, longitude: number, days = 3): Promise<WeatherResult> {
    const cacheKey = `${latitude.toFixed(3)},${longitude.toFixed(3)},${days}`;
    const existing = this.cache.get(cacheKey);
    if (existing) {
      return {
        ...existing,
        cached: true,
      };
    }

    const url = this.buildUrl(latitude, longitude, days);
    const raw = await fetchJson<unknown>(url, {
      fetchFn: this.fetchFn,
      timeoutMs: this.timeoutMs,
    });

    const parsed = OpenMeteoResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new HttpClientError({
        code: "INVALID_RESPONSE",
        url,
        message: `El formato de respuesta de Open-Meteo no es válido: ${parsed.error.message}`,
      });
    }

    const data = parsed.data;
    const startIdx = findCurrentHourIndex(data.hourly.time, data.current.time);
    let rainSum = 0;
    const endIdx = Math.min(startIdx + SPRAY_THRESHOLDS.rainLookaheadHours, data.hourly.precipitation.length);
    for (let i = startIdx; i < endIdx; i += 1) {
      rainSum += data.hourly.precipitation[i] ?? 0;
    }
    const next3HoursRainMm = round1(rainSum);

    const windSpeedKmh = data.current.wind_speed_10m;
    const temperatureC = data.current.temperature_2m;
    const humidityPct = data.current.relative_humidity_2m;
    const precipitationMm = data.current.precipitation;

    const sprayReasons: string[] = [];
    if (windSpeedKmh >= SPRAY_THRESHOLDS.maxWindSpeedKmh) {
      sprayReasons.push(
        `Viento elevado (${windSpeedKmh} km/h; se requiere < ${SPRAY_THRESHOLDS.maxWindSpeedKmh} km/h).`,
      );
    }
    if (precipitationMm > 0 || next3HoursRainMm > 0) {
      sprayReasons.push(
        `Lluvia actual o prevista en las próximas 3 h (actual: ${precipitationMm} mm, próx. 3 h: ${next3HoursRainMm} mm).`,
      );
    }
    if (temperatureC >= SPRAY_THRESHOLDS.maxTemperatureC) {
      sprayReasons.push(
        `Temperatura elevada (${temperatureC} °C; se requiere < ${SPRAY_THRESHOLDS.maxTemperatureC} °C).`,
      );
    }
    if (humidityPct <= SPRAY_THRESHOLDS.minHumidityPct) {
      sprayReasons.push(
        `Humedad relativa baja (${humidityPct} %; se requiere > ${SPRAY_THRESHOLDS.minHumidityPct} %).`,
      );
    }

    const sprayWindowOk = sprayReasons.length === 0;
    if (sprayWindowOk) {
      sprayReasons.push("Condiciones favorables para pulverización");
    }

    const dailyForecast: DailyForecastItem[] = [];
    for (let i = 0; i < data.daily.time.length; i += 1) {
      const date = data.daily.time[i];
      if (!date) continue;
      dailyForecast.push({
        date,
        tempMinC: data.daily.temperature_2m_min[i] ?? 0,
        tempMaxC: data.daily.temperature_2m_max[i] ?? 0,
        precipitationMm: data.daily.precipitation_sum[i] ?? 0,
        windMaxKmh: data.daily.wind_speed_10m_max[i] ?? 0,
      });
    }

    const resultWithoutCacheFlag: Omit<WeatherResult, "cached"> = {
      source: "Open-Meteo",
      fetchedAt: new Date().toISOString(),
      location: {
        latitude: data.latitude,
        longitude: data.longitude,
        timezone: data.timezone,
      },
      current: {
        time: data.current.time,
        temperatureC,
        humidityPct,
        precipitationMm,
        windSpeedKmh,
        next3HoursRainMm,
      },
      sprayWindowOk,
      sprayReasons,
      sprayThresholds: SPRAY_THRESHOLDS,
      dailyForecast,
    };

    this.cache.set(cacheKey, resultWithoutCacheFlag, this.ttlMs);

    return {
      ...resultWithoutCacheFlag,
      cached: false,
    };
  }

  private buildUrl(latitude: number, longitude: number, days: number): string {
    const params = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      current: "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m",
      hourly: "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m",
      daily: "temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max",
      forecast_days: String(days),
      timezone: "auto",
    });
    return `${this.apiUrl}?${params.toString()}`;
  }
}
