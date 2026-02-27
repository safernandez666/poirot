import { cn } from "@/lib/utils";

interface SkeletonProps {
  className?: string;
  variant?: "default" | "card" | "text" | "circle";
}

export function Skeleton({ className, variant = "default" }: SkeletonProps) {
  const variants = {
    default: "h-4 w-full rounded",
    card: "h-32 w-full rounded-xl",
    text: "h-4 w-3/4 rounded",
    circle: "h-10 w-10 rounded-full",
  };

  return (
    <div
      className={cn(
        "animate-pulse bg-cyber-panel border border-cyber-border",
        variants[variant],
        className
      )}
    />
  );
}
