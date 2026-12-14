"use client";

import React from "react";
import { WorkspaceProvider, useWorkspace } from "@/context/WorkspaceContext";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardView } from "@/components/views/DashboardView";
import { DiscoverView } from "@/components/views/DiscoverView";
import { ImageLibraryView } from "@/components/views/ImageLibraryView";
import { DescriptionManagerView } from "@/components/views/DescriptionManagerView";
import { ProjectsView } from "@/components/views/ProjectsView";
import { SettingsView } from "@/components/views/SettingsView";

function WorkspaceRouter() {
  const { activeView } = useWorkspace();

  return (
    <AppShell>
      {activeView === "dashboard" && <DashboardView />}
      {activeView === "discover" && <DiscoverView />}
      {activeView === "images" && <ImageLibraryView />}
      {activeView === "descriptions" && <DescriptionManagerView />}
      {activeView === "projects" && <ProjectsView />}
      {activeView === "settings" && <SettingsView />}
    </AppShell>
  );
}

export default function HomePage() {
  return (
    <WorkspaceProvider>
      <WorkspaceRouter />
    </WorkspaceProvider>
  );
}
