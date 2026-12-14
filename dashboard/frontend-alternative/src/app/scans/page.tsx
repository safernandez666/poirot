"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Play,
  Clock,
  CheckCircle,
  XCircle,
  Activity,
  RefreshCw,
  Trash2,
  Loader2,
  Database,
} from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { LiveIndicator } from "@/components/live-indicator";
import {
  useScanHistory,
  useScanStatus,
  useSources,
  runScan,
  useScanStream,
} from "@/hooks/use-api";
import { toast } from "sonner";
import type { ScanHistoryEntry, ScanEvent } from "@/types";

function formatDuration(seconds?: number): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${seconds.toFixed(0)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    completed: "text-green-400 border-green-500/30",
    running: "text-cyber-cyan border-cyber-cyan/30",
    failed: "text-red-400 border-red-500/30",
    timeout: "text-amber-400 border-amber-500/30",
    error: "text-red-400 border-red-500/30",
  };

  return (
    <Badge variant="outline" className={styles[status] || ""}>
      {status === "running" && (
        <Loader2 className="h-3 w-3 mr-1 animate-spin" />
      )}
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  );
}

function EventLine({ event }: { event: ScanEvent }) {
  const icons: Record<string, React.ReactNode> = {
    start: <Play className="h-4 w-4 text-blue-400" />,
    scan_source: <Activity className="h-4 w-4 text-cyber-cyan" />,
    finding: <CheckCircle className="h-4 w-4 text-amber-400" />,
    notify: <RefreshCw className="h-4 w-4 text-muted-foreground" />,
    summary: <CheckCircle className="h-4 w-4 text-green-400" />,
    done: <CheckCircle className="h-4 w-4 text-green-400" />,
    error: <XCircle className="h-4 w-4 text-red-400" />,
  };

  return (
    <div className="flex items-start gap-2 py-1 text-sm">
      <div className="shrink-0 mt-0.5">{icons[event.type]}</div>
      <div className="flex-1">
        {event.type === "finding" && (
          <span>
            Found{" "}
            <Badge
              variant="ghost"
              severity={(event.severity?.toLowerCase() as any) || "low"}
              className="text-[10px]"
            >
              {event.severity}
            </Badge>{" "}
            <span className="font-medium">{event.pattern}</span>
            {event.is_new && (
              <span className="ml-2 text-cyber-cyan text-xs">NEW</span>
            )}
          </span>
        )}
        {event.type === "scan_source" && (
          <span>
            Scanning <span className="font-mono">{event.source}</span>...
          </span>
        )}
        {event.type === "summary" && (
          <span>
            Completed: {event.total} findings, {event.new} new
          </span>
        )}
        {event.type === "done" && (
          <span className={event.status === "completed" ? "text-green-400" : "text-red-400"}>
            Scan {event.status}
          </span>
        )}
        {event.type === "error" && <span className="text-red-400">{event.message}</span>}
      </div>
    </div>
  );
}

export default function ScansPage() {
  const { data: historyData, loading: historyLoading, refetch } = useScanHistory();
  const { data: scanStatus, refetch: refetchStatus } = useScanStatus(2000);
  const { data: sourcesData } = useSources();
  const [running, setRunning] = useState(false);
  const [currentScanId, setCurrentScanId] = useState<string | null>(null);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [showSourceSelector, setShowSourceSelector] = useState(false);

  const { events } = useScanStream(currentScanId);

  const scans = historyData?.scans || [];

  useEffect(() => {
    if (scanStatus?.running && scanStatus.scan_id) {
      setCurrentScanId(scanStatus.scan_id);
      setRunning(true);
    } else if (!scanStatus?.running && running) {
      setRunning(false);
      refetch();
    }
  }, [scanStatus, running, refetch]);

  const handleStartScan = async () => {
    try {
      const result = await runScan(selectedSources);
      setCurrentScanId(result.scan_id);
      setRunning(true);
      setShowSourceSelector(false);
      toast.success("Scan started");
    } catch (error) {
      toast.error("Failed to start scan");
    }
  };

  const handleDelete = async (scanId: string) => {
    try {
      await fetch(`/api/scanner/history/${scanId}`, { method: "DELETE" });
      refetch();
      toast.success("Scan deleted");
    } catch {
      toast.error("Failed to delete scan");
    }
  };

  const sourceTypes = Array.from(
    new Set((sourcesData?.sources || []).map((s) => s.type))
  );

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
              <h1 className="text-2xl font-bold tracking-tight">Scans</h1>
              <p className="text-muted-foreground text-sm mt-1">
                Run security scans and monitor progress
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="secondary"
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={refetch}
              >
                Refresh
              </Button>
              <Button
                leftIcon={running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                onClick={() => setShowSourceSelector(true)}
                disabled={running}
              >
                {running ? "Scanning..." : "New Scan"}
              </Button>
            </div>
          </motion.div>

          {/* Live Progress */}
          {running && (
            <Card glow className="border-cyber-cyan/30">
              <CardHeader
                icon={<LiveIndicator status="scanning" />}
                action={
                  <Badge variant="outline" className="text-cyber-cyan border-cyber-cyan/30">
                    Live
                  </Badge>
                }
              >
                <CardTitle>Scan in Progress</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 max-h-60 overflow-y-auto font-mono text-sm">
                  {events.map((event, i) => (
                    <EventLine key={i} event={event} />
                  ))}
                  {events.length === 0 && (
                    <div className="text-muted-foreground">Initializing...</div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Scan History */}
          <Card>
            <CardHeader icon={<Clock className="h-4 w-4 text-cyber-cyan" />}>
              <CardTitle>Scan History</CardTitle>
            </CardHeader>
            <CardContent>
              {historyLoading ? (
                <Skeleton variant="card" className="h-48" />
              ) : scans.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-cyber-border">
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Started
                        </th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Status
                        </th>
                        <th className="text-left py-3 px-4 text-sm font-medium text-muted-foreground">
                          Sources
                        </th>
                        <th className="text-right py-3 px-4 text-sm font-medium text-muted-foreground">
                          Findings
                        </th>
                        <th className="text-right py-3 px-4 text-sm font-medium text-muted-foreground">
                          Duration
                        </th>
                        <th className="w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {scans.map((scan, index) => (
                        <motion.tr
                          key={scan.scan_id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.05 }}
                          className="border-b border-cyber-border/50 hover:bg-cyber-dark/50"
                        >
                          <td className="py-3 px-4 text-sm">
                            {new Date(scan.started_at).toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge status={scan.status} />
                          </td>
                          <td className="py-3 px-4 text-sm font-mono">
                            {scan.sources.length
                              ? scan.sources.join(", ")
                              : "all"}
                          </td>
                          <td className="py-3 px-4 text-right text-sm">
                            {scan.total_findings}
                            {scan.new_findings > 0 && (
                              <span className="text-cyber-cyan ml-1">
                                (+{scan.new_findings})
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right text-sm text-muted-foreground">
                            {formatDuration(scan.duration_seconds)}
                          </td>
                          <td className="py-3 px-4">
                            <button
                              onClick={() => handleDelete(scan.scan_id)}
                              className="p-1.5 hover:bg-red-500/10 hover:text-red-400 rounded transition-colors"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </motion.tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground">
                  No scan history yet
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      {/* Source Selector Modal */}
      {showSourceSelector && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md bg-cyber-panel border border-cyber-border rounded-xl overflow-hidden"
          >
            <div className="p-6">
              <h2 className="text-xl font-bold mb-4">Select Sources</h2>
              <p className="text-sm text-muted-foreground mb-4">
                Choose which sources to scan, or leave empty to scan all.
              </p>

              <div className="space-y-2 mb-6">
                {sourceTypes.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    No sources configured
                  </p>
                ) : (
                  sourceTypes.map((type) => (
                    <label
                      key={type}
                      className="flex items-center gap-3 p-3 rounded-lg bg-cyber-dark border border-cyber-border cursor-pointer hover:border-cyber-cyan/30"
                    >
                      <input
                        type="checkbox"
                        checked={selectedSources.includes(type)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSources([...selectedSources, type]);
                          } else {
                            setSelectedSources(
                              selectedSources.filter((s) => s !== type)
                            );
                          }
                        }}
                        className="w-4 h-4 rounded border-cyber-border bg-cyber-dark text-cyber-cyan focus:ring-cyber-cyan"
                      />
                      <Database className="h-4 w-4 text-muted-foreground" />
                      <span className="font-mono uppercase">{type}</span>
                    </label>
                  ))
                )}
              </div>

              <div className="flex gap-3">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setShowSourceSelector(false)}
                >
                  Cancel
                </Button>
                <Button className="flex-1" onClick={handleStartScan}>
                  Start Scan
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
}
