"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Clock, FileText, Cloud, Database } from "lucide-react";
import type { Alert } from "@/types";
import { cn, getSeverityBgColor, getSeverityIconColor, formatRelativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const STATUS_COLORS: Record<string, string> = {
  NEW:            "text-blue-400",
  SENT:           "text-indigo-400",
  ACKNOWLEDGED:   "text-green-400",
  REOPENED:       "text-orange-400",
  CLOSED:         "text-gray-400",
  FALSE_POSITIVE: "text-purple-400",
};

const STATUS_LABELS: Record<string, string> = {
  NEW:            "NEW",
  SENT:           "SENT",
  ACKNOWLEDGED:   "ACK",
  REOPENED:       "REOPENED",
  CLOSED:         "CLOSED",
  FALSE_POSITIVE: "FP",
};

function severityBadgeVariant(s: string) {
  switch (s) {
    case "CRITICAL": return "critical" as const;
    case "HIGH":     return "high" as const;
    case "MEDIUM":   return "medium" as const;
    default:         return "low" as const;
  }
}

interface AlertCardProps {
  alert: Alert;
  onClick?: () => void;
  index?: number;
}

const SEVERITY_GLOW: Record<string, string> = {
  CRITICAL: "bg-red-500",
  HIGH:     "bg-orange-500",
  MEDIUM:   "bg-yellow-500",
  LOW:      "bg-green-500",
};

export function AlertCard({ alert, onClick, index = 0 }: AlertCardProps) {
  const isActive = alert.status === "NEW" || alert.status === "REOPENED";
  const isFaded  = alert.status === "CLOSED" || alert.status === "FALSE_POSITIVE";
  const glowColor = SEVERITY_GLOW[alert.severity] || SEVERITY_GLOW.LOW;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.5), duration: 0.3 }}
      onClick={onClick}
      className={cn(
        "relative p-4 rounded-xl border cursor-pointer overflow-hidden",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-xl",
        getSeverityBgColor(alert.severity),
        isFaded && "opacity-50"
      )}
    >
      {/* Background glow effect - same for all severities */}
      <div className={cn("absolute -right-6 -top-6 w-20 h-20 rounded-full blur-3xl opacity-15", glowColor)} />

      {/* Pulsing dot for active alerts */}
      {isActive && (
        <div className="absolute -top-1 -right-1 z-10">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyber-cyan opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-cyber-cyan" />
          </span>
        </div>
      )}

      {/* Header row */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <Badge variant={severityBadgeVariant(alert.severity)} className="text-[10px]">
            {alert.severity}
          </Badge>
          {alert.reopen_count > 0 && (
            <span className="text-[10px] text-orange-400 font-mono">↺{alert.reopen_count}</span>
          )}
        </div>
        <AlertTriangle className={cn("h-4 w-4 shrink-0", getSeverityIconColor(alert.severity))} />
      </div>

      {/* Pattern name */}
      <h4 className="font-semibold text-sm mb-1.5 leading-tight line-clamp-2">
        {alert.pattern_name}
      </h4>

      {/* Location */}
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
        <FileText className="h-3 w-3 shrink-0" />
        <span className="truncate font-mono">{alert.location}</span>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1">
            {alert.data_source?.toUpperCase().includes("S3") ? (
              <Cloud className="h-3 w-3" />
            ) : (
              <Database className="h-3 w-3" />
            )}
            {alert.data_source}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatRelativeTime(alert.last_seen)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono">×{alert.count}</span>
          <span className={cn("font-semibold text-[10px] uppercase", STATUS_COLORS[alert.status] ?? "text-gray-400")}>
            {STATUS_LABELS[alert.status] ?? alert.status}
          </span>
        </div>
      </div>
    </motion.div>
  );
}
