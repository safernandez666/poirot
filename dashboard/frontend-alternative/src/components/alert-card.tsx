"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Clock, FileText, Shield } from "lucide-react";
import { Alert } from "@/types";
import { Badge } from "./ui/badge";
import { formatRelativeTime, getSeverityBgColor } from "@/lib/utils";

interface AlertCardProps {
  alert: Alert;
  onClick?: () => void;
  index?: number;
}

export function AlertCard({ alert, onClick, index = 0 }: AlertCardProps) {
  const isNew = alert.status === "NEW";
  const isReopened = alert.reopen_count > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      onClick={onClick}
      className={`
        relative p-4 rounded-xl border cursor-pointer
        transition-all duration-200 hover:scale-[1.02]
        ${getSeverityBgColor(alert.severity)}
        ${isNew ? "ring-1 ring-cyber-cyan/30" : ""}
      `}
    >
      {/* New indicator */}
      {isNew && (
        <div className="absolute -top-1 -right-1">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyber-cyan opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-cyber-cyan"></span>
          </span>
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          {/* Header */}
          <div className="flex items-center gap-2 mb-2">
            <Badge
              variant="dot"
              severity={alert.severity.toLowerCase() as any}
              className="text-[10px] uppercase tracking-wider"
            >
              {alert.severity}
            </Badge>
            {isReopened && (
              <Badge variant="ghost" className="text-[10px] text-orange-400">
                Reopened ×{alert.reopen_count}
              </Badge>
            )}
          </div>

          {/* Pattern name */}
          <h4 className="font-medium text-sm mb-1 truncate">
            {alert.pattern_name}
          </h4>

          {/* Location */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
            <FileText className="h-3 w-3 shrink-0" />
            <span className="truncate font-mono">{alert.location}</span>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <Shield className="h-3 w-3" />
                {alert.data_source}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {formatRelativeTime(alert.last_seen)}
              </span>
            </div>
            <span className="font-mono">×{alert.count}</span>
          </div>
        </div>

        {/* Alert icon */}
        <div className="shrink-0">
          <AlertTriangle
            className={`h-5 w-5 ${
              alert.severity === "CRITICAL"
                ? "text-red-400"
                : alert.severity === "HIGH"
                ? "text-orange-400"
                : alert.severity === "MEDIUM"
                ? "text-yellow-400"
                : "text-green-400"
            }`}
          />
        </div>
      </div>
    </motion.div>
  );
}
