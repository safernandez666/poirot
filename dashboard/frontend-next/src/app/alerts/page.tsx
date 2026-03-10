"use client";

import { useState, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useAlerts, useFeatures, useSources } from "@/hooks/use-api";
import { getValidToken } from "@/lib/keycloak";
import type { Alert } from "@/types";
import { AlertCard } from "@/components/alert-card";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  AlertTriangle, Filter, RefreshCw, Search, Shield,
  CheckCircle2, XCircle, EyeOff, RotateCcw, ExternalLink,
  FileText, Clock, Cloud, Database, Target, ArrowUpDown,
  CheckSquare, Square, X, Download
} from "lucide-react";
import { toast } from "sonner";
import { cn, getSeverityBgColor, formatRelativeTime } from "@/lib/utils";

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;

const STATUSES = ["ALL", "NEW", "SENT", "ACKNOWLEDGED", "REOPENED", "CLOSED", "FALSE_POSITIVE"] as const;

const SEVERITY_VARIANTS = {
  CRITICAL: "critical", HIGH: "high", MEDIUM: "medium", LOW: "low",
} as const;

const SORT_OPTIONS = [
  { value: "severity", label: "Severity" },
  { value: "confidence", label: "Confidence" },
  { value: "last_seen", label: "Last Seen" },
  { value: "count", label: "Count" },
] as const;

type SortField = typeof SORT_OPTIONS[number]["value"];
type SortDirection = "asc" | "desc";

// Confidence filter options
const CONFIDENCE_FILTERS = [
  { value: 0, label: "All" },
  { value: 0.5, label: "≥ 50%" },
  { value: 0.7, label: "≥ 70%" },
  { value: 0.8, label: "≥ 80%" },
  { value: 0.9, label: "≥ 90%" },
] as const;

// ─── Detail Modal ──────────────────────────────────────────────────────────────

interface DetailModalProps {
  alert: Alert;
  thehiveEnabled: boolean;
  onClose: () => void;
  onUpdate: (hash: string, status: string) => void;
}

function DetailModal({ alert, thehiveEnabled, onClose, onUpdate }: DetailModalProps) {
  const [busy, setBusy] = useState(false);

  const act = useCallback(async (status: string) => {
    setBusy(true);
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/alerts/${alert.alert_hash}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      onUpdate(alert.alert_hash, status);
      const suffix = data.thehive_updated ? " · synced to TheHive" : "";
      toast.success(`Alert marked as ${status.replace("_", " ")}${suffix}`);
      onClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }, [alert.alert_hash, onUpdate, onClose]);

  const isFinal = alert.status === "CLOSED" || alert.status === "FALSE_POSITIVE";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-lg bg-cyber-panel border border-cyber-border rounded-xl overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className={cn("p-5 border-b border-cyber-border", getSeverityBgColor(alert.severity))}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={SEVERITY_VARIANTS[alert.severity as keyof typeof SEVERITY_VARIANTS] ?? "low"}>
                {alert.severity}
              </Badge>
              {alert.confidence !== undefined && (
                <Badge
                  className="text-[10px]"
                  style={{
                    backgroundColor: `${alert.confidence >= 0.8 ? "#22c55e" : alert.confidence >= 0.5 ? "#eab308" : "#ef4444"}20`,
                    color: alert.confidence >= 0.8 ? "#22c55e" : alert.confidence >= 0.5 ? "#eab308" : "#ef4444",
                    borderColor: `${alert.confidence >= 0.8 ? "#22c55e" : alert.confidence >= 0.5 ? "#eab308" : "#ef4444"}40`,
                  }}
                >
                  {(alert.confidence * 100).toFixed(0)}% confidence
                </Badge>
              )}
              {alert.reopen_count > 0 && (
                <span className="text-xs text-orange-400 font-mono">↺{alert.reopen_count} reopened</span>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-cyber-dark rounded-lg transition-colors text-muted-foreground hover:text-foreground"
            >
              <XCircle className="h-5 w-5" />
            </button>
          </div>
          <h2 className="text-lg font-bold mt-2">{alert.pattern_name}</h2>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3">
          <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
            <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Location</p>
            <code className="text-sm font-mono break-all text-foreground">{alert.location}</code>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Source</p>
              <div className="flex items-center gap-1.5 text-sm font-medium">
                {alert.data_source?.toUpperCase().includes("S3") ? (
                  <Cloud className="h-3.5 w-3.5 text-muted-foreground" />
                ) : (
                  <Database className="h-3.5 w-3.5 text-muted-foreground" />
                )}
                {alert.data_source}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Status</p>
              <p className="text-sm font-medium">{alert.status.replace("_", " ")}</p>
            </div>
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Count</p>
              <p className="text-sm font-mono font-medium">×{alert.count}</p>
            </div>
            {alert.confidence !== undefined && (
              <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Confidence</p>
                <p className={cn(
                  "text-sm font-medium",
                  alert.confidence >= 0.8 ? "text-green-400" :
                  alert.confidence >= 0.5 ? "text-yellow-400" : "text-red-400"
                )}>
                  {(alert.confidence * 100).toFixed(0)}%
                </p>
              </div>
            )}
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Last Seen</p>
              <p className="text-sm font-medium flex items-center gap-1">
                <Clock className="h-3 w-3 text-muted-foreground" />
                {formatRelativeTime(alert.last_seen)}
              </p>
            </div>
          </div>

          {alert.thehive_case_id && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground p-2 rounded-lg bg-cyber-dark border border-cyber-border">
              <span className="font-mono text-cyber-cyan">TH</span>
              <span>Case #{alert.thehive_case_id}</span>
              {thehiveEnabled && (
                <button
                  onClick={() => window.open("/cases", "_self")}
                  className="ml-auto flex items-center gap-1 hover:text-cyber-cyan transition-colors"
                >
                  <ExternalLink className="h-3 w-3" />
                  View
                </button>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="px-5 pb-5 flex flex-wrap gap-2">
          <button
            onClick={() => act("ACKNOWLEDGED")}
            disabled={busy || alert.status === "ACKNOWLEDGED"}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-500/20 border border-green-500/30 text-green-400 text-sm font-medium hover:bg-green-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <CheckCircle2 className="h-4 w-4" />
            Acknowledge
          </button>
          <button
            onClick={() => act("FALSE_POSITIVE")}
            disabled={busy || alert.status === "FALSE_POSITIVE"}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-purple-500/20 border border-purple-500/30 text-purple-400 text-sm font-medium hover:bg-purple-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <XCircle className="h-4 w-4" />
            False Positive
          </button>
          <button
            onClick={() => act("CLOSED")}
            disabled={busy || alert.status === "CLOSED"}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyber-dark border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground hover:border-cyber-cyan/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <EyeOff className="h-4 w-4" />
            Ignore
          </button>
          {!isFinal && (
            <button
              onClick={() => act("NEW")}
              disabled={busy || alert.status === "NEW"}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyber-dark border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground hover:border-cyber-cyan/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Reopen
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function AlertsPage() {
  const [severity, setSeverity]   = useState("ALL");
  const [status, setStatus]       = useState("ALL");
  const [source, setSource]       = useState("ALL");
  const [search, setSearch]       = useState("");
  const [selected, setSelected]   = useState<Alert | null>(null);
  const [optimisticStatuses, setOptimisticStatuses] = useState<Record<string, string>>({});
  
  // Bulk selection state
  const [selectedHashes, setSelectedHashes] = useState<Set<string>>(new Set());
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  
  // Export loading state
  const [exportLoading, setExportLoading] = useState(false);
  
  // Confidence filter and sort
  const [minConfidence, setMinConfidence] = useState<number>(0);
  const [sortBy, setSortBy] = useState<SortField>("severity");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");

  const { data: features }    = useFeatures();
  const { data: sourcesData } = useSources();
  const thehiveEnabled        = features?.thehive_enabled ?? false;

  const sourceTypes = Array.from(new Set((sourcesData?.sources ?? []).map((s) => s.type)));

  const { data, loading, refetch } = useAlerts(
    severity !== "ALL" ? severity : undefined,
    status !== "ALL" ? status : undefined,
    source !== "ALL" ? source : undefined,
    false, // latest
    minConfidence > 0 ? minConfidence : undefined
  );

  const alerts: Alert[] = (data?.alerts ?? []).map((a) =>
    optimisticStatuses[a.alert_hash]
      ? { ...a, status: optimisticStatuses[a.alert_hash] as Alert["status"] }
      : a
  );

  // Apply search filter and sorting client-side
  const filtered = alerts
    .filter((a) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        a.pattern_name.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.data_source.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let comparison = 0;
      
      if (sortBy === "severity") {
        const severityOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
        comparison = severityOrder[a.severity] - severityOrder[b.severity];
      } else if (sortBy === "confidence") {
        const confA = a.confidence ?? 0;
        const confB = b.confidence ?? 0;
        comparison = confA - confB;
      } else if (sortBy === "last_seen") {
        comparison = new Date(a.last_seen).getTime() - new Date(b.last_seen).getTime();
      } else if (sortBy === "count") {
        comparison = a.count - b.count;
      }
      
      return sortDir === "desc" ? -comparison : comparison;
    });

  // Count per severity (from unfiltered)
  const bySeverity = SEVERITIES.reduce((acc, s) => {
    acc[s] = alerts.filter((a) => a.severity === s).length;
    return acc;
  }, {} as Record<string, number>);

  // Stats summary using useMemo
  const stats = useMemo(() => {
    const total = alerts.length;
    const critical = alerts.filter((a) => a.severity === "CRITICAL").length;
    const needsAttention = alerts.filter((a) => a.status === "NEW" || a.status === "REOPENED").length;
    const falsePositives = alerts.filter((a) => a.status === "FALSE_POSITIVE").length;
    const fpRate = total > 0 ? Math.round((falsePositives / total) * 100) : 0;
    return { total, critical, needsAttention, fpRate };
  }, [alerts]);

  const handleUpdate = useCallback((hash: string, newStatus: string) => {
    setOptimisticStatuses((prev) => ({ ...prev, [hash]: newStatus }));
    // Update selected alert in-place
    setSelected((prev) => prev?.alert_hash === hash
      ? { ...prev, status: newStatus as Alert["status"] }
      : prev
    );
  }, []);

  const handleQuickAction = useCallback(async (alertHash: string, status: string) => {
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      
      const res = await fetch(`/api/alerts/${alertHash}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status }),
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      
      handleUpdate(alertHash, status);
      const suffix = data.thehive_updated ? " · synced to TheHive" : "";
      toast.success(`Alert marked as ${status.replace("_", " ")}${suffix}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    }
  }, [handleUpdate]);

  // Bulk selection handlers
  const toggleSelection = useCallback((hash: string) => {
    setSelectedHashes(prev => {
      const next = new Set(prev);
      if (next.has(hash)) {
        next.delete(hash);
      } else {
        next.add(hash);
      }
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedHashes(new Set(filtered.map(a => a.alert_hash)));
  }, [filtered]);

  const clearSelection = useCallback(() => {
    setSelectedHashes(new Set());
  }, []);

  const handleBulkAction = useCallback(async (status: string) => {
    if (selectedHashes.size === 0) return;
    
    setBulkActionLoading(true);
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      
      const res = await fetch(`/api/alerts/bulk-status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ 
          hashes: Array.from(selectedHashes),
          status 
        }),
      });
      
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      
      // Update optimistic statuses for all selected
      selectedHashes.forEach(hash => handleUpdate(hash, status));
      toast.success(`${selectedHashes.size} alerts marked as ${status.replace("_", " ")}`);
      clearSelection();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Bulk action failed");
    } finally {
      setBulkActionLoading(false);
    }
  }, [selectedHashes, handleUpdate, clearSelection]);

  const handleExport = useCallback(async () => {
    if (filtered.length === 0) return;
    
    setExportLoading(true);
    toast.info(`Exporting ${filtered.length} alerts...`);
    
    try {
      const token = await getValidToken();
      const params = new URLSearchParams();
      params.append("format", "csv");
      if (severity !== "ALL") params.append("severity", severity);
      if (status !== "ALL") params.append("status", status);
      if (source !== "ALL") params.append("source", source);
      if (minConfidence > 0) params.append("min_confidence", minConfidence.toString());
      
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      
      const res = await fetch(`/api/alerts/export?${params.toString()}`, { headers });
      
      if (!res.ok) throw new Error("Export failed");
      
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `alerts_${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      
      toast.success("Export complete!");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExportLoading(false);
    }
  }, [filtered.length, severity, status, source, minConfidence]);

  const handleRefetch = () => {
    setOptimisticStatuses({});
    setSelectedHashes(new Set());
    refetch();
  };

  const resetFilters = () => {
    setSeverity("ALL"); setStatus("ALL"); setSource("ALL"); setSearch("");
    setMinConfidence(0);
    setSortBy("severity");
    setSortDir("desc");
    setOptimisticStatuses({});
    setSelectedHashes(new Set());
  };

  const hasFilters = severity !== "ALL" || status !== "ALL" || source !== "ALL" || search !== "" || minConfidence > 0 || sortBy !== "severity";

  return (
    <>
      <div className="space-y-6 max-w-[1600px] mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Security Alerts</h1>
            <p className="text-muted-foreground text-sm mt-1">Manage and respond to security findings</p>
          </div>
          <div className="flex items-center gap-2">
            <Button 
              variant="outline" 
              size="sm" 
              onClick={handleExport} 
              disabled={exportLoading || filtered.length === 0}
              className="border-cyber-border hover:border-cyber-cyan/50 gap-2"
            >
              <Download className={cn("h-4 w-4", exportLoading && "animate-bounce")} />
              {exportLoading ? "Exporting..." : "Export CSV"}
            </Button>
            <Button variant="outline" size="sm" onClick={handleRefetch} className="border-cyber-border hover:border-cyber-cyan/50 gap-2">
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>
        </div>

        {/* Stats Summary Row */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="bg-cyber-dark border-cyber-border">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-cyber-cyan/10">
                  <Shield className="h-5 w-5 text-cyber-cyan" />
                </div>
                <div>
                  <p className="font-mono tabular-nums text-2xl font-bold text-cyber-cyan">{stats.total}</p>
                  <p className="text-xs text-muted-foreground uppercase">Total Alerts</p>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-cyber-dark border-cyber-border">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-red-500/10">
                  <AlertTriangle className="h-5 w-5 text-red-500" />
                </div>
                <div>
                  <p className="font-mono tabular-nums text-2xl font-bold text-red-500">{stats.critical}</p>
                  <p className="text-xs text-muted-foreground uppercase">Critical</p>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-cyber-dark border-cyber-border">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-orange-500/10">
                  <Clock className="h-5 w-5 text-orange-500" />
                </div>
                <div>
                  <p className="font-mono tabular-nums text-2xl font-bold text-orange-500">{stats.needsAttention}</p>
                  <p className="text-xs text-muted-foreground uppercase">Needs Attention</p>
                </div>
              </CardContent>
            </Card>
            <Card className="bg-cyber-dark border-cyber-border">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="p-2 rounded-lg bg-purple-500/10">
                  <XCircle className="h-5 w-5 text-purple-500" />
                </div>
                <div>
                  <p className="font-mono tabular-nums text-2xl font-bold text-purple-500">{stats.fpRate}%</p>
                  <p className="text-xs text-muted-foreground uppercase">False Positive Rate</p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Severity chips */}
        <div className="flex flex-wrap gap-2">
          {SEVERITIES.map((sev) => (
            <button
              key={sev}
              onClick={() => { setSeverity(severity === sev ? "ALL" : sev); setOptimisticStatuses({}); }}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-all duration-200",
                severity === sev
                  ? "bg-cyber-panel border-cyber-cyan text-cyber-cyan"
                  : "bg-cyber-dark border-cyber-border text-muted-foreground hover:border-cyber-cyan/40 hover:text-foreground"
              )}
            >
              <Badge variant={SEVERITY_VARIANTS[sev]} className="text-[10px] px-1.5">{sev}</Badge>
              <span className="font-mono text-xs">{bySeverity[sev] ?? 0}</span>
            </button>
          ))}
          {severity !== "ALL" && (
            <button
              onClick={() => { setSeverity("ALL"); setOptimisticStatuses({}); }}
              className="px-3 py-1.5 rounded-lg border border-cyber-border text-muted-foreground text-sm hover:text-foreground transition-colors"
            >
              ✕ Clear
            </button>
          )}
        </div>

        {/* Filter bar */}
        <Card className="border-cyber-border">
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center gap-3">
              {/* Select All Checkbox */}
              {filtered.length > 0 && (
                <button
                  onClick={selectedHashes.size === filtered.length ? clearSelection : selectAll}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs text-muted-foreground hover:text-foreground transition-colors"
                  title={selectedHashes.size === filtered.length ? "Deselect all" : "Select all"}
                >
                  {selectedHashes.size === filtered.length ? (
                    <CheckSquare className="h-4 w-4 text-cyber-cyan" />
                  ) : selectedHashes.size > 0 ? (
                    <div className="relative">
                      <Square className="h-4 w-4 text-cyber-cyan" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-2 h-2 bg-cyber-cyan rounded-sm" />
                      </div>
                    </div>
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                  {selectedHashes.size > 0 ? `${selectedHashes.size} selected` : "Select all"}
                </button>
              )}
              
              <Filter className="h-4 w-4 text-muted-foreground shrink-0" />

              {/* Status inline buttons */}
              <div className="flex items-center gap-1 flex-wrap">
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    onClick={() => { setStatus(s); setOptimisticStatuses({}); }}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs transition-colors",
                      status === s
                        ? "bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/30"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {s === "ALL" ? "All" : s.replace("_", " ")}
                  </button>
                ))}
              </div>

              {/* Source filter */}
              {sourceTypes.length > 0 && (
                <div className="flex items-center gap-1">
                  {["ALL", ...sourceTypes].map((t) => (
                    <button
                      key={t}
                      onClick={() => { setSource(t); setOptimisticStatuses({}); }}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-xs font-mono transition-colors",
                        source === t
                          ? "bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/30"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t === "ALL" ? "All sources" : t.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}

              {/* Confidence filter */}
              <div className="flex items-center gap-1">
                <Target className="h-3.5 w-3.5 text-muted-foreground" />
                <select
                  value={minConfidence}
                  onChange={(e) => { setMinConfidence(Number(e.target.value)); setOptimisticStatuses({}); }}
                  className="px-2 py-1 rounded-md bg-cyber-dark border border-cyber-border text-xs text-muted-foreground focus:outline-none focus:border-cyber-cyan/50"
                >
                  {CONFIDENCE_FILTERS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </div>

              {/* Sort dropdown */}
              <div className="flex items-center gap-1">
                <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortField)}
                  className="px-2 py-1 rounded-md bg-cyber-dark border border-cyber-border text-xs text-muted-foreground focus:outline-none focus:border-cyber-cyan/50"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>Sort by {opt.label}</option>
                  ))}
                </select>
                <button
                  onClick={() => setSortDir(sortDir === "desc" ? "asc" : "desc")}
                  className="p-1 rounded-md hover:bg-cyber-dark text-muted-foreground hover:text-foreground transition-colors"
                  title={sortDir === "desc" ? "Descending" : "Ascending"}
                >
                  {sortDir === "desc" ? "↓" : "↑"}
                </button>
              </div>

              <div className="flex-1" />

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search alerts..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-56 pl-8 pr-3 py-1.5 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50 transition-colors"
                />
              </div>

              {hasFilters && (
                <button
                  onClick={resetFilters}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              )}

              <span className="text-sm text-muted-foreground font-mono">
                {filtered.length} alert{filtered.length !== 1 ? "s" : ""}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Shield className="h-16 w-16 mb-4 opacity-20" />
            <p className="text-sm">No alerts match your filters</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((alert, i) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                index={i}
                onClick={() => setSelected(alert)}
                onAction={handleQuickAction}
                selected={selectedHashes.has(alert.alert_hash)}
                onSelect={toggleSelection}
                selectionMode={selectedHashes.size > 0}
              />
            ))}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <AnimatePresence>
        {selected && (
          <DetailModal
            alert={selected}
            thehiveEnabled={thehiveEnabled}
            onClose={() => setSelected(null)}
            onUpdate={handleUpdate}
          />
        )}
      </AnimatePresence>

      {/* Bulk Action Floating Bar */}
      <AnimatePresence>
        {selectedHashes.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40"
          >
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-cyber-panel/95 backdrop-blur-md border border-cyber-cyan/30 shadow-[0_0_30px_rgba(0,240,255,0.15)]">
              <span className="text-sm font-medium text-cyber-cyan whitespace-nowrap">
                {selectedHashes.size} selected
              </span>
              
              <div className="w-px h-5 bg-cyber-border" />
              
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleBulkAction("ACKNOWLEDGED")}
                  disabled={bulkActionLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-green-500/10 border border-green-500/20 text-green-400 text-xs font-medium hover:bg-green-500/20 transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Acknowledge
                </button>
                <button
                  onClick={() => handleBulkAction("FALSE_POSITIVE")}
                  disabled={bulkActionLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-medium hover:bg-purple-500/20 transition-colors disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  False Positive
                </button>
                <button
                  onClick={() => handleBulkAction("CLOSED")}
                  disabled={bulkActionLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-500/10 border border-gray-500/20 text-gray-400 text-xs font-medium hover:bg-gray-500/20 transition-colors disabled:opacity-50"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                  Close
                </button>
              </div>
              
              <div className="w-px h-5 bg-cyber-border" />
              
              <button
                onClick={clearSelection}
                disabled={bulkActionLoading}
                className="p-1.5 rounded-lg hover:bg-cyber-dark text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
