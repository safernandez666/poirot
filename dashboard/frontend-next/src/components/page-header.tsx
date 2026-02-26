"use client";

import { usePathname } from "next/navigation";
import { ModeToggle } from "@/components/mode-toggle";
import { Button } from "@/components/ui/button";
import { PanelLeft } from "lucide-react";

const pageTitles: Record<string, { title: string; subtitle: string }> = {
  "/": {
    title: "Dashboard",
    subtitle: "Security posture overview",
  },
  "/scans": {
    title: "Scans",
    subtitle: "Run scans and view history",
  },
  "/alerts": {
    title: "Alerts",
    subtitle: "Sensitive data findings",
  },
  "/patterns": {
    title: "Patterns",
    subtitle: "Detected data patterns",
  },
  "/timeline": {
    title: "Timeline",
    subtitle: "Alert activity over time",
  },
  "/sources": {
    title: "Sources",
    subtitle: "Configured data sources",
  },
  "/cases": {
    title: "Cases",
    subtitle: "TheHive case management",
  },
  "/settings": {
    title: "Settings",
    subtitle: "Notifications and integrations",
  },
};

interface PageHeaderProps {
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}

export function PageHeader({ sidebarOpen, onToggleSidebar }: PageHeaderProps) {
  const pathname = usePathname();
  const pageInfo = pageTitles[pathname] || { title: "Dashboard", subtitle: "" };

  return (
    <header className="h-14 sticky top-0 z-20 border-b bg-background/95 backdrop-blur flex items-center justify-between px-4 gap-3">
      <div className="flex items-center gap-3">
        {/* Sidebar toggle */}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          onClick={onToggleSidebar}
          title={sidebarOpen ? "Close sidebar" : "Open sidebar"}
        >
          <PanelLeft className="h-4 w-4" />
        </Button>

        <div className="flex flex-col justify-center">
          <span className="font-semibold leading-none">{pageInfo.title}</span>
          {pageInfo.subtitle && (
            <span className="text-xs text-muted-foreground mt-0.5">{pageInfo.subtitle}</span>
          )}
        </div>
      </div>
      <ModeToggle />
    </header>
  );
}
