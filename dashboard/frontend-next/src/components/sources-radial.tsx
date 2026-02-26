"use client";

import { motion } from "framer-motion";
import { Database } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const COLORS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7"];

interface SourceData {
  name: string;
  count: number;
}

function SourcesRadialBars({
  data,
  loading,
}: {
  data: SourceData[];
  loading?: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Skeleton className="w-48 h-48 rounded-full" />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
        <Database className="h-12 w-12 mb-2 opacity-30" />
        <p className="text-sm">No sources configured</p>
      </div>
    );
  }

  const sorted    = [...data].sort((a, b) => b.count - a.count).slice(0, 6);
  const maxCount  = Math.max(...sorted.map((d) => d.count), 1);
  const total     = data.reduce((sum, d) => sum + d.count, 0);

  return (
    <div className="relative w-full" style={{ height: "300px" }}>
      {/* Chart area — fills all space above the legend */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-center" style={{ bottom: "48px" }}>
        {/* Concentric guide circles */}
        {[25, 45, 65, 85].map((r, i) => (
          <div
            key={i}
            className="absolute rounded-full border border-cyber-border/30"
            style={{
              width:  `${r}%`,
              height: `${r}%`,
            }}
          />
        ))}

        {/* Center total */}
        <div className="absolute z-10 text-center pointer-events-none">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 20 }}
            className="text-3xl font-bold font-mono text-cyber-cyan"
          >
            {total}
          </motion.div>
          <div className="text-[10px] text-muted-foreground uppercase tracking-widest mt-0.5">
            Total Alerts
          </div>
        </div>

        {/* Radial bars SVG */}
        <svg
          viewBox="0 0 200 200"
          className="w-full h-full"
          style={{ maxWidth: "240px", maxHeight: "240px" }}
        >
          {sorted.map((source, index) => {
            const angle  = (index / sorted.length) * 360;
            const length = (source.count / maxCount) * 75;
            const color  = COLORS[index % COLORS.length];
            const radian = ((angle - 90) * Math.PI) / 180;
            const x1 = 100 + Math.cos(radian) * 28;
            const y1 = 100 + Math.sin(radian) * 28;
            const x2 = 100 + Math.cos(radian) * (28 + length * 0.7);
            const y2 = 100 + Math.sin(radian) * (28 + length * 0.7);

            return (
              <g key={source.name}>
                <motion.line
                  x1={x1} y1={y1} x2={x1} y2={y1}
                  stroke={color}
                  strokeWidth="8"
                  strokeLinecap="round"
                  initial={{ x2: x1, y2: y1 }}
                  animate={{ x2, y2 }}
                  transition={{ delay: index * 0.1, duration: 0.8, ease: "easeOut" }}
                  style={{ filter: `drop-shadow(0 0 6px ${color})` }}
                />
                <motion.text
                  x={x2 + Math.cos(radian) * 14}
                  y={y2 + Math.sin(radian) * 14}
                  fill={color}
                  fontSize="8"
                  fontWeight="bold"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: index * 0.1 + 0.5 }}
                >
                  {source.count}
                </motion.text>
                <motion.text
                  x={x2 + Math.cos(radian) * 14}
                  y={y2 + Math.sin(radian) * 23}
                  fill="#6b7280"
                  fontSize="6"
                  textAnchor="middle"
                  dominantBaseline="middle"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: index * 0.1 + 0.6 }}
                >
                  {source.name.slice(0, 8)}
                </motion.text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend — pinned to the bottom, never overlaps chart */}
      <div className="absolute inset-x-0 bottom-0 h-12 flex items-center justify-center gap-4 flex-wrap">
        {sorted.map((source, index) => (
          <motion.div
            key={source.name}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 + 0.7 }}
            className="flex items-center gap-1.5"
          >
            <div
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: COLORS[index % COLORS.length] }}
            />
            <span className="text-xs text-muted-foreground uppercase tracking-wide">
              {source.name}
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export function SourcesRadialCard({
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
    <Card className="h-full border-cyber-border">
      <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
        <CardTitle>Alerts by Source</CardTitle>
      </CardHeader>
      <CardContent>
        <SourcesRadialBars data={data} loading={loading} />
      </CardContent>
    </Card>
  );
}
