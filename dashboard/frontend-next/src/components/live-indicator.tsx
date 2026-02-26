"use client";

import { cn } from "@/lib/utils";

type Status = "online" | "scanning" | "offline" | "disconnected";

interface LiveIndicatorProps {
  status?: Status;
  label?: string;
  className?: string;
}

export function LiveIndicator({ status = "online", label, className }: LiveIndicatorProps) {
  const colors: Record<Status, string> = {
    online: "bg-green-400",
    scanning: "bg-cyber-cyan",
    offline: "bg-gray-400",
    disconnected: "bg-red-400",
  };

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative flex items-center justify-center w-3 h-3">
        <div className={cn("w-2 h-2 rounded-full", colors[status])} />
        <div
          className={cn(
            "absolute w-3 h-3 rounded-full opacity-40 animate-ping",
            colors[status]
          )}
        />
      </div>
      {label && <span className="text-xs text-muted-foreground">{label}</span>}
    </div>
  );
}
