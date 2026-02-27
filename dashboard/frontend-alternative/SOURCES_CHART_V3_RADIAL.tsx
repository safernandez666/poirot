"use client";

import { motion } from "framer-motion";
import { Database } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface SourceData {
  name: string;
  count: number;
  max: number;
}

interface RadialBarsProps {
  data: SourceData[];
  loading?: boolean;
}

export function SourcesRadialBars({ data, loading }: RadialBarsProps) {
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
        <p>No sources configured</p>
      </div>
    );
  }

  const maxCount = Math.max(...data.map((d) => d.count), 1);
  const total = data.reduce((sum, d) => sum + d.count, 0);

  // Sort by count descending
  const sortedData = [...data].sort((a, b) => b.count - a.count).slice(0, 6); // Max 6 for radial

  const colors = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#a855f7"];

  return (
    <div className="relative h-80 flex items-center justify-center">
      {/* Background circles */}
      {[20, 40, 60, 80].map((radius, i) => (
        <div
          key={i}
          className="absolute rounded-full border border-cyber-border/30"
          style={{
            width: `${radius * 2}%`,
            height: `${radius * 2}%`,
            maxWidth: `${radius * 2 * 1.5}px`,
            maxHeight: `${radius * 2 * 1.5}px`,
          }}
        />
      ))}

      {/* Center info */}
      <div className="absolute z-10 text-center">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          className="text-4xl font-bold text-cyber-cyan"
        >
          {total}
        </motion.div>
        <div className="text-xs text-muted-foreground uppercase tracking-wider">
          Total Alerts
        </div>
      </div>

      {/* Radial bars */}
      <svg
        viewBox="0 0 200 200"
        className="absolute w-full h-full max-w-[300px] max-h-[300px]"
      >
        {sortedData.map((source, index) => {
          const angle = (index / sortedData.length) * 360;
          const length = (source.count / maxCount) * 80; // Max length 80%
          const color = colors[index % colors.length];

          // Calculate end point
          const radian = ((angle - 90) * Math.PI) / 180;
          const x2 = 100 + Math.cos(radian) * (30 + length * 0.7);
          const y2 = 100 + Math.sin(radian) * (30 + length * 0.7);
          const x1 = 100 + Math.cos(radian) * 30;
          const y1 = 100 + Math.sin(radian) * 30;

          return (
            <g key={source.name}>
              {/* Bar line */}
              <motion.line
                x1={x1}
                y1={y1}
                x2={x1}
                y2={y1}
                stroke={color}
                strokeWidth="8"
                strokeLinecap="round"
                initial={{ x2: x1, y2: y1 }}
                animate={{ x2, y2 }}
                transition={{ delay: index * 0.1, duration: 0.8, ease: "easeOut" }}
                style={{
                  filter: `drop-shadow(0 0 6px ${color})`,
                }}
              />

              {/* Label at end */}
              <motion.text
                x={x2 + Math.cos(radian) * 15}
                y={y2 + Math.sin(radian) * 15}
                fill={color}
                fontSize="8"
                fontWeight="bold"
                textAnchor="middle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: index * 0.1 + 0.5 }}
              >
                {source.count}
              </motion.text>

              {/* Source name */}
              <motion.text
                x={x2 + Math.cos(radian) * 15}
                y={y2 + Math.sin(radian) * 25}
                fill="#6b7280"
                fontSize="6"
                textAnchor="middle"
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

      {/* Legend */}
      <div className="absolute bottom-0 left-0 right-0 flex justify-center gap-4 flex-wrap">
        {sortedData.map((source, index) => (
          <motion.div
            key={source.name}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 + 0.7 }}
            className="flex items-center gap-1.5"
          >
            <div
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: colors[index % colors.length] }}
            />
            <span className="text-xs text-muted-foreground uppercase">
              {source.name}
            </span>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

export default function SourcesRadial({
  bySource,
  loading,
}: {
  bySource?: Record<string, number>;
  loading?: boolean;
}) {
  const data = bySource
    ? Object.entries(bySource).map(([name, count]) => ({
        name,
        count,
        max: 100,
      }))
    : [];

  return (
    <Card className="h-full">
      <CardHeader icon={<Database className="h-4 w-4 text-cyber-cyan" />}>
        <CardTitle>Alerts by Source</CardTitle>
      </CardHeader>
      <CardContent>
        <SourcesRadialBars data={data} loading={loading} />
      </CardContent>
    </Card>
  );
}
