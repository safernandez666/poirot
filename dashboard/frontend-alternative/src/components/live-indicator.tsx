"use client";

import { motion } from "framer-motion";

interface LiveIndicatorProps {
  status: "online" | "offline" | "scanning" | "error";
  label?: string;
}

export function LiveIndicator({ status, label }: LiveIndicatorProps) {
  const colors = {
    online: "bg-green-500",
    offline: "bg-gray-500",
    scanning: "bg-cyber-cyan",
    error: "bg-red-500",
  };

  return (
    <div className="flex items-center gap-2">
      <span className="relative flex h-2.5 w-2.5">
        {status === "scanning" && (
          <>
            <motion.span
              className={`absolute inline-flex h-full w-full rounded-full ${colors[status]} opacity-75`}
              animate={{ scale: [1, 2, 1], opacity: [0.5, 0, 0.5] }}
              transition={{ duration: 1.5, repeat: Infinity }}
            />
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${colors[status]}`}
            />
          </>
        )}
        {status !== "scanning" && (
          <>
            {status === "online" && (
              <motion.span
                className={`absolute inline-flex h-full w-full rounded-full ${colors[status]} opacity-75`}
                animate={{ scale: [1, 1.5, 1], opacity: [0.75, 0, 0.75] }}
                transition={{ duration: 2, repeat: Infinity }}
              />
            )}
            <span
              className={`relative inline-flex rounded-full h-2.5 w-2.5 ${colors[status]}`}
            />
          </>
        )}
      </span>
      {label && (
        <span className="text-xs text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
      )}
    </div>
  );
}
