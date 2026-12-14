"use client";

import { motion } from "framer-motion";

interface HeatmapCell {
  id: string;
  label: string;
  value: number;
  severity?: "critical" | "high" | "medium" | "low";
}

interface HeatmapProps {
  data: HeatmapCell[];
  columns?: number;
  maxValue?: number;
  onCellClick?: (cell: HeatmapCell) => void;
  className?: string;
}

export function Heatmap({
  data,
  columns = 4,
  maxValue,
  onCellClick,
  className,
}: HeatmapProps) {
  const max = maxValue || Math.max(...data.map((d) => d.value), 1);

  const getIntensity = (value: number) => {
    const intensity = value / max;
    if (intensity === 0) return "bg-cyber-dark";
    if (intensity < 0.25) return "bg-cyan-500/20";
    if (intensity < 0.5) return "bg-cyan-500/40";
    if (intensity < 0.75) return "bg-cyan-500/60";
    return "bg-cyan-500/80";
  };

  const getSeverityColor = (severity?: string) => {
    switch (severity) {
      case "critical":
        return "border-red-500/50";
      case "high":
        return "border-orange-500/50";
      case "medium":
        return "border-yellow-500/50";
      case "low":
        return "border-green-500/50";
      default:
        return "border-cyber-border";
    }
  };

  return (
    <div
      className={className}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gap: "8px",
      }}
    >
      {data.map((cell, index) => (
        <motion.button
          key={cell.id}
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: index * 0.03 }}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.98 }}
          onClick={() => onCellClick?.(cell)}
          className={`
            relative p-3 rounded-lg border text-left transition-all
            ${getIntensity(cell.value)}
            ${getSeverityColor(cell.severity)}
            ${cell.value > 0 ? "hover:shadow-lg hover:shadow-cyan-500/20" : ""}
          `}
        >
          <div className="text-xs text-muted-foreground truncate mb-1">
            {cell.label}
          </div>
          <div className="text-lg font-bold text-foreground">{cell.value}</div>
          {cell.value > 0 && cell.severity === "critical" && (
            <div className="absolute top-1 right-1">
              <span className="flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
              </span>
            </div>
          )}
        </motion.button>
      ))}
    </div>
  );
}
