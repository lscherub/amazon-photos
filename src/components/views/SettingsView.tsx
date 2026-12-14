"use client";

import React from "react";
import { useWorkspace } from "@/context/WorkspaceContext";
import type { ExportImageFormat, FilenameConvention } from "@/types/asset-finder";

export function SettingsView() {
  const { project, updateExportSettings, theme, toggleTheme } = useWorkspace();
  const s = project.exportSettings;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-base font-semibold">Image Processing & Export Settings</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
          Client-side browser conversion preserves aspect ratio, avoids upscaling, and keeps originals intact.
        </p>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">Default Export Format</label>
            <select
              value={s.format}
              onChange={(e) =>
                updateExportSettings({ format: e.target.value as ExportImageFormat })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="webp">WebP (Recommended default)</option>
              <option value="png">PNG (Lossless)</option>
              <option value="jpg">JPG</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium">
              Compression Quality ({s.quality}%)
            </label>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={s.quality}
              onChange={(e) =>
                updateExportSettings({ quality: Number(e.target.value) })
              }
              className="mt-3 w-full"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-400">
              Applies to WebP and JPG exports. PNG is always lossless.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium">Filename Convention</label>
            <select
              value={s.filenameConvention}
              onChange={(e) =>
                updateExportSettings({
                  filenameConvention: e.target.value as FilenameConvention,
                })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              <option value="product-name-sku">Product Name + SKU</option>
              <option value="product-name">Product Name</option>
              <option value="sku">SKU</option>
              <option value="sequential">Sequential Numbering (01, 02...)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium">
              Low-Resolution Warning Threshold (px)
            </label>
            <input
              type="number"
              min={200}
              max={3000}
              step={100}
              value={s.lowResThresholdPx}
              onChange={(e) =>
                updateExportSettings({
                  lowResThresholdPx: Math.max(100, Number(e.target.value) || 800),
                })
              }
              className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
        </div>

        <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4 dark:border-zinc-800">
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={s.includeDescriptionTxt}
              onChange={(e) =>
                updateExportSettings({ includeDescriptionTxt: e.target.checked })
              }
            />
            Include <code className="font-mono">description.txt</code> in each product ZIP folder
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={s.includeProductJson}
              onChange={(e) =>
                updateExportSettings({ includeProductJson: e.target.checked })
              }
            />
            Include <code className="font-mono">product-data.json</code> in each product ZIP folder
          </label>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-base font-semibold">Appearance</h2>
        <div className="mt-3 flex items-center justify-between">
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            Current theme: <strong className="capitalize">{theme}</strong>
          </p>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Switch to {theme === "dark" ? "Light" : "Dark"} Mode
          </button>
        </div>
      </div>
    </div>
  );
}
