import { cn } from "@/lib/utils";

interface ProgressBarProps {
  value: number;
  max?: number; // if provided, computes percentage as value/max*100
  size?: "sm" | "md" | "lg";
  variant?: "default" | "severity";
  className?: string;
}

function getSeverityColor(ratio: number): string {
  if (ratio > 0.7) return "#ef4444";
  if (ratio > 0.4) return "#f97316";
  if (ratio > 0.1) return "#eab308";
  return "#22c55e";
}

export function ProgressBar({ value, max, size = "md", variant = "default", className }: ProgressBarProps) {
  const heights = { sm: "h-1", md: "h-2", lg: "h-3" };
  const ratio = max != null && max > 0 ? value / max : value / 100;
  const pct = Math.min(100, Math.max(0, ratio * 100));

  const barStyle =
    variant === "severity"
      ? { width: `${pct}%`, backgroundColor: getSeverityColor(ratio) }
      : { width: `${pct}%` };

  return (
    <div
      className={cn(
        "w-full rounded-full bg-cyber-dark overflow-hidden",
        heights[size],
        className
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all duration-500",
          variant === "default" && "bg-cyber-cyan"
        )}
        style={barStyle}
      />
    </div>
  );
}
