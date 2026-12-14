"use client";

import { usePathname } from "next/navigation";

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Dashboard", subtitle: "Security posture overview" },
  "/scans": { title: "Scans", subtitle: "Run scans and view history" },
  "/alerts": { title: "Alerts", subtitle: "Sensitive data findings" },
  "/patterns": { title: "Patterns", subtitle: "Detected data patterns" },
  "/timeline": { title: "Timeline", subtitle: "Alert activity over time" },
  "/sources": { title: "Sources", subtitle: "Configured data sources" },
  "/cases": { title: "Cases", subtitle: "TheHive case management" },
  "/settings": { title: "Settings", subtitle: "Notifications and integrations" },
};

export function PageHeader() {
  const pathname = usePathname();
  const pageInfo = pageTitles[pathname] || { title: "Dashboard", subtitle: "" };

  return (
    <header className="h-14 sticky top-0 z-20 border-b border-cyber-border bg-[hsl(var(--sidebar-background))]/80 backdrop-blur-md flex items-center px-6 gap-4">
      <div className="flex flex-col justify-center">
        <span className="font-semibold leading-none tracking-tight">{pageInfo.title}</span>
        {pageInfo.subtitle && (
          <span className="text-xs text-muted-foreground mt-0.5">{pageInfo.subtitle}</span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="w-1.5 h-1.5 rounded-full bg-cyber-green animate-pulse" />
          Live
        </span>
      </div>
    </header>
  );
}
