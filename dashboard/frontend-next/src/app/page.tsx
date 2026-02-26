"use client";

import { useStats } from "@/hooks/use-api";
import {
  Card,
  CardContent,
  CardHeader,
  CardFooter,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { SeverityDonutChart } from "@/components/severity-donut-chart";
import { SourcesBarChart } from "@/components/sources-bar-chart";
import {
  TrendingUp,
  TrendingDown,
  Clock,
  AlertTriangle,
  ShieldCheck,
  RotateCcw,
} from "lucide-react";

const STATUS_META: Record<string, { label: string; color: string }> = {
  NEW:            { label: "New",            color: "bg-blue-500" },
  SENT:           { label: "Sent",           color: "bg-indigo-400" },
  ACKNOWLEDGED:   { label: "Acknowledged",   color: "bg-green-500" },
  REOPENED:       { label: "Reopened",       color: "bg-orange-500" },
  CLOSED:         { label: "Closed",         color: "bg-gray-400" },
  FALSE_POSITIVE: { label: "False Positive", color: "bg-purple-400" },
};

function AlertStatusBars({ byStatus, total }: { byStatus: Record<string, number>; total: number }) {
  if (total === 0) return <p className="text-sm text-muted-foreground">No alerts</p>;
  const order = ["NEW", "REOPENED", "SENT", "ACKNOWLEDGED", "CLOSED", "FALSE_POSITIVE"];
  const entries = order
    .filter((s) => byStatus[s] > 0)
    .map((s) => ({ key: s, count: byStatus[s], pct: Math.round((byStatus[s] / total) * 100) }));

  return (
    <div className="space-y-2.5">
      {entries.map(({ key, count, pct }) => {
        const meta = STATUS_META[key] ?? { label: key, color: "bg-gray-400" };
        return (
          <div key={key}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-muted-foreground">{meta.label}</span>
              <span className="text-xs font-medium tabular-nums">{count} <span className="text-muted-foreground font-normal">({pct}%)</span></span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div className={`h-full rounded-full ${meta.color}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const { data, loading } = useStats();

  const riskScore = data?.risk_score ?? 0;
  const remediationRate = data?.remediation_rate ?? 0;
  const mttrHours = data?.mttr_hours ?? 0;
  const totalAlerts = data?.total_alerts ?? 0;
  const criticalPending = data?.critical_pending ?? 0;

  const riskColor =
    riskScore >= 75
      ? "text-red-500"
      : riskScore >= 50
      ? "text-orange-500"
      : "text-green-500";

  const riskLevel =
    riskScore >= 75
      ? "CRITICAL"
      : riskScore >= 50
      ? "HIGH"
      : riskScore >= 25
      ? "MEDIUM"
      : "LOW";

  return (
    <div className="space-y-4">
      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1 - Total Alerts */}
        <Card className="bg-gradient-to-t from-primary/5 to-card rounded-xl shadow-sm">
          <CardHeader className="pb-2 p-4">
            <p className="text-sm text-muted-foreground">Total Alerts</p>
          </CardHeader>
          <CardContent className="px-4 pb-2 pt-0">
            {loading ? (
              <Skeleton className="h-9 w-24" />
            ) : (
              <div className="flex items-end gap-3">
                <span className="text-3xl font-bold tabular-nums">{totalAlerts}</span>
                <Badge variant="destructive" className="mb-1 flex items-center gap-1">
                  <TrendingUp className="h-3 w-3" />
                  {criticalPending} high risk
                </Badge>
              </div>
            )}
          </CardContent>
          <CardFooter className="px-4 pb-4 pt-0">
            <span className="text-xs text-muted-foreground">
              active findings · <span className="text-red-500 font-medium">{criticalPending} critical+high pending</span>
            </span>
          </CardFooter>
        </Card>

        {/* Card 2 - Risk Score */}
        <Card className="bg-gradient-to-t from-primary/5 to-card rounded-xl shadow-sm">
          <CardHeader className="pb-2 p-4">
            <p className="text-sm text-muted-foreground">Risk Score</p>
          </CardHeader>
          <CardContent className="px-4 pb-2 pt-0">
            {loading ? (
              <Skeleton className="h-9 w-24" />
            ) : (
              <div className="flex items-end gap-3">
                <span className={`text-3xl font-bold tabular-nums ${riskColor}`}>
                  {riskScore}
                </span>
                <Badge
                  variant={riskScore >= 75 ? "destructive" : "secondary"}
                  className="mb-1"
                >
                  {riskLevel}
                </Badge>
              </div>
            )}
          </CardContent>
          <CardFooter className="px-4 pb-4 pt-0">
            <span className="text-xs text-muted-foreground" title="critical×10 + high×5 + medium×2 + low×1, capped at 100">
              critical×10 · high×5 · medium×2 · low×1
            </span>
          </CardFooter>
        </Card>

        {/* Card 3 - Remediation Rate */}
        <Card className="bg-gradient-to-t from-primary/5 to-card rounded-xl shadow-sm">
          <CardHeader className="pb-2 p-4">
            <p className="text-sm text-muted-foreground">Remediation Rate</p>
          </CardHeader>
          <CardContent className="px-4 pb-2 pt-0">
            {loading ? (
              <Skeleton className="h-9 w-24" />
            ) : (
              <div className="flex items-end gap-3">
                <span className="text-3xl font-bold tabular-nums">{remediationRate}%</span>
                <Badge
                  variant="secondary"
                  className="mb-1 flex items-center gap-1"
                >
                  {remediationRate > 50 ? (
                    <TrendingUp className="h-3 w-3 text-green-500" />
                  ) : (
                    <TrendingDown className="h-3 w-3 text-red-500" />
                  )}
                  {remediationRate > 50 ? "Good" : "Low"}
                </Badge>
              </div>
            )}
          </CardContent>
          <CardFooter className="px-4 pb-4 pt-0">
            <span className="text-xs text-muted-foreground">resolved / total alerts</span>
          </CardFooter>
        </Card>

        {/* Card 4 - MTTR */}
        <Card className="bg-gradient-to-t from-primary/5 to-card rounded-xl shadow-sm">
          <CardHeader className="pb-2 p-4">
            <p className="text-sm text-muted-foreground">MTTR</p>
          </CardHeader>
          <CardContent className="px-4 pb-2 pt-0">
            {loading ? (
              <Skeleton className="h-9 w-24" />
            ) : (
              <span className="text-3xl font-bold tabular-nums">{mttrHours}h</span>
            )}
          </CardContent>
          <CardFooter className="px-4 pb-4 pt-0 flex items-center gap-1.5">
            <Clock className="h-3 w-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">mean time to remediate</span>
          </CardFooter>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="rounded-xl shadow-sm">
          <CardHeader className="p-4 pb-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
              Alerts by Severity
            </h3>
          </CardHeader>
          <CardContent className="px-4 pb-4 pt-0">
            {loading ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <SeverityDonutChart
                data={Object.entries(data?.by_severity ?? {}).map(([name, value]) => ({
                  name,
                  value,
                  color:
                    name === "CRITICAL"
                      ? "#ef4444"
                      : name === "HIGH"
                      ? "#f97316"
                      : name === "MEDIUM"
                      ? "#eab308"
                      : "#22c55e",
                }))}
                total={totalAlerts}
              />
            )}
          </CardContent>
        </Card>

        <Card className="rounded-xl shadow-sm">
          <CardHeader className="p-4 pb-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              Alerts by Source
            </h3>
          </CardHeader>
          <CardContent className="px-4 pb-4 pt-0">
            {loading ? (
              <Skeleton className="h-48 w-full" />
            ) : (
              <SourcesBarChart
                data={Object.entries(data?.by_source ?? {}).map(([name, value]) => ({
                  name,
                  value,
                }))}
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom lists row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Patterns */}
        <Card className="rounded-xl shadow-sm">
          <CardHeader className="p-4 pb-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-muted-foreground" />
              Top Patterns
            </h3>
          </CardHeader>
          <CardContent className="px-4 pb-4 pt-0">
            {loading ? (
              <Skeleton className="h-32 w-full" />
            ) : (data?.top_patterns?.length ?? 0) > 0 ? (
              <ul className="space-y-2">
                {data!.top_patterns.map((p) => (
                  <li
                    key={p.name}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="truncate max-w-[200px] text-muted-foreground">{p.name}</span>
                    <Badge variant="secondary">{p.count}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No patterns found</p>
            )}
          </CardContent>
        </Card>

        {/* Alert Status */}
        <Card className="rounded-xl shadow-sm">
          <CardHeader className="p-4 pb-2">
            <h3 className="font-semibold text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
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
