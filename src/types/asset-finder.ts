export type AppView =
  | "dashboard"
  | "discover"
  | "images"
  | "descriptions"
  | "projects"
  | "settings";

export type SourceType =
  | "amazon-store"
  | "amazon-product"
  | "brand-website"
  | "image-urls"
  | "manual-upload"
  | "csv-import";

export type DiscoveryStatus =
  | "discovered"
  | "partial"
  | "manual"
  | "restricted"
  | "error";

export type ImageCategory =
  | "front"
  | "back"
  | "supplement-facts"
  | "ingredients"
  | "side"
  | "lifestyle"
  | "promotional"
  | "other";

export type ExportImageFormat = "webp" | "png" | "jpg";

export type FilenameConvention =
  | "product-name"
  | "sku"
  | "product-name-sku"
  | "sequential";

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ProcessedImageVariant {
  format: ExportImageFormat;
  quality: number;
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  processedAt: string;
}

export interface ProductImage {
  id: string;
  productId: string;
  sourceUrl?: string;
  filename: string;
  originalDataUrl?: string;
  mimeType: string;
  format: string;
  sizeBytes: number;
  width: number;
  height: number;
  category: ImageCategory;
  selected: boolean;
  isPrimary: boolean;
  order: number;
  hash?: string;
  isDuplicate?: boolean;
  duplicateOfId?: string;
  fetchError?: string;
  processingError?: string;
  processedVariant?: ProcessedImageVariant;
  addedAt: string;
}

export interface ProductDescriptionFields {
  productName: string;
  brand: string;
  shortDescription: string;
  fullDescription: string;
  features: string;
  benefits: string;
  ingredients: string;
  supplementFacts: string;
  directions: string;
  suggestedUsage: string;
  warnings: string;
  servingSize: string;
  numberOfServings: string;
  productQuantity: string;
  productSize: string;
  otherSpecifications: string;
}

export interface Product {
  id: string;
  name: string;
  brand: string;
  sku: string;
  upc: string;
  asin: string;
  sourceUrl: string;
  sourceType: SourceType;
  discoveryStatus: DiscoveryStatus;
  selected: boolean;
  excluded: boolean;
  description: ProductDescriptionFields;
  originalDescription: ProductDescriptionFields;
  images: ProductImage[];
  createdAt: string;
  updatedAt: string;
}

export interface ExportSettings {
  format: ExportImageFormat;
  quality: number;
  filenameConvention: FilenameConvention;
  lowResThresholdPx: number;
  includeDescriptionTxt: boolean;
  includeProductJson: boolean;
}

export interface ExportHistoryEntry {
  id: string;
  timestamp: string;
  type: "zip" | "csv" | "json" | "single-image";
  productCount: number;
  imageCount: number;
  filename: string;
}

export interface Project {
  id: string;
  name: string;
  brandName: string;
  sourceUrl: string;
  sourceType: SourceType;
  discoveryStatus: DiscoveryStatus;
  discoveryNote?: string;
  products: Product[];
  exportSettings: ExportSettings;
  createdAt: string;
  updatedAt: string;
}

export interface SourceClassification {
  valid: boolean;
  error?: string;
  normalizedUrl?: string;
  sourceType: SourceType;
  marketplace?: "amazon.ca" | "amazon.com";
  brandName?: string;
  asin?: string;
  supportsAutomaticDiscovery: boolean;
  explanation: string;
}

export interface DiscoveredProductPayload {
  name: string;
  brand: string;
  sku?: string;
  upc?: string;
  asin?: string;
  sourceUrl: string;
  description: Partial<ProductDescriptionFields>;
  imageUrls: string[];
}

export interface DiscoveryApiResponse {
  classification: SourceClassification;
  status: DiscoveryStatus;
  message: string;
  limitations: string[];
  alternatives: string[];
  products: DiscoveredProductPayload[];
}
