"use client";

import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Shield,
  Zap,
  FileSearch,
  Bell,
} from "lucide-react";
import { ScrollArea } from "./ui/scroll-area";

interface Activity {
  id: string;
  type: "alert" | "scan" | "case" | "system";
  severity?: "critical" | "high" | "medium" | "low";
  message: string;
  timestamp: string;
  metadata?: Record<string, string>;
}

interface ActivityFeedProps {
  activities: Activity[];
  maxHeight?: string;
}

const icons = {
  alert: AlertTriangle,
  scan: FileSearch,
  case: Shield,
  system: Zap,
};

const severityColors = {
  critical: "text-red-400 bg-red-500/10",
  high: "text-orange-400 bg-orange-500/10",
  medium: "text-yellow-400 bg-yellow-500/10",
  low: "text-green-400 bg-green-500/10",
};

export function ActivityFeed({
  activities,
  maxHeight = "400px",
}: ActivityFeedProps) {
  return (
    <ScrollArea className={`h-[${maxHeight}]`}>
      <div className="space-y-3 pr-4">
        <AnimatePresence mode="popLayout">
          {activities.map((activity, index) => {
            const Icon = icons[activity.type];
            return (
              <motion.div
                key={activity.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                transition={{ delay: index * 0.05 }}
                className={`
                  flex items-start gap-3 p-3 rounded-lg border
                  ${
                    activity.severity
                      ? severityColors[activity.severity]
                      : "bg-cyber-dark border-cyber-border"
                  }
                `}
              >
                <div className="shrink-0 mt-0.5">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{activity.message}</p>
                  {activity.metadata && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {Object.entries(activity.metadata).map(([key, value]) => (
                        <span
                          key={key}
                          className="text-xs px-2 py-0.5 rounded bg-black/30 text-muted-foreground"
                        >
                          {key}: {value}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    {activity.timestamp}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ScrollArea>
  );
}

// UI Component placeholder for ScrollArea
export function ScrollAreaComponent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`overflow-y-auto scrollbar-thin ${className}`}>
      {children}
    </div>
  );
}
