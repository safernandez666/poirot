"use client";

import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

interface ProgressBarProps {
  value: number;
  max?: number;
  size?: "sm" | "md" | "lg";
  variant?: "default" | "gradient" | "severity";
  showValue?: boolean;
  className?: string;
  animated?: boolean;
}

export function ProgressBar({
  value,
  max = 100,
  size = "md",
  variant = "default",
  showValue = false,
  className,
  animated = true,
}: ProgressBarProps) {
  const percentage = Math.min(100, Math.max(0, (value / max) * 100));

  const sizes = {
    sm: "h-1",
    md: "h-2",
    lg: "h-3",
  };

  const getBarColor = () => {
    if (variant === "gradient") {
      return "bg-gradient-to-r from-cyan-500 via-blue-500 to-purple-500";
    }
    if (variant === "severity") {
      if (percentage >= 75) return "bg-red-500";
      if (percentage >= 50) return "bg-orange-500";
      if (percentage >= 25) return "bg-yellow-500";
      return "bg-green-500";
    }
    return "bg-cyber-cyan";
  };

  return (
    <div className={cn("w-full", className)}>
      <div
        className={cn(
          "w-full rounded-full bg-cyber-dark border border-cyber-border overflow-hidden",
          sizes[size]
        )}
      >
        <motion.div
          className={cn("h-full rounded-full", getBarColor())}
          initial={animated ? { width: 0 } : false}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 0.8, ease: "easeOut" }}
        />
      </div>
      {showValue && (
        <div className="flex justify-between mt-1 text-xs text-muted-foreground">
          <span>{value}</span>
          <span>{max}</span>
        </div>
      )}
    </div>
  );
}
