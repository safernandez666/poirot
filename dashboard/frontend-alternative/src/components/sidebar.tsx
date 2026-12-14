"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  AlertTriangle,
  Activity,
  Database,
  Scan,
  Settings,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useFeatures } from "@/hooks/use-api";

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  requiresTheHive?: boolean;
}

const navItems: NavItem[] = [
  { title: "Dashboard", href: "/", icon: LayoutDashboard },
  { title: "Alerts", href: "/alerts", icon: AlertTriangle },
  { title: "Scans", href: "/scans", icon: Scan },
  { title: "Sources", href: "/sources", icon: Database },
  { title: "Timeline", href: "/timeline", icon: Activity },
  { title: "Cases", href: "/cases", icon: Briefcase, requiresTheHive: true },
  { title: "Settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { data: features } = useFeatures();

  const thehiveEnabled = features?.thehive_enabled ?? false;

  const visibleItems = navItems.filter(
    (item) => !item.requiresTheHive || thehiveEnabled
  );

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 80 : 260 }}
      transition={{ duration: 0.3, ease: "easeInOut" }}
      className="relative flex flex-col h-screen bg-cyber-dark border-r border-cyber-border"
    >
      {/* Logo */}
      <div className="flex items-center h-16 px-4 border-b border-cyber-border">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600">
            <Shield className="h-5 w-5 text-white" />
          </div>
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <span className="font-bold text-lg tracking-tight">Poirot</span>
              <span className="text-xs text-cyber-cyan ml-1">PRO</span>
            </motion.div>
          )}
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
        {visibleItems.map((item, index) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;

          return (
            <motion.div
              key={item.href}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05 }}
            >
              <Link
                href={item.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg transition-all duration-200",
                  "hover:bg-cyber-panel group",
                  isActive
                    ? "bg-cyber-panel text-cyber-cyan border border-cyber-cyan/30"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon
                  className={cn(
                    "h-5 w-5 shrink-0 transition-colors",
                    isActive
                      ? "text-cyber-cyan"
                      : "text-muted-foreground group-hover:text-cyber-cyan"
                  )}
                />
                {!collapsed && (
                  <span className="font-medium text-sm">{item.title}</span>
                )}
                {isActive && !collapsed && (
                  <motion.div
                    layoutId="activeIndicator"
                    className="ml-auto w-1.5 h-1.5 rounded-full bg-cyber-cyan"
                  />
                )}
              </Link>
            </motion.div>
          );
        })}
      </nav>

      {/* Collapse button */}
      <div className="p-3 border-t border-cyber-border">
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="flex items-center justify-center w-full p-2 rounded-lg text-muted-foreground hover:text-cyber-cyan hover:bg-cyber-panel transition-colors"
        >
          {collapsed ? (
            <ChevronRight className="h-5 w-5" />
          ) : (
            <>
              <ChevronLeft className="h-5 w-5 mr-2" />
              <span className="text-sm">Collapse</span>
            </>
          )}
        </button>
      </div>

      {/* Version */}
      {!collapsed && (
        <div className="px-4 py-3 text-xs text-muted-foreground border-t border-cyber-border">
          <div className="flex items-center justify-between">
            <span>v2.0.0-alt</span>
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              Online
            </span>
          </div>
        </div>
      )}
    </motion.aside>
  );
}
