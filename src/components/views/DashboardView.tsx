"use client";

import React, { useState } from "react";
import {
  Archive,
  CheckSquare,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  Images,
  Package,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import {
  exportProductsAsCsv,
  exportProductsAsJson,
  exportProductsAsZip,
} from "@/lib/export/exporter";

export function DashboardView() {
  const { project, exportHistory, addExportHistory, setActiveView } =
    useWorkspace();
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const activeProducts = project.products.filter((p) => !p.excluded);
  const totalImages = activeProducts.reduce((s, p) => s + p.images.length, 0);
  const selectedImages = activeProducts.reduce(
    (s, p) => s + p.images.filter((i) => i.selected).length,
    0
  );
  const productsWithDesc = activeProducts.filter(
    (p) =>
      p.description.fullDescription.trim() ||
      p.description.shortDescription.trim() ||
      p.description.ingredients.trim()
  ).length;

  const selectedProducts = activeProducts.filter((p) => p.selected);
  const exportTargetProducts =
    selectedProducts.length > 0 ? selectedProducts : activeProducts;

  async function handleZipExport(onlySelectedImages: boolean) {
    if (exportTargetProducts.length === 0) return;
    setExporting(true);
    setExportStatus("Preparing ZIP archive...");
    try {
      const res = await exportProductsAsZip(
        project,
        exportTargetProducts,
        onlySelectedImages,
        (done, total) => setExportStatus(`Processing images: ${done} / ${total}`)
      );
      addExportHistory({
        type: "zip",
        productCount: exportTargetProducts.length,
        imageCount: res.imageCount,
        filename: res.filename,
      });
      setExportStatus(
        `Downloaded ${res.filename} (${res.imageCount} images)` +
          (res.warnings.length > 0 ? ` with ${res.warnings.length} warning(s).` : ".")
      );
    } catch (err) {
      setExportStatus(
        err instanceof Error ? err.message : "ZIP export failed."
      );
    } finally {
      setExporting(false);
    }
  }

  function handleCsvExport() {
    if (exportTargetProducts.length === 0) return;
    const res = exportProductsAsCsv(project, exportTargetProducts);
    addExportHistory({
      type: "csv",
      productCount: res.rowCount,
      imageCount: selectedImages,
      filename: res.filename,
    });
    setExportStatus(`Downloaded ${res.filename} (${res.rowCount} rows).`);
  }

  function handleJsonExport() {
    if (exportTargetProducts.length === 0) return;
    const res = exportProductsAsJson(project, exportTargetProducts);
    addExportHistory({
      type: "json",
      productCount: exportTargetProducts.length,
      imageCount: totalImages,
      filename: res.filename,
    });
    setExportStatus(`Downloaded ${res.filename}.`);
  }

  const stats = [
    {
      label: "Discovered Products",
      value: activeProducts.length,
      icon: Package,
      action: () => setActiveView("discover"),
    },
    {
      label: "Total Images Collected",
      value: totalImages,
      icon: Images,
      action: () => setActiveView("images"),
    },
    {
      label: "Selected Images",
      value: selectedImages,
      icon: CheckSquare,
      action: () => setActiveView("images"),
    },
    {
      label: "Products with Descriptions",
      value: productsWithDesc,
      icon: FileText,
      action: () => setActiveView("descriptions"),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Project Header Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Current Workspace Project
          </p>
          <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-zinc-100">
            {project.name}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            {project.brandName
              ? `Brand: ${project.brandName}`
              : "No brand assigned yet"}{" "}
            {project.sourceUrl ? `· Source: ${project.sourceUrl}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveView("discover")}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            <Compass className="h-4 w-4" />
            Discover Products
          </button>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="flex items-start justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
            >
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {item.label}
                </p>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                  {item.value}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-300">
                <Icon className="h-4 w-4" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Export Center */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-semibold">Export Catalog Assets</h3>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-zinc-400">
              Exports {exportTargetProducts.length} product(s) using{" "}
              <span className="font-medium uppercase">
                {project.exportSettings.format}
              </span>{" "}
              at {project.exportSettings.quality}% quality.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exporting || exportTargetProducts.length === 0}
              onClick={() => handleZipExport(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Archive className="h-3.5 w-3.5" />
              Export Selected ZIP ({selectedImages})
            </button>
            <button
              type="button"
              disabled={exporting || exportTargetProducts.length === 0}
              onClick={() => handleZipExport(false)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export All Images ZIP
            </button>
            <button
              type="button"
              disabled={exportTargetProducts.length === 0}
              onClick={handleCsvExport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              disabled={exportTargetProducts.length === 0}
              onClick={handleJsonExport}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Export JSON
            </button>
          </div>
        </div>
        {exportStatus && (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-300">
            {exportStatus}
          </p>
        )}
      </div>

      {/* Session Export History */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="text-base font-semibold">
          Session Export History
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
          Exports completed during this browser session.
        </p>

        {exportHistory.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
            No exports run in this session yet.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-2 pr-4 font-medium">File</th>
                  <th className="py-2 pr-4 font-medium">Type</th>
                  <th className="py-2 pr-4 font-medium">Products</th>
                  <th className="py-2 pr-4 font-medium">Images</th>
                  <th className="py-2 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {exportHistory.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-zinc-100">
                      {entry.filename}
                    </td>
                    <td className="py-2.5 pr-4 uppercase text-slate-500 dark:text-zinc-400">
                      {entry.type}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {entry.productCount}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums">
                      {entry.imageCount}
                    </td>
                    <td className="py-2.5 text-slate-500 dark:text-zinc-400">
                      {new Date(entry.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
