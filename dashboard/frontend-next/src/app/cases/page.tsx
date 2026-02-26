"use client";

import { useState, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useTheHiveCases, useTheHiveStatus, useFeatures, useNotifications, syncTheHive } from "@/hooks/use-api";
import type { TheHiveCase } from "@/types";
import { CaseCard, parseTitle } from "@/components/case-card";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Briefcase, Filter, RefreshCw, Search, Shield,
  CheckCircle, CheckCircle2, XCircle, EyeOff,
  Cloud, Database, Calendar, AlertCircle, Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { cn, getSeverityNumBgColor } from "@/lib/utils";

const SEVERITY_LABELS: Record<number, string> = { 1: "LOW", 2: "MEDIUM", 3: "HIGH", 4: "CRITICAL" };
const SEVERITY_VARIANTS: Record<number, "low" | "medium" | "high" | "critical"> = {
  1: "low", 2: "medium", 3: "high", 4: "critical",
};

const SEVERITIES = [
  { num: 4, label: "CRITICAL" },
  { num: 3, label: "HIGH" },
  { num: 2, label: "MEDIUM" },
  { num: 1, label: "LOW" },
];

const STATUSES = ["ALL", "New", "InProgress", "FalsePositive", "TruePositive"] as const;
const STATUS_LABELS: Record<string, string> = {
  ALL: "All", New: "New", InProgress: "In Progress",
  FalsePositive: "False Positive", TruePositive: "True Positive",
};

function formatDate(ts: number | string | undefined): string {
  if (!ts) return "N/A";
  return new Date(ts).toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric" });
}

// ─── Detail Modal ──────────────────────────────────────────────────────────────

interface DetailModalProps {
  case_: TheHiveCase;
  currentStatus: string;
  onClose: () => void;
  onUpdate: (id: string, status: string) => void;
}

function DetailModal({ case_, currentStatus, onClose, onUpdate }: DetailModalProps) {
  const [busy, setBusy] = useState(false);
  const { source, name } = parseTitle(case_.title);

  const act = useCallback(async (thStatus: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/thehive/cases/${case_._id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: thStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      onUpdate(case_._id, thStatus);
      toast.success(`Case set to ${STATUS_LABELS[thStatus] ?? thStatus}`);
      onClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }, [case_._id, onUpdate, onClose]);

  const isFinal = currentStatus === "FalsePositive" || currentStatus === "TruePositive";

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
        <div className={cn("p-5 border-b border-cyber-border", getSeverityNumBgColor(case_.severity))}>
          <div className="flex items-start justify-between gap-3">
            <Badge variant={SEVERITY_VARIANTS[case_.severity] ?? "low"}>
              {SEVERITY_LABELS[case_.severity] ?? "UNKNOWN"}
            </Badge>
            <button
              onClick={onClose}
              className="p-1.5 hover:bg-cyber-dark rounded-lg transition-colors text-muted-foreground hover:text-foreground"
            >
              <XCircle className="h-5 w-5" />
            </button>
          </div>
          <h2 className="text-lg font-bold mt-2">{name}</h2>
          {case_.description && (
            <p className="text-sm text-muted-foreground mt-1 line-clamp-3">{case_.description}</p>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            {source && (
              <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Source</p>
                <div className="flex items-center gap-1.5 text-sm font-medium font-mono">
                  {source.toUpperCase().includes("S3") ? (
                    <Cloud className="h-3.5 w-3.5 text-muted-foreground" />
                  ) : (
                    <Database className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  {source.toUpperCase()}
                </div>
              </div>
            )}
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Status</p>
              <p className="text-sm font-medium">{STATUS_LABELS[currentStatus] ?? currentStatus}</p>
            </div>
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Created</p>
              <p className="text-sm font-medium flex items-center gap-1">
                <Calendar className="h-3 w-3 text-muted-foreground" />
                {formatDate(case_.createdAt)}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wider">Updated</p>
              <p className="text-sm font-medium">{formatDate(case_.updatedAt)}</p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 pb-5 flex flex-wrap gap-2">
          <button
            onClick={() => act("InProgress")}
            disabled={busy || currentStatus === "InProgress"}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-green-500/20 border border-green-500/30 text-green-400 text-sm font-medium hover:bg-green-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <CheckCircle2 className="h-4 w-4" />
            Accept
          </button>
          <button
            onClick={() => act("FalsePositive")}
            disabled={busy || currentStatus === "FalsePositive"}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-purple-500/20 border border-purple-500/30 text-purple-400 text-sm font-medium hover:bg-purple-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <XCircle className="h-4 w-4" />
            False Positive
          </button>
          {!isFinal && (
            <button
              onClick={() => act("TruePositive")}
              disabled={busy || currentStatus === "TruePositive"}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-cyber-dark border border-cyber-border text-muted-foreground text-sm font-medium hover:text-foreground hover:border-cyber-cyan/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <EyeOff className="h-4 w-4" />
              Close
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────────────────────────

export default function CasesPage() {
  const { data: features, loading: featuresLoading, refetch: refetchFeatures } = useFeatures();
  const { data: notificationsData, loading: notificationsLoading, refetch: refetchNotifications } = useNotifications();

  const thehiveChannel  = notificationsData?.channels?.thehive;
  const isTheHiveEnabled = thehiveChannel?.enabled ?? false;
  const shouldFetch     = !!features?.thehive_enabled && isTheHiveEnabled;

  const { data: casesData, loading: casesLoading, refetch } = useTheHiveCases(shouldFetch);
  const { data: statusData, loading: statusLoading } = useTheHiveStatus(shouldFetch);

  const [severityFilter, setSeverityFilter] = useState("ALL");
  const [status, setStatus]   = useState("ALL");
  const [source, setSource]   = useState("ALL");
  const [search, setSearch]   = useState("");
  const [syncing, setSyncing] = useState(false);
  const [selected, setSelected] = useState<TheHiveCase | null>(null);
  const [localStatuses, setLocalStatuses] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!shouldFetch) {
      const iv = setInterval(() => { refetchFeatures(); refetchNotifications(); }, 3000);
      return () => clearInterval(iv);
    }
  }, [shouldFetch, refetchFeatures, refetchNotifications]);

  const handleCaseUpdate = useCallback((id: string, newStatus: string) => {
    setLocalStatuses((prev) => ({ ...prev, [id]: newStatus }));
    setSelected((prev) => prev?._id === id ? { ...prev, status: newStatus } : prev);
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncTheHive();
      toast.success(result.message);
      refetch();
    } catch {
      toast.error("Error syncing with TheHive");
    } finally {
      setSyncing(false);
    }
  };

  // ── TheHive not configured ──
  if (!featuresLoading && !features?.thehive_enabled) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
        <Briefcase className="h-16 w-16 mb-4 opacity-20" />
        <h2 className="text-lg font-semibold text-foreground mb-2">TheHive not configured</h2>
        <p className="text-sm text-center max-w-sm mb-6">Configure the TheHive connection to manage security cases.</p>
        <Button variant="outline" className="border-cyber-border" onClick={() => window.location.href = "/settings"}>
          Configure connection
        </Button>
        <div className="mt-4 flex items-center gap-2 text-xs">
          <Loader2 className="h-3 w-3 animate-spin" />
          Checking status...
        </div>
      </div>
    );
  }

  if (!featuresLoading && !notificationsLoading && features?.thehive_enabled && !isTheHiveEnabled) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
        <Briefcase className="h-16 w-16 mb-4 opacity-20" />
        <h2 className="text-lg font-semibold text-foreground mb-2">TheHive disabled</h2>
        <p className="text-sm text-center max-w-sm mb-6">Enable TheHive in notification settings to sync cases.</p>
        <Button variant="outline" className="border-cyber-border" onClick={() => window.location.href = "/settings"}>
          Go to Settings
        </Button>
        <div className="mt-4 flex items-center gap-2 text-xs">
          <Loader2 className="h-3 w-3 animate-spin" />
          Checking status...
        </div>
      </div>
    );
  }

  const isConnected = statusData?.status === "connected";

  const cases = casesData?.cases ?? [];

  // Count per severity
  const bySeverity = SEVERITIES.reduce((acc, s) => {
    acc[s.label] = cases.filter((c) => SEVERITY_LABELS[c.severity] === s.label).length;
    return acc;
  }, {} as Record<string, number>);

  // Unique sources
  const allSources = Array.from(new Set(
    cases.map((c) => parseTitle(c.title).source.toUpperCase()).filter(Boolean)
  ));

  // Apply filters
  const filtered = cases.filter((c) => {
    const currentStatus = localStatuses[c._id] ?? c.status;
    const matchSev    = severityFilter === "ALL" || SEVERITY_LABELS[c.severity] === severityFilter;
    const matchStatus = status === "ALL" || currentStatus === status;
    const caseSource  = parseTitle(c.title).source.toUpperCase();
    const matchSource = source === "ALL" || caseSource === source;
    const { name }    = parseTitle(c.title);
    const q           = search.toLowerCase();
    const matchSearch = !search || name.toLowerCase().includes(q) || caseSource.toLowerCase().includes(q);
    return matchSev && matchStatus && matchSource && matchSearch;
  });

  const hasFilters = severityFilter !== "ALL" || status !== "ALL" || source !== "ALL" || search !== "";

  return (
    <>
      <div className="space-y-6 max-w-[1600px] mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Cases</h1>
            <p className="text-muted-foreground text-sm mt-1">Security cases managed in TheHive</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Connection badge */}
            {!statusLoading && (
              isConnected ? (
                <Badge variant="outline" className="text-[10px] font-bold tracking-wider uppercase text-green-400 border-green-500/30 bg-green-500/10 gap-1.5">
                  <CheckCircle className="h-3 w-3" /> CONNECTED
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[10px] font-bold tracking-wider uppercase text-red-400 border-red-500/30 bg-red-500/10 gap-1.5">
                  <AlertCircle className="h-3 w-3" />
                  {statusData?.status === "missing_credentials" ? "NO API KEY"
                    : statusData?.status === "unauthorized" ? "INVALID KEY"
                    : "UNREACHABLE"}
                </Badge>
              )
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleSync}
              disabled={syncing || !isConnected}
              className="border-cyber-border hover:border-cyber-cyan/50 gap-2"
            >
              <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
              Sync
            </Button>
          </div>
        </div>

        {/* Severity chips */}
        <div className="flex flex-wrap gap-2">
          {SEVERITIES.map(({ num, label }) => (
            <button
              key={label}
              onClick={() => setSeverityFilter(severityFilter === label ? "ALL" : label)}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-all duration-200",
                severityFilter === label
                  ? "bg-cyber-panel border-cyber-cyan text-cyber-cyan"
                  : "bg-cyber-dark border-cyber-border text-muted-foreground hover:border-cyber-cyan/40 hover:text-foreground"
              )}
            >
              <Badge variant={SEVERITY_VARIANTS[num]} className="text-[10px] px-1.5">{label}</Badge>
              <span className="font-mono text-xs">{bySeverity[label] ?? 0}</span>
            </button>
          ))}
          {severityFilter !== "ALL" && (
            <button
              onClick={() => setSeverityFilter("ALL")}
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
              <Filter className="h-4 w-4 text-muted-foreground shrink-0" />

              {/* Status inline buttons */}
              <div className="flex items-center gap-1 flex-wrap">
                {STATUSES.map((s) => (
                  <button
                    key={s}
                    onClick={() => setStatus(s)}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs transition-colors",
                      status === s
                        ? "bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/30"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {STATUS_LABELS[s] ?? s}
                  </button>
                ))}
              </div>

              {/* Source filter */}
              {allSources.length > 0 && (
                <div className="flex items-center gap-1">
                  {["ALL", ...allSources].map((t) => (
                    <button
                      key={t}
                      onClick={() => setSource(t)}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-xs font-mono transition-colors",
                        source === t
                          ? "bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/30"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t === "ALL" ? "All sources" : t}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1" />

              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search cases..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-56 pl-8 pr-3 py-1.5 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50 transition-colors"
                />
              </div>

              {hasFilters && (
                <button
                  onClick={() => { setSeverityFilter("ALL"); setStatus("ALL"); setSource("ALL"); setSearch(""); }}
                  className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <RefreshCw className="h-3 w-3" /> Reset
                </button>
              )}

              <span className="text-sm text-muted-foreground font-mono">
                {filtered.length} case{filtered.length !== 1 ? "s" : ""}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Grid */}
        {casesLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
            <Shield className="h-16 w-16 mb-4 opacity-20" />
            <p className="text-sm">No cases match your filters</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((c, i) => (
              <CaseCard
                key={c._id}
                case_={c}
                currentStatus={localStatuses[c._id] ?? c.status}
                index={i}
                onClick={() => setSelected(c)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      <AnimatePresence>
        {selected && (
          <DetailModal
            case_={selected}
            currentStatus={localStatuses[selected._id] ?? selected.status}
            onClose={() => setSelected(null)}
            onUpdate={handleCaseUpdate}
          />
        )}
      </AnimatePresence>
    </>
  );
}
