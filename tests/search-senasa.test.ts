import { describe, expect, it } from "vitest";
import { SenasaIndex } from "../src/clients/senasa-index.js";

describe("SenasaIndex", () => {
  const index = new SenasaIndex();

  it("finds products by commercial name and active ingredient", () => {
    const byIngredient = index.search({ query: "Glifosato" });
    expect(byIngredient.returnedCount).toBeGreaterThan(0);
    expect(byIngredient.results[0]?.nombreComercial).toBe("Roundup Full II");
    expect(byIngredient.results[0]?.bandaToxicologica).toBe("Clase IV - Verde");

    const byName = index.search({ query: "Amistar" });
    expect(byName.results.some((p) => p.nombreComercial === "Amistar Xtra")).toBe(true);
  });

  it("filters by crop case-insensitively and accent-insensitively", () => {
    const result = index.search({ query: "herbicida", crop: "maiz" });
    expect(result.returnedCount).toBeGreaterThan(0);
    for (const product of result.results) {
      const normalizedCrops = product.cultivosHabilitados.map((c) =>
        c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
      );
      expect(normalizedCrops.some((c) => c.includes("maiz"))).toBe(true);
    }
  });

  it("enforces limit while reporting totalMatches", () => {
    const result = index.search({ query: "herbicida", limit: 2 });
    expect(result.returnedCount).toBe(2);
    expect(result.results).toHaveLength(2);
    expect(result.totalMatches).toBeGreaterThan(2);
  });

  it("returns empty results when nothing matches", () => {
    const result = index.search({ query: "producto-inexistente-xyz" });
    expect(result.totalMatches).toBe(0);
    expect(result.returnedCount).toBe(0);
    expect(result.results).toEqual([]);
    expect(result.datasetInfo.disclaimer).toContain("SENASA");
  });
});
