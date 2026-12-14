"use client";

import type { Project } from "@/types/asset-finder";
import { DEFAULT_EXPORT_SETTINGS } from "@/lib/defaults";

const DB_NAME = "brand-asset-finder-db";
const DB_VERSION = 1;
const STORE_PROJECTS = "projects";
const ACTIVE_PROJECT_KEY = "baf-active-project-id";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open IndexedDB."));
  });
}

export async function listProjects(): Promise<Project[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as Project[]) || [];
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error("Failed to list projects."));
  });
}

export async function saveProject(project: Project): Promise<void> {
  const db = await openDb();
  const updated: Project = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    const store = tx.objectStore(STORE_PROJECTS);
    store.put(updated);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save project."));
  });
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readonly");
    const store = tx.objectStore(STORE_PROJECTS);
    const req = store.get(id);
    req.onsuccess = () => resolve((req.result as Project) || null);
    req.onerror = () => reject(req.error ?? new Error("Failed to load project."));
  });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    const store = tx.objectStore(STORE_PROJECTS);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to delete project."));
  });
}

export async function clearAllProjects(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, "readwrite");
    const store = tx.objectStore(STORE_PROJECTS);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to clear projects."));
  });
}

export function getActiveProjectId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_PROJECT_KEY);
}

export function setActiveProjectId(id: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACTIVE_PROJECT_KEY, id);
}

export function serializeProjectBackup(project: Project): string {
  return JSON.stringify(
    {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      application: "Brand Asset Finder",
      project,
    },
    null,
    2
  );
}

export function parseProjectBackup(rawJson: string): Project {
  const parsed = JSON.parse(rawJson) as {
    schemaVersion?: number;
    project?: Partial<Project>;
  };

  const candidate = parsed?.project ?? (parsed as Partial<Project>);
  if (!candidate || typeof candidate !== "object" || !Array.isArray(candidate.products)) {
    throw new Error("Invalid project backup JSON: missing project or products array.");
  }

  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: typeof candidate.name === "string" && candidate.name.trim()
      ? `${candidate.name.trim()} (Imported)`
      : "Imported Brand Project",
    brandName: typeof candidate.brandName === "string" ? candidate.brandName : "",
    sourceUrl: typeof candidate.sourceUrl === "string" ? candidate.sourceUrl : "",
    sourceType: candidate.sourceType || "manual-upload",
    discoveryStatus: candidate.discoveryStatus || "manual",
    discoveryNote: candidate.discoveryNote,
    products: candidate.products,
    exportSettings: {
      ...DEFAULT_EXPORT_SETTINGS,
      ...(candidate.exportSettings || {}),
    },
    createdAt: candidate.createdAt || now,
    updatedAt: now,
  };
}
