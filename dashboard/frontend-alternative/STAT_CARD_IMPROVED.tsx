"use client";

import { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  color?: "cyan" | "green" | "amber" | "red" | "purple";
  onClick?: () => void;
}

const colorStyles = {
  cyan:   { card: "from-cyan-500/10 to-blue-500/5 border-cyan-500/20",   icon: "bg-cyan-500/10 border-cyan-500/20",   text: "text-cyber-cyan",   glow: "bg-cyan-500" },
  green:  { card: "from-green-500/10 to-emerald-500/5 border-green-500/20", icon: "bg-green-500/10 border-green-500/20", text: "text-green-400",  glow: "bg-green-500" },
  amber:  { card: "from-amber-500/10 to-orange-500/5 border-amber-500/20",  icon: "bg-amber-500/10 border-amber-500/20",  text: "text-amber-400",  glow: "bg-amber-500" },
  red:    { card: "from-red-500/10 to-rose-500/5 border-red-500/20",        icon: "bg-red-500/10 border-red-500/20",        text: "text-red-400",    glow: "bg-red-500" },
  purple: { card: "from-purple-500/10 to-pink-500/5 border-purple-500/20",  icon: "bg-purple-500/10 border-purple-500/20",  text: "text-purple-400", glow: "bg-purple-500" },
};

export function StatCard({ title, value, subtitle, icon: Icon, color = "cyan", onClick }: StatCardProps) {
  const styles = colorStyles[color];
  return (
    <div
      onClick={onClick}
      className={cn(
        "relative p-5 rounded-xl border bg-gradient-to-br overflow-hidden",
        styles.card,
        onClick && "cursor-pointer hover:scale-[1.02] transition-transform duration-200"
      )}
    >
      {/* Background glow */}
      <div className={cn("absolute -right-8 -top-8 w-24 h-24 rounded-full blur-3xl opacity-15", styles.glow)} />

      <div className="relative">
        <div className={cn("inline-flex p-2.5 rounded-lg border mb-3", styles.icon)}>
          <Icon className={cn("h-5 w-5", styles.text)} />
        </div>
        <p className="text-xs text-muted-foreground mb-1">{title}</p>
        <p className="text-2xl font-bold tracking-tight tabular-nums">{value}</p>
        {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
      </div>
    </div>
  );
}
