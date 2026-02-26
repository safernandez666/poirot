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
}

export function SeverityDonut({ data, total }: SeverityDonutProps) {
  const filteredData = data
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  const hasData = filteredData.length > 0 && total > 0;
  const getPercentage = (value: number) =>
    total > 0 ? Math.round((value / total) * 100) : 0;

  return (
    <div className="flex flex-col items-center w-full">
      {/* Donut Chart */}
      <div className="relative w-56 h-56">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <defs>
              {filteredData.map((_, index) => (
                <filter
                  key={`glow-${index}`}
                  id={`glow-${index}`}
                  x="-50%" y="-50%"
                  width="200%" height="200%"
                >
                  <feGaussianBlur stdDeviation="3" result="coloredBlur" />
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
              innerRadius={62}
              outerRadius={90}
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

        {/* Center: total number with glow */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.3, type: "spring" }}
            className="text-center"
          >
            <span
              className="text-5xl font-bold tabular-nums"
              style={{
                color: hasData ? filteredData[0]?.color : "#6b7280",
                textShadow: hasData ? `0 0 20px ${filteredData[0]?.color}60` : "none",
              }}
            >
              {total}
            </span>
            <p className="text-xs text-muted-foreground mt-1">Total Alerts</p>
          </motion.div>
        </div>

        {/* Decorative outer ring */}
        <div className="absolute inset-0 pointer-events-none">
          <svg className="w-full h-full" viewBox="0 0 200 200">
            <defs>
              <linearGradient id="gradientRing" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#00f0ff" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.4" />
              </linearGradient>
            </defs>
            <circle
              cx="100" cy="100" r="96"
              fill="none"
              stroke="url(#gradientRing)"
              strokeWidth="1"
              opacity="0.4"
            />
          </svg>
        </div>
      </div>

      {/* Legend */}
      {hasData ? (
        <div className="grid grid-cols-2 gap-2 mt-5 w-full">
          {filteredData.map((item, index) => (
            <motion.div
              key={item.name}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 + index * 0.08 }}
              className="flex items-center gap-2.5 p-2.5 rounded-lg bg-cyber-dark/50 border border-cyber-border hover:border-cyber-cyan/20 transition-colors"
            >
              <div
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor: item.color,
                  boxShadow: `0 0 6px ${item.color}`,
                }}
              />
              <div className="min-w-0">
                <p className="text-[10px] text-muted-foreground truncate">{item.name}</p>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm tabular-nums">{item.value}</span>
                  <span className="text-[10px] text-muted-foreground">({getPercentage(item.value)}%)</span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-sm text-muted-foreground mt-4"
        >
          No alerts to display
        </motion.p>
      )}
    </div>
  );
}
