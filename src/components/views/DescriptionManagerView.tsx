"use client";

import React, { useState } from "react";
import {
  Bold,
  Check,
  Code,
  Copy,
  Download,
  Eye,
  Heading2,
  Italic,
  List,
  RotateCcw,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { sanitizeHtml, stripHtmlToText } from "@/lib/security/html-sanitizer";
import { triggerBlobDownload } from "@/lib/export/exporter";
import { sanitizeClientFilename } from "@/lib/import/file-importers";
import type { ProductDescriptionFields } from "@/types/asset-finder";

const DESCRIPTION_FIELDS: Array<{
  key: keyof ProductDescriptionFields;
  label: string;
  multiline?: boolean;
  richText?: boolean;
}> = [
  { key: "productName", label: "Product Name" },
  { key: "brand", label: "Brand" },
  { key: "shortDescription", label: "Short Description", multiline: true },
  { key: "fullDescription", label: "Full Description", multiline: true, richText: true },
  { key: "features", label: "Product Features", multiline: true, richText: true },
  { key: "benefits", label: "Manufacturer-Stated Benefits", multiline: true, richText: true },
  { key: "ingredients", label: "Ingredients", multiline: true },
  { key: "supplementFacts", label: "Supplement Facts", multiline: true },
  { key: "directions", label: "Directions for Use", multiline: true },
  { key: "suggestedUsage", label: "Suggested Usage", multiline: true },
  { key: "warnings", label: "Warnings", multiline: true },
  { key: "servingSize", label: "Serving Size" },
  { key: "numberOfServings", label: "Number of Servings" },
  { key: "productQuantity", label: "Product Quantity" },
  { key: "productSize", label: "Product Size" },
  { key: "otherSpecifications", label: "Other Specifications", multiline: true },
];

export function DescriptionManagerView() {
  const {
    project,
    activeProductId,
    setActiveProductId,
    updateProduct,
    setActiveView,
  } = useWorkspace();

  const [activeField, setActiveField] =
    useState<keyof ProductDescriptionFields>("fullDescription");
  const [editorTab, setEditorTab] = useState<"edit" | "html" | "preview" | "original">(
    "edit"
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeProduct =
    project.products.find((p) => p.id === activeProductId) ||
    project.products[0] ||
    null;

  if (!activeProduct) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          No products available yet. Add or discover a product first.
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

  const currentVal = activeProduct.description[activeField] || "";
  const originalVal = activeProduct.originalDescription[activeField] || "";
  const fieldMeta =
    DESCRIPTION_FIELDS.find((f) => f.key === activeField) || DESCRIPTION_FIELDS[3];

  function updateField(
    key: keyof ProductDescriptionFields,
    value: string
  ) {
    if (!activeProduct) return;
    updateProduct(activeProduct.id, (prev) => ({
      ...prev,
      name: key === "productName" && value.trim() ? value : prev.name,
      brand: key === "brand" ? value : prev.brand,
      description: {
        ...prev.description,
        [key]: value,
      },
    }));
  }

  function wrapSelection(tagOpen: string, tagClose: string) {
    const next = `${currentVal}${currentVal ? "\n" : ""}${tagOpen}Text${tagClose}`;
    updateField(activeField, next);
  }

  function handleRestoreOriginal() {
    if (!activeProduct) return;
    updateProduct(activeProduct.id, (prev) => ({
      ...prev,
      description: { ...prev.originalDescription },
    }));
  }

  async function handleCopyField(text: string, key: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  function handleExportSingleField(key: keyof ProductDescriptionFields) {
    if (!activeProduct) return;
    const text = stripHtmlToText(activeProduct.description[key] || "");
    const filename = `${sanitizeClientFilename(activeProduct.name)}-${key}.txt`;
    triggerBlobDownload(new Blob([text], { type: "text/plain;charset=utf-8" }), filename);
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 sm:flex-row sm:items-center">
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
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleRestoreOriginal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Restore Original Retrieved Copy
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Field Selector List */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-4">
          <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Product Fields
          </p>
          <div className="space-y-1">
            {DESCRIPTION_FIELDS.map((field) => {
              const hasValue = Boolean(activeProduct.description[field.key]?.trim());
              const isSelected = activeField === field.key;
              return (
                <button
                  key={field.key}
                  type="button"
                  onClick={() => setActiveField(field.key)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                    isSelected
                      ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-slate-700 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  <span>{field.label}</span>
                  <span
                    className={`h-2 w-2 rounded-full ${
                      hasValue
                        ? "bg-emerald-500"
                        : isSelected
                        ? "bg-white/40 dark:bg-zinc-900/40"
                        : "bg-slate-200 dark:bg-zinc-700"
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Field Editor */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-8">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-zinc-800">
              <div>
                <h3 className="text-sm font-semibold">{fieldMeta.label}</h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  Leave blank if not provided by the brand or vendor. Never alter factual dosages or warnings.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "edit", label: "Edit" },
                  { id: "html", label: "Raw HTML", icon: Code },
                  { id: "preview", label: "Preview", icon: Eye },
                  { id: "original", label: "Original" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      setEditorTab(tab.id as "edit" | "html" | "preview" | "original")
                    }
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      editorTab === tab.id
                        ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Rich-text helpers when editing */}
            {(editorTab === "edit" || editorTab === "html") && fieldMeta.richText && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => wrapSelection("<strong>", "</strong>")}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <Bold className="h-3 w-3" />
                  Bold
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection("<em>", "</em>")}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <Italic className="h-3 w-3" />
                  Italic
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection("<h3>", "</h3>")}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <Heading2 className="h-3 w-3" />
                  Heading
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection("<ul>\n  <li>", "</li>\n</ul>")}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <List className="h-3 w-3" />
                  List
                </button>
              </div>
            )}

            <div className="mt-3">
              {editorTab === "edit" && (
                fieldMeta.multiline ? (
                  <textarea
                    rows={12}
                    value={currentVal}
                    onChange={(e) => updateField(activeField, e.target.value)}
                    placeholder={`Enter ${fieldMeta.label.toLowerCase()}...`}
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm leading-relaxed dark:border-zinc-700 dark:bg-zinc-950"
                  />
                ) : (
                  <input
                    type="text"
                    value={currentVal}
                    onChange={(e) => updateField(activeField, e.target.value)}
                    placeholder={`Enter ${fieldMeta.label.toLowerCase()}...`}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                  />
                )
              )}

              {editorTab === "html" && (
                <textarea
                  rows={12}
                  value={currentVal}
                  onChange={(e) => updateField(activeField, e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                />
              )}

              {editorTab === "preview" && (
                <div
                  className="prose prose-sm dark:prose-invert min-h-[220px] max-w-none rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm dark:border-zinc-800 dark:bg-zinc-950"
                  dangerouslySetInnerHTML={{
                    __html:
                      sanitizeHtml(currentVal) ||
                      "<p class='text-slate-400'>No content for this field.</p>",
                  }}
                />
              )}

              {editorTab === "original" && (
                <div className="min-h-[220px] whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                  {originalVal || "No original retrieved value for this field."}
                </div>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-zinc-800">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleCopyField(currentVal, activeField)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {copiedKey === activeField ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === activeField ? "Copied" : "Copy Field"}
              </button>
              <button
                type="button"
                onClick={() => handleExportSingleField(activeField)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export Field (.txt)
              </button>
            </div>

            <span className="text-[11px] text-slate-400">
              {currentVal.length} characters
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
