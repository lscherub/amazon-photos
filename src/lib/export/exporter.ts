"use client";

import JSZip from "jszip";
import Papa from "papaparse";
import type {
  ExportSettings,
  FilenameConvention,
  Product,
  ProductImage,
  Project,
} from "@/types/asset-finder";
import { sanitizeClientFilename } from "@/lib/import/file-importers";
import { dataUrlToBlob, processImageClientSide } from "@/lib/image/processor";
import { fetchExternalImageAsProductImage } from "@/lib/image/fetcher";
import { stripHtmlToText } from "@/lib/security/html-sanitizer";

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildImageExportFilename(
  product: Product,
  image: ProductImage,
  index: number,
  convention: FilenameConvention,
  ext: string
): string {
  const cat = image.category !== "other" ? image.category : `img-${index + 1}`;
  const prodSlug = sanitizeClientFilename(product.name || "product", "product");
  const skuSlug = sanitizeClientFilename(product.sku || "", "");
  const seq = String(index + 1).padStart(2, "0");

  let base: string;
  switch (convention) {
    case "sku":
      base = skuSlug ? `${skuSlug}-${cat}-${seq}` : `${prodSlug}-${cat}-${seq}`;
      break;
    case "product-name-sku":
      base = skuSlug
        ? `${prodSlug}-${skuSlug}-${cat}-${seq}`
        : `${prodSlug}-${cat}-${seq}`;
      break;
    case "sequential":
      base = `${seq}-${cat}`;
      break;
    case "product-name":
    default:
      base = `${prodSlug}-${cat}-${seq}`;
      break;
  }

  return `${sanitizeClientFilename(base)}.${ext}`;
}

export function buildDescriptionTxt(product: Product): string {
  const d = product.description;
  const sections: Array<[string, string]> = [
    ["Product Name", d.productName || product.name],
    ["Brand", d.brand || product.brand],
    ["SKU", product.sku],
    ["UPC", product.upc],
    ["ASIN", product.asin],
    ["Source URL", product.sourceUrl],
    ["Short Description", stripHtmlToText(d.shortDescription)],
    ["Full Description", stripHtmlToText(d.fullDescription)],
    ["Features", stripHtmlToText(d.features)],
    ["Benefits", stripHtmlToText(d.benefits)],
    ["Ingredients", stripHtmlToText(d.ingredients)],
    ["Supplement Facts", stripHtmlToText(d.supplementFacts)],
    ["Directions for Use", stripHtmlToText(d.directions)],
    ["Suggested Usage", stripHtmlToText(d.suggestedUsage)],
    ["Warnings", stripHtmlToText(d.warnings)],
    ["Serving Size", d.servingSize],
    ["Number of Servings", d.numberOfServings],
    ["Product Quantity", d.productQuantity],
    ["Product Size", d.productSize],
    ["Other Specifications", stripHtmlToText(d.otherSpecifications)],
  ];

  return sections
    .filter(([, val]) => Boolean(val && val.trim()))
    .map(([label, val]) => `${label}:\n${val.trim()}\n`)
    .join("\n");
}

async function resolveExportImageBlob(
  image: ProductImage,
  settings: ExportSettings
): Promise<{ blob: Blob; ext: string; error?: string }> {
  let workingImage = image;

  if (!workingImage.originalDataUrl && workingImage.sourceUrl) {
    workingImage = await fetchExternalImageAsProductImage(
      workingImage.sourceUrl,
      workingImage.productId,
      workingImage.order
    );
  }

  try {
    const processed = await processImageClientSide(
      workingImage,
      settings.format,
      settings.quality
    );
    return {
      blob: dataUrlToBlob(processed.dataUrl),
      ext: processed.format,
    };
  } catch (err) {
    // Graceful fallback: preserve original if processing fails
    if (workingImage.originalDataUrl) {
      const origExt =
        workingImage.format === "jpeg" ? "jpg" : workingImage.format || "jpg";
      return {
        blob: dataUrlToBlob(workingImage.originalDataUrl),
        ext: origExt,
        error: err instanceof Error ? err.message : "Processing failed; original used.",
      };
    }
    throw err;
  }
}

export async function downloadSingleImage(
  product: Product,
  image: ProductImage,
  settings: ExportSettings,
  useProcessed: boolean
): Promise<void> {
  if (useProcessed) {
    const { blob, ext } = await resolveExportImageBlob(image, settings);
    const filename = buildImageExportFilename(
      product,
      image,
      image.order,
      settings.filenameConvention,
      ext
    );
    triggerBlobDownload(blob, filename);
    return;
  }

  let working = image;
  if (!working.originalDataUrl && working.sourceUrl) {
    working = await fetchExternalImageAsProductImage(
      working.sourceUrl,
      working.productId,
      working.order
    );
  }
  if (!working.originalDataUrl) {
    throw new Error("Image data is not available for download.");
  }
  const origExt = working.format === "jpeg" ? "jpg" : working.format || "jpg";
  triggerBlobDownload(
    dataUrlToBlob(working.originalDataUrl),
    sanitizeClientFilename(working.filename || `image.${origExt}`)
  );
}

export async function exportProductsAsZip(
  project: Project,
  products: Product[],
  onlySelectedImages: boolean,
  onProgress?: (completed: number, total: number) => void
): Promise<{ filename: string; imageCount: number; warnings: string[] }> {
  const zip = new JSZip();
  const brandSlug = sanitizeClientFilename(
    project.brandName || project.name || "Brand",
    "Brand"
  );
  const rootFolderName = `Brand-Assets-${brandSlug}`;
  const root = zip.folder(rootFolderName);
  if (!root) throw new Error("Failed to initialize ZIP archive.");

  const warnings: string[] = [];
  let imageCount = 0;

  // Count total images for progress reporting
  const totalImages = products.reduce((acc, p) => {
    const imgs = onlySelectedImages
      ? p.images.filter((img) => img.selected)
      : p.images;
    return acc + imgs.length;
  }, 0);

  let processedCount = 0;

  for (let pIdx = 0; pIdx < products.length; pIdx += 1) {
    const product = products[pIdx];
    const prodFolderSlug = sanitizeClientFilename(
      product.name || `Product-${pIdx + 1}`,
      `Product-${pIdx + 1}`
    );
    const skuFolderSlug = product.sku
      ? sanitizeClientFilename(product.sku, `SKU-${pIdx + 1}`)
      : null;

    const prodFolder = skuFolderSlug
      ? root.folder(prodFolderSlug)?.folder(skuFolderSlug)
      : root.folder(prodFolderSlug);

    if (!prodFolder) continue;

    const sortedImages = [...product.images]
      .sort((a, b) => a.order - b.order)
      .filter((img) => (onlySelectedImages ? img.selected : true));

    const exportedFilenames: string[] = [];

    for (let i = 0; i < sortedImages.length; i += 1) {
      const img = sortedImages[i];
      try {
        const result = await resolveExportImageBlob(img, project.exportSettings);
        if (result.error) {
          warnings.push(`${product.name} / ${img.filename}: ${result.error}`);
        }
        const filename = buildImageExportFilename(
          product,
          img,
          i,
          project.exportSettings.filenameConvention,
          result.ext
        );
        prodFolder.file(filename, result.blob);
        exportedFilenames.push(filename);
        imageCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to fetch or process";
        warnings.push(`${product.name} / ${img.filename}: ${msg}`);
      } finally {
        processedCount += 1;
        onProgress?.(processedCount, totalImages);
      }
    }

    if (project.exportSettings.includeDescriptionTxt) {
      prodFolder.file("description.txt", buildDescriptionTxt(product));
    }

    if (project.exportSettings.includeProductJson) {
      const cleanProductData = {
        name: product.name,
        brand: product.brand,
        sku: product.sku,
        upc: product.upc,
        asin: product.asin,
        sourceUrl: product.sourceUrl,
        description: product.description,
        exportedImages: exportedFilenames,
      };
      prodFolder.file("product-data.json", JSON.stringify(cleanProductData, null, 2));
    }
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  const zipFilename = `${rootFolderName}.zip`;
  triggerBlobDownload(zipBlob, zipFilename);

  return { filename: zipFilename, imageCount, warnings };
}

export function exportProductsAsCsv(
  project: Project,
  products: Product[]
): { filename: string; rowCount: number } {
  const rows = products.map((p) => {
    const selectedImages = p.images
      .filter((img) => img.selected)
      .sort((a, b) => a.order - b.order);

    const filenames = selectedImages.map((img, idx) =>
      buildImageExportFilename(
        p,
        img,
        idx,
        project.exportSettings.filenameConvention,
        project.exportSettings.format
      )
    );

    return {
      Brand: p.brand || p.description.brand,
      "Product Name": p.name || p.description.productName,
      SKU: p.sku,
      UPC: p.upc,
      ASIN: p.asin,
      "Source URL": p.sourceUrl,
      "Product Description": stripHtmlToText(
        p.description.fullDescription || p.description.shortDescription
      ),
      Ingredients: stripHtmlToText(p.description.ingredients),
      Directions: stripHtmlToText(
        p.description.directions || p.description.suggestedUsage
      ),
      Warnings: stripHtmlToText(p.description.warnings),
      "Product Size": p.description.productSize,
      "Image Filenames": filenames.join("; "),
      "Number of Selected Images": selectedImages.length,
    };
  });

  const csv = Papa.unparse(rows);
  const brandSlug = sanitizeClientFilename(
    project.brandName || project.name || "brand",
    "brand"
  );
  const filename = `${brandSlug}-catalog-export.csv`;
  triggerBlobDownload(new Blob([csv], { type: "text/csv;charset=utf-8;" }), filename);
  return { filename, rowCount: rows.length };
}

export function exportProductsAsJson(
  project: Project,
  products: Product[]
): { filename: string } {
  const payload = {
    exportedAt: new Date().toISOString(),
    project: project.name,
    brandName: project.brandName,
    sourceUrl: project.sourceUrl,
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      sku: p.sku,
      upc: p.upc,
      asin: p.asin,
      sourceUrl: p.sourceUrl,
      sourceType: p.sourceType,
      discoveryStatus: p.discoveryStatus,
      description: p.description,
      images: p.images.map((img) => ({
        id: img.id,
        filename: img.filename,
        sourceUrl: img.sourceUrl,
        format: img.format,
        width: img.width,
        height: img.height,
        sizeBytes: img.sizeBytes,
        category: img.category,
        selected: img.selected,
        isPrimary: img.isPrimary,
        order: img.order,
        isDuplicate: img.isDuplicate,
      })),
    })),
  };

  const brandSlug = sanitizeClientFilename(
    project.brandName || project.name || "brand",
    "brand"
  );
  const filename = `${brandSlug}-metadata-export.json`;
  triggerBlobDownload(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    filename
  );
  return { filename };
}
