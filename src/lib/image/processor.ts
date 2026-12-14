"use client";

import type {
  ExportImageFormat,
  ProcessedImageVariant,
  ProductImage,
} from "@/types/asset-finder";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode image in browser canvas."));
    img.src = src;
  });
}

function getMimeForFormat(format: ExportImageFormat): string {
  if (format === "png") return "image/png";
  if (format === "jpg") return "image/jpeg";
  return "image/webp";
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64Index = dataUrl.indexOf(",");
  if (base64Index === -1) return 0;
  const base64 = dataUrl.slice(base64Index + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export async function processImageClientSide(
  image: ProductImage,
  targetFormat: ExportImageFormat,
  quality: number,
  maxDimension?: number
): Promise<ProcessedImageVariant> {
  const sourceSrc = image.originalDataUrl || image.sourceUrl;
  if (!sourceSrc) {
    throw new Error("Image has no local data or source URL to process.");
  }

  const loaded = await loadImage(sourceSrc);
  const origW = loaded.naturalWidth || image.width;
  const origH = loaded.naturalHeight || image.height;

  if (!origW || !origH) {
    throw new Error("Unable to determine original image dimensions.");
  }

  // Never enlarge/upscale images; preserve aspect ratio
  let targetW = origW;
  let targetH = origH;
  if (maxDimension && maxDimension > 0) {
    const longest = Math.max(origW, origH);
    if (longest > maxDimension) {
      const scale = maxDimension / longest;
      targetW = Math.max(1, Math.round(origW * scale));
      targetH = Math.max(1, Math.round(origH * scale));
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable.");
  }

  // Fill white background when converting to JPG to avoid black transparency
  if (targetFormat === "jpg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(loaded, 0, 0, targetW, targetH);

  const mime = getMimeForFormat(targetFormat);
  const clampedQuality = Math.min(1, Math.max(0.1, quality / 100));
  const dataUrl = canvas.toDataURL(
    mime,
    targetFormat === "png" ? undefined : clampedQuality
  );

  // Verify browser actually encoded the requested format (e.g. WebP support)
  if (!dataUrl.startsWith(`data:${mime}`)) {
    throw new Error(`Browser does not support encoding ${targetFormat.toUpperCase()}.`);
  }

  return {
    format: targetFormat,
    quality,
    dataUrl,
    sizeBytes: estimateDataUrlBytes(dataUrl),
    width: targetW,
    height: targetH,
    processedAt: new Date().toISOString(),
  };
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : "application/octet-stream";
  const binary = atob(base64 || "");
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
