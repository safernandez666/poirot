import { cn } from "@/lib/utils";

interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "outline" | "ghost" | "dot";
  severity?: "critical" | "high" | "medium" | "low" | "info";
  className?: string;
  pulse?: boolean;
}

export function Badge({
  children,
  variant = "default",
  severity,
  className,
  pulse = false,
}: BadgeProps) {
  const severityStyles = {
    critical: "bg-red-500/15 text-red-400 border-red-500/30",
    high: "bg-orange-500/15 text-orange-400 border-orange-500/30",
    medium: "bg-yellow-500/15 text-yellow-400 border-yellow-500/30",
    low: "bg-green-500/15 text-green-400 border-green-500/30",
    info: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
  };

  const variantStyles = {
    default: severity
      ? severityStyles[severity]
      : "bg-cyber-panel border-cyber-border text-cyber-cyan",
    outline: "border border-cyber-border bg-transparent",
    ghost: "bg-transparent border-transparent",
    dot: "bg-transparent border-transparent flex items-center gap-2",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-medium transition-colors",
        variantStyles[variant],
        pulse && "animate-pulse",
        className
      )}
    >
      {variant === "dot" && severity && (
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            pulse && "animate-pulse",
            severity === "critical" && "bg-red-500",
            severity === "high" && "bg-orange-500",
            severity === "medium" && "bg-yellow-500",
            severity === "low" && "bg-green-500",
            severity === "info" && "bg-cyan-500"
          )}
        />
      )}
      {children}
    </span>
  );
}
