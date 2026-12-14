"use client";

import JSZip from "jszip";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { ImageCategory, Product, ProductImage } from "@/types/asset-finder";
import { createBlankProduct, createEmptyDescription } from "@/lib/defaults";

const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);
const MAX_SINGLE_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_ZIP_FILES = 200;
const MAX_ZIP_TOTAL_UNCOMPRESSED = 80 * 1024 * 1024; // 80 MB

export function sanitizeClientFilename(name: string, fallback = "image"): string {
  const base = name.split("/").pop()?.split("\\").pop() || fallback;
  const cleaned = base
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\.\.+/g, "-")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 100);
  return cleaned || fallback;
}

export function inferImageCategory(filename: string): ImageCategory {
  const lower = filename.toLowerCase();
  if (/supplement[-_\s]?facts|nutrition[-_\s]?facts|facts/.test(lower)) {
    return "supplement-facts";
  }
  if (/ingredient/.test(lower)) return "ingredients";
  if (/back|rear/.test(lower)) return "back";
  if (/side|left|right/.test(lower)) return "side";
  if (/lifestyle|scene|use/.test(lower)) return "lifestyle";
  if (/promo|banner|callout/.test(lower)) return "promotional";
  if (/front|main|hero|primary/.test(lower)) return "front";
  return "other";
}

export async function computeBlobSha256(blob: Blob): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buffer = await blob.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `${blob.size}-${blob.type}`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file as Data URL."));
    reader.readAsDataURL(blob);
  });
}

export function readImageDimensionsFromDataUrl(
  dataUrl: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || 0, height: img.naturalHeight || 0 });
    };
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = dataUrl;
  });
}

export async function buildProductImageFromBlob(
  blob: Blob,
  productId: string,
  filename: string,
  order: number,
  sourceUrl?: string
): Promise<ProductImage> {
  if (blob.size > MAX_SINGLE_IMAGE_BYTES) {
    throw new Error(`"${filename}" exceeds the 15 MB per-image size limit.`);
  }

  const safeName = sanitizeClientFilename(filename, `image-${order + 1}.jpg`);
  const dataUrl = await blobToDataUrl(blob);
  const dims = await readImageDimensionsFromDataUrl(dataUrl);
  const hash = await computeBlobSha256(blob);

  const mimeType = blob.type || inferMimeFromFilename(safeName);
  const format = mimeType.replace("image/", "").replace("jpeg", "jpg");

  return {
    id: crypto.randomUUID(),
    productId,
    sourceUrl,
    filename: safeName,
    originalDataUrl: dataUrl,
    mimeType,
    format,
    sizeBytes: blob.size,
    width: dims.width,
    height: dims.height,
    category: inferImageCategory(safeName),
    selected: false, // User explicitly controls which images are selected
    isPrimary: false,
    order,
    hash,
    addedAt: new Date().toISOString(),
  };
}

function inferMimeFromFilename(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "image/jpeg";
}

export function markDuplicateImages(images: ProductImage[]): ProductImage[] {
  const seen = new Map<string, string>();
  return images.map((img) => {
    const key = img.hash || img.sourceUrl;
    if (!key) return { ...img, isDuplicate: false, duplicateOfId: undefined };
    const existingId = seen.get(key);
    if (existingId && existingId !== img.id) {
      return { ...img, isDuplicate: true, duplicateOfId: existingId };
    }
    seen.set(key, img.id);
    return { ...img, isDuplicate: false, duplicateOfId: undefined };
  });
}

export async function extractImagesFromZipFile(
  zipFile: File,
  productId: string,
  startingOrder: number
): Promise<{ images: ProductImage[]; skipped: string[] }> {
  if (zipFile.size > MAX_ZIP_TOTAL_UNCOMPRESSED) {
    throw new Error("ZIP archive exceeds the 80 MB upload limit.");
  }

  const zip = await JSZip.loadAsync(zipFile);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);

  if (entries.length > MAX_ZIP_FILES) {
    throw new Error(`ZIP archive contains too many entries (${entries.length} > ${MAX_ZIP_FILES}).`);
  }

  const images: ProductImage[] = [];
  const skipped: string[] = [];
  let totalUncompressed = 0;

  for (const entry of entries) {
    // Path traversal check
    if (entry.name.includes("..") || entry.name.startsWith("/")) {
      skipped.push(`${entry.name} (unsafe path)`);
      continue;
    }
    // Skip macOS resource fork metadata
    if (entry.name.startsWith("__MACOSX/") || entry.name.split("/").pop()?.startsWith("._")) {
      continue;
    }

    const ext = entry.name.split(".").pop()?.toLowerCase() || "";
    if (!ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
      skipped.push(`${entry.name} (unsupported extension)`);
      continue;
    }

    const bytes = await entry.async("uint8array");
    totalUncompressed += bytes.byteLength;
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED) {
      throw new Error("ZIP uncompressed content exceeded 80 MB safety limit (possible ZIP bomb).");
    }

    if (bytes.byteLength > MAX_SINGLE_IMAGE_BYTES) {
      skipped.push(`${entry.name} (exceeds 15 MB)`);
      continue;
    }

    const mime = inferMimeFromFilename(entry.name);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    const img = await buildProductImageFromBlob(
      blob,
      productId,
      entry.name,
      startingOrder + images.length
    );
    images.push(img);
  }

  return { images, skipped };
}

function normalizeHeader(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pickField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeHeader(k) === cand);
    if (found && found[1] != null) {
      const str = String(found[1]).trim();
      if (str) return str;
    }
  }
  return "";
}

function rowsToProducts(rows: Record<string, unknown>[]): Product[] {
  const products: Product[] = [];

  for (const row of rows) {
    const name = pickField(row, ["productname", "name", "title", "itemname"]);
    if (!name) continue;

    const brand = pickField(row, ["brand", "brandname", "manufacturer", "vendor"]);
    const sku = pickField(row, ["sku", "itemsku", "partnumber"]);
    const upc = pickField(row, ["upc", "ean", "gtin", "barcode"]);
    const asin = pickField(row, ["asin"]);
    const sourceUrl = pickField(row, ["sourceurl", "url", "producturl", "link"]);
    const shortDescription = pickField(row, ["shortdescription", "summary", "subtitle"]);
    const fullDescription = pickField(row, [
      "description",
      "productdescription",
      "fulldescription",
      "body",
    ]);
    const ingredients = pickField(row, ["ingredients", "ingredientlist"]);
    const directions = pickField(row, ["directions", "directionsforuse", "usage"]);
    const warnings = pickField(row, ["warnings", "caution", "allergens"]);
    const productSize = pickField(row, ["size", "productsize", "netweight", "volume"]);
    const rawImages = pickField(row, [
      "imageurl",
      "imageurls",
      "images",
      "image",
      "photourl",
    ]);

    const product = createBlankProduct({
      name,
      brand,
      sku,
      upc,
      asin,
      sourceUrl,
      sourceType: "csv-import",
      discoveryStatus: "manual",
      description: createEmptyDescription({
        productName: name,
        brand,
        shortDescription: shortDescription || fullDescription.slice(0, 240),
        fullDescription,
        ingredients,
        directions,
        warnings,
        productSize,
      }),
    });

    if (rawImages) {
      const imageUrls = rawImages
        .split(/[\n,;|]+/)
        .map((u) => u.trim())
        .filter((u) => /^https?:\/\//i.test(u));

      product.images = imageUrls.map((url, idx) => ({
        id: crypto.randomUUID(),
        productId: product.id,
        sourceUrl: url,
        filename: sanitizeClientFilename(url.split("/").pop() || `image-${idx + 1}.jpg`),
        mimeType: inferMimeFromFilename(url),
        format: inferMimeFromFilename(url).replace("image/", "").replace("jpeg", "jpg"),
        sizeBytes: 0,
        width: 0,
        height: 0,
        category: inferImageCategory(url),
        selected: false,
        isPrimary: idx === 0,
        order: idx,
        addedAt: new Date().toISOString(),
      }));
    }

    products.push(product);
  }

  return products;
}

export async function parseSpreadsheetFile(file: File): Promise<Product[]> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "";

  if (ext === "csv" || ext === "tsv" || ext === "txt") {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    return rowsToProducts(parsed.data || []);
  }

  if (ext === "xlsx" || ext === "xls") {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return [];
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    return rowsToProducts(rows);
  }

  throw new Error("Unsupported spreadsheet format. Use .csv, .xlsx, or .xls.");
}
