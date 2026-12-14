"use client";

import { motion } from "framer-motion";
import { Database } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// Source type colors matching the dashboard theme
const SOURCE_COLORS: Record<string, { bg: string; border: string; text: string }> = {
  mysql:   { bg: "bg-blue-500/20", border: "border-blue-500", text: "text-blue-400" },
  s3:      { bg: "bg-orange-500/20", border: "border-orange-500", text: "text-orange-400" },
  oracle:  { bg: "bg-red-500/20", border: "border-red-500", text: "text-red-400" },
  kafka:   { bg: "bg-amber-500/20", border: "border-amber-500", text: "text-amber-400" },
  gdrive:  { bg: "bg-green-500/20", border: "border-green-500", text: "text-green-400" },
  onedrive:{ bg: "bg-sky-500/20", border: "border-sky-500", text: "text-sky-400" },
};

const DEFAULT_COLOR = { bg: "bg-cyber-cyan/20", border: "border-cyber-cyan", text: "text-cyber-cyan" };

interface SourceData {
  name: string;
  count: number;
  sourceCount?: number;
  sourceList?: string[];
}

function getSourceColor(sourceName: string) {
  const key = sourceName.toLowerCase();
  return SOURCE_COLORS[key] || DEFAULT_COLOR;
}

function TreemapCard({
  source,
  index,
  total,
  rank,
}: {
  source: SourceData;
  index: number;
  total: number;
  rank: number;
}) {
  const colors = getSourceColor(source.name);
  const percentage = total > 0 ? Math.round((source.count / total) * 100) : 0;
  
  // Size classes based on rank (bigger = more alerts)
  const sizeClasses = [
    "col-span-2 row-span-2", // #1 - Largest
    "col-span-1 row-span-2", // #2 - Tall
    "col-span-1 row-span-1", // #3 - Medium
    "col-span-1 row-span-1", // #4 - Medium
    "col-span-1 row-span-1", // #5 - Small
    "col-span-1 row-span-1", // #6 - Small
  ];
  
  const sizeClass = sizeClasses[rank] || "col-span-1 row-span-1";
  const isLarge = rank === 0;
  const isMedium = rank === 1;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: index * 0.1, type: "spring", stiffness: 200 }}
      className={cn(
        "relative rounded-xl border-2 p-4 flex flex-col justify-between overflow-hidden group cursor-pointer",
        "hover:shadow-lg hover:shadow-cyber-cyan/10 transition-all duration-300",
        sizeClass,
        colors.bg,
        colors.border
      )}
    >
      {/* Background glow effect */}
      <div className={cn(
        "absolute -top-10 -right-10 w-32 h-32 rounded-full blur-3xl opacity-30 group-hover:opacity-50 transition-opacity",
        colors.bg.replace("/20", "")
      )} />
      
      {/* Content */}
      <div className="relative z-10">
        <div className="flex items-center gap-2 mb-2">
          <span className={cn("text-xs font-bold uppercase tracking-wider", colors.text)}>
            {source.name}{source.sourceCount ? ` (${source.sourceCount})` : ""}
          </span>
          {rank === 0 && (
            <span className="px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 text-[10px] font-bold">
              TOP
            </span>
          )}
        </div>
        
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.1 + 0.2 }}
          className={cn(
            "font-bold font-mono",
            isLarge ? "text-4xl" : isMedium ? "text-3xl" : "text-2xl",
            colors.text
          )}
        >
          {source.count.toLocaleString()}
        </motion.div>
        
        <div className="text-xs text-muted-foreground mt-1">
          {percentage}% of total
        </div>
        {source.sourceList && source.sourceList.length > 0 && (
          <div className="text-[10px] text-muted-foreground/60 mt-0.5 truncate">
            {source.sourceList.join(", ")}
          </div>
        )}
      </div>
      
      {/* Progress bar */}
      <div className="relative z-10 mt-auto pt-3">
        <div className="h-1 w-full bg-black/30 rounded-full overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${percentage}%` }}
            transition={{ delay: index * 0.1 + 0.3, duration: 0.8 }}
            className={cn("h-full rounded-full", colors.bg.replace("/20", ""))}
          />
        </div>
      </div>

      {/* Hover overlay */}
      <div className="absolute inset-0 opacity-0 group-hover:opacity-10 transition-opacity bg-white rounded-xl" />
    </motion.div>
  );
}

function SourcesTreemapGrid({
  data,
  loading,
}: {
  data: SourceData[];
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-3 grid-rows-2 gap-3 h-[320px]">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className={cn(
            "rounded-xl",
            i === 0 ? "col-span-2 row-span-2" : i === 1 ? "col-span-1 row-span-2" : "col-span-1 row-span-1"
          )} />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-[320px] text-muted-foreground">
        <Database className="h-12 w-12 mb-2 opacity-30" />
        <p className="text-sm">No sources configured</p>
      </div>
    );
  }

  const sorted = [...data].sort((a, b) => b.count - a.count);
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const topSources = sorted.slice(0, 6); // Show top 6 maximum

  return (
    <div className="space-y-4">
      {/* Treemap Grid */}
      <div className="grid grid-cols-3 grid-rows-2 gap-3 h-[320px]">
        {topSources.map((source, index) => (
          <TreemapCard
            key={source.name}
            source={source}
            index={index}
            total={total}
            rank={index}
          />
        ))}
      </div>
      
      {/* Summary footer */}
      <div className="flex items-center justify-between px-2">
        <div className="text-xs text-muted-foreground">
          Showing top {topSources.length} of {sorted.length} sources
        </div>
        <div className="text-xs font-mono text-cyber-cyan">
          Total: {total.toLocaleString()} alerts
        </div>
      </div>
      
      {/* Legend */}
      <div className="flex flex-wrap gap-3 pt-2">
        {topSources.map((source) => {
          const colors = getSourceColor(source.name);
          return (
            <motion.div
              key={source.name}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-1.5"
            >
              <div className={cn("w-2 h-2 rounded-full", colors.bg.replace("/20", ""))} />
              <span className="text-[10px] text-muted-foreground uppercase">
                {source.name}{source.sourceCount ? ` (${source.sourceCount})` : ""}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

export function SourcesTreemapCard({
  bySource,
  sourceNames,
  loading,
}: {
  bySource?: Record<string, number>;
  sourceNames?: Record<string, string[]>;
  loading?: boolean;
}) {
  // Defer rendering until data arrives to avoid flicker
  // Also wait until we have actual data (not just empty object) to prevent double-render
  const hasData = bySource !== undefined && Object.keys(bySource).length > 0;
  const isReady = !loading && hasData;

  const data: SourceData[] = isReady
    ? Object.entries(bySource!).map(([name, count]) => ({
        name,
        count,
        sourceCount: sourceNames?.[name]?.length,
        sourceList: sourceNames?.[name],
      }))
    : [];

  return (
    <Card className="h-full border-cyber-border">
      <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
        <CardTitle>Alerts by Source</CardTitle>
      </CardHeader>
      <CardContent>
        <SourcesTreemapGrid data={data} loading={!isReady} />
      </CardContent>
    </Card>
  );
}
