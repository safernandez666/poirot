"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { cn } from "@/lib/utils";

interface SeverityDonutProps {
  data: Array<{ severity: string; count: number }>;
  className?: string;
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: "#ef4444",
  HIGH: "#f97316",
  MEDIUM: "#eab308",
  LOW: "#22c55e",
};

export function SeverityDonut({ data, className }: SeverityDonutProps) {
  const total = data.reduce((acc, item) => acc + item.count, 0);

  // Sort by severity order
  const severityOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
  const sortedData = [...data].sort((a, b) => 
    (severityOrder[a.severity as keyof typeof severityOrder] ?? 4) - 
    (severityOrder[b.severity as keyof typeof severityOrder] ?? 4)
  );

  if (total === 0) {
    return (
      <div className={cn("h-[250px] flex items-center justify-center text-muted-foreground text-sm", className)}>
        No alerts
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col items-center", className)}>
      <div className="h-[200px] w-full relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={sortedData}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={80}
              paddingAngle={2}
              dataKey="count"
              nameKey="severity"
            >
              {sortedData.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`} 
                  fill={SEVERITY_COLORS[entry.severity] || "#64748b"}
                  stroke="transparent"
                />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: '#0a0f14',
                border: '1px solid #1a2a3a',
                borderRadius: '8px',
                fontSize: '12px'
              }}
              formatter={(value: number, name: string) => [`${value} alerts`, name]}
            />
          </PieChart>
        </ResponsiveContainer>
        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="text-2xl font-bold font-mono">{total}</span>
          <span className="text-xs text-muted-foreground">Total</span>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
        {sortedData.map((item) => (
          <div key={item.severity} className="flex items-center gap-1.5">
            <div 
              className="w-2.5 h-2.5 rounded-full" 
              style={{ backgroundColor: SEVERITY_COLORS[item.severity] || "#64748b" }}
            />
            <span className="text-xs text-muted-foreground">
              {item.severity}: <span className="text-foreground font-mono">{item.count}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
