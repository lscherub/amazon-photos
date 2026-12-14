"use client";

import React, { useState } from "react";
import {
  Download,
  FolderPlus,
  Info,
  Trash2,
  Upload,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import { serializeProjectBackup } from "@/lib/storage/indexeddb";
import { triggerBlobDownload } from "@/lib/export/exporter";
import { sanitizeClientFilename } from "@/lib/import/file-importers";

export function ProjectsView() {
  const {
    project,
    projects,
    switchProject,
    createNewProject,
    removeProject,
    importProjectJson,
    clearLocalProjects,
    updateProject,
  } = useWorkspace();

  const [newName, setNewName] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const title = newName.trim() || "New Brand Project";
    await createNewProject(title);
    setNewName("");
    setStatusMsg(`Created and switched to "${title}".`);
  }

  function handleExportBackup() {
    const json = serializeProjectBackup(project);
    const filename = `${sanitizeClientFilename(project.name)}-backup.json`;
    triggerBlobDownload(
      new Blob([json], { type: "application/json" }),
      filename
    );
    setStatusMsg(`Exported project backup: ${filename}`);
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      const imported = await importProjectJson(text);
      setStatusMsg(`Imported project "${imported.name}".`);
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Failed to import JSON backup."
      );
    }
  }

  return (
    <div className="space-y-6">
      {/* Local Storage Notice */}
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
        <div>
          <p className="font-semibold text-slate-900 dark:text-zinc-100">
            Browser-Local Project Storage (IndexedDB)
          </p>
          <p className="mt-0.5">
            Projects, discovered products, selected images, ordering, and edited descriptions are saved locally in this browser&apos;s IndexedDB. Data is not synchronized across devices or browsers—use JSON Backup to transfer or archive a project.
          </p>
        </div>
      </div>

      {/* Create & Backup Actions */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h3 className="text-sm font-semibold">Create New Project</h3>
          <div className="mt-3 flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. AOR Q4 Catalog"
              className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-900"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Create
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="text-sm font-semibold">Backup & Restore</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export Active Project JSON
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
              <Upload className="h-3.5 w-3.5" />
              Import JSON Backup
              <input
                type="file"
                accept=".json"
                onChange={handleImportBackup}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={async () => {
                await clearLocalProjects();
                setStatusMsg("Cleared all local browser projects.");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All Local Data
            </button>
          </div>
        </div>
      </div>

      {statusMsg && (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
          {statusMsg}
        </p>
      )}

      {/* Rename Active Project */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="text-sm font-semibold">Active Project Details</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">Project Name</label>
            <input
              type="text"
              value={project.name}
              onChange={(e) =>
                updateProject((prev) => ({ ...prev, name: e.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Brand Name</label>
            <input
              type="text"
              value={project.brandName}
              onChange={(e) =>
                updateProject((prev) => ({ ...prev, brandName: e.target.value }))
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
        </div>
      </div>

      {/* Saved Projects List */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="text-sm font-semibold">Saved Local Projects ({projects.length})</h3>
        <div className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800">
          {projects.map((p) => {
            const isActive = p.id === project.id;
            return (
              <div
                key={p.id}
                className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{p.name}</span>
                    {isActive && (
                      <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {p.products.length} product(s) · Updated{" "}
                    {new Date(p.updatedAt).toLocaleString()}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => switchProject(p.id)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                    >
                      Open
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeProject(p.id)}
                    aria-label="Delete project"
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
