"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  AlertTriangle,
  Fingerprint,
  Database,
  Briefcase,
  Settings,
  Activity,
  ChevronLeft,
  ChevronRight,
  Shield,
  Scan,
  Radio,
  Timer,
  FileText,
  BookOpen,
  Server,
  LogOut,
  User,
  BarChart3,
  Bell,
  CalendarClock,
  Sun,
  Moon,
} from "lucide-react";
import { useFeatures, useNotifications, useScanStatus, useSystemInfo } from "@/hooks/use-api";
import { useAuth } from "./auth-provider";
import { useTheme } from "next-themes";
import { motion, AnimatePresence } from "framer-motion";

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  requiresTheHive?: boolean;
  requiresAdmin?: boolean;
  badge?: React.ReactNode;
}

interface NavSection {
  label: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    label: "Operations",
    items: [
      { title: "Overview", href: "/overview", icon: LayoutDashboard },
      { title: "Dashboard", href: "/", icon: Activity },
      { title: "Scans", href: "/scans", icon: Scan },
      { title: "Scheduling", href: "/scheduling", icon: CalendarClock },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { title: "Alerts", href: "/alerts", icon: AlertTriangle },
      { title: "Patterns", href: "/patterns", icon: Fingerprint },
      { title: "Timeline", href: "/timeline", icon: Activity },
      { title: "Sources", href: "/sources", icon: Database },
      { title: "Compare", href: "/compare", icon: BarChart3 },
      { title: "Reports", href: "/reports", icon: FileText },
    ],
  },
  {
    label: "Integrations",
    items: [
      { title: "Cases", href: "/cases", icon: Briefcase, requiresTheHive: true },
      { title: "Notifications", href: "/notifications", icon: Bell },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Settings", href: "/settings", icon: Settings, requiresAdmin: true },
      { title: "Status",   href: "/status",   icon: Server },
      { title: "Docs",     href: "/docs",     icon: BookOpen },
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
  const [mounted, setMounted] = useState(false);
  const { authEnabled, user: authUser, logout, isAdmin } = useAuth();
  const { data: features, refetch: refetchFeatures } = useFeatures();
  const { refetch: refetchNotifications } = useNotifications();
  const { data: scanStatus } = useScanStatus(5000);
  const { data: systemInfo } = useSystemInfo();
  const { theme, setTheme } = useTheme();

  // Avoid hydration mismatch
  useEffect(() => {
    setMounted(true);
  }, []);

  const isScanning = scanStatus?.running ?? false;
  const buildVersion = systemInfo?.build_commit
    ? systemInfo.build_commit === 'dev' ? 'dev' : systemInfo.build_commit.slice(0, 7)
    : null;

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
        "relative flex h-screen flex-col border-r shrink-0 transition-all duration-300 ease-out",
        "bg-cyber-black border-cyber-border",
        collapsed ? "w-[72px]" : "w-64",
        className
      )}
    >
      {/* Logo */}
      <div className="flex h-16 items-center border-b border-cyber-border px-4 gap-3">
        <Link href="/" className="flex items-center gap-3 min-w-0 group">
          <div className="relative flex items-center justify-center w-10 h-10 rounded-xl shrink-0">
            {/* Glow effect */}
            <div className="absolute inset-0 rounded-xl bg-cyber-cyan/20 blur-lg opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            {/* Icon container */}
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-cyber-cyan/20 to-cyan-600/10 border border-cyber-cyan/30">
              <Shield className="h-5 w-5 text-cyber-cyan" />
            </div>
          </div>
          {!collapsed && (
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-base tracking-tight whitespace-nowrap text-foreground">Poirot</span>
              <span className="text-[10px] font-semibold text-cyber-cyan uppercase tracking-wider">DSPM</span>
            </div>
          )}
        </Link>
      </div>

      {/* Scan Status Banner */}
      <AnimatePresence>
        {isScanning && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-b border-cyber-cyan/20 bg-cyber-cyan/5"
          >
            <Link href="/scans" className={cn(
              "flex items-center gap-2 px-4 py-2 hover:bg-cyber-cyan/10 transition-colors",
              collapsed && "justify-center px-2"
            )}>
              <div className="relative">
                <Scan className="h-4 w-4 text-cyber-cyan" />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-cyber-cyan rounded-full animate-ping" />
              </div>
              {!collapsed && (
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-cyber-cyan">Scan Running</span>
                    <Timer className="h-3 w-3 text-cyber-cyan/70" />
                  </div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    ID: {scanStatus?.scan_id?.slice(0, 8)}...
                  </div>
                </div>
              )}
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-2 space-y-5">
        {navSections.map((section) => {
          const visibleItems = section.items.filter(
            (item) => (!item.requiresTheHive || thehiveEnabled) && (!item.requiresAdmin || isAdmin)
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={section.label}>
              {/* Section Label */}
              {!collapsed && (
                <div className="flex items-center gap-2 px-3 mb-2">
                  <div className="h-px flex-1 bg-gradient-to-r from-cyber-border to-transparent" />
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">
                    {section.label}
                  </p>
                </div>
              )}

              <ul className="space-y-1">
                {visibleItems.map((item) => {
                  const isActive = pathname === item.href;
                  const Icon = item.icon;
                  const isScanPage = item.href === "/scans";

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        title={collapsed ? item.title : undefined}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 overflow-hidden",
                          isActive
                            ? "text-cyber-cyan"
                            : "text-muted-foreground hover:text-foreground",
                          collapsed && "justify-center px-2"
                        )}
                      >
                        {/* Active background */}
                        {isActive && (
                          <motion.div
                            layoutId="activeNav"
                            className="absolute inset-0 bg-cyber-panel border border-cyber-cyan/20 rounded-xl"
                            transition={{ type: "spring", stiffness: 500, damping: 30 }}
                          />
                        )}

                        {/* Hover glow */}
                        {!isActive && (
                          <div className="absolute inset-0 bg-cyber-cyan/5 opacity-0 group-hover:opacity-100 rounded-xl transition-opacity" />
                        )}

                        {/* Icon container */}
                        <div className={cn(
                          "relative z-10 p-1.5 rounded-lg transition-all duration-200",
                          isActive
                            ? "bg-cyber-cyan/20 text-cyber-cyan"
                            : "bg-cyber-dark text-muted-foreground group-hover:text-cyber-cyan group-hover:bg-cyber-cyan/10"
                        )}>
                          <Icon className="h-4 w-4 shrink-0" />
                        </div>

                        {/* Label */}
                        {!collapsed && (
                          <span className="relative z-10 flex-1">{item.title}</span>
                        )}

                        {/* Active indicator dot */}
                        {isActive && !collapsed && (
                          <motion.div
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            className="relative z-10 w-1.5 h-1.5 rounded-full bg-cyber-cyan shadow-[0_0_8px_rgba(0,240,255,0.8)]"
                          />
                        )}

                        {/* Scan running dot (collapsed mode) */}
                        {isScanPage && isScanning && collapsed && (
                          <span className="absolute top-1 right-1 w-2 h-2 bg-cyber-cyan rounded-full animate-pulse" />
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

      {/* User info + Theme toggle + Logout (only when auth is enabled) */}
      {authEnabled && authUser && (
        <div className="border-t border-cyber-border p-3">
          <div className={cn(
            "flex items-center rounded-xl px-3 py-2",
            collapsed ? "justify-center px-2 gap-2" : "gap-3"
          )}>
            <div className="p-1.5 rounded-lg bg-cyber-cyan/10 shrink-0">
              <User className="h-4 w-4 text-cyber-cyan" />
            </div>
            {!collapsed && (
              <div className="flex-1 min-w-0">
                <div className="text-xs font-medium text-foreground truncate">{authUser.name}</div>
                <div className="text-[10px] text-muted-foreground truncate">{authUser.email}</div>
              </div>
            )}
            {/* Theme toggle */}
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              disabled={!mounted}
              title={mounted ? (theme === "dark" ? "Switch to light mode" : "Switch to dark mode") : "Theme"}
              className="p-1.5 rounded-lg hover:bg-cyber-cyan/10 text-muted-foreground hover:text-cyber-cyan transition-colors shrink-0"
            >
              {mounted && theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={logout}
              title="Logout"
              className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Theme toggle when auth disabled */}
      {!authEnabled && (
        <div className="border-t border-cyber-border p-3">
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            disabled={!mounted}
            className={cn(
              "group flex items-center rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-panel/50 transition-all duration-200",
              collapsed ? "justify-center w-full px-2" : "gap-2 w-full"
            )}
          >
            <div className="p-1.5 rounded-lg bg-cyber-dark group-hover:bg-cyber-cyan/10 transition-colors">
              {mounted && theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </div>
            {!collapsed && (
              <span className="text-xs font-medium">
                {mounted ? (theme === "dark" ? "Light mode" : "Dark mode") : "Theme"}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Collapse button */}
      <div className="border-t border-cyber-border p-3">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            "group flex items-center rounded-xl px-3 py-2.5 text-sm text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-panel/50 transition-all duration-200",
            collapsed ? "justify-center w-full px-2" : "gap-2 w-full"
          )}
        >
          <div className="p-1.5 rounded-lg bg-cyber-dark group-hover:bg-cyber-cyan/10 transition-colors">
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </div>
          {!collapsed && <span className="text-xs font-medium">Collapse</span>}
        </button>
      </div>

      {/* Status footer */}
      {!collapsed && (
        <div className="px-4 py-3 border-t border-cyber-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="relative">
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                <div className="absolute inset-0 w-2 h-2 rounded-full bg-green-500 animate-ping opacity-75" />
              </div>
              <span className="text-xs font-medium text-muted-foreground">System Online</span>
            </div>
            <span className="text-[10px] font-mono text-muted-foreground/60">{buildVersion ?? '...'}</span>
          </div>
        </div>
      )}

      {collapsed && (
        <div className="py-3 border-t border-cyber-border flex justify-center">
          <div className="relative">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <div className="absolute inset-0 w-2 h-2 rounded-full bg-green-500 animate-ping opacity-75" />
          </div>
        </div>
      )}
    </aside>
  );
}
