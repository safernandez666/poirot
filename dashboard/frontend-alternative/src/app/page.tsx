"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Clock,
  TrendingUp,
  Shield,
  Activity,
  Database,
  Zap,
  ArrowRight,
} from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { RiskGauge } from "@/components/risk-gauge";
import { StatCard } from "@/components/stat-card";
import { AlertCard } from "@/components/alert-card";
import { Heatmap } from "@/components/heatmap";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LiveIndicator } from "@/components/live-indicator";
import { useStats, useAlerts, useScanStatus } from "@/hooks/use-api";
import { getRiskLevel, formatRelativeTime } from "@/lib/utils";
import type { Alert } from "@/types";

function StatCardSkeleton({ delay = 0 }: { delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
    >
      <Skeleton variant="card" />
    </motion.div>
  );
}

export default function DashboardPage() {
  const { data: stats, loading: statsLoading } = useStats(30000);
  const { data: alertsData, loading: alertsLoading } = useAlerts();
  const { data: scanStatus } = useScanStatus(5000);

  const latestAlerts = alertsData?.alerts?.slice(0, 6) || [];

  // Prepare heatmap data from sources
  const heatmapData =
    stats?.by_source
      ? Object.entries(stats.by_source).map(([source, count]) => ({
          id: source,
          label: source.toUpperCase(),
          value: count,
          severity:
            count > 10
              ? "critical"
              : count > 5
              ? "high"
              : count > 0
              ? "medium"
              : "low",
        }))
      : [];

  const getScanIndicatorStatus = () => {
    if (scanStatus?.running) return "scanning";
    return "online";
  };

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
              <h1 className="text-2xl font-bold tracking-tight">
                Command Center
              </h1>
              <p className="text-muted-foreground text-sm mt-1">
                Real-time data security monitoring
              </p>
            </div>
            <div className="flex items-center gap-4">
              <LiveIndicator
                status={getScanIndicatorStatus()}
                label={scanStatus?.running ? "Scanning" : "Live"}
              />
              <Button leftIcon={<Activity className="h-4 w-4" />}>
                Quick Scan
              </Button>
            </div>
          </motion.div>

          {/* Main Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Risk Score - Large Card */}
            <div className="lg:col-span-4">
              {statsLoading ? (
                <Skeleton variant="card" className="h-[340px]" />
              ) : (
                <Card className="h-[340px] flex flex-col items-center justify-center relative overflow-visible">
                  <div className="absolute top-4 left-4">
                    <CardTitle>Risk Score</CardTitle>
                  </div>
                  <RiskGauge score={stats?.risk_score || 0} size="lg" />
                  <div className="absolute bottom-4 left-0 right-0 px-5">
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2 rounded bg-cyber-dark/50">
                        <div className="text-muted-foreground">Remediation</div>
                        <div className="font-bold text-green-400">
                          {stats?.remediation_rate || 0}%
                        </div>
                      </div>
                      <div className="p-2 rounded bg-cyber-dark/50">
                        <div className="text-muted-foreground">MTTR</div>
                        <div className="font-bold text-cyber-cyan">
                          {stats?.mttr_hours || 0}h
                        </div>
                      </div>
                      <div className="p-2 rounded bg-cyber-dark/50">
                        <div className="text-muted-foreground">Pending</div>
                        <div className="font-bold text-amber-400">
                          {stats?.critical_pending || 0}
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              )}
            </div>

            {/* Stats Grid */}
            <div className="lg:col-span-8">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {statsLoading ? (
                  <>
                    <StatCardSkeleton delay={0} />
                    <StatCardSkeleton delay={0.1} />
                    <StatCardSkeleton delay={0.2} />
                    <StatCardSkeleton delay={0.3} />
                  </>
                ) : (
                  <>
                    <StatCard
                      title="Total Alerts"
                      value={stats?.total_alerts || 0}
                      subtitle="Active findings"
                      icon={AlertTriangle}
                      color="amber"
                      delay={0}
                    />
                    <StatCard
                      title="Critical"
                      value={stats?.by_severity?.CRITICAL || 0}
                      subtitle="Require immediate action"
                      icon={Zap}
                      color="red"
                      delay={0.1}
                    />
                    <StatCard
                      title="Sources"
                      value={Object.keys(stats?.by_source || {}).length}
                      subtitle="Data sources monitored"
                      icon={Database}
                      color="cyan"
                      delay={0.2}
                    />
                    <StatCard
                      title="Reopened"
                      value={stats?.reopened_alerts || 0}
                      subtitle="Previously resolved"
                      icon={Clock}
                      color="purple"
                      delay={0.3}
                    />
                  </>
                )}
              </div>

              {/* Severity Distribution */}
              <Card className="mt-4">
                <CardHeader
                  icon={<Shield className="h-4 w-4 text-cyber-cyan" />}
                >
                  <CardTitle>Severity Distribution</CardTitle>
                </CardHeader>
                <CardContent>
                  {statsLoading ? (
                    <Skeleton className="h-8" />
                  ) : (
                    <div className="space-y-3">
                      {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map(
                        (severity, index) => {
                          const count =
                            stats?.by_severity?.[severity] || 0;
                          const total = stats?.total_alerts || 1;
                          const percentage = (count / total) * 100;
                          const colors: Record<string, string> = {
                            CRITICAL: "bg-red-500",
                            HIGH: "bg-orange-500",
                            MEDIUM: "bg-yellow-500",
                            LOW: "bg-green-500",
                          };

                          return (
                            <div key={severity} className="flex items-center gap-3">
                              <span className="w-16 text-xs text-muted-foreground">
                                {severity}
                              </span>
                              <div className="flex-1 h-2 rounded-full bg-cyber-dark overflow-hidden">
                                <motion.div
                                  initial={{ width: 0 }}
                                  animate={{ width: `${percentage}%` }}
                                  transition={{ delay: 0.5 + index * 0.1 }}
                                  className={`h-full ${colors[severity]}`}
                                />
                              </div>
                              <span className="w-8 text-xs text-right">
                                {count}
                              </span>
                            </div>
                          );
                        }
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Second Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Latest Alerts */}
            <div className="lg:col-span-2">
              <Card>
                <CardHeader
                  icon={<AlertTriangle className="h-4 w-4 text-cyber-cyan" />}
                  action={
                    <Button variant="ghost" size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
                      View All
                    </Button>
                  }
                >
                  <CardTitle>Latest Alerts</CardTitle>
                  <CardDescription>Recent security findings</CardDescription>
                </CardHeader>
                <CardContent>
                  {alertsLoading ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {[1, 2, 3, 4].map((i) => (
                        <Skeleton key={i} variant="card" className="h-28" />
                      ))}
                    </div>
                  ) : latestAlerts.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {latestAlerts.map((alert, index) => (
                        <AlertCard
                          key={alert.id}
                          alert={alert}
                          index={index}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12 text-muted-foreground">
                      <Shield className="h-12 w-12 mx-auto mb-3 opacity-30" />
                      <p>No alerts found</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Source Heatmap */}
            <div>
              <Card className="h-full">
                <CardHeader
                  icon={<Database className="h-4 w-4 text-cyber-cyan" />}
                >
                  <CardTitle>Source Heatmap</CardTitle>
                  <CardDescription>Alerts by data source</CardDescription>
                </CardHeader>
                <CardContent>
                  {statsLoading ? (
                    <Skeleton variant="card" />
                  ) : heatmapData.length > 0 ? (
                    <Heatmap data={heatmapData} columns={2} />
                  ) : (
                    <div className="text-center py-8 text-muted-foreground">
                      No sources configured
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Top Patterns */}
          <Card>
            <CardHeader
              icon={<TrendingUp className="h-4 w-4 text-cyber-cyan" />}
            >
              <CardTitle>Top Patterns</CardTitle>
              <CardDescription>Most detected data patterns</CardDescription>
            </CardHeader>
            <CardContent>
              {statsLoading ? (
                <Skeleton className="h-16" />
              ) : (
                <div className="flex flex-wrap gap-3">
                  {stats?.top_patterns?.slice(0, 8).map((pattern, index) => (
                    <motion.div
                      key={pattern.name}
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: index * 0.05 }}
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-cyber-dark border border-cyber-border"
                    >
                      <span className="text-sm">{pattern.name}</span>
                      <span className="px-2 py-0.5 rounded bg-cyber-panel text-xs font-mono">
                        {pattern.count}
                      </span>
                    </motion.div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </>
  );
}
