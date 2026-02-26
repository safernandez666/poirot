"use client";

import { Sidebar } from "./sidebar";
import { PageHeader } from "./page-header";

export function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen bg-cyber-black">
      {/* Sidebar — fixed, always visible on desktop */}
      <Sidebar />

      {/* Spacer that matches the sidebar width */}
      <div className="hidden md:block shrink-0 w-60 transition-all duration-300" />

      {/* Main content */}
      <div className="flex flex-col flex-1 min-w-0">
        <PageHeader />
        <main className="flex-1 overflow-auto p-6 bg-cyber-grid">{children}</main>
      </div>
    </div>
  );
}
