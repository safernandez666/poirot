"use client";

import { motion } from "framer-motion";
import { TrendingUp, TrendingDown, LucideIcon } from "lucide-react";

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  trend?: {
    value: number;
    positive: boolean;
  };
  color?: "cyan" | "green" | "amber" | "red" | "purple";
  delay?: number;
  onClick?: () => void;
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  color = "cyan",
  delay = 0,
  onClick,
}: StatCardProps) {
  const colors = {
    cyan: "from-cyan-500/20 to-blue-500/10 border-cyan-500/30 text-cyan-400",
    green: "from-green-500/20 to-emerald-500/10 border-green-500/30 text-green-400",
    amber: "from-amber-500/20 to-orange-500/10 border-amber-500/30 text-amber-400",
    red: "from-red-500/20 to-rose-500/10 border-red-500/30 text-red-400",
    purple: "from-purple-500/20 to-pink-500/10 border-purple-500/30 text-purple-400",
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
      onClick={onClick}
      className={`
        relative p-5 rounded-xl border bg-gradient-to-br ${colors[color]}
        ${onClick ? "cursor-pointer hover:scale-[1.02] transition-transform" : ""}
        overflow-hidden group
      `}
    >
      {/* Background glow effect */}
      <div
        className={`
          absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-20
          bg-${color}-500 group-hover:opacity-30 transition-opacity
        `}
      />

      <div className="relative">
        <div className="flex items-start justify-between mb-3">
          <div
            className={`
              p-2.5 rounded-lg bg-cyber-dark/50 border border-${color}-500/30
            `}
          >
            <Icon className={`h-5 w-5 text-${color}-400`} />
          </div>
          {trend && (
            <div
              className={`
                flex items-center gap-1 text-xs font-medium
                ${trend.positive ? "text-green-400" : "text-red-400"}
              `}
            >
              {trend.positive ? (
                <TrendingUp className="h-3.5 w-3.5" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" />
              )}
              {Math.abs(trend.value)}%
            </div>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">{title}</p>
          <motion.p
            className="text-2xl font-bold tracking-tight"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: delay + 0.2, type: "spring" }}
          >
            {value}
          </motion.p>
          {subtitle && (
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          )}
        </div>
      </div>
    </motion.div>
  );
}
