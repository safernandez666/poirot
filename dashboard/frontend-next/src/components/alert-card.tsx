"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Clock, FileText, Cloud, Database, Target, CheckCircle2, XCircle, EyeOff } from "lucide-react";
import type { Alert } from "@/types";
import { cn, getSeverityIconColor, formatRelativeTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";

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

const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: "#ef4444",
  HIGH:     "#f97316",
  MEDIUM:   "#eab308",
  LOW:      "#22c55e",
};

// Confidence level helpers
function getConfidenceLevel(confidence: number): 'high' | 'medium' | 'low' {
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.5) return 'medium';
  return 'low';
}

function getConfidenceColor(confidence: number): string {
  const level = getConfidenceLevel(confidence);
  if (level === 'high') return "#22c55e";   // green
  if (level === 'medium') return "#eab308"; // yellow
  return "#ef4444";                         // red
}

function getConfidenceLabel(confidence: number): string {
  const level = getConfidenceLevel(confidence);
  if (level === 'high') return "High";
  if (level === 'medium') return "Medium";
  return "Low";
}

interface AlertCardProps {
  alert: Alert;
  onClick?: () => void;
  index?: number;
  onAction?: (alertHash: string, status: string) => void;
  selected?: boolean;
  onSelect?: (hash: string) => void;
  selectionMode?: boolean;
}

export function AlertCard({ alert, onClick, index = 0, onAction, selected, onSelect, selectionMode }: AlertCardProps) {
  const isActive = alert.status === "NEW" || alert.status === "REOPENED";
  const isFaded  = alert.status === "CLOSED" || alert.status === "FALSE_POSITIVE";
  const color    = SEVERITY_COLOR[alert.severity] ?? SEVERITY_COLOR.LOW;
  const showCheckbox = selectionMode || selected || onSelect;

  const handleAction = (e: React.MouseEvent, status: string) => {
    e.stopPropagation();
    onAction?.(alert.alert_hash, status);
  };

  const handleSelect = (e: React.MouseEvent | React.ChangeEvent) => {
    e.stopPropagation();
    onSelect?.(alert.alert_hash);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.5), duration: 0.3 }}
      onClick={onClick}
      className={cn(
        "group relative p-4 pl-5 rounded-xl border border-cyber-border bg-cyber-dark cursor-pointer overflow-hidden",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-xl hover:border-cyber-cyan/30",
        isFaded && "opacity-50",
        selected && "border-cyber-cyan bg-cyber-cyan/5 shadow-[0_0_20px_rgba(0,240,255,0.1)]"
      )}
    >
      {/* Left accent bar */}
      <div className="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl" style={{ backgroundColor: color }} />

      {/* Background glow */}
      <div
        className="absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-15 group-hover:opacity-25 transition-opacity duration-500"
        style={{ backgroundColor: color }}
      />

      {/* Pulsing dot for active alerts */}
      {isActive && (
        <div className="absolute -top-1 -right-1 z-10">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyber-cyan opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-cyber-cyan" />
          </span>
        </div>
      )}

      {/* Checkbox - top left, visible on hover or selection mode */}
      {showCheckbox && (
        <div 
          className={cn(
            "absolute top-3 left-3 z-20 transition-opacity",
            selectionMode || selected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          )}
          onClick={handleSelect}
        >
          <Checkbox 
            checked={selected} 
            className="border-cyber-border data-[state=checked]:bg-cyber-cyan data-[state=checked]:border-cyber-cyan"
          />
        </div>
      )}

      {/* Header row */}
      <div className={cn("flex items-start justify-between gap-2 mb-2", showCheckbox && "pl-6")}>
        <div className="flex items-center gap-2 flex-wrap">
          <Badge
            className="text-[10px] uppercase font-bold"
            style={{
              backgroundColor: `${color}20`,
              color:           color,
              borderColor:     `${color}40`,
            }}
          >
            {alert.severity}
          </Badge>
          {alert.confidence !== undefined && (
            <Badge
              className="text-[10px] font-bold"
              title={`Confidence: ${(alert.confidence * 100).toFixed(0)}%`}
              style={{
                backgroundColor: `${getConfidenceColor(alert.confidence)}20`,
                color: getConfidenceColor(alert.confidence),
                borderColor: `${getConfidenceColor(alert.confidence)}40`,
              }}
            >
              <Target className="h-3 w-3 mr-1 inline" />
              {getConfidenceLabel(alert.confidence)}
            </Badge>
          )}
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

      {/* Quick Actions - Hover only (hidden on touch devices) */}
      {onAction && (
        <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity hidden md:flex items-center gap-1">
          <button
            onClick={(e) => handleAction(e, "ACKNOWLEDGED")}
            disabled={alert.status === "ACKNOWLEDGED"}
            className="p-1.5 rounded-lg bg-cyber-panel/90 backdrop-blur-sm border border-cyber-border hover:border-green-500/40 text-green-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Acknowledge"
          >
            <CheckCircle2 className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => handleAction(e, "FALSE_POSITIVE")}
            disabled={alert.status === "FALSE_POSITIVE"}
            className="p-1.5 rounded-lg bg-cyber-panel/90 backdrop-blur-sm border border-cyber-border hover:border-purple-500/40 text-purple-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="False Positive"
          >
            <XCircle className="h-4 w-4" />
          </button>
          <button
            onClick={(e) => handleAction(e, "CLOSED")}
            disabled={alert.status === "CLOSED"}
            className="p-1.5 rounded-lg bg-cyber-panel/90 backdrop-blur-sm border border-cyber-border hover:border-gray-500/40 text-gray-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Close"
          >
            <EyeOff className="h-4 w-4" />
          </button>
        </div>
      )}
    </motion.div>
  );
}
