"use client";

import React, { useState } from "react";
import {
  Compass,
  FileText,
  FolderKanban,
  Images,
  LayoutDashboard,
  Menu,
  Moon,
  PackageSearch,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { useWorkspace } from "@/context/WorkspaceContext";
import type { AppView } from "@/types/asset-finder";

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "discover", label: "Discover Products", icon: Compass },
  { id: "images", label: "Image Library", icon: Images },
  { id: "descriptions", label: "Description Manager", icon: FileText },
  { id: "projects", label: "Projects", icon: FolderKanban },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { activeView, setActiveView, project, theme, toggleTheme } =
    useWorkspace();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeProducts = project.products.filter((p) => !p.excluded);
  const selectedImagesCount = activeProducts.reduce(
    (sum, p) => sum + p.images.filter((i) => i.selected).length,
    0
  );

  const navContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-4 dark:border-zinc-800">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
            <PackageSearch className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Brand Asset Finder
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">
              Ecommerce Asset Studio
            </p>
          </div>
        </div>

        <div className="px-3 py-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/60">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Active Project
            </p>
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-zinc-100">
              {project.name}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
              {activeProducts.length} products · {selectedImagesCount} selected imgs
            </p>
          </div>
        </div>

        <nav className="space-y-1 px-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 p-3 dark:border-zinc-800">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <span>{theme === "dark" ? "Dark Mode" : "Light Mode"}</span>
          {theme === "dark" ? (
            <Moon className="h-3.5 w-3.5" />
          ) : (
            <Sun className="h-3.5 w-3.5" />
          )}
        </button>
        <p className="mt-2 px-1 text-[11px] leading-snug text-slate-400 dark:text-zinc-500">
          Browser-local storage only. No cloud sync or external database.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-950 lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 bg-white dark:bg-zinc-950">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-3 top-3 rounded-md p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-semibold tracking-tight">
                {NAV_ITEMS.find((n) => n.id === activeView)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
            <span className="hidden sm:inline">
              Export Format:{" "}
              <strong className="uppercase text-slate-800 dark:text-zinc-200">
                {project.exportSettings.format}
              </strong>{" "}
              ({project.exportSettings.quality}%)
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
