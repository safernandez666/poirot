"use client";

import { useStats } from "@/hooks/use-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SeverityDonut } from "@/components/severity-donut-improved";
import { SourcesBarChart } from "@/components/sources-bar-chart";
import { StatCard } from "@/components/stat-card";
import { RiskGauge } from "@/components/risk-gauge";
import {
  AlertTriangle,
  Zap,
  Database,
  Clock,
  TrendingUp,
  ShieldCheck,
  RotateCcw,
} from "lucide-react";

const STATUS_META: Record<string, { label: string; color: string }> = {
  NEW:            { label: "New",            color: "bg-blue-500" },
  SENT:           { label: "Sent",           color: "bg-indigo-400" },
  ACKNOWLEDGED:   { label: "Acknowledged",   color: "bg-green-500" },
  REOPENED:       { label: "Reopened",       color: "bg-orange-500" },
  CLOSED:         { label: "Closed",         color: "bg-gray-500" },
  FALSE_POSITIVE: { label: "False Positive", color: "bg-purple-400" },
};

function AlertStatusBars({ byStatus, total }: { byStatus: Record<string, number>; total: number }) {
  if (total === 0) return <p className="text-sm text-muted-foreground">No alerts</p>;
  const order = ["NEW", "REOPENED", "SENT", "ACKNOWLEDGED", "CLOSED", "FALSE_POSITIVE"];
  const entries = order
    .filter((s) => byStatus[s] > 0)
    .map((s) => ({ key: s, count: byStatus[s], pct: Math.round((byStatus[s] / total) * 100) }));

  return (
    <div className="space-y-3">
      {entries.map(({ key, count, pct }) => {
        const meta = STATUS_META[key] ?? { label: key, color: "bg-gray-500" };
        return (
          <div key={key}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">{meta.label}</span>
              <span className="text-xs font-medium tabular-nums font-mono">
                {count} <span className="text-muted-foreground font-normal">({pct}%)</span>
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-cyber-dark overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${meta.color}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { data, loading } = useStats();

  const riskScore        = data?.risk_score ?? 0;
  const remediationRate  = data?.remediation_rate ?? 0;
  const mttrHours        = data?.mttr_hours ?? 0;
  const totalAlerts      = data?.total_alerts ?? 0;
  const criticalPending  = data?.critical_pending ?? 0;

  return (
    <div className="space-y-6 max-w-[1600px] mx-auto">

      {/* Top stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[108px] rounded-xl" />
          ))
        ) : (
          <>
            <StatCard
              title="Total Alerts"
              value={totalAlerts}
              subtitle="Active findings"
              icon={AlertTriangle}
              color="amber"
            />
            <StatCard
              title="Critical"
              value={data?.by_severity?.CRITICAL ?? 0}
              subtitle="Require immediate action"
              icon={Zap}
              color="red"
            />
            <StatCard
              title="Sources"
              value={Object.keys(data?.by_source ?? {}).length}
              subtitle="Data sources monitored"
              icon={Database}
              color="cyan"
            />
            <StatCard
              title="Reopened"
              value={data?.reopened_alerts ?? 0}
              subtitle="Previously resolved"
              icon={Clock}
              color="purple"
            />
          </>
        )}
      </div>

      {/* Middle row: Risk Gauge + Severity Distribution + Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* Risk gauge card */}
        <div className="lg:col-span-3">
          <Card className="flex flex-col h-full border-cyber-border">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-cyber-cyan" />
                Risk Score
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center justify-center flex-1 px-4 pb-6">
            {loading ? (
              <Skeleton className="h-[220px] w-full rounded-xl" />
            ) : (
              <>
                <RiskGauge score={riskScore} size="md" />
                <div className="grid grid-cols-3 gap-2 mt-6 w-full px-4 text-center text-xs">
                  <div className="p-2 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                    <p className="text-muted-foreground">Remediation</p>
                    <p className="font-bold text-cyber-green mt-0.5">{remediationRate}%</p>
                  </div>
                  <div className="p-2 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                    <p className="text-muted-foreground">MTTR</p>
                    <p className="font-bold text-cyber-cyan mt-0.5 font-mono">{mttrHours}h</p>
                  </div>
                  <div className="p-2 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                    <p className="text-muted-foreground">Pending</p>
                    <p className="font-bold text-amber-400 mt-0.5">{criticalPending}</p>
                  </div>
                </div>
              </>
            )}
            </CardContent>
          </Card>
        </div>

        {/* Severity distribution + donut */}
        <div className="lg:col-span-5">
          <Card className="h-full border-cyber-border">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-cyber-cyan" />
                Alerts by Severity
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-6 pt-0 flex items-center justify-center">
              {loading ? (
                <div className="flex flex-col items-center gap-4 w-full">
                  <Skeleton className="w-56 h-56 rounded-full" />
                  <div className="grid grid-cols-2 gap-2 w-full">
                    <Skeleton className="h-10 rounded-lg" />
                    <Skeleton className="h-10 rounded-lg" />
                    <Skeleton className="h-10 rounded-lg" />
                    <Skeleton className="h-10 rounded-lg" />
                  </div>
                </div>
              ) : (
                <SeverityDonut
                  data={[
                    { name: "CRITICAL", value: data?.by_severity?.CRITICAL ?? 0, color: "#ef4444" },
                    { name: "HIGH",     value: data?.by_severity?.HIGH     ?? 0, color: "#f97316" },
                    { name: "MEDIUM",   value: data?.by_severity?.MEDIUM   ?? 0, color: "#eab308" },
                    { name: "LOW",      value: data?.by_severity?.LOW      ?? 0, color: "#22c55e" },
                  ]}
                  total={totalAlerts}
                />
              )}
            </CardContent>
          </Card>
        </div>

        {/* Sources bar chart */}
        <div className="lg:col-span-4">
          <Card className="h-full border-cyber-border">
            <CardHeader className="p-4 pb-2">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-cyber-cyan" />
                Alerts by Source
              </h3>
            </CardHeader>
            <CardContent className="px-4 pb-4 pt-0">
              {loading ? (
                <Skeleton className="h-48 w-full" />
              ) : (
                <SourcesBarChart
                  data={Object.entries(data?.by_source ?? {}).map(([name, value]) => ({ name, value }))}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Bottom row: Top Patterns + Alert Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Patterns */}
        <Card className="border-cyber-border">
          <CardHeader className="p-4 pb-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-cyber-cyan" />
              Top Patterns
            </h3>
          </CardHeader>
          <CardContent className="px-4 pb-4 pt-0">
            {loading ? (
              <Skeleton className="h-32 w-full" />
            ) : (data?.top_patterns?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap gap-2">
                {data!.top_patterns.slice(0, 8).map((p) => (
                  <div
                    key={p.name}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-cyber-dark border border-cyber-border text-sm"
                  >
                    <span className="text-foreground">{p.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-cyber-panel text-xs font-mono text-cyber-cyan">
                      {p.count}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No patterns found</p>
            )}
          </CardContent>
        </Card>

        {/* Alert Status */}
        <Card className="border-cyber-border">
          <CardHeader className="p-4 pb-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-cyber-cyan" />
              Alert Status
            </h3>
          </CardHeader>
          <CardContent className="px-4 pb-4 pt-0">
            {loading ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <AlertStatusBars byStatus={data?.by_status ?? {}} total={totalAlerts} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
