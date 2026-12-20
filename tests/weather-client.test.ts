import { describe, expect, it, vi } from "vitest";
import { HttpClientError } from "../src/clients/http.js";
import { WeatherClient } from "../src/clients/weather-client.js";

function makeOpenMeteoPayload(overrides?: {
  temperature?: number;
  humidity?: number;
  precipitation?: number;
  wind?: number;
  hourlyPrecipitation?: number[];
}) {
  return {
    latitude: -33.89,
    longitude: -60.57,
    timezone: "America/Argentina/Buenos_Aires",
    current: {
      time: "2026-12-20T14:00",
      temperature_2m: overrides?.temperature ?? 22,
      relative_humidity_2m: overrides?.humidity ?? 60,
      precipitation: overrides?.precipitation ?? 0,
      wind_speed_10m: overrides?.wind ?? 9,
    },
    hourly: {
      time: [
        "2026-12-20T13:00",
        "2026-12-20T14:00",
        "2026-12-20T15:00",
        "2026-12-20T16:00",
        "2026-12-20T17:00",
      ],
      temperature_2m: [21, 22, 23, 24, 24],
      relative_humidity_2m: [62, 60, 58, 55, 54],
      precipitation: overrides?.hourlyPrecipitation ?? [0, 0, 0, 0, 0],
      wind_speed_10m: [8, 9, 10, 11, 12],
    },
    daily: {
      time: ["2026-12-20", "2026-12-21"],
      temperature_2m_max: [27, 29],
      temperature_2m_min: [15, 16],
      precipitation_sum: [0, 4.5],
      wind_speed_10m_max: [14, 22],
    },
  };
}

function okJson(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("WeatherClient", () => {
  it("marks sprayWindowOk=true when all thresholds are favorable", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(okJson(makeOpenMeteoPayload()));
    const client = new WeatherClient({ fetchFn });

    const result = await client.getFieldWeather(-33.89, -60.57, 2);

    expect(result.cached).toBe(false);
    expect(result.sprayWindowOk).toBe(true);
    expect(result.current.next3HoursRainMm).toBe(0);
    expect(result.sprayReasons).toContain("Condiciones favorables para pulverización");
    expect(result.dailyForecast).toHaveLength(2);
  });

  it("marks sprayWindowOk=false when wind, rain, temperature, or humidity violate limits", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(okJson(makeOpenMeteoPayload({ wind: 15 })))
      .mockResolvedValueOnce(okJson(makeOpenMeteoPayload({ hourlyPrecipitation: [0, 0, 1.2, 0, 0] })))
      .mockResolvedValueOnce(okJson(makeOpenMeteoPayload({ temperature: 28, humidity: 45 })));
    const client = new WeatherClient({ fetchFn });

    const windy = await client.getFieldWeather(-33.89, -60.57, 1);
    expect(windy.sprayWindowOk).toBe(false);
    expect(windy.sprayReasons.some((r) => r.includes("Viento"))).toBe(true);

    const rainy = await client.getFieldWeather(-34.0, -60.0, 1);
    expect(rainy.sprayWindowOk).toBe(false);
    expect(rainy.current.next3HoursRainMm).toBe(1.2);
    expect(rainy.sprayReasons.some((r) => r.includes("Lluvia"))).toBe(true);

    const hotDry = await client.getFieldWeather(-35.0, -61.0, 1);
    expect(hotDry.sprayWindowOk).toBe(false);
    expect(hotDry.sprayReasons.some((r) => r.includes("Temperatura"))).toBe(true);
    expect(hotDry.sprayReasons.some((r) => r.includes("Humedad"))).toBe(true);
  });

  it("caches weather results per coordinates and days", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => okJson(makeOpenMeteoPayload()));
    const client = new WeatherClient({ fetchFn });

    const first = await client.getFieldWeather(-33.89, -60.57, 3);
    const second = await client.getFieldWeather(-33.89, -60.57, 3);
    const third = await client.getFieldWeather(-33.89, -60.57, 5);

    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(third.cached).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("returns TIMEOUT error when Open-Meteo hangs", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const client = new WeatherClient({ fetchFn, timeoutMs: 20 });

    await expect(client.getFieldWeather(-33.89, -60.57, 2)).rejects.toMatchObject({
      code: "TIMEOUT",
    });
  });

  it("returns HTTP_ERROR when Open-Meteo returns non-2xx", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" }));
    const client = new WeatherClient({ fetchFn });

    try {
      await client.getFieldWeather(-33.89, -60.57, 2);
      expect.unreachable("Expected HttpClientError");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpClientError);
      expect((error as HttpClientError).status).toBe(502);
    }
  });
});
