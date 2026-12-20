import { describe, expect, it } from "vitest";
import { calcSprayDoseInputSchema, calculateSprayDose } from "../src/tools/calc-spray-dose.js";

describe("calc_spray_dose", () => {
  it("always rounds up sealed containers using Math.ceil and computes leftover", () => {
    const result = calculateSprayDose({
      hectares: 120,
      dosePerHa: 2,
      containerSize: 20,
      containerUnit: "L",
    });

    expect(result.totalRequired).toBe(240);
    expect(result.sealedContainers).toBe(12);
    expect(result.totalPurchased).toBe(240);
    expect(result.leftover).toBe(0);
    expect(result.totalCostUsd).toBeUndefined();
    expect(result.costPerHaUsd).toBeUndefined();

    const partial = calculateSprayDose({
      hectares: 120,
      dosePerHa: 2.1,
      containerSize: 20,
      containerUnit: "L",
    });

    expect(partial.totalRequired).toBe(252);
    expect(partial.sealedContainers).toBe(13);
    expect(partial.totalPurchased).toBe(260);
    expect(partial.leftover).toBe(8);
  });

  it("handles floating-point exact multiples without overshooting Math.ceil", () => {
    const result = calculateSprayDose({
      hectares: 100,
      dosePerHa: 0.14,
      containerSize: 14,
      containerUnit: "L",
    });

    expect(result.totalRequired).toBe(14);
    expect(result.sealedContainers).toBe(1);
    expect(result.leftover).toBe(0);
  });

  it("calculates totalCostUsd and costPerHaUsd when pricePerContainerUsd is provided", () => {
    const result = calculateSprayDose({
      hectares: 100,
      dosePerHa: 0.5,
      containerSize: 20,
      containerUnit: "L",
      pricePerContainerUsd: 120,
    });

    expect(result.sealedContainers).toBe(3);
    expect(result.leftover).toBe(10);
    expect(result.totalCostUsd).toBe(360);
    expect(result.costPerHaUsd).toBe(3.6);
  });

  it("supports kg and bolsa units cleanly", () => {
    const kgResult = calculateSprayDose({
      hectares: 50,
      dosePerHa: 1.5,
      containerSize: 10,
      containerUnit: "kg",
    });
    expect(kgResult.sealedContainers).toBe(8);
    expect(kgResult.leftover).toBe(5);

    const bolsaResult = calculateSprayDose({
      hectares: 80,
      dosePerHa: 0.9,
      containerSize: 1,
      containerUnit: "bolsa",
      pricePerContainerUsd: 210,
    });
    expect(bolsaResult.sealedContainers).toBe(72);
    expect(bolsaResult.leftover).toBe(0);
    expect(bolsaResult.totalCostUsd).toBe(15120);
  });

  it("rejects invalid non-positive quantities and unsupported units", () => {
    expect(() =>
      calcSprayDoseInputSchema.parse({
        hectares: 0,
        dosePerHa: 2,
        containerSize: 20,
        containerUnit: "L",
      }),
    ).toThrow();

    expect(() =>
      calcSprayDoseInputSchema.parse({
        hectares: 10,
        dosePerHa: -1,
        containerSize: 20,
        containerUnit: "L",
      }),
    ).toThrow();

    expect(() =>
      calcSprayDoseInputSchema.parse({
        hectares: 10,
        dosePerHa: 1,
        containerSize: 20,
        containerUnit: "galon",
      }),
    ).toThrow();
  });
});
