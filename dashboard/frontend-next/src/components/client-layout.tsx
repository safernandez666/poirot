"use client";

import { Sidebar } from "./sidebar";
import { PageHeader } from "./page-header";
import { AuthProvider } from "./auth-provider";

export function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <div className="flex h-screen overflow-hidden bg-cyber-black">
        {/* Sidebar — inline flex item so collapse auto-resizes main */}
        <Sidebar />

        {/* Main content */}
        <div className="flex flex-col flex-1 min-w-0">
          <PageHeader />
          <main className="flex-1 overflow-auto p-6 bg-cyber-grid">{children}</main>
        </div>
      </div>
    </AuthProvider>
  );
}
