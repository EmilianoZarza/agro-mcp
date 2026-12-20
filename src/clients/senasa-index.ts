import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const SenasaProductSchema = z.object({
  registroSenasa: z.string(),
  nombreComercial: z.string(),
  principioActivo: z.string(),
  concentracion: z.string(),
  claseUso: z.enum(["Herbicida", "Fungicida", "Insecticida", "Curasemillas"]),
  bandaToxicologica: z.string(),
  cultivosHabilitados: z.array(z.string()),
  carenciaDias: z.record(z.string(), z.number()),
  carenciaResumen: z.string(),
  dosisOrientativa: z.string(),
});

const SenasaDatasetSchema = z.object({
  source: z.string(),
  lastUpdated: z.string(),
  disclaimer: z.string(),
  products: z.array(SenasaProductSchema),
});

export type SenasaProduct = z.infer<typeof SenasaProductSchema>;
export type SenasaDataset = z.infer<typeof SenasaDatasetSchema>;

export interface SenasaSearchParams {
  query: string;
  crop?: string;
  limit?: number;
}

export interface SenasaSearchResult {
  query: string;
  crop: string | null;
  totalMatches: number;
  returnedCount: number;
  datasetInfo: {
    source: string;
    lastUpdated: string;
    disclaimer: string;
  };
  results: SenasaProduct[];
}

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function resolveDefaultDatasetPath(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(currentDir, "../data/senasa-sample.json"),
    path.resolve(currentDir, "../../data/senasa-sample.json"),
    path.resolve(process.cwd(), "data/senasa-sample.json"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error(
    `No se encontró el archivo de datos SENASA. Rutas probadas: ${candidates.join(", ")}`,
  );
}

function scoreProduct(product: SenasaProduct, normalizedQuery: string): number {
  const name = normalizeText(product.nombreComercial);
  const ingredient = normalizeText(product.principioActivo);
  const usageClass = normalizeText(product.claseUso);
  const registry = normalizeText(product.registroSenasa);

  if (name === normalizedQuery || ingredient === normalizedQuery || registry === normalizedQuery) {
    return 100;
  }
  if (name.startsWith(normalizedQuery) || ingredient.startsWith(normalizedQuery)) {
    return 80;
  }
  if (name.includes(normalizedQuery) || ingredient.includes(normalizedQuery)) {
    return 60;
  }
  if (registry.includes(normalizedQuery)) {
    return 50;
  }
  if (usageClass.includes(normalizedQuery)) {
    return 40;
  }
  return 0;
}

export class SenasaIndex {
  private readonly filePath?: string;
  private dataset?: SenasaDataset;

  constructor(options: { filePath?: string } = {}) {
    this.filePath = options.filePath;
  }

  private loadDataset(): SenasaDataset {
    if (this.dataset) {
      return this.dataset;
    }

    const resolvedPath = this.filePath ?? resolveDefaultDatasetPath();
    const rawContent = readFileSync(resolvedPath, "utf8");
    const json: unknown = JSON.parse(rawContent);
    const parsed = SenasaDatasetSchema.safeParse(json);

    if (!parsed.success) {
      throw new Error(`El dataset SENASA en ${resolvedPath} es inválido: ${parsed.error.message}`);
    }

    this.dataset = parsed.data;
    return this.dataset;
  }

  search(params: SenasaSearchParams): SenasaSearchResult {
    const dataset = this.loadDataset();
    const normalizedQuery = normalizeText(params.query);
    const normalizedCrop = params.crop ? normalizeText(params.crop) : "";
    const limit = params.limit ?? 10;

    const scored: Array<{ product: SenasaProduct; score: number }> = [];

    for (const product of dataset.products) {
      if (normalizedCrop) {
        const matchesCrop = product.cultivosHabilitados.some((crop) =>
          normalizeText(crop).includes(normalizedCrop),
        );
        if (!matchesCrop) {
          continue;
        }
      }

      const score = scoreProduct(product, normalizedQuery);
      if (score > 0) {
        scored.push({ product, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.product.nombreComercial.localeCompare(b.product.nombreComercial, "es");
    });

    const limited = scored.slice(0, limit).map((item) => item.product);

    return {
      query: params.query,
      crop: params.crop ?? null,
      totalMatches: scored.length,
      returnedCount: limited.length,
      datasetInfo: {
        source: dataset.source,
        lastUpdated: dataset.lastUpdated,
        disclaimer: dataset.disclaimer,
      },
      results: limited,
    };
  }
}
