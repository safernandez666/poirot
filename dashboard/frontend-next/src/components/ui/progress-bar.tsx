import { cn } from "@/lib/utils";

interface ProgressBarProps {
  value: number; // 0-100
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function ProgressBar({ value, size = "md", className }: ProgressBarProps) {
  const heights = { sm: "h-1", md: "h-2", lg: "h-3" };

  return (
    <div
      className={cn(
        "w-full rounded-full bg-cyber-dark overflow-hidden",
        heights[size],
        className
      )}
    >
      <div
        className="h-full rounded-full bg-cyber-cyan transition-all duration-500"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}
