"use client";

import { useMemo } from "react";
import { motion } from "framer-motion";
import { useDashboardOverview } from "@/hooks/use-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { SeverityDonut } from "@/components/severity-donut";
import { AlertCard } from "@/components/alert-card";
import {
  Shield, AlertTriangle, Clock, XCircle, Database,
  Target, TrendingUp, ArrowRight
} from "lucide-react";
import { cn, getSeverityIconColor } from "@/lib/utils";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";
import Link from "next/link";

// ─── Summary Card Component ───────────────────────────────────────────────────

interface SummaryCardProps {
  title: string;
  value: string | number;
  subtext?: string;
  icon: React.ReactNode;
  iconBg: string;
  trend?: "up" | "down" | "neutral";
  loading?: boolean;
}

function SummaryCard({ title, value, subtext, icon, iconBg, loading }: SummaryCardProps) {
  if (loading) {
    return <Skeleton className="h-28 rounded-xl" />;
  }

  return (
    <Card className="bg-cyber-dark border-cyber-border overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted-foreground uppercase tracking-wider">{title}</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-foreground mt-1">{value}</p>
            {subtext && <p className="text-xs text-muted-foreground mt-1">{subtext}</p>}
          </div>
          <div className={cn("p-2.5 rounded-xl", iconBg)}>
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Trend Chart Component ────────────────────────────────────────────────────

interface TrendChartProps {
  data: Array<{
    date: string;
    count: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  }>;
  loading?: boolean;
}

function TrendChart({ data, loading }: TrendChartProps) {
  if (loading) {
    return <Skeleton className="h-[300px] rounded-xl" />;
  }

  const formattedData = data.map(d => ({
    ...d,
    displayDate: new Date(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }));

  return (
    <div className="h-[300px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formattedData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#00f0ff" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="#00f0ff" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="colorCritical" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1a2a3a" vertical={false} />
          <XAxis 
            dataKey="displayDate" 
            stroke="#64748b" 
            fontSize={11} 
            tickLine={false}
            axisLine={false}
          />
          <YAxis 
            stroke="#64748b" 
            fontSize={11} 
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0a0f14',
              border: '1px solid #1a2a3a',
              borderRadius: '8px',
              fontSize: '12px'
            }}
            labelStyle={{ color: '#94a3b8' }}
          />
          <Area 
            type="monotone" 
            dataKey="count" 
            stroke="#00f0ff" 
            strokeWidth={2}
            fillOpacity={1} 
            fill="url(#colorTotal)" 
            name="Total"
          />
          <Area 
            type="monotone" 
            dataKey="critical" 
            stroke="#ef4444" 
            strokeWidth={2}
            fillOpacity={1} 
            fill="url(#colorCritical)" 
            name="Critical"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── Top List Component ───────────────────────────────────────────────────────

interface TopListProps {
  title: string;
  items: Array<{ name: string; count: number; severity?: string }>;
  loading?: boolean;
  icon: React.ReactNode;
}

function TopList({ title, items, loading, icon }: TopListProps) {
  if (loading) {
    return (
      <Card className="bg-cyber-dark border-cyber-border">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            {icon}
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map(i => (
              <Skeleton key={i} className="h-10 rounded-lg" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const severityColors: Record<string, string> = {
    CRITICAL: "bg-red-500/20 text-red-400 border-red-500/30",
    HIGH: "bg-orange-500/20 text-orange-400 border-orange-500/30",
    MEDIUM: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
    LOW: "bg-green-500/20 text-green-400 border-green-500/30",
  };

  return (
    <Card className="bg-cyber-dark border-cyber-border">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium flex items-center gap-2 text-muted-foreground">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No data</p>
          ) : (
            items.map((item, i) => (
              <motion.div
                key={item.name}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="flex items-center justify-between p-2.5 rounded-lg bg-cyber-panel/50 hover:bg-cyber-panel transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs text-muted-foreground font-mono w-4">{i + 1}</span>
                  <span className="text-sm font-medium truncate">{item.name}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.severity && (
                    <Badge 
                      variant="outline" 
                      className={cn("text-[10px] px-1.5 py-0", severityColors[item.severity])}
                    >
                      {item.severity}
                    </Badge>
                  )}
                  <span className="text-sm font-mono tabular-nums text-cyber-cyan">{item.count}</span>
                </div>
              </motion.div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Main Page Component ─────────────────────────────────────────────────────

export default function OverviewPage() {
  const { data, loading } = useDashboardOverview();

  const summaryCards = useMemo(() => {
    if (!data) return null;
    return {
      total: data.summary.total_alerts,
      critical: data.summary.critical_alerts,
      needsAttention: data.summary.needs_attention,
      fpRate: data.summary.fp_rate,
      sources: data.summary.sources_count,
      patterns: data.summary.patterns_count,
    };
  }, [data]);

  const severityData = useMemo(() => {
    if (!data?.severity_distribution) return [];
    return Object.entries(data.severity_distribution).map(([severity, count]) => ({
      severity,
      count,
    }));
  }, [data?.severity_distribution]);

  const topPatterns = useMemo(() => {
    if (!data?.top_patterns) return [];
    return data.top_patterns.map(p => ({
      name: p.pattern_name,
      count: p.count,
      severity: p.severity,
    }));
  }, [data?.top_patterns]);

  const topSources = useMemo(() => {
    if (!data?.top_sources) return [];
    return data.top_sources.map(s => ({
      name: s.data_source,
      count: s.count,
      severity: s.severity,
    }));
  }, [data?.top_sources]);

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard Overview</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Security posture at a glance
          </p>
        </div>
        <Link 
          href="/alerts"
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyber-cyan/10 border border-cyber-cyan/20 text-cyber-cyan text-sm font-medium hover:bg-cyber-cyan/20 transition-colors"
        >
          View All Alerts
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          title="Total Alerts"
          value={summaryCards?.total ?? 0}
          subtext={`${summaryCards?.sources ?? 0} sources monitored`}
          icon={<Shield className="h-5 w-5 text-cyber-cyan" />}
          iconBg="bg-cyber-cyan/10"
          loading={loading}
        />
        <SummaryCard
          title="Critical"
          value={summaryCards?.critical ?? 0}
          subtext="Require immediate action"
          icon={<AlertTriangle className="h-5 w-5 text-red-500" />}
          iconBg="bg-red-500/10"
          loading={loading}
        />
        <SummaryCard
          title="Needs Attention"
          value={summaryCards?.needsAttention ?? 0}
          subtext="New or reopened alerts"
          icon={<Clock className="h-5 w-5 text-orange-500" />}
          iconBg="bg-orange-500/10"
          loading={loading}
        />
        <SummaryCard
          title="False Positive Rate"
          value={`${summaryCards?.fpRate ?? 0}%`}
          subtext="Of total alerts"
          icon={<XCircle className="h-5 w-5 text-purple-500" />}
          iconBg="bg-purple-500/10"
          loading={loading}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Trend Chart */}
        <Card className="bg-cyber-dark border-cyber-border lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2 text-muted-foreground">
              <TrendingUp className="h-4 w-4" />
              Alert Trends (Last 30 Days)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TrendChart data={data?.trends ?? []} loading={loading} />
          </CardContent>
        </Card>

        {/* Severity Distribution */}
        <Card className="bg-cyber-dark border-cyber-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2 text-muted-foreground">
              <AlertTriangle className="h-4 w-4" />
              By Severity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-[250px] rounded-xl" />
            ) : (
              <SeverityDonut data={severityData} />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Lists Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <TopList
          title="Top Patterns"
          items={topPatterns}
          loading={loading}
          icon={<Target className="h-4 w-4" />}
        />
        <TopList
          title="Top Sources"
          items={topSources}
          loading={loading}
          icon={<Database className="h-4 w-4" />}
        />
      </div>

      {/* Recent Alerts */}
      <Card className="bg-cyber-dark border-cyber-border">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-medium flex items-center gap-2 text-muted-foreground">
              <Shield className="h-4 w-4" />
              Recent Alerts
            </CardTitle>
            <Link 
              href="/alerts"
              className="text-xs text-cyber-cyan hover:underline flex items-center gap-1"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map(i => (
                <Skeleton key={i} className="h-36 rounded-xl" />
              ))}
            </div>
          ) : data?.recent_alerts?.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No recent alerts</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {data?.recent_alerts?.slice(0, 6).map((alert, i) => (
                <AlertCard
                  key={alert.alert_hash}
                  alert={alert}
                  index={i}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
