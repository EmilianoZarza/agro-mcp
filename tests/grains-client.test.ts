import { describe, expect, it, vi } from "vitest";
import { FxClient } from "../src/clients/fx-client.js";
import { FALLBACK_OFICIAL_FX_RATE, GRAIN_CROPS, GrainsClient } from "../src/clients/grains-client.js";

describe("GrainsClient", () => {
  it("returns documented cached USD reference prices for all 4 crops without network calls", async () => {
    const fetchFn = vi.fn<typeof fetch>();
    const client = new GrainsClient({ fetchFn });

    for (const crop of GRAIN_CROPS) {
      const result = await client.getGrainPrice(crop, "USD");
      expect(result.crop).toBe(crop);
      expect(result.currency).toBe("USD");
      expect(result.unit).toBe("USD/tn");
      expect(result.price).toBeGreaterThan(0);
      expect(result.isLive).toBe(false);
      expect(result.dataStatus).toBe("cached_reference");
      expect(result.note.toLowerCase()).toContain("referencia");
    }

    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("converts USD reference price to ARS using mocked oficial FX rate", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            casa: "oficial",
            nombre: "Oficial",
            compra: 1100,
            venta: 1120,
            fechaActualizacion: "2026-12-20T18:00:00.000Z",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const fxClient = new FxClient({ fetchFn });
    const grainsClient = new GrainsClient({ fxClient });

    const sojaArs = await grainsClient.getGrainPrice("soja", "ARS");
    expect(sojaArs.currency).toBe("ARS");
    expect(sojaArs.unit).toBe("ARS/tn");
    expect(sojaArs.price).toBe(Number((sojaArs.referencePriceUsd * 1120).toFixed(2)));
    expect(sojaArs.fxRateUsed).toEqual({
      type: "oficial",
      rate: 1120,
      isLive: true,
    });
  });

  it("falls back gracefully to documented reference FX rate when DolarApi fails", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("Network down"));
    const fxClient = new FxClient({ fetchFn });
    const grainsClient = new GrainsClient({ fxClient });

    const maizArs = await grainsClient.getGrainPrice("maiz", "ARS");
    expect(maizArs.currency).toBe("ARS");
    expect(maizArs.price).toBe(Number((maizArs.referencePriceUsd * FALLBACK_OFICIAL_FX_RATE).toFixed(2)));
    expect(maizArs.fxRateUsed).toEqual({
      type: "oficial_referencia",
      rate: FALLBACK_OFICIAL_FX_RATE,
      isLive: false,
    });
    expect(maizArs.note).toContain("No se pudo consultar el dólar oficial");
  });
});
