"use client";

import type { ProductImage } from "@/types/asset-finder";
import { buildProductImageFromBlob } from "@/lib/import/file-importers";

export async function fetchExternalImageAsProductImage(
  imageUrl: string,
  productId: string,
  order: number
): Promise<ProductImage> {
  const res = await fetch("/api/fetch-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: imageUrl }),
  });

  if (!res.ok) {
    let errText = `HTTP ${res.status}`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) errText = json.error;
    } catch {
      // ignore
    }
    throw new Error(errText);
  }

  const blob = await res.blob();
  const filename =
    imageUrl.split("?")[0].split("/").pop() || `image-${order + 1}.jpg`;
  return buildProductImageFromBlob(blob, productId, filename, order, imageUrl);
}
