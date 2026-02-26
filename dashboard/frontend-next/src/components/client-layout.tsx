"use client";

import { useState } from "react";
import { Sidebar } from "./sidebar";
import { PageHeader } from "./page-header";

export function ClientLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <div className="flex min-h-screen">
      {/* Fixed sidebar — floats above content but a spacer reserves its width */}
      <Sidebar open={sidebarOpen} />

      {/* Spacer that pushes main content when sidebar is open (desktop only) */}
      <div
        className={`hidden md:block shrink-0 transition-all duration-200 ease-in-out ${
          sidebarOpen ? "w-60" : "w-0"
        }`}
      />

      {/* Backdrop — mobile only */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-background/60 backdrop-blur-sm md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <div className="flex flex-col flex-1 min-w-0">
        <PageHeader
          sidebarOpen={sidebarOpen}
          onToggleSidebar={() => setSidebarOpen((v) => !v)}
        />
        <main className="flex-1 overflow-auto p-6">{children}</main>
      </div>
    </div>
  );
}
