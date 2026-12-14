"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  Grid,
  ImagePlus,
  Images,
  Info,
  List,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { createBlankProduct, createEmptyDescription } from "@/lib/defaults";
import {
  buildProductImageFromBlob,
  extractImagesFromZipFile,
  inferImageCategory,
  markDuplicateImages,
  parseSpreadsheetFile,
  sanitizeClientFilename,
} from "@/lib/import/file-importers";
import { fetchExternalImageAsProductImage } from "@/lib/image/fetcher";
import type {
  DiscoveryApiResponse,
  DiscoveryStatus,
  Product,
  ProductImage,
} from "@/types/asset-finder";

type InputMode = "url" | "image-urls" | "upload" | "csv" | "manual";

const PAGE_SIZE = 12;

export function DiscoverView() {
  const {
    project,
    updateProject,
    addProducts,
    updateProduct,
    removeProduct,
    setActiveProductId,
    setActiveView,
  } = useWorkspace();

  const [inputMode, setInputMode] = useState<InputMode>("url");
  const [urlInput, setUrlInput] = useState(
    project.sourceUrl || ""
  );
  const [discovering, setDiscovering] = useState(false);
  const [discoveryFeedback, setDiscoveryFeedback] =
    useState<DiscoveryApiResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Batch Image URLs state
  const [imageUrlsText, setImageUrlsText] = useState("");
  const [targetProductIdForUpload, setTargetProductIdForUpload] = useState<string>(
    project.products[0]?.id || "__new__"
  );
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [importingUrls, setImportingUrls] = useState(false);

  // Manual product form state
  const [manualName, setManualName] = useState("");
  const [manualBrand, setManualBrand] = useState(project.brandName || "");
  const [manualSku, setManualSku] = useState("");
  const [manualUpc, setManualUpc] = useState("");
  const [manualAsin, setManualAsin] = useState("");
  const [manualSourceUrl, setManualSourceUrl] = useState("");

  // Discovery Workspace filters & view
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | DiscoveryStatus>("all");
  const [showExcluded, setShowExcluded] = useState(false);
  const [page, setPage] = useState(1);
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState("");

  async function handleUrlDiscovery(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setDiscoveryFeedback(null);

    if (!urlInput.trim()) {
      setErrorMsg("Please enter a brand store URL, website URL, or product URL.");
      return;
    }

    setDiscovering(true);
    try {
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });

      const data = (await res.json()) as DiscoveryApiResponse & { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Discovery request failed.");
        return;
      }

      setDiscoveryFeedback(data);

      updateProject((prev) => ({
        ...prev,
        sourceUrl: data.classification.normalizedUrl || urlInput.trim(),
        sourceType: data.classification.sourceType,
        brandName: data.classification.brandName || prev.brandName,
        discoveryStatus: data.status,
        discoveryNote: data.message,
      }));

      // If direct image URL, offer it in preview
      if (data.classification.sourceType === "image-urls" && data.classification.normalizedUrl) {
        setPreviewUrls([data.classification.normalizedUrl]);
        setImageUrlsText(data.classification.normalizedUrl);
        setInputMode("image-urls");
        return;
      }

      if (data.products.length > 0) {
        const created: Product[] = data.products.map((item) => {
          const prod = createBlankProduct({
            name: item.name,
            brand: item.brand,
            sku: item.sku || "",
            upc: item.upc || "",
            asin: item.asin || "",
            sourceUrl: item.sourceUrl,
            sourceType: data.classification.sourceType,
            discoveryStatus: "discovered",
            description: createEmptyDescription({
              productName: item.name,
              brand: item.brand,
              ...item.description,
            }),
          });

          prod.images = item.imageUrls.map((imgUrl, idx) => ({
            id: crypto.randomUUID(),
            productId: prod.id,
            sourceUrl: imgUrl,
            filename: sanitizeClientFilename(
              imgUrl.split("?")[0].split("/").pop() || `image-${idx + 1}.jpg`
            ),
            mimeType: "image/jpeg",
            format: imgUrl.toLowerCase().includes(".png")
              ? "png"
              : imgUrl.toLowerCase().includes(".webp")
              ? "webp"
              : "jpg",
            sizeBytes: 0,
            width: 0,
            height: 0,
            category: inferImageCategory(imgUrl),
            selected: false,
            isPrimary: idx === 0,
            order: idx,
            addedAt: new Date().toISOString(),
          }));

          return prod;
        });

        addProducts(created);
        setInfoMsg(`Added ${created.length} discovered product(s) to the workspace.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error during discovery.");
    } finally {
      setDiscovering(false);
    }
  }

  function handlePreviewImageUrls() {
    setErrorMsg(null);
    const urls = imageUrlsText
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u));

    if (urls.length === 0) {
      setErrorMsg("Paste one or more valid http:// or https:// image URLs.");
      return;
    }
    setPreviewUrls(Array.from(new Set(urls)));
  }

  async function handleImportImageUrls() {
    const urls =
      previewUrls.length > 0
        ? previewUrls
        : imageUrlsText
            .split(/[\n,\s]+/)
            .map((u) => u.trim())
            .filter((u) => /^https?:\/\//i.test(u));

    if (urls.length === 0) {
      setErrorMsg("No valid image URLs to import.");
      return;
    }

    setImportingUrls(true);
    setErrorMsg(null);
    setInfoMsg(null);

    let targetProd = project.products.find((p) => p.id === targetProductIdForUpload);
    let createdNewProduct = false;

    if (!targetProd) {
      targetProd = createBlankProduct({
        name: project.brandName ? `${project.brandName} Product` : "Imported Image Product",
        brand: project.brandName,
        sourceType: "image-urls",
        discoveryStatus: "manual",
      });
      createdNewProduct = true;
    }

    const imported: ProductImage[] = [];
    const failures: string[] = [];

    for (let i = 0; i < urls.length; i += 1) {
      try {
        const img = await fetchExternalImageAsProductImage(
          urls[i],
          targetProd.id,
          targetProd.images.length + imported.length
        );
        imported.push(img);
      } catch (err) {
        failures.push(
          `${urls[i]} (${err instanceof Error ? err.message : "failed"})`
        );
      }
    }

    if (imported.length > 0) {
      if (createdNewProduct) {
        targetProd.images = markDuplicateImages(imported);
        addProducts([targetProd]);
      } else {
        updateProduct(targetProd.id, (prev) => ({
          ...prev,
          images: markDuplicateImages([...prev.images, ...imported]),
        }));
      }
      setInfoMsg(
        `Imported ${imported.length} image(s).` +
          (failures.length > 0 ? ` ${failures.length} URL(s) could not be fetched.` : "")
      );
    } else if (failures.length > 0) {
      setErrorMsg(`Could not import images: ${failures.join("; ")}`);
    }

    setImportingUrls(false);
  }

  async function handleManualFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setErrorMsg(null);
    setInfoMsg(null);

    let targetProd = project.products.find((p) => p.id === targetProductIdForUpload);
    let createdNew = false;

    if (!targetProd) {
      targetProd = createBlankProduct({
        name: project.brandName ? `${project.brandName} Product` : "Uploaded Product Assets",
        brand: project.brandName,
        sourceType: "manual-upload",
        discoveryStatus: "manual",
      });
      createdNew = true;
    }

    const collected: ProductImage[] = [];
    const warnings: string[] = [];

    for (const file of files) {
      const ext = file.name.split(".").pop()?.toLowerCase() || "";
      try {
        if (ext === "zip") {
          const { images, skipped } = await extractImagesFromZipFile(
            file,
            targetProd.id,
            targetProd.images.length + collected.length
          );
          collected.push(...images);
          if (skipped.length > 0) {
            warnings.push(`Skipped in ${file.name}: ${skipped.slice(0, 3).join(", ")}`);
          }
        } else if (["jpg", "jpeg", "png", "webp"].includes(ext)) {
          const img = await buildProductImageFromBlob(
            file,
            targetProd.id,
            file.name,
            targetProd.images.length + collected.length
          );
          collected.push(img);
        } else {
          warnings.push(`Unsupported file type: ${file.name}`);
        }
      } catch (err) {
        warnings.push(
          `${file.name}: ${err instanceof Error ? err.message : "upload failed"}`
        );
      }
    }

    if (collected.length > 0) {
      if (createdNew) {
        targetProd.images = markDuplicateImages(collected);
        addProducts([targetProd]);
      } else {
        updateProduct(targetProd.id, (prev) => ({
          ...prev,
          images: markDuplicateImages([...prev.images, ...collected]),
        }));
      }
      setInfoMsg(
        `Uploaded ${collected.length} image(s) to "${targetProd.name}".` +
          (warnings.length > 0 ? ` (${warnings.join("; ")})` : "")
      );
    } else if (warnings.length > 0) {
      setErrorMsg(warnings.join(" | "));
    }
  }

  async function handleSpreadsheetImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const imported = await parseSpreadsheetFile(file);
      if (imported.length === 0) {
        setErrorMsg(
          "No valid product rows found. Ensure the sheet has a 'Product Name' (or 'Title'/'Name') column."
        );
        return;
      }
      addProducts(imported);
      setInfoMsg(`Imported ${imported.length} product(s) from ${file.name}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to parse spreadsheet."
      );
    }
  }

  function handleAddManualProduct(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!manualName.trim()) {
      setErrorMsg("Product name is required.");
      return;
    }

    const created = createBlankProduct({
      name: manualName.trim(),
      brand: manualBrand.trim() || project.brandName,
      sku: manualSku.trim(),
      upc: manualUpc.trim(),
      asin: manualAsin.trim().toUpperCase(),
      sourceUrl: manualSourceUrl.trim(),
      sourceType: "manual-upload",
      discoveryStatus: "manual",
    });

    addProducts([created]);
    setManualName("");
    setManualSku("");
    setManualUpc("");
    setManualAsin("");
    setManualSourceUrl("");
    setInfoMsg(`Added "${created.name}" to workspace.`);
  }

  // Filtering & pagination
  const uniqueBrands = useMemo(() => {
    const set = new Set<string>();
    for (const p of project.products) {
      if (p.brand.trim()) set.add(p.brand.trim());
    }
    return Array.from(set).sort();
  }, [project.products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return project.products.filter((p) => {
      if (!showExcluded && p.excluded) return false;
      if (brandFilter !== "all" && p.brand.trim() !== brandFilter) return false;
      if (statusFilter !== "all" && p.discoveryStatus !== statusFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.brand} ${p.sku} ${p.upc} ${p.asin}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [project.products, showExcluded, brandFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedProducts = filteredProducts.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  function selectAllFiltered(selected: boolean) {
    const ids = new Set(filteredProducts.map((p) => p.id));
    updateProject((prev) => ({
      ...prev,
      products: prev.products.map((p) => (ids.has(p.id) ? { ...p, selected } : p)),
    }));
  }

  return (
    <div className="space-y-6">
      {/* Source Discovery & Import Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-4 dark:border-zinc-800">
          {[
            { id: "url", label: "Brand / Product URL", icon: Globe },
            { id: "image-urls", label: "Image URLs", icon: ImagePlus },
            { id: "upload", label: "Upload Images / ZIP", icon: Upload },
            { id: "csv", label: "Import CSV / Excel", icon: FileSpreadsheet },
            { id: "manual", label: "Add Product Manually", icon: Plus },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = inputMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setInputMode(tab.id as InputMode);
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Mode 1: URL Discovery */}
        {inputMode === "url" && (
          <form onSubmit={handleUrlDiscovery} className="mt-4 space-y-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Enter an official brand website, product page URL, or Amazon storefront/product URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.amazon.ca/stores/AdvancedOrthomolecularResearch/page or https://brand.com/products/..."
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={discovering}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                {discovering ? "Inspecting..." : "Inspect Source"}
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Official brand websites are inspected via robots.txt, JSON-LD Product metadata, and OpenGraph tags. Amazon URLs are classified safely without unauthorized scraping.
            </p>
          </form>
        )}

        {/* Mode 2: Image URLs Batch */}
        {inputMode === "image-urls" && (
          <div className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Assign to Product
                </label>
                <select
                  value={targetProductIdForUpload}
                  onChange={(e) => setTargetProductIdForUpload(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="__new__">+ Create New Product</option>
                  {project.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} {p.sku ? `(${p.sku})` : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                Paste Image URLs (one per line or comma-separated)
              </label>
              <textarea
                rows={4}
                value={imageUrlsText}
                onChange={(e) => setImageUrlsText(e.target.value)}
                placeholder="https://example.com/images/front.jpg&#10;https://example.com/images/supplement-facts.png"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm font-mono dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePreviewImageUrls}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
              >
                Preview URLs
              </button>
              <button
                type="button"
                disabled={importingUrls}
                onClick={handleImportImageUrls}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {importingUrls ? "Fetching..." : "Import Images"}
              </button>
            </div>

            {previewUrls.length > 0 && (
              <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-4 md:grid-cols-6">
                {previewUrls.map((u) => (
                  <div
                    key={u}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-1.5 dark:border-zinc-800 dark:bg-zinc-950"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={u}
                      alt="Preview"
                      className="h-24 w-full rounded object-contain"
                    />
                    <p className="mt-1 truncate text-[10px] text-slate-500">
                      {u.split("/").pop()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Mode 3: Manual Upload */}
        {inputMode === "upload" && (
          <div className="mt-4 space-y-4">
            <div className="max-w-sm">
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                Assign Uploaded Images to Product
              </label>
              <select
                value={targetProductIdForUpload}
                onChange={(e) => setTargetProductIdForUpload(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="__new__">+ Create New Product</option>
                {project.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.sku ? `(${p.sku})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 text-center hover:border-slate-400 dark:border-zinc-700 dark:bg-zinc-950/50 dark:hover:border-zinc-600">
              <Upload className="h-6 w-6 text-slate-400" />
              <span className="mt-2 text-sm font-medium">
                Select JPG, PNG, WebP images or ZIP archives
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Processed locally in your browser with ZIP-bomb & file-size protection.
              </span>
              <input
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,.zip"
                onChange={handleManualFileUpload}
                className="hidden"
              />
            </label>
          </div>
        )}

        {/* Mode 4: CSV / Excel Import */}
        {inputMode === "csv" && (
          <div className="mt-4 space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 text-center hover:border-slate-400 dark:border-zinc-700 dark:bg-zinc-950/50 dark:hover:border-zinc-600">
              <FileSpreadsheet className="h-6 w-6 text-slate-400" />
              <span className="mt-2 text-sm font-medium">
                Upload Vendor CSV or Excel (.csv, .xlsx, .xls)
              </span>
              <span className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Supports columns: Product Name, Brand, SKU, UPC, ASIN, Source URL, Description, Ingredients, Directions, Warnings, Size, Image URLs.
              </span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleSpreadsheetImport}
                className="hidden"
              />
            </label>
          </div>
        )}

        {/* Mode 5: Manual Entry */}
        {inputMode === "manual" && (
          <form onSubmit={handleAddManualProduct} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-medium">Product Name *</label>
                <input
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="e.g. Ortho-Adapt Vegan 90 Caps"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Brand</label>
                <input
                  type="text"
                  value={manualBrand}
                  onChange={(e) => setManualBrand(e.target.value)}
                  placeholder="e.g. AOR"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">SKU</label>
                <input
                  type="text"
                  value={manualSku}
                  onChange={(e) => setManualSku(e.target.value)}
                  placeholder="SKU-123"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">UPC</label>
                <input
                  type="text"
                  value={manualUpc}
                  onChange={(e) => setManualUpc(e.target.value)}
                  placeholder="624917..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">ASIN</label>
                <input
                  type="text"
                  value={manualAsin}
                  onChange={(e) => setManualAsin(e.target.value)}
                  placeholder="B0..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Source URL</label>
                <input
                  type="url"
                  value={manualSourceUrl}
                  onChange={(e) => setManualSourceUrl(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Product
            </button>
          </form>
        )}

        {/* Feedback Banners */}
        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{infoMsg}</span>
          </div>
        )}

        {discoveryFeedback && (
          <div className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex flex-wrap items-center gap-2">
              <Info className="h-4 w-4 text-slate-600 dark:text-zinc-300" />
              <span className="font-semibold text-slate-900 dark:text-zinc-100">
                Source Type: {discoveryFeedback.classification.sourceType}
              </span>
              {discoveryFeedback.classification.marketplace && (
                <span className="rounded bg-slate-200 px-1.5 py-0.5 font-medium dark:bg-zinc-800">
                  {discoveryFeedback.classification.marketplace}
                </span>
              )}
              {discoveryFeedback.classification.brandName && (
                <span className="rounded bg-slate-200 px-1.5 py-0.5 font-medium dark:bg-zinc-800">
                  Brand: {discoveryFeedback.classification.brandName}
                </span>
              )}
              {discoveryFeedback.classification.asin && (
                <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono dark:bg-zinc-800">
                  ASIN: {discoveryFeedback.classification.asin}
                </span>
              )}
            </div>
            <p className="text-slate-700 dark:text-zinc-300">
              {discoveryFeedback.message}
            </p>
            {discoveryFeedback.limitations.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-5 text-slate-600 dark:text-zinc-400">
                {discoveryFeedback.limitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            )}
            {discoveryFeedback.alternatives.length > 0 && (
              <div className="pt-1">
                <p className="font-medium text-slate-800 dark:text-zinc-200">
                  Recommended Next Steps:
                </p>
                <ul className="list-disc space-y-0.5 pl-5 text-slate-600 dark:text-zinc-400">
                  {discoveryFeedback.alternatives.map((alt, i) => (
                    <li key={i}>{alt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Product Discovery Workspace */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold">
              Discovered Products ({filteredProducts.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Select products to include in catalog exports, or open a product to curate images and descriptions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => selectAllFiltered(true)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => selectAllFiltered(false)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              Deselect All
            </button>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-zinc-700">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                className={`rounded-md p-1.5 ${
                  viewMode === "grid"
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-slate-500"
                }`}
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-label="Table view"
                className={`rounded-md p-1.5 ${
                  viewMode === "table"
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-slate-500"
                }`}
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, SKU, UPC, ASIN..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>

          <select
            value={brandFilter}
            onChange={(e) => {
              setBrandFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="all">All Brands</option>
            {uniqueBrands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as "all" | DiscoveryStatus);
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="all">All Statuses</option>
            <option value="discovered">Discovered</option>
            <option value="partial">Partial</option>
            <option value="manual">Manual</option>
            <option value="restricted">Restricted</option>
            <option value="error">Error</option>
          </select>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
            <input
              type="checkbox"
              checked={showExcluded}
              onChange={(e) => setShowExcluded(e.target.checked)}
              className="rounded border-slate-300"
            />
            Show excluded products
          </label>
        </div>

        {/* Empty State */}
        {pagedProducts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
            No products match your current filters. Use the discovery tools above to add products.
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {pagedProducts.map((product) => {
              const primaryImg =
                product.images.find((i) => i.isPrimary) || product.images[0];
              const thumbSrc =
                primaryImg?.originalDataUrl || primaryImg?.sourceUrl || "";
              const hasDesc = Boolean(
                product.description.fullDescription.trim() ||
                  product.description.shortDescription.trim()
              );

              return (
                <div
                  key={product.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                    product.excluded
                      ? "border-slate-200 bg-slate-50 opacity-60 dark:border-zinc-800 dark:bg-zinc-950"
                      : product.selected
                      ? "border-slate-900 bg-white dark:border-zinc-400 dark:bg-zinc-900"
                      : "border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={product.selected}
                          onChange={(e) =>
                            updateProduct(product.id, (prev) => ({
                              ...prev,
                              selected: e.target.checked,
                            }))
                          }
                        />
                        Include
                      </label>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {product.discoveryStatus}
                      </span>
                    </div>

                    <div className="mt-3 flex h-36 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50 dark:border-zinc-800 dark:bg-zinc-950">
                      {thumbSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbSrc}
                          alt={product.name}
                          className="h-full w-full object-contain p-2"
                        />
                      ) : (
                        <Images className="h-8 w-8 text-slate-300 dark:text-zinc-700" />
                      )}
                    </div>

                    <div className="mt-3">
                      {editingNameId === product.id ? (
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={editingNameValue}
                            onChange={(e) => setEditingNameValue(e.target.value)}
                            className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editingNameValue.trim()) {
                                updateProduct(product.id, (prev) => ({
                                  ...prev,
                                  name: editingNameValue.trim(),
                                }));
                              }
                              setEditingNameId(null);
                            }}
                            className="rounded bg-slate-900 px-2 py-1 text-xs text-white dark:bg-zinc-100 dark:text-zinc-900"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <h3
                          onClick={() => {
                            setEditingNameId(product.id);
                            setEditingNameValue(product.name);
                          }}
                          title="Click to rename product"
                          className="cursor-pointer truncate text-sm font-semibold hover:underline"
                        >
                          {product.name}
                        </h3>
                      )}

                      <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        {product.brand || "No brand"}
                      </p>

                      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        {product.sku && <span>SKU: {product.sku}</span>}
                        {product.upc && <span>UPC: {product.upc}</span>}
                        {product.asin && <span>ASIN: {product.asin}</span>}
                      </div>

                      <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-zinc-400">
                        <span>{product.images.length} image(s)</span>
                        <span>{hasDesc ? "Description ready" : "No description"}</span>
                      </div>

                      {product.sourceUrl && (
                        <a
                          href={product.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1.5 inline-flex items-center gap-1 truncate text-[11px] text-slate-500 hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span className="truncate">{product.sourceUrl}</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProductId(product.id);
                          setActiveView("images");
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <Images className="h-3 w-3" />
                        Images
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProductId(product.id);
                          setActiveView("descriptions");
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                      >
                        <FileText className="h-3 w-3" />
                        Copy
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateProduct(product.id, (prev) => ({
                            ...prev,
                            excluded: !prev.excluded,
                          }))
                        }
                        className="rounded-md px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
                      >
                        {product.excluded ? "Restore" : "Exclude"}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeProduct(product.id)}
                        aria-label="Remove product"
                        className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-2 pr-3">Sel</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">Brand</th>
                  <th className="py-2 pr-3">SKU / UPC / ASIN</th>
                  <th className="py-2 pr-3">Images</th>
                  <th className="py-2 pr-3">Desc</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {pagedProducts.map((product) => (
                  <tr key={product.id}>
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        checked={product.selected}
                        onChange={(e) =>
                          updateProduct(product.id, (prev) => ({
                            ...prev,
                            selected: e.target.checked,
                          }))
                        }
                      />
                    </td>
                    <td className="py-2.5 pr-3 font-medium">{product.name}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{product.brand}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500">
                      {[product.sku, product.upc, product.asin]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="py-2.5 pr-3">{product.images.length}</td>
                    <td className="py-2.5 pr-3">
                      {product.description.fullDescription.trim() ? "Yes" : "No"}
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveProductId(product.id);
                            setActiveView("images");
                          }}
                          className="underline"
                        >
                          Images
                        </button>
                        <button
                          type="button"
                          onClick={() => removeProduct(product.id)}
                          className="text-red-600 underline"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-zinc-800">
            <span>
              Page {currentPage} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-zinc-700"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-slate-200 px-2.5 py-1 disabled:opacity-40 dark:border-zinc-700"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
