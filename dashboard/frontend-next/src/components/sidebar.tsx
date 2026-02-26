"use client";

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
} from "lucide-react";
import { MoustacheIcon } from "./icons";
import { useFeatures, useNotifications } from "@/hooks/use-api";
import { Badge } from "@/components/ui/badge";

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
  const { data: features, refetch: refetchFeatures } = useFeatures();
  const { refetch: refetchNotifications } = useNotifications();

  // Poll to detect changes in TheHive state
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
        "fixed inset-y-0 left-0 z-40 flex h-screen w-60 flex-col border-r shadow-xl",
        "bg-[hsl(var(--sidebar-background))] text-[hsl(var(--sidebar-foreground))]",
        "transition-transform duration-200 ease-in-out",
        open ? "translate-x-0" : "-translate-x-full",
        className
      )}
    >
      {/* Logo */}
      <div className="flex h-14 items-center border-b px-4 border-[hsl(var(--sidebar-border))]">
        <Link href="/" className="flex items-center gap-2">
          <MoustacheIcon className="h-6 w-6 text-primary mt-1 shrink-0" />
          <span className="text-base font-bold leading-none">Poirot</span>
          <Badge
            variant="secondary"
            className="h-4 px-1.5 text-[10px] font-semibold leading-none"
          >
            DSPM
          </Badge>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-4">
        {navSections.map((section) => {
          const visibleItems = section.items.filter(
            (item) => !item.requiresTheHive || thehiveEnabled
          );

          if (visibleItems.length === 0) return null;

          return (
            <div key={section.label}>
              <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-[hsl(var(--sidebar-foreground))] opacity-50">
                {section.label}
              </p>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:text-[hsl(var(--sidebar-accent-foreground))]"
                        )}
                      >
                        <item.icon className="h-4 w-4 shrink-0" />
                        {item.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* User footer */}
      <div className="border-t border-[hsl(var(--sidebar-border))] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-bold">
            PD
          </div>
          <div className="flex flex-col min-w-0">
            <span className="truncate text-sm font-medium leading-none">Poirot DSPM</span>
            <span className="text-xs text-[hsl(var(--sidebar-foreground))] opacity-50 mt-0.5">
              v1.0
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
