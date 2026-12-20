import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "../src/cache.js";
import { FxClient } from "../src/clients/fx-client.js";
import { HttpClientError } from "../src/clients/http.js";

const MOCK_DOLAR_API_RESPONSE = [
  {
    moneda: "USD",
    casa: "oficial",
    nombre: "Oficial",
    compra: 1000,
    venta: 1040,
    fechaActualizacion: "2026-12-20T18:00:00.000Z",
  },
  {
    moneda: "USD",
    casa: "blue",
    nombre: "Blue",
    compra: 1220,
    venta: 1248,
    fechaActualizacion: "2026-12-20T18:00:00.000Z",
  },
  {
    moneda: "USD",
    casa: "bolsa",
    nombre: "Bolsa",
    compra: 1180,
    venta: 1196,
    fechaActualizacion: "2026-12-20T18:00:00.000Z",
  },
  {
    moneda: "USD",
    casa: "mayorista",
    nombre: "Mayorista",
    compra: 1015,
    venta: 1019.2,
    fechaActualizacion: "2026-12-20T18:00:00.000Z",
  },
  {
    moneda: "USD",
    casa: "cripto",
    nombre: "Cripto",
    compra: 1210,
    venta: 1230,
    fechaActualizacion: "2026-12-20T18:00:00.000Z",
  },
];

function createOkResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("FxClient", () => {
  it("maps bolsa to mep and returns all 4 configured rates with spreads vs oficial", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(createOkResponse(MOCK_DOLAR_API_RESPONSE));
    const client = new FxClient({ fetchFn });

    const result = await client.getExchangeRates();

    expect(result.cached).toBe(false);
    expect(result.rates.map((r) => r.type)).toEqual(["oficial", "mep", "blue", "mayorista"]);

    const oficial = result.rates.find((r) => r.type === "oficial");
    const mep = result.rates.find((r) => r.type === "mep");
    const blue = result.rates.find((r) => r.type === "blue");
    const mayorista = result.rates.find((r) => r.type === "mayorista");

    expect(oficial?.spreadVsOficialPct).toBe(0);
    expect(oficial?.spreadVsOficialArs).toBe(0);
    expect(mep?.sell).toBe(1196);
    expect(mep?.spreadVsOficialArs).toBe(156);
    expect(mep?.spreadVsOficialPct).toBe(15);
    expect(blue?.spreadVsOficialArs).toBe(208);
    expect(blue?.spreadVsOficialPct).toBe(20);
    expect(mayorista?.spreadVsOficialArs).toBe(-20.8);
    expect(mayorista?.spreadVsOficialPct).toBe(-2);
  });

  it("caches responses for 5 minutes and reuses cache for subset queries", async () => {
    let now = 1_000;
    const cache = new TtlCache<never>(5 * 60 * 1000, () => now);
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => createOkResponse(MOCK_DOLAR_API_RESPONSE));
    const client = new FxClient({ fetchFn, cache: cache as never });

    const first = await client.getExchangeRates();
    expect(first.cached).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    now += 4 * 60 * 1000;
    const second = await client.getExchangeRates(["mep"]);
    expect(second.cached).toBe(true);
    expect(second.rates).toHaveLength(1);
    expect(second.rates[0]?.type).toBe("mep");
    expect(second.rates[0]?.spreadVsOficialPct).toBe(15);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    now += 2 * 60 * 1000;
    const third = await client.getExchangeRates(["blue"]);
    expect(third.cached).toBe(false);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("throws typed HttpClientError on HTTP 500", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("Internal Server Error", { status: 500, statusText: "Internal Server Error" }),
    );
    const client = new FxClient({ fetchFn });

    await expect(client.getExchangeRates()).rejects.toMatchObject({
      name: "HttpClientError",
      code: "HTTP_ERROR",
      status: 500,
    });
  });

  it("throws TIMEOUT HttpClientError when request exceeds timeout", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const abortError = new DOMException("Aborted", "AbortError");
            reject(abortError);
          });
        }),
    );

    const client = new FxClient({ fetchFn, timeoutMs: 20 });

    try {
      await client.getExchangeRates();
      expect.unreachable("Expected timeout error");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpClientError);
      expect((error as HttpClientError).code).toBe("TIMEOUT");
    }
  });
});
