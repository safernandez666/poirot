"use client";

import { motion } from "framer-motion";
import { Database, Cloud, Server, HardDrive } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface SourceData {
  name: string;
  count: number;
}

interface MiniGaugesProps {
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

function MiniGauge({
  source,
  index,
  max,
  onClick,
}: {
  source: SourceData;
  index: number;
  max: number;
  onClick?: () => void;
}) {
  const percentage = max > 0 ? (source.count / max) * 100 : 0;
  const Icon = SOURCE_ICONS[source.name.toLowerCase()] || Database;

  // Color based on percentage
  const getColor = () => {
    if (percentage > 75) return "#ef4444";
    if (percentage > 50) return "#f97316";
    if (percentage > 25) return "#eab308";
    return "#22c55e";
  };

  const color = getColor();

  // SVG gauge calculation
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: index * 0.1 }}
      whileHover={{ scale: 1.05 }}
      onClick={onClick}
      className="
        relative p-4 rounded-xl bg-cyber-dark border border-cyber-border
        hover:border-cyber-cyan/40 cursor-pointer transition-all
        flex flex-col items-center
      "
    >
      {/* Gauge SVG */}
      <div className="relative w-24 h-24 mb-2">
        <svg className="w-full h-full transform -rotate-90" viewBox="0 0 80 80">
          {/* Background circle */}
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="#1a1a25"
            strokeWidth="8"
          />
          {/* Progress circle */}
          <motion.circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset }}
            transition={{ delay: index * 0.1 + 0.3, duration: 1, ease: "easeOut" }}
            style={{
              filter: `drop-shadow(0 0 4px ${color})`,
            }}
          />
        </svg>

        {/* Center content */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <Icon className="h-5 w-5 mb-0.5" style={{ color }} />
          <span className="text-lg font-bold" style={{ color }}>
            {source.count}
          </span>
        </div>
      </div>

      {/* Label */}
      <h3 className="font-semibold text-sm uppercase tracking-wider text-center">
        {source.name}
      </h3>

      {/* Percentage bar */}
      <div className="w-full mt-2 h-1 bg-cyber-panel rounded-full overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ delay: index * 0.1 + 0.5, duration: 0.8 }}
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
        />
      </div>
    </motion.div>
  );
}

export function SourcesMiniGauges({ data, loading, onSourceClick }: MiniGaugesProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-40" />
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

  const maxCount = Math.max(...data.map((d) => d.count), 1);

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
      {data.map((source, index) => (
        <MiniGauge
          key={source.name}
          source={source}
          index={index}
          max={maxCount}
          onClick={() => onSourceClick?.(source.name)}
        />
      ))}
    </div>
  );
}

export default function SourcesBySourceMiniGauges({
  bySource,
  loading,
}: {
  bySource?: Record<string, number>;
  loading?: boolean;
}) {
  const data: SourceData[] = bySource
    ? Object.entries(bySource).map(([name, count]) => ({ name, count }))
    : [];

  return (
    <Card className="h-full">
      <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
        <CardTitle>Alerts by Source</CardTitle>
      </CardHeader>
      <CardContent>
        <SourcesMiniGauges data={data} loading={loading} />
      </CardContent>
    </Card>
  );
}
