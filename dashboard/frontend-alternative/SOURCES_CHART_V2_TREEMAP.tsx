"use client";

import { motion } from "framer-motion";
import { Database, Cloud, Server, HardDrive } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface SourceData {
  name: string;
  count: number;
  severity?: "critical" | "high" | "medium" | "low";
}

interface TreemapProps {
  data: SourceData[];
  loading?: boolean;
  onSourceClick?: (source: string) => void;
}

const SOURCE_ICONS: Record<string, React.ElementType> = {
  mysql: Server,
  s3: Cloud,
  gdrive: HardDrive,
  onedrive: Cloud,
};

export function SourcesTreemap({ data, loading, onSourceClick }: TreemapProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 h-64">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-full" />
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
        <Database className="h-12 w-12 mb-2 opacity-30" />
        <p>No sources configured</p>
      </div>
    );
  }

  // Sort by count descending
  const sortedData = [...data].sort((a, b) => b.count - a.count);
  const maxCount = sortedData[0]?.count || 1;
  const total = sortedData.reduce((sum, s) => sum + s.count, 0);

  // Calculate sizes (bigger = more alerts)
  const getSize = (count: number) => {
    const ratio = count / maxCount;
    if (ratio > 0.7) return "col-span-2 row-span-2"; // Big
    if (ratio > 0.4) return "col-span-1 row-span-2"; // Tall
    if (ratio > 0.2) return "col-span-2 row-span-1"; // Wide
    return "col-span-1 row-span-1"; // Small
  };

  const getSeverityColor = (count: number) => {
    const ratio = count / maxCount;
    if (ratio > 0.7) return { bg: "bg-red-500", text: "text-red-400", border: "border-red-500/50" };
    if (ratio > 0.4) return { bg: "bg-orange-500", text: "text-orange-400", border: "border-orange-500/50" };
    if (ratio > 0.2) return { bg: "bg-yellow-500", text: "text-yellow-400", border: "border-yellow-500/50" };
    return { bg: "bg-green-500", text: "text-green-400", border: "border-green-500/50" };
  };

  return (
    <div className="grid grid-cols-4 grid-rows-4 gap-2 h-80">
      {sortedData.map((source, index) => {
        const size = getSize(source.count);
        const colors = getSeverityColor(source.count);
        const Icon = SOURCE_ICONS[source.name.toLowerCase()] || Database;
        const percentage = Math.round((source.count / total) * 100);

        return (
          <motion.div
            key={source.name}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.1 }}
            whileHover={{ scale: 1.02, zIndex: 10 }}
            onClick={() => onSourceClick?.(source.name)}
            className={`
              relative ${size} rounded-xl border-2 cursor-pointer
              overflow-hidden group transition-all duration-300
              bg-cyber-dark ${colors.border}
              hover:shadow-lg hover:shadow-${colors.bg}/20
            `}
          >
            {/* Background fill effect */}
            <motion.div
              initial={{ height: 0 }}
              animate={{ height: `${(source.count / maxCount) * 100}%` }}
              transition={{ delay: index * 0.1 + 0.3, duration: 0.8 }}
              className={`absolute bottom-0 left-0 right-0 ${colors.bg} opacity-20`}
            />

            {/* Glow effect */}
            <div
              className={`absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 ${colors.bg} blur-3xl`}
              style={{ opacity: 0.1 }}
            />

            <div className="relative h-full p-3 flex flex-col justify-between">
              {/* Top: Icon and Name */}
              <div>
                <Icon className={`h-5 w-5 mb-1 ${colors.text}`} />
                <h3 className="font-bold text-sm uppercase tracking-wider truncate">
                  {source.name}
                </h3>
              </div>

              {/* Bottom: Count and percentage */}
              <div>
                <div className={`text-2xl font-bold ${colors.text}`}>
                  {source.count}
                </div>
                <div className="text-xs text-muted-foreground">
                  {percentage}% of total
                </div>
              </div>

              {/* Corner accent */}
              <div className={`absolute top-0 right-0 w-8 h-8 ${colors.bg} opacity-30`}
                style={{
                  clipPath: "polygon(100% 0, 0 0, 100% 100%)",
                }}
              />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export default function SourcesBySourceTreemap({
  bySource,
  loading,
}: {
  bySource?: Record<string, number>;
  loading?: boolean;
}) {
  const data: SourceData[] = bySource
    ? Object.entries(bySource).map(([name, count]) => ({
        name,
        count,
      }))
    : [];

  return (
    <Card className="h-full">
      <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
        <CardTitle>Alerts by Source</CardTitle>
      </CardHeader>
      <CardContent>
        <SourcesTreemap data={data} loading={loading} />
      </CardContent>
    </Card>
  );
}
