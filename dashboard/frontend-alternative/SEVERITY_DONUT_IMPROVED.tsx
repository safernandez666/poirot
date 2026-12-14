"use client";

import { motion } from "framer-motion";
import { PieChart, Pie, Cell, ResponsiveContainer } from "recharts";

interface SeverityData {
  name: string;
  value: number;
  color: string;
}

interface SeverityDonutProps {
  data: SeverityData[];
  total: number;
  loading?: boolean;
}

export function SeverityDonut({ data, total, loading }: SeverityDonutProps) {
  // Filter out zero values and sort by severity
  const filteredData = data
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  const hasData = filteredData.length > 0 && total > 0;

  // Calculate percentages
  const getPercentage = (value: number) =>
    total > 0 ? Math.round((value / total) * 100) : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-32 h-32 rounded-full border-4 border-cyber-border border-t-cyber-cyan animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center">
      {/* Main Donut Chart */}
      <div className="relative w-64 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <defs>
              {filteredData.map((entry, index) => (
                <filter
                  id={`glow-${index}`}
                  key={`glow-${index}`}
                  x="-50%"
                  y="-50%"
                  width="200%"
                  height="200%"
                >
                  <feGaussianBlur
                    stdDeviation="3"
                    result="coloredBlur"
                  />
                  <feMerge>
                    <feMergeNode in="coloredBlur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              ))}
            </defs>

            <Pie
              data={hasData ? filteredData : [{ name: "No Data", value: 1, color: "#2a2a3a" }]}
              cx="50%"
              cy="50%"
              innerRadius={70}
              outerRadius={100}
              paddingAngle={3}
              dataKey="value"
              stroke="none"
              animationBegin={0}
              animationDuration={1000}
            >
              {(hasData ? filteredData : [{ name: "No Data", value: 1, color: "#2a2a3a" }]).map(
                (entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={entry.color}
                    filter={hasData ? `url(#glow-${index})` : undefined}
                  />
                )
              )}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        {/* Center Content - Similar to Risk Gauge */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.3, type: "spring" }}
            className="text-center"
          >
            <motion.span
              className="text-5xl font-bold"
              style={{
                color: hasData
                  ? filteredData[0]?.color
                  : "#6b7280",
                textShadow: hasData
                  ? `0 0 20px ${filteredData[0]?.color}40`
                  : "none",
              }}
            >
              {total}
            </motion.span>
            <p className="text-xs text-muted-foreground mt-1">Total Alerts</p>
          </motion.div>
        </div>

        {/* Decorative Ring */}
        <div className="absolute inset-0 pointer-events-none">
          <svg className="w-full h-full" viewBox="0 0 200 200">
            <circle
              cx="100"
              cy="100"
              r="85"
              fill="none"
              stroke="url(#gradientRing)"
              strokeWidth="1"
              opacity="0.3"
            />
            <defs>
              <linearGradient id="gradientRing" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#00f0ff" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.5" />
              </linearGradient>
            </defs>
          </svg>
        </div>
      </div>

      {/* Legend - Horizontal with better styling */}
      {hasData && (
        <div className="grid grid-cols-2 gap-3 mt-6 w-full max-w-xs">
          {filteredData.map((item, index) => (
            <motion.div
              key={item.name}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 + index * 0.1 }}
              className="flex items-center gap-3 p-2 rounded-lg bg-cyber-dark/50 border border-cyber-border hover:border-cyber-cyan/20 transition-colors"
            >
              <div
                className="w-3 h-3 rounded-full shadow-lg"
                style={{
                  backgroundColor: item.color,
                  boxShadow: `0 0 8px ${item.color}`,
                }}
              />
              <div className="flex-1 min-w-0">
                <div className="text-xs text-muted-foreground truncate">
                  {item.name}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm">{item.value}</span>
                  <span className="text-xs text-muted-foreground">
                    ({getPercentage(item.value)}%)
                  </span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!hasData && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center mt-4 text-muted-foreground"
        >
          <p className="text-sm">No alerts to display</p>
        </motion.div>
      )}
    </div>
  );
}

// Standalone page/component for the dashboard
export default function AlertsBySeverityCard({
  data,
  total,
  loading,
}: SeverityDonutProps) {
  return (
    <div className="h-full flex flex-col">
      <SeverityDonut data={data} total={total} loading={loading} />
    </div>
  );
}
