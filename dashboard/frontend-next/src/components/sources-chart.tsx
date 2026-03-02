"use client";

import { motion } from "framer-motion";
import {
  Database,
  Cloud,
  Server,
  HardDrive,
  Activity,
  ChevronRight,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgressBar } from "@/components/ui/progress-bar";

// ============================================================================
// TYPES
// ============================================================================

interface SourceData {
  name: string;
  count: number;
}

interface SourcesChartProps {
  data: SourceData[];
  loading?: boolean;
  onSourceClick?: (source: string) => void;
}

// ============================================================================
// HELPERS
// ============================================================================

function getSourceIcon(sourceName: string) {
  const name = sourceName.toLowerCase();
  if (name.includes("sharepoint")) return Cloud;
  if (name.includes("s3") || name.includes("bucket") || name.includes("onedrive")) return Cloud;
  if (name.includes("mysql") || name.includes("postgres") || name.includes("db")) return Server;
  if (name.includes("gdrive") || name.includes("drive")) return HardDrive;
  return Database;
}

function getSeverityMeta(count: number, maxCount: number) {
  const ratio = maxCount > 0 ? count / maxCount : 0;
  if (ratio > 0.7) return { color: "#ef4444", bg: "bg-red-500", label: "critical" };
  if (ratio > 0.4) return { color: "#f97316", bg: "bg-orange-500", label: "high" };
  if (ratio > 0.1) return { color: "#eab308", bg: "bg-yellow-500", label: "medium" };
  return { color: "#22c55e", bg: "bg-green-500", label: "low" };
}

// ============================================================================
// SOURCE CARD - for grid view
// ============================================================================

function SourceCard({
  source,
  index,
  maxCount,
  onClick,
}: {
  source: SourceData;
  index: number;
  maxCount: number;
  onClick?: () => void;
}) {
  const Icon = getSourceIcon(source.name);
  const severity = getSeverityMeta(source.count, maxCount);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.1 }}
      whileHover={{ scale: 1.02, y: -2 }}
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="relative p-4 rounded-xl cursor-pointer bg-cyber-dark border border-cyber-border hover:border-cyber-cyan/50 transition-all duration-300 group overflow-hidden"
    >
      {/* Background glow on hover */}
      <div
        className="absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-0 group-hover:opacity-20 transition-opacity duration-500"
        style={{ backgroundColor: severity.color }}
      />

      {/* Top row: Icon + Name + Count */}
      <div className="relative flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg transition-colors duration-300" style={{ backgroundColor: severity.color + "18", border: `1px solid ${severity.color}40` }}>
            <Icon className="h-5 w-5" style={{ color: severity.color }} />
          </div>
          <div>
            <h3 className="font-semibold text-sm uppercase tracking-wide">{source.name}</h3>
            <p className="text-xs text-muted-foreground">Data source</p>
          </div>
        </div>
        <div className="text-right">
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: index * 0.1 + 0.2, type: "spring" }}
            className="text-2xl font-bold"
            style={{ color: severity.color }}
          >
            {source.count}
          </motion.span>
          <p className="text-[10px] text-muted-foreground uppercase">alerts</p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="relative mb-3">
        <ProgressBar value={source.count} max={maxCount} size="sm" variant="severity" />
      </div>

      {/* Bottom row: Severity badge + Arrow */}
      <div className="relative flex items-center justify-between">
        <Badge
          variant="outline"
          className="text-[10px] capitalize"
          style={{ borderColor: severity.color + "40", color: severity.color }}
        >
          {severity.label}
        </Badge>
        <div className="flex items-center gap-1 text-xs text-muted-foreground group-hover:text-cyber-cyan transition-colors">
          <span>View</span>
          <ChevronRight className="h-3 w-3 group-hover:translate-x-1 transition-transform" />
        </div>
      </div>

      {/* Decorative corner accent */}
      <div className="absolute top-0 right-0 w-8 h-8 overflow-hidden">
        <div className="absolute top-0 right-0 w-[1px] h-3 group-hover:h-6 transition-all duration-300" style={{ background: `linear-gradient(to bottom, ${severity.color}, transparent)` }} />
        <div className="absolute top-0 right-0 h-[1px] w-3 group-hover:w-6 transition-all duration-300" style={{ background: `linear-gradient(to left, ${severity.color}, transparent)` }} />
      </div>
    </motion.div>
  );
}

// ============================================================================
// SOURCE LIST ITEM - for compact / dashboard view
// ============================================================================

function SourceListItem({
  source,
  index,
  maxCount,
  onClick,
}: {
  source: SourceData;
  index: number;
  maxCount: number;
  onClick?: () => void;
}) {
  const Icon = getSourceIcon(source.name);
  const severity = getSeverityMeta(source.count, maxCount);
  const percentage = maxCount > 0 ? Math.round((source.count / maxCount) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.05 }}
      onClick={onClick}
      className="flex items-center gap-4 p-3 rounded-lg cursor-pointer bg-cyber-dark/50 border border-cyber-border hover:border-cyber-cyan/30 hover:bg-cyber-dark transition-all group"
    >
      {/* Icon */}
      <div className="p-2 rounded-lg shrink-0 transition-transform group-hover:scale-110" style={{ backgroundColor: severity.color + "18" }}>
        <Icon className="h-4 w-4" style={{ color: severity.color }} />
      </div>

      {/* Info + bar */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-medium text-sm truncate">{source.name}</span>
          <Badge variant="ghost" className="text-[10px] capitalize" style={{ color: severity.color }}>
            {severity.label}
          </Badge>
        </div>
        <div className="h-1.5 rounded-full bg-cyber-panel overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ delay: index * 0.05 + 0.2, duration: 0.5 }}
            className={`h-full rounded-full ${severity.bg}`}
            style={{ opacity: 0.8 }}
          />
        </div>
      </div>

      {/* Count */}
      <div className="text-right shrink-0">
        <span className="font-bold" style={{ color: severity.color }}>{source.count}</span>
        <span className="text-xs text-muted-foreground ml-1">({percentage}%)</span>
      </div>

      <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-cyber-cyan transition-colors shrink-0" />
    </motion.div>
  );
}

// ============================================================================
// SUMMARY STATS
// ============================================================================

function SourceStats({ data, loading }: { data: SourceData[]; loading?: boolean }) {
  const total = data.reduce((sum, s) => sum + s.count, 0);
  const maxCount = data.length > 0 ? Math.max(...data.map((s) => s.count)) : 1;
  const highRisk = data.filter((s) => s.count / maxCount > 0.4).length;
  const avgPerSource = data.length > 0 ? Math.round(total / data.length) : 0;

  const stats = [
    { label: "Total Sources", value: data.length, color: "#00f0ff" },
    { label: "Total Alerts", value: total, color: "#ef4444" },
    { label: "High Risk", value: highRisk, color: "#f97316" },
    { label: "Avg / Source", value: avgPerSource, color: "#22c55e" },
  ];

  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {stats.map((stat, index) => (
        <motion.div
          key={stat.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.1 }}
          className="p-4 rounded-xl bg-cyber-dark border border-cyber-border relative overflow-hidden group hover:border-cyber-cyan/30 transition-colors"
        >
          <div
            className="absolute -right-6 -top-6 w-20 h-20 rounded-full blur-2xl opacity-20 group-hover:opacity-30 transition-opacity"
            style={{ backgroundColor: stat.color }}
          />
          <div className="relative">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">{stat.label}</p>
            <motion.p
              initial={{ scale: 0.5 }}
              animate={{ scale: 1 }}
              transition={{ delay: index * 0.1 + 0.2, type: "spring" }}
              className="text-2xl font-bold mt-1"
              style={{ color: stat.color }}
            >
              {stat.value}
            </motion.p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

// ============================================================================
// SOURCES CHART - Full page grid (for /sources)
// ============================================================================

export function SourcesChart({ data, loading, onSourceClick }: SourcesChartProps) {
  const maxCount = data.length > 0 ? Math.max(...data.map((s) => s.count)) : 1;

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="text-center py-12">
        <Database className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
        <p className="text-muted-foreground">No alert data available</p>
        <p className="text-sm text-muted-foreground mt-1">Run a scan to see results by source</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SourceStats data={data} />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.map((source, index) => (
          <SourceCard
            key={source.name}
            source={source}
            index={index}
            maxCount={maxCount}
            onClick={() => onSourceClick?.(source.name)}
          />
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// SOURCES BY ALERT CARD - Compact list for dashboard
// ============================================================================

export function SourcesByAlertCard({
  bySource,
  loading,
}: {
  bySource?: Record<string, number>;
  loading?: boolean;
}) {
  const data: SourceData[] = bySource
    ? Object.entries(bySource).map(([name, count]) => ({ name, count }))
    : [];

  const maxCount = data.length > 0 ? Math.max(...data.map((s) => s.count)) : 1;

  return (
    <Card className="h-full border-cyber-border">
      <CardHeader
        icon={<Database className="h-4 w-4 text-cyber-cyan" />}
        action={
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center gap-1 text-xs text-muted-foreground"
          >
            <Activity className="h-3 w-3" />
            <span>By source</span>
          </motion.div>
        }
      >
        <CardTitle className="text-sm font-semibold">Alerts by Source</CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}
          </div>
        ) : data.length > 0 ? (
          <div className="space-y-2">
            {data.map((source, index) => (
              <SourceListItem
                key={source.name}
                source={source}
                index={index}
                maxCount={maxCount}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <Database className="h-12 w-12 mx-auto mb-2 opacity-30" />
            <p className="text-sm">No data available</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
