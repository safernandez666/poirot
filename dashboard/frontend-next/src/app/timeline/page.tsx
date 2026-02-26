"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Activity, Calendar, TrendingUp } from "lucide-react";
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

const TIME_RANGES = [
  { value: 7,  label: "7d"  },
  { value: 14, label: "14d" },
  { value: 30, label: "30d" },
  { value: 90, label: "90d" },
];

function StatCard({
  label,
  value,
  color,
  delay = 0,
}: {
  label: string;
  value: number;
  color: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="relative p-4 rounded-xl bg-cyber-panel border border-cyber-border overflow-hidden group hover:border-cyber-cyan/30 transition-colors"
    >
      <div
        className="absolute -right-4 -top-4 w-20 h-20 rounded-full blur-3xl opacity-20 group-hover:opacity-30 transition-opacity"
        style={{ backgroundColor: color }}
      />
      <div className="relative">
        <div className="text-2xl font-bold font-mono" style={{ color }}>
          {value}
        </div>
        <div className="text-sm text-muted-foreground">{label}</div>
      </div>
    </motion.div>
  );
}

export default function TimelinePage() {
  const [days, setDays] = useState(30);
  const { data: timelineData, loading } = useTimeline(days);

  const chartData =
    timelineData?.timeline
      ? Object.entries(timelineData.timeline)
          .sort(([a], [b]) => new Date(a).getTime() - new Date(b).getTime())
          .map(([date, values]) => ({
            fullDate: date,
            date: new Date(date).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            }),
            CRITICAL: (values as any).CRITICAL || 0,
            HIGH:     (values as any).HIGH     || 0,
            MEDIUM:   (values as any).MEDIUM   || 0,
            LOW:      (values as any).LOW      || 0,
            total:
              ((values as any).CRITICAL || 0) +
              ((values as any).HIGH     || 0) +
              ((values as any).MEDIUM   || 0) +
              ((values as any).LOW      || 0),
          }))
      : [];

  const stats = chartData.reduce(
    (acc, day) => ({
      CRITICAL: acc.CRITICAL + day.CRITICAL,
      HIGH:     acc.HIGH     + day.HIGH,
      MEDIUM:   acc.MEDIUM   + day.MEDIUM,
      LOW:      acc.LOW      + day.LOW,
      total:    acc.total    + day.total,
    }),
    { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, total: 0 }
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Timeline</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Alert activity over time
          </p>
        </div>

        {/* Time Range Selector */}
        <div className="flex items-center gap-1 p-1 rounded-lg bg-cyber-dark border border-cyber-border">
          {TIME_RANGES.map((range) => (
            <button
              key={range.value}
              onClick={() => setDays(range.value)}
              className={`
                px-3 py-1.5 rounded-md text-sm font-medium transition-all
                ${
                  days === range.value
                    ? "bg-cyber-cyan/20 text-cyber-cyan shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-cyber-panel"
                }
              `}
            >
              {range.label}
            </button>
          ))}
        </div>
      </motion.div>

      {/* Stats Summary */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <StatCard label="Total"    value={stats.total}    color="#00f0ff" delay={0}   />
        <StatCard label="Critical" value={stats.CRITICAL} color="#ef4444" delay={0.1} />
        <StatCard label="High"     value={stats.HIGH}     color="#f97316" delay={0.2} />
        <StatCard label="Medium"   value={stats.MEDIUM}   color="#eab308" delay={0.3} />
        <StatCard label="Low"      value={stats.LOW}      color="#22c55e" delay={0.4} />
      </div>

      {/* Main Chart */}
      <Card className="border-cyber-border">
        <CardHeader
          icon={<Activity className="h-4 w-4 text-cyber-cyan" />}
          action={
            loading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <div className="w-4 h-4 border-2 border-cyber-cyan border-t-transparent rounded-full animate-spin" />
                Loading...
              </div>
            ) : undefined
          }
        >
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
                      <stop offset="5%"  stopColor="#ef4444" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0}   />
                    </linearGradient>
                    <linearGradient id="colorHigh" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#f97316" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#f97316" stopOpacity={0}   />
                    </linearGradient>
                    <linearGradient id="colorMedium" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#eab308" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#eab308" stopOpacity={0}   />
                    </linearGradient>
                    <linearGradient id="colorLow" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#22c55e" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#22c55e" stopOpacity={0}   />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2a3a" vertical={false} />

                  <XAxis
                    dataKey="date"
                    stroke="#6b7280"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: "#2a2a3a" }}
                  />
                  <YAxis
                    stroke="#6b7280"
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: "#2a2a3a" }}
                  />

                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1a1a25",
                      border: "1px solid #2a2a3a",
                      borderRadius: "8px",
                      boxShadow: "0 4px 20px rgba(0,0,0,0.5)",
                    }}
                    labelStyle={{ color: "#fafafa", fontWeight: 600 }}
                    itemStyle={{ fontSize: "12px" }}
                  />

                  <Area type="monotone" dataKey="LOW"      stackId="1" stroke="#22c55e" strokeWidth={2} fill="url(#colorLow)"      />
                  <Area type="monotone" dataKey="MEDIUM"   stackId="1" stroke="#eab308" strokeWidth={2} fill="url(#colorMedium)"   />
                  <Area type="monotone" dataKey="HIGH"     stackId="1" stroke="#f97316" strokeWidth={2} fill="url(#colorHigh)"     />
                  <Area type="monotone" dataKey="CRITICAL" stackId="1" stroke="#ef4444" strokeWidth={2} fill="url(#colorCritical)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-80 flex flex-col items-center justify-center text-muted-foreground">
              <TrendingUp className="h-12 w-12 mb-3 opacity-30" />
              <p>No data available for selected period</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Daily Breakdown Grid */}
      <Card className="border-cyber-border">
        <CardHeader icon={<Calendar className="h-4 w-4 text-cyber-cyan" />}>
          <CardTitle>Daily Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-48" />
          ) : chartData.length > 0 ? (
            <div className="grid grid-cols-7 md:grid-cols-14 gap-2">
              {chartData.map((day, index) => {
                const hasAlerts = day.total > 0;
                const intensity =
                  day.total === 0   ? "bg-cyber-dark/50" :
                  day.total > 10    ? "bg-red-500/20    border-red-500/40"    :
                  day.total > 5     ? "bg-orange-500/20 border-orange-500/40" :
                  day.total > 2     ? "bg-yellow-500/20 border-yellow-500/40" :
                                      "bg-green-500/20  border-green-500/40";

                return (
                  <motion.div
                    key={day.fullDate}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: index * 0.02 }}
                    title={`${day.fullDate}: ${day.total} alerts`}
                    className={`
                      p-2 rounded-lg border text-center min-h-[60px] flex flex-col justify-center
                      transition-all hover:scale-105 cursor-pointer
                      ${intensity}
                      ${hasAlerts ? "border" : "border-cyber-border/50"}
                    `}
                  >
                    <div className="text-[10px] text-muted-foreground truncate">
                      {day.date}
                    </div>
                    <div className={`text-sm font-bold font-mono ${hasAlerts ? "text-foreground" : "text-muted-foreground"}`}>
                      {day.total}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              No data available
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
