"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  AlertTriangle,
  Fingerprint,
  Database,
  Briefcase,
  Settings,
  Play,
  Activity,
  ChevronLeft,
  ChevronRight,
  Shield,
} from "lucide-react";
import { useFeatures, useNotifications } from "@/hooks/use-api";

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  requiresTheHive?: boolean;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    label: "Main",
    items: [
      { title: "Dashboard", href: "/", icon: LayoutDashboard },
      { title: "Scans", href: "/scans", icon: Play },
    ],
  },
  {
    label: "Monitoring",
    items: [
      { title: "Alerts", href: "/alerts", icon: AlertTriangle },
      { title: "Patterns", href: "/patterns", icon: Fingerprint },
      { title: "Timeline", href: "/timeline", icon: Activity },
      { title: "Sources", href: "/sources", icon: Database },
    ],
  },
  {
    label: "Integrations",
    items: [
      { title: "Cases", href: "/cases", icon: Briefcase, requiresTheHive: true },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Settings", href: "/settings", icon: Settings },
    ],
  },
];

interface SidebarProps {
  open?: boolean;
  className?: string;
}

export function Sidebar({ open = true, className }: SidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { data: features, refetch: refetchFeatures } = useFeatures();
  const { refetch: refetchNotifications } = useNotifications();

  useEffect(() => {
    const interval = setInterval(() => {
      refetchFeatures();
      refetchNotifications();
    }, 3000);
    return () => clearInterval(interval);
  }, [refetchFeatures, refetchNotifications]);

  const thehiveEnabled = features?.thehive_enabled ?? false;

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex h-screen flex-col border-r transition-all duration-300 ease-in-out",
        "bg-[hsl(var(--sidebar-background))] border-cyber-border",
        collapsed ? "w-[68px]" : "w-60",
        open ? "translate-x-0" : "-translate-x-full",
        className
      )}
    >
      {/* Logo */}
      <div className="flex h-14 items-center border-b border-cyber-border px-4 gap-3">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 shrink-0">
            <Shield className="h-4 w-4 text-white" />
          </div>
          {!collapsed && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-bold text-sm tracking-tight whitespace-nowrap">Poirot</span>
              <span className="text-[10px] font-semibold text-cyber-cyan bg-cyber-cyan/10 border border-cyber-cyan/30 px-1.5 py-0.5 rounded">
                DSPM
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-4">
        {navSections.map((section) => {
          const visibleItems = section.items.filter(
            (item) => !item.requiresTheHive || thehiveEnabled
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={section.label}>
              {!collapsed && (
                <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
                  {section.label}
                </p>
              )}
              <ul className="space-y-0.5 mt-1">
                {visibleItems.map((item) => {
                  const isActive = pathname === item.href;
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        title={collapsed ? item.title : undefined}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                          isActive
                            ? "bg-cyber-panel text-cyber-cyan border border-cyber-cyan/25"
                            : "text-muted-foreground hover:bg-cyber-panel/50 hover:text-foreground",
                          collapsed && "justify-center px-2"
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors",
                            isActive ? "text-cyber-cyan" : "text-muted-foreground group-hover:text-cyber-cyan"
                          )}
                        />
                        {!collapsed && (
                          <span className="flex-1">{item.title}</span>
                        )}
                        {isActive && !collapsed && (
                          <span className="w-1.5 h-1.5 rounded-full bg-cyber-cyan animate-pulse-glow shrink-0" />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Collapse button */}
      <div className="border-t border-cyber-border p-3">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            "flex items-center rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-panel/50 transition-all duration-200",
            collapsed ? "justify-center w-full px-2" : "gap-2 w-full"
          )}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span className="text-xs">Collapse</span>
            </>
          )}
        </button>
      </div>

      {/* Status footer */}
      {!collapsed && (
        <div className="px-4 py-3 border-t border-cyber-border">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-mono">v1.0</span>
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-cyber-green animate-pulse" />
              Online
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
