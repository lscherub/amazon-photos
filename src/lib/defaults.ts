import type {
  ExportSettings,
  Product,
  ProductDescriptionFields,
  Project,
} from "@/types/asset-finder";

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  format: "webp",
  quality: 85,
  filenameConvention: "product-name-sku",
  lowResThresholdPx: 800,
  includeDescriptionTxt: true,
  includeProductJson: true,
};

export function createEmptyDescription(
  overrides: Partial<ProductDescriptionFields> = {}
): ProductDescriptionFields {
  return {
    productName: "",
    brand: "",
    shortDescription: "",
    fullDescription: "",
    features: "",
    benefits: "",
    ingredients: "",
    supplementFacts: "",
    directions: "",
    suggestedUsage: "",
    warnings: "",
    servingSize: "",
    numberOfServings: "",
    productQuantity: "",
    productSize: "",
    otherSpecifications: "",
    ...overrides,
  };
}

export const INITIAL_PLACEHOLDER_PROJECT: Project = {
  id: "initial-placeholder",
  name: "Loading Project...",
  brandName: "",
  sourceUrl: "",
  sourceType: "manual-upload",
  discoveryStatus: "manual",
  products: [],
  exportSettings: { ...DEFAULT_EXPORT_SETTINGS },
  createdAt: "",
  updatedAt: "",
};

export function createDefaultProject(name = "Untitled Brand Project"): Project {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name,
    brandName: "",
    sourceUrl: "",
    sourceType: "manual-upload",
    discoveryStatus: "manual",
    products: [],
    exportSettings: { ...DEFAULT_EXPORT_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}

export function createBlankProduct(
  overrides: Partial<Product> = {}
): Product {
  const now = new Date().toISOString();
  const name = overrides.name ?? "New Product";
  const brand = overrides.brand ?? "";
  const baseDesc = createEmptyDescription({
    productName: name,
    brand,
    ...(overrides.description || {}),
  });

  return {
    id: crypto.randomUUID(),
    name,
    brand,
    sku: "",
    upc: "",
    asin: "",
    sourceUrl: "",
    sourceType: "manual-upload",
    discoveryStatus: "manual",
    selected: true,
    excluded: false,
    images: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
    description: baseDesc,
    originalDescription: { ...baseDesc, ...(overrides.originalDescription || {}) },
  };
}
