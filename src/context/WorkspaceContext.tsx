"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type {
  AppView,
  ExportHistoryEntry,
  ExportSettings,
  Product,
  Project,
} from "@/types/asset-finder";
import { createDefaultProject, INITIAL_PLACEHOLDER_PROJECT } from "@/lib/defaults";
import {
  clearAllProjects,
  deleteProject,
  getActiveProjectId,
  getProject,
  listProjects,
  parseProjectBackup,
  saveProject,
  setActiveProjectId,
} from "@/lib/storage/indexeddb";

interface WorkspaceContextValue {
  activeView: AppView;
  setActiveView: (view: AppView) => void;
  project: Project;
  projects: Project[];
  activeProductId: string | null;
  setActiveProductId: (id: string | null) => void;
  exportHistory: ExportHistoryEntry[];
  addExportHistory: (entry: Omit<ExportHistoryEntry, "id" | "timestamp">) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  isHydrated: boolean;
  updateProject: (updater: (prev: Project) => Project) => void;
  addProducts: (newProducts: Product[]) => void;
  updateProduct: (productId: string, updater: (prev: Product) => Product) => void;
  removeProduct: (productId: string) => void;
  updateExportSettings: (patch: Partial<ExportSettings>) => void;
  switchProject: (projectId: string) => Promise<void>;
  createNewProject: (name?: string) => Promise<void>;
  removeProject: (projectId: string) => Promise<void>;
  importProjectJson: (rawJson: string) => Promise<Project>;
  clearLocalProjects: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [activeView, setActiveView] = useState<AppView>("dashboard");
  const [project, setProject] = useState<Project>(INITIAL_PLACEHOLDER_PROJECT);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProductId, setActiveProductId] = useState<string | null>(null);
  const [exportHistory, setExportHistory] = useState<ExportHistoryEntry[]>([]);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [isHydrated, setIsHydrated] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Initialize theme from localStorage / system preference
  useEffect(() => {
    const storedTheme = window.localStorage.getItem("baf-theme");
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    const initial =
      storedTheme === "dark" || (!storedTheme && prefersDark) ? "dark" : "light";
    document.documentElement.classList.toggle("dark", initial === "dark");
    queueMicrotask(() => setTheme(initial));
  }, []);

  // Hydrate projects from IndexedDB
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      try {
        const storedList = await listProjects();
        const activeId = getActiveProjectId();
        let active: Project | null = null;

        if (activeId) {
          active = await getProject(activeId);
        }
        if (!active && storedList.length > 0) {
          active = storedList[0];
        }
        if (!active) {
          active = createDefaultProject("Default Brand Project");
          await saveProject(active);
        }

        if (!cancelled) {
          setProject(active);
          setActiveProjectId(active.id);
          setActiveProductId(active.products[0]?.id ?? null);
          const refreshed = await listProjects();
          setProjects(refreshed);
          setIsHydrated(true);
        }
      } catch {
        if (!cancelled) {
          setIsHydrated(true);
        }
      }
    }
    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced persist to IndexedDB whenever project changes after hydration
  useEffect(() => {
    if (!isHydrated) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(async () => {
      try {
        await saveProject(project);
        const refreshed = await listProjects();
        setProjects(refreshed);
      } catch {
        // IndexedDB quota or private browsing fallback
      }
    }, 350);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [project, isHydrated]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem("baf-theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  }, []);

  const updateProject = useCallback((updater: (prev: Project) => Project) => {
    setProject((prev) => ({
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const addProducts = useCallback((newProducts: Product[]) => {
    if (newProducts.length === 0) return;
    setProject((prev) => ({
      ...prev,
      products: [...prev.products, ...newProducts],
      updatedAt: new Date().toISOString(),
    }));
    setActiveProductId((curr) => curr ?? newProducts[0].id);
  }, []);

  const updateProduct = useCallback(
    (productId: string, updater: (prev: Product) => Product) => {
      setProject((prev) => ({
        ...prev,
        products: prev.products.map((p) =>
          p.id === productId
            ? { ...updater(p), updatedAt: new Date().toISOString() }
            : p
        ),
        updatedAt: new Date().toISOString(),
      }));
    },
    []
  );

  const removeProduct = useCallback((productId: string) => {
    setProject((prev) => {
      const remaining = prev.products.filter((p) => p.id !== productId);
      setActiveProductId((curr) =>
        curr === productId ? remaining[0]?.id ?? null : curr
      );
      return {
        ...prev,
        products: remaining,
        updatedAt: new Date().toISOString(),
      };
    });
  }, []);

  const updateExportSettings = useCallback((patch: Partial<ExportSettings>) => {
    setProject((prev) => ({
      ...prev,
      exportSettings: { ...prev.exportSettings, ...patch },
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const addExportHistory = useCallback(
    (entry: Omit<ExportHistoryEntry, "id" | "timestamp">) => {
      setExportHistory((prev) => [
        {
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          ...entry,
        },
        ...prev.slice(0, 24),
      ]);
    },
    []
  );

  const switchProject = useCallback(async (projectId: string) => {
    const found = await getProject(projectId);
    if (!found) return;
    setProject(found);
    setActiveProjectId(found.id);
    setActiveProductId(found.products[0]?.id ?? null);
  }, []);

  const createNewProject = useCallback(async (name?: string) => {
    const created = createDefaultProject(name || "New Brand Project");
    await saveProject(created);
    const refreshed = await listProjects();
    setProjects(refreshed);
    setProject(created);
    setActiveProjectId(created.id);
    setActiveProductId(null);
  }, []);

  const removeProject = useCallback(
    async (projectId: string) => {
      await deleteProject(projectId);
      const refreshed = await listProjects();
      if (refreshed.length === 0) {
        const fresh = createDefaultProject("Default Brand Project");
        await saveProject(fresh);
        setProjects([fresh]);
        setProject(fresh);
        setActiveProjectId(fresh.id);
        setActiveProductId(null);
        return;
      }
      setProjects(refreshed);
      if (project.id === projectId) {
        setProject(refreshed[0]);
        setActiveProjectId(refreshed[0].id);
        setActiveProductId(refreshed[0].products[0]?.id ?? null);
      }
    },
    [project.id]
  );

  const importProjectJson = useCallback(async (rawJson: string) => {
    const imported = parseProjectBackup(rawJson);
    await saveProject(imported);
    const refreshed = await listProjects();
    setProjects(refreshed);
    setProject(imported);
    setActiveProjectId(imported.id);
    setActiveProductId(imported.products[0]?.id ?? null);
    return imported;
  }, []);

  const clearLocalProjects = useCallback(async () => {
    await clearAllProjects();
    const fresh = createDefaultProject("Default Brand Project");
    await saveProject(fresh);
    setProjects([fresh]);
    setProject(fresh);
    setActiveProjectId(fresh.id);
    setActiveProductId(null);
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        activeView,
        setActiveView,
        project,
        projects,
        activeProductId,
        setActiveProductId,
        exportHistory,
        addExportHistory,
        theme,
        toggleTheme,
        isHydrated,
        updateProject,
        addProducts,
        updateProduct,
        removeProduct,
        updateExportSettings,
        switchProject,
        createNewProject,
        removeProject,
        importProjectJson,
        clearLocalProjects,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within WorkspaceProvider.");
  }
  return ctx;
}
