"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Activity, Calendar } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTimeline } from "@/hooks/use-api";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

export default function TimelinePage() {
  const [days, setDays] = useState(30);
  const { data: timelineData, loading } = useTimeline(days);

  // Transform timeline data for chart
  const chartData =
    timelineData?.timeline
      ? Object.entries(timelineData.timeline).map(([date, values]) => ({
          date: new Date(date).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }),
          CRITICAL: values.CRITICAL || 0,
          HIGH: values.HIGH || 0,
          MEDIUM: values.MEDIUM || 0,
          LOW: values.LOW || 0,
          total:
            (values.CRITICAL || 0) +
            (values.HIGH || 0) +
            (values.MEDIUM || 0) +
            (values.LOW || 0),
        }))
      : [];

  return (
    <>
      <Sidebar />
      <main className="flex-1 overflow-y-auto bg-cyber-grid">
        <div className="p-6 space-y-6 max-w-[1600px] mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center justify-between"
          >
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Timeline</h1>
              <p className="text-muted-foreground text-sm mt-1">
                Alert activity over time
              </p>
            </div>
            <div className="flex items-center gap-2">
              {[7, 14, 30, 90].map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`
                    px-3 py-1.5 rounded-lg text-sm transition-colors
                    ${
                      days === d
                        ? "bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/30"
                        : "text-muted-foreground hover:text-foreground hover:bg-cyber-dark"
                    }
                  `}
                >
                  {d}d
                </button>
              ))}
            </div>
          </motion.div>

          {/* Stats Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Critical", color: "text-red-400", key: "CRITICAL" },
              { label: "High", color: "text-orange-400", key: "HIGH" },
              { label: "Medium", color: "text-yellow-400", key: "MEDIUM" },
              { label: "Low", color: "text-green-400", key: "LOW" },
            ].map((item, index) => {
              const total = chartData.reduce(
                (sum, d) => sum + (d[item.key as keyof typeof d] as number || 0),
                0
              );
              return (
                <motion.div
                  key={item.key}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="p-4 rounded-xl bg-cyber-panel border border-cyber-border"
                >
                  <div className={`text-2xl font-bold ${item.color}`}>
                    {total}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {item.label}
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Chart */}
          <Card>
            <CardHeader icon={<Activity className="h-4 w-4 text-cyber-cyan" />}>
              <CardTitle>Alert Activity</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-80" />
              ) : chartData.length > 0 ? (
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="colorCritical" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="colorHigh" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f97316" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3a" />
                      <XAxis
                        dataKey="date"
                        stroke="#6b7280"
                        fontSize={12}
                        tickLine={false}
                      />
                      <YAxis stroke="#6b7280" fontSize={12} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#1a1a25",
                          border: "1px solid #2a2a3a",
                          borderRadius: "8px",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="CRITICAL"
                        stackId="1"
                        stroke="#ef4444"
                        fill="url(#colorCritical)"
                      />
                      <Area
                        type="monotone"
                        dataKey="HIGH"
                        stackId="1"
                        stroke="#f97316"
                        fill="url(#colorHigh)"
                      />
                      <Area
                        type="monotone"
                        dataKey="MEDIUM"
                        stackId="1"
                        stroke="#eab308"
                        fill="#eab308"
                        fillOpacity={0.2}
                      />
                      <Area
                        type="monotone"
                        dataKey="LOW"
                        stackId="1"
                        stroke="#22c55e"
                        fill="#22c55e"
                        fillOpacity={0.2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-80 flex items-center justify-center text-muted-foreground">
                  No data available for selected period
                </div>
              )}
            </CardContent>
          </Card>

          {/* Daily Breakdown */}
          <Card>
            <CardHeader icon={<Calendar className="h-4 w-4 text-cyber-cyan" />}>
              <CardTitle>Daily Breakdown</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-48" />
              ) : chartData.length > 0 ? (
                <div className="grid grid-cols-7 gap-2">
                  {chartData.slice(-14).map((day, index) => (
                    <motion.div
                      key={day.date}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: index * 0.02 }}
                      className={`
                        p-3 rounded-lg border text-center
                        ${
                          day.total > 10
                            ? "bg-red-500/10 border-red-500/30"
                            : day.total > 5
                            ? "bg-orange-500/10 border-orange-500/30"
                            : day.total > 0
                            ? "bg-cyber-dark border-cyber-border"
                            : "bg-cyber-dark/50 border-cyber-border/50"
                        }
                      `}
                    >
                      <div className="text-xs text-muted-foreground mb-1">
                        {day.date}
                      </div>
                      <div
                        className={`text-lg font-bold ${
                          day.total > 0 ? "text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {day.total}
                      </div>
                    </motion.div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  No data available
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
}
