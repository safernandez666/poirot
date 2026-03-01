"use client";

import { motion } from "framer-motion";
import { useSystemInfo } from "@/hooks/use-api";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Server,
  Database,
  Container,
  GitCommit,
} from "lucide-react";

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function StatusPage() {
  const { data: systemInfo, loading } = useSystemInfo();

  if (loading) {
    return (
      <div className="space-y-6 max-w-[900px] mx-auto">
        <div>
          <Skeleton className="h-8 w-48 mb-2" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-[900px] mx-auto">
      <motion.div initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold tracking-tight">System Status</h1>
        <p className="text-muted-foreground text-sm mt-1">Build info, containers, and database health</p>
      </motion.div>

      {systemInfo ? (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          {/* Build Info */}
          <Card className="bg-cyber-panel border-cyber-border">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <div className="p-1.5 rounded-lg bg-cyber-cyan/10">
                  <GitCommit className="h-4 w-4 text-cyber-cyan" />
                </div>
                Build Info
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Commit</p>
                  <p className="text-sm font-mono text-foreground">
                    {systemInfo.build_commit === "dev" ? "dev" : systemInfo.build_commit.slice(0, 7)}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Scanner Mode</p>
                  <Badge variant="outline" className={cn(
                    "text-xs font-bold uppercase",
                    systemInfo.scanner_mode === "docker"
                      ? "border-cyber-cyan/40 text-cyber-cyan bg-cyber-cyan/10"
                      : "border-yellow-500/40 text-yellow-400 bg-yellow-500/10"
                  )}>
                    {systemInfo.scanner_mode}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Uptime</p>
                  <p className="text-sm font-mono text-foreground">{formatUptime(systemInfo.uptime_seconds)}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Containers */}
          <Card className="bg-cyber-panel border-cyber-border">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <div className="p-1.5 rounded-lg bg-purple-500/10">
                  <Container className="h-4 w-4 text-purple-400" />
                </div>
                Containers
              </CardTitle>
            </CardHeader>
            <CardContent>
              {systemInfo.containers.length > 0 ? (
                <div className="space-y-2">
                  {systemInfo.containers.map((c) => (
                    <div key={c.name} className="flex items-center justify-between rounded-lg bg-cyber-dark/50 border border-cyber-border px-3 py-2">
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <div className={cn(
                            "w-2 h-2 rounded-full",
                            c.status.toLowerCase().includes("up") ? "bg-green-500" : "bg-red-500"
                          )} />
                        </div>
                        <span className="text-sm font-medium text-foreground">{c.name}</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-xs text-muted-foreground font-mono">{c.image}</span>
                        <Badge variant="outline" className={cn(
                          "text-[10px] uppercase font-bold tracking-wider",
                          c.status.toLowerCase().includes("up")
                            ? "border-green-500/30 text-green-400 bg-green-500/10"
                            : "border-red-500/30 text-red-400 bg-red-500/10"
                        )}>
                          {c.status.toLowerCase().includes("up") ? "RUNNING" : "STOPPED"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-4">
                  <Container className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
                  <p className="text-sm text-muted-foreground">No containers detected</p>
                  <p className="text-xs text-muted-foreground/60 mt-1">Docker socket may not be mounted</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Database */}
          <Card className="bg-cyber-panel border-cyber-border">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <div className="p-1.5 rounded-lg bg-green-500/10">
                  <Database className="h-4 w-4 text-green-400" />
                </div>
                Database
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Status</p>
                  <Badge variant="outline" className={cn(
                    "text-xs font-bold uppercase",
                    systemInfo.db.available
                      ? "border-green-500/30 text-green-400 bg-green-500/10"
                      : "border-red-500/30 text-red-400 bg-red-500/10"
                  )}>
                    {systemInfo.db.available ? "AVAILABLE" : "UNAVAILABLE"}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Total Alerts</p>
                  <p className="text-sm font-mono text-foreground">{systemInfo.db.alerts.toLocaleString()}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground/60">Total Scans</p>
                  <p className="text-sm font-mono text-foreground">{systemInfo.db.scans.toLocaleString()}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      ) : (
        <Card className="bg-cyber-panel border-cyber-border">
          <CardContent className="py-8 text-center">
            <Server className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">Unable to load system info</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
