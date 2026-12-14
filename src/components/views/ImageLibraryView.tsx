"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckSquare,
  Download,
  GripVertical,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  ZoomIn,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { ImageViewerModal } from "@/components/image/ImageViewerModal";
import {
  buildProductImageFromBlob,
  extractImagesFromZipFile,
  markDuplicateImages,
} from "@/lib/import/file-importers";
import { fetchExternalImageAsProductImage } from "@/lib/image/fetcher";
import { formatBytes, processImageClientSide } from "@/lib/image/processor";
import { downloadSingleImage, exportProductsAsZip } from "@/lib/export/exporter";
import type { ImageCategory, ProductImage } from "@/types/asset-finder";

const CATEGORY_OPTIONS: Array<{ value: ImageCategory; label: string }> = [
  { value: "front", label: "Front Packaging" },
  { value: "back", label: "Back Packaging" },
  { value: "supplement-facts", label: "Supplement Facts" },
  { value: "ingredients", label: "Ingredients" },
  { value: "side", label: "Side Packaging" },
  { value: "lifestyle", label: "Lifestyle" },
  { value: "promotional", label: "Promotional" },
  { value: "other", label: "Other" },
];

export function ImageLibraryView() {
  const {
    project,
    activeProductId,
    setActiveProductId,
    updateProduct,
    addExportHistory,
    setActiveView,
  } = useWorkspace();

  const [viewerImage, setViewerImage] = useState<ProductImage | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeProduct =
    project.products.find((p) => p.id === activeProductId) ||
    project.products[0] ||
    null;

  if (!activeProduct) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          No products in the current project yet.
        </p>
        <button
          type="button"
          onClick={() => setActiveView("discover")}
          className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Go to Discover Products
        </button>
      </div>
    );
  }

  const images = [...activeProduct.images].sort((a, b) => a.order - b.order);
  const selectedImages = images.filter((i) => i.selected);
  const lowResThreshold = project.exportSettings.lowResThresholdPx;

  function toggleSelectAll(select: boolean) {
    if (!activeProduct) return;
    updateProduct(activeProduct.id, (prev) => ({
      ...prev,
      images: prev.images.map((img) => ({ ...img, selected: select })),
    }));
  }

  function setPrimaryImage(imageId: string) {
    if (!activeProduct) return;
    updateProduct(activeProduct.id, (prev) => ({
      ...prev,
      images: prev.images.map((img) => ({
        ...img,
        isPrimary: img.id === imageId,
      })),
    }));
  }

  function removeImage(imageId: string) {
    if (!activeProduct) return;
    updateProduct(activeProduct.id, (prev) => {
      const remaining = prev.images
        .filter((i) => i.id !== imageId)
        .map((img, idx) => ({ ...img, order: idx }));
      return {
        ...prev,
        images: markDuplicateImages(remaining),
      };
    });
  }

  function handleDropReorder(targetId: string) {
    if (!activeProduct || !draggedId || draggedId === targetId) return;
    const ordered = [...images];
    const fromIdx = ordered.findIndex((i) => i.id === draggedId);
    const toIdx = ordered.findIndex((i) => i.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(toIdx, 0, moved);
    const reindexed = ordered.map((img, idx) => ({ ...img, order: idx }));

    updateProduct(activeProduct.id, (prev) => ({
      ...prev,
      images: reindexed,
    }));
    setDraggedId(null);
  }

  async function handleUploadMore(e: React.ChangeEvent<HTMLInputElement>) {
    if (!activeProduct) return;
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setBusy(true);
    setStatusMsg(null);
    const added: ProductImage[] = [];

    for (const file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase() || "";
      try {
        if (ext === "zip") {
          const res = await extractImagesFromZipFile(
            file,
            activeProduct.id,
            images.length + added.length
          );
          added.push(...res.images);
        } else if (["jpg", "jpeg", "png", "webp"].includes(ext)) {
          const img = await buildProductImageFromBlob(
            file,
            activeProduct.id,
            file.name,
            images.length + added.length
          );
          added.push(img);
        }
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : "Upload error.");
      }
    }

    if (added.length > 0) {
      updateProduct(activeProduct.id, (prev) => ({
        ...prev,
        images: markDuplicateImages([...prev.images, ...added]),
      }));
      setStatusMsg(`Added ${added.length} image(s) to ${activeProduct.name}.`);
    }
    setBusy(false);
  }

  async function handleProcessSelected() {
    if (!activeProduct) return;
    const targets = selectedImages.length > 0 ? selectedImages : images;
    if (targets.length === 0) return;

    setBusy(true);
    setStatusMsg(`Converting ${targets.length} image(s) to ${project.exportSettings.format.toUpperCase()}...`);

    const targetIds = new Set(targets.map((t) => t.id));
    const updatedList: ProductImage[] = [];
    let successCount = 0;
    let errorCount = 0;

    for (const img of images) {
      if (!targetIds.has(img.id)) {
        updatedList.push(img);
        continue;
      }

      let working = img;
      try {
        if (!working.originalDataUrl && working.sourceUrl) {
          working = await fetchExternalImageAsProductImage(
            working.sourceUrl,
            activeProduct.id,
            working.order
          );
          working.id = img.id;
          working.selected = img.selected;
          working.isPrimary = img.isPrimary;
          working.category = img.category;
        }

        const variant = await processImageClientSide(
          working,
          project.exportSettings.format,
          project.exportSettings.quality
        );

        updatedList.push({
          ...working,
          processingError: undefined,
          processedVariant: variant,
        });
        successCount += 1;
      } catch (err) {
        errorCount += 1;
        updatedList.push({
          ...working,
          processingError:
            err instanceof Error ? err.message : "Conversion failed; original kept.",
        });
      }
    }

    updateProduct(activeProduct.id, (prev) => ({
      ...prev,
      images: markDuplicateImages(updatedList),
    }));

    setStatusMsg(
      `Processed ${successCount} image(s) to ${project.exportSettings.format.toUpperCase()}.` +
        (errorCount > 0 ? ` ${errorCount} failed (originals preserved).` : "")
    );
    setBusy(false);
  }

  async function handleDownloadProductZip(onlySelected: boolean) {
    if (!activeProduct) return;
    setBusy(true);
    setStatusMsg("Building product ZIP...");
    try {
      const res = await exportProductsAsZip(
        project,
        [activeProduct],
        onlySelected
      );
      addExportHistory({
        type: "zip",
        productCount: 1,
        imageCount: res.imageCount,
        filename: res.filename,
      });
      setStatusMsg(`Exported ${res.filename} (${res.imageCount} images).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "ZIP export failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="text-xs font-medium text-slate-500 dark:text-zinc-400">
            Product:
          </label>
          <select
            value={activeProduct.id}
            onChange={(e) => setActiveProductId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-950"
          >
            {project.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.images.length} images)
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => toggleSelectAll(true)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Select All
          </button>
          <button
            type="button"
            onClick={() => toggleSelectAll(false)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Deselect All
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
            <Upload className="h-3.5 w-3.5" />
            Upload Images / ZIP
            <input
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.zip"
              onChange={handleUploadMore}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={busy || images.length === 0}
            onClick={handleProcessSelected}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Convert to {project.exportSettings.format.toUpperCase()}
          </button>

          <button
            type="button"
            disabled={busy || selectedImages.length === 0}
            onClick={() => handleDownloadProductZip(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            <Archive className="h-3.5 w-3.5" />
            Export Selected ({selectedImages.length})
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          {statusMsg}
        </div>
      )}

      {/* Image Gallery */}
      {images.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          No images attached to this product yet. Upload images or a ZIP archive above.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {images.map((img) => {
            const previewSrc =
              img.processedVariant?.dataUrl ||
              img.originalDataUrl ||
              img.sourceUrl ||
              "";
            const isLowRes =
              img.width > 0 &&
              img.height > 0 &&
              Math.max(img.width, img.height) < lowResThreshold;

            return (
              <div
                key={img.id}
                draggable
                onDragStart={() => setDraggedId(img.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropReorder(img.id)}
                className={`flex flex-col justify-between rounded-xl border bg-white p-3 transition-colors dark:bg-zinc-900 ${
                  img.selected
                    ? "border-slate-900 ring-1 ring-slate-900 dark:border-zinc-300 dark:ring-zinc-300"
                    : "border-slate-200 dark:border-zinc-800"
                }`}
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-center justify-between gap-2 pb-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={img.selected}
                        onChange={(e) =>
                          updateProduct(activeProduct.id, (prev) => ({
                            ...prev,
                            images: prev.images.map((item) =>
                              item.id === img.id
                                ? { ...item, selected: e.target.checked }
                                : item
                            ),
                          }))
                        }
                      />
                      <CheckSquare className="h-3.5 w-3.5 text-slate-400" />
                      Select
                    </label>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPrimaryImage(img.id)}
                        title="Set as primary image"
                        className={`rounded p-1 ${
                          img.isPrimary
                            ? "text-amber-500"
                            : "text-slate-400 hover:text-amber-500"
                        }`}
                      >
                        <Star
                          className="h-3.5 w-3.5"
                          fill={img.isPrimary ? "currentColor" : "none"}
                        />
                      </button>
                      <span
                        title="Drag to reorder"
                        className="cursor-grab text-slate-400"
                      >
                        <GripVertical className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>

                  {/* Thumbnail */}
                  <div
                    onClick={() => setViewerImage(img)}
                    className="group relative flex h-44 cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    {previewSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={previewSrc}
                        alt={img.filename}
                        className="h-full w-full object-contain p-2"
                      />
                    ) : (
                      <span className="text-xs text-slate-400">No preview</span>
                    )}
                    <div className="absolute bottom-2 right-2 rounded-md bg-black/70 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <ZoomIn className="h-3.5 w-3.5" />
                    </div>
                  </div>

                  {/* Metadata & Badges */}
                  <div className="mt-2.5 space-y-1.5">
                    <p className="truncate text-xs font-medium" title={img.filename}>
                      {img.filename}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      Orig:{" "}
                      {img.width > 0 ? `${img.width}×${img.height}` : "Remote"} ·{" "}
                      {img.format.toUpperCase()} ·{" "}
                      {img.sizeBytes > 0 ? formatBytes(img.sizeBytes) : "URL"}
                    </p>

                    {img.processedVariant && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                        Processed: {img.processedVariant.width}×
                        {img.processedVariant.height} ·{" "}
                        {img.processedVariant.format.toUpperCase()} ·{" "}
                        {formatBytes(img.processedVariant.sizeBytes)}
                      </p>
                    )}

                    {(isLowRes || img.isDuplicate || img.processingError) && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {isLowRes && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Low Res (&lt;{lowResThreshold}px)
                          </span>
                        )}
                        {img.isDuplicate && (
                          <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-medium text-purple-800 dark:bg-purple-950 dark:text-purple-300">
                            Duplicate
                          </span>
                        )}
                        {img.processingError && (
                          <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-800 dark:bg-red-950 dark:text-red-300">
                            {img.processingError}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Supplement / Packaging Category */}
                    <select
                      value={img.category}
                      onChange={(e) =>
                        updateProduct(activeProduct.id, (prev) => ({
                          ...prev,
                          images: prev.images.map((item) =>
                            item.id === img.id
                              ? {
                                  ...item,
                                  category: e.target.value as ImageCategory,
                                }
                              : item
                          ),
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await downloadSingleImage(
                          activeProduct,
                          img,
                          project.exportSettings,
                          Boolean(img.processedVariant)
                        );
                      } catch (err) {
                        setStatusMsg(
                          err instanceof Error ? err.message : "Download failed."
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:underline dark:text-zinc-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => removeImage(img.id)}
                    aria-label="Remove image"
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewerImage && (
        <ImageViewerModal
          image={viewerImage}
          onClose={() => setViewerImage(null)}
        />
      )}
    </div>
  );
}
