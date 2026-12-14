"use client";

import { motion } from "framer-motion";
import { Briefcase, Calendar, Cloud, Database } from "lucide-react";
import type { TheHiveCase } from "@/types";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

const SEVERITY_LABELS: Record<number, string> = { 1: "LOW", 2: "MEDIUM", 3: "HIGH", 4: "CRITICAL" };

const SEVERITY_COLOR: Record<number, string> = {
  1: "#22c55e",
  2: "#eab308",
  3: "#f97316",
  4: "#ef4444",
};

const STATUS_META: Record<string, { label: string; color: string }> = {
  New:           { label: "NEW",         color: "text-blue-400" },
  InProgress:    { label: "IN PROGRESS", color: "text-green-400" },
  FalsePositive: { label: "FALSE POS",   color: "text-purple-400" },
  TruePositive:  { label: "TRUE POS",    color: "text-emerald-400" },
  Open:          { label: "OPEN",        color: "text-indigo-400" },
};

export function parseTitle(title: string): { source: string; name: string } {
  const match = title.match(/^\[([^\]]+)\]\s*(.+)$/);
  return match ? { source: match[1], name: match[2] } : { source: "", name: title };
}

function formatDate(ts: number | string | undefined): string {
  if (!ts) return "N/A";
  return new Date(ts).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
}

interface CaseCardProps {
  case_: TheHiveCase;
  currentStatus?: string;
  onClick?: () => void;
  index?: number;
}

export function CaseCard({ case_, currentStatus, onClick, index = 0 }: CaseCardProps) {
  const status  = currentStatus ?? case_.status;
  const meta    = STATUS_META[status] ?? { label: status, color: "text-gray-400" };
  const isFinal = status === "FalsePositive" || status === "TruePositive";
  const { source, name } = parseTitle(case_.title);
  const color   = SEVERITY_COLOR[case_.severity] ?? SEVERITY_COLOR[1];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.5), duration: 0.3 }}
      onClick={onClick}
      className={cn(
        "group relative p-4 pl-5 rounded-xl border border-cyber-border bg-cyber-dark cursor-pointer overflow-hidden",
        "transition-all duration-200 hover:scale-[1.02] hover:shadow-xl hover:border-cyber-cyan/30",
        isFinal && "opacity-50"
      )}
    >
      {/* Left accent bar */}
      <div className="absolute left-0 top-0 bottom-0 w-1 rounded-l-xl" style={{ backgroundColor: color }} />

      {/* Background glow */}
      <div
        className="absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-15 group-hover:opacity-25 transition-opacity duration-500"
        style={{ backgroundColor: color }}
      />

      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <Badge
          className="text-[10px] uppercase font-bold"
          style={{
            backgroundColor: `${color}20`,
            color:           color,
            borderColor:     `${color}40`,
          }}
        >
          {SEVERITY_LABELS[case_.severity] ?? "UNKNOWN"}
        </Badge>
        <Briefcase className="h-4 w-4 shrink-0 text-muted-foreground" />
      </div>

      {/* Finding name */}
      <h4 className="font-semibold text-sm mb-1.5 leading-tight line-clamp-2">{name}</h4>

      {/* Source */}
      {source && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground mb-3">
          {source.toUpperCase().includes("S3") ? (
            <Cloud className="h-3 w-3 shrink-0" />
          ) : (
            <Database className="h-3 w-3 shrink-0" />
          )}
          <span className="font-mono">{source.toUpperCase()}</span>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Calendar className="h-3 w-3" />
          {formatDate(case_.createdAt)}
        </span>
        <span className={cn("font-semibold text-[10px] uppercase", meta.color)}>
          {meta.label}
        </span>
      </div>
    </motion.div>
  );
}
