"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useScanHistory, useSources } from "@/hooks/use-api";
import type { ScanHistoryEntry } from "@/types";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  AlertTriangle,
  Shield,
  Mail,
  MessageSquare,
  Activity,
  RotateCcw,
  Database,
  Trash2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { toast } from "sonner";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ScanEvent {
  type: "start" | "scan_source" | "finding" | "notify" | "summary" | "done" | "error";
  timestamp?: string;
  sources?: string[];
  source?: string;
  pattern?: string;
  severity?: string;
  location?: string;
  is_new?: boolean;
  is_reopen?: boolean;
  channel?: string;
  status?: string;
  reason?: string;
  cases_created?: number;
  total?: number;
  new?: number;
  duration?: number;
  message?: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDuration(seconds: number | undefined): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({ status }: { status: string }) {
  switch (status) {
    case "completed":
      return (
        <Badge variant="outline" className="text-green-600 border-green-600 gap-1">
          <CheckCircle2 className="h-3 w-3" />
          Completed
        </Badge>
      );
    case "running":
      return (
        <Badge variant="outline" className="text-blue-600 border-blue-600 gap-1">
          <Loader2 className="h-3 w-3 animate-spin" />
          Running
        </Badge>
      );
    case "failed":
    case "error":
      return (
        <Badge variant="outline" className="text-red-600 border-red-600 gap-1">
          <XCircle className="h-3 w-3" />
          Failed
        </Badge>
      );
    case "timeout":
      return (
        <Badge variant="outline" className="text-amber-600 border-amber-600 gap-1">
          <Clock className="h-3 w-3" />
          Timeout
        </Badge>
      );
    default:
      return <Badge variant="outline">{status}</Badge>;
  }
}

function SeverityBadge({ severity }: { severity: string }) {
  const cls =
    severity === "CRITICAL"
      ? "border-red-600 text-red-600"
      : severity === "HIGH"
      ? "border-orange-500 text-orange-500"
      : severity === "MEDIUM"
      ? "border-yellow-500 text-yellow-500"
      : "border-green-500 text-green-500";
  return (
    <Badge variant="outline" className={`text-xs ${cls}`}>
      {severity}
    </Badge>
  );
}

// ─── EventLine ───────────────────────────────────────────────────────────────

function EventLine({ event }: { event: ScanEvent }) {
  switch (event.type) {
    case "start":
      return (
        <div className="flex items-start gap-2 text-sm">
          <Play className="h-4 w-4 mt-0.5 text-blue-500 shrink-0" />
          <span>
            Scan started — sources:{" "}
            <span className="font-mono">{event.sources?.join(", ") || "all"}</span>
          </span>
        </div>
      );
    case "scan_source":
      return (
        <div className="flex items-start gap-2 text-sm">
          <Activity className="h-4 w-4 mt-0.5 text-indigo-500 shrink-0" />
          <span>
            Scanning <span className="font-mono font-semibold">{event.source}</span>…
          </span>
        </div>
      );
    case "finding":
      return (
        <div className="flex items-start gap-2 text-sm pl-6">
          <AlertTriangle className="h-4 w-4 mt-0.5 text-amber-500 shrink-0" />
          <span className="flex flex-wrap items-center gap-1">
            <SeverityBadge severity={event.severity || "UNKNOWN"} />
            <span className="font-medium">{event.pattern}</span>
            {event.location && (
              <span className="text-muted-foreground font-mono text-xs">@ {event.location}</span>
            )}
            {event.is_new && (
              <Badge variant="outline" className="text-xs text-blue-600 border-blue-600">NEW</Badge>
            )}
            {event.is_reopen && (
              <Badge variant="outline" className="text-xs text-orange-600 border-orange-600">REOPEN</Badge>
            )}
          </span>
        </div>
      );
    case "notify":
      return (
        <div className="flex items-start gap-2 text-sm pl-6">
          {event.channel === "smtp" ? (
            <Mail className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
          ) : (
            <MessageSquare className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
          )}
          <span className="text-muted-foreground">
            Notify via <span className="font-mono">{event.channel}</span>:{" "}
            <span className={
              event.status === "sent" ? "text-green-600"
              : event.status?.startsWith("skipped") ? "text-muted-foreground"
              : "text-red-600"
            }>
              {event.status}
            </span>
            {event.reason && (
              <span className="text-xs text-muted-foreground/70 ml-1">— {event.reason}</span>
            )}
            {event.channel === "thehive" && event.status === "sent" && event.cases_created != null && (
              <span className="text-xs text-green-600 ml-1">({event.cases_created} case{event.cases_created !== 1 ? "s" : ""} created)</span>
            )}
          </span>
        </div>
      );
    case "summary":
      return (
        <div className="flex items-start gap-2 text-sm border-t pt-2 mt-1">
          <Shield className="h-4 w-4 mt-0.5 text-green-600 shrink-0" />
          <span className="font-medium">
            Summary: {event.total} findings, {event.new} new — {formatDuration(event.duration)}
          </span>
        </div>
      );
    case "done":
      return (
        <div className="flex items-start gap-2 text-sm font-semibold">
          {event.status === "completed" ? (
            <CheckCircle2 className="h-4 w-4 mt-0.5 text-green-600 shrink-0" />
          ) : (
            <XCircle className="h-4 w-4 mt-0.5 text-red-600 shrink-0" />
          )}
          <span className={event.status === "completed" ? "text-green-600" : "text-red-600"}>
            Scan {event.status}
          </span>
        </div>
      );
    case "error":
      return (
        <div className="flex items-start gap-2 text-sm text-red-600">
          <XCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>Error: {event.message}</span>
        </div>
      );
    default:
      return null;
  }
}

// ─── LiveProgressPanel ───────────────────────────────────────────────────────

interface LiveProgressPanelProps {
  scanId: string | null;
  isRunning: boolean;
  expanded: boolean;
  onDone: () => void;
}

function ScanStatusLine({ events, isRunning }: { events: ScanEvent[]; isRunning: boolean }) {
  if (events.length === 0) {
    if (isRunning)
      return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Connecting to scanner…
        </div>
      );
    return null;
  }
  // Walk backwards to find the most meaningful last event
  for (let i = events.length - 1; i >= 0; i--) {
    const ev = events[i];
    if (ev.type === "done")
      return (
        <div className={`flex items-center gap-2 text-sm font-semibold ${ev.status === "completed" ? "text-green-600" : "text-red-600"}`}>
          {ev.status === "completed" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
          Scan {ev.status}
        </div>
      );
    if (ev.type === "summary")
      return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Shield className="h-4 w-4 shrink-0 text-green-600" />
          {ev.total} findings, {ev.new} new — {formatDuration(ev.duration)}
        </div>
      );
    if (ev.type === "error")
      return (
        <div className="flex items-center gap-2 text-sm text-red-600">
          <XCircle className="h-4 w-4 shrink-0" />
          {ev.message}
        </div>
      );
    if (ev.type === "scan_source")
      return (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          Scanning <span className="font-mono font-medium ml-1">{ev.source}</span>…
        </div>
      );
  }
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
      Running…
    </div>
  );
}

function LiveProgressPanel({ scanId, isRunning, expanded, onDone }: LiveProgressPanelProps) {
  const [events, setEvents] = useState<ScanEvent[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!scanId) return;
    setEvents([]);

    const es = new EventSource(`/api/scanner/stream?scan_id=${scanId}`);

    es.onmessage = (e) => {
      try {
        const event: ScanEvent = JSON.parse(e.data);
        setEvents((prev) => [...prev, event]);
        if (event.type === "done") {
          es.close();
          onDone();
        }
      } catch {
        // ignore
      }
    };

    es.onerror = () => {
      es.close();
      // If stream closes without a 'done' event, still reset running state
      onDone();
    };
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanId]);

  // Only auto-scroll during live scans, not when replaying history
  useEffect(() => {
    if (expanded && isRunning) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [events, expanded, isRunning]);

  if (!scanId && !isRunning) {
    return (
      <div className="flex h-24 items-center justify-center text-muted-foreground text-sm">
        Click &ldquo;Run Scan&rdquo; to start a scan and see live progress here.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Always-visible status summary */}
      <ScanStatusLine events={events} isRunning={isRunning} />

      {/* Full event log — only when expanded */}
      {expanded && events.length > 0 && (
        <div className="space-y-1 font-mono text-xs leading-relaxed max-h-[500px] overflow-y-auto border rounded-lg p-3 bg-muted/30 pr-2">
          {events.map((ev, i) => (
            <EventLine key={i} event={ev} />
          ))}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}

// ─── RunScanDialog ────────────────────────────────────────────────────────────

interface RunScanDialogProps {
  open: boolean;
  onClose: () => void;
  onStart: (sources: string[]) => void;
}

function RunScanDialog({ open, onClose, onStart }: RunScanDialogProps) {
  const { data: sourcesData, loading } = useSources();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allSources, setAllSources] = useState(true);

  const sourceTypes = Array.from(
    new Set((sourcesData?.sources ?? []).map((s) => s.type))
  );

  function toggle(type: string) {
    setAllSources(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  function handleAll() {
    setAllSources(true);
    setSelected(new Set());
  }

  function handleStart() {
    onStart(allSources ? [] : Array.from(selected));
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Run Scan</DialogTitle>
          <DialogDescription>Choose which sources to scan, or scan all.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div
            className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
              allSources ? "border-primary bg-primary/5" : "hover:bg-muted/50"
            }`}
            onClick={handleAll}
          >
            <Checkbox checked={allSources} onCheckedChange={handleAll} id="all-sources" />
            <Label htmlFor="all-sources" className="cursor-pointer font-medium">All sources</Label>
          </div>

          {loading ? (
            <Skeleton className="h-20" />
          ) : sourceTypes.length === 0 ? (
            <p className="text-sm text-muted-foreground px-1">
              No sources configured. Add sources in Settings → Sources.
            </p>
          ) : (
            sourceTypes.map((type) => (
              <div
                key={type}
                className={`flex items-center gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                  !allSources && selected.has(type) ? "border-primary bg-primary/5" : "hover:bg-muted/50"
                }`}
                onClick={() => toggle(type)}
              >
                <Checkbox
                  checked={!allSources && selected.has(type)}
                  onCheckedChange={() => toggle(type)}
                  id={`source-${type}`}
                />
                <Database className="h-4 w-4 text-muted-foreground shrink-0" />
                <Label htmlFor={`source-${type}`} className="cursor-pointer font-mono uppercase text-sm">
                  {type}
                </Label>
              </div>
            ))
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={handleStart}
            disabled={!allSources && selected.size === 0}
            className="gap-2"
          >
            <Play className="h-4 w-4" />
            Start
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── ScanHistoryTable ────────────────────────────────────────────────────────

interface ScanHistoryTableProps {
  scans: ScanHistoryEntry[];
  loading: boolean;
  currentScanId: string | null;
  onSelect: (scanId: string) => void;
  onDelete: (scanId: string) => void;
}

function ScanHistoryTable({ scans, loading, currentScanId, onSelect, onDelete }: ScanHistoryTableProps) {
  const [deleting, setDeleting] = useState<string | null>(null);

  async function handleDelete(e: React.MouseEvent, scanId: string) {
    e.stopPropagation();
    setDeleting(scanId);
    try {
      const res = await fetch(`/api/scanner/history/${scanId}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete");
      onDelete(scanId);
      toast.success("Scan removed from history");
    } catch {
      toast.error("Could not delete scan");
    } finally {
      setDeleting(null);
    }
  }

  if (loading) return <Skeleton className="h-48" />;
  if (!scans.length) {
    return (
      <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
        No scan history yet
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Started</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Sources</TableHead>
          <TableHead className="text-right">Findings</TableHead>
          <TableHead className="text-right">Duration</TableHead>
          <TableHead className="w-10" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {scans.map((scan) => (
          <TableRow
            key={scan.scan_id}
            className={`cursor-pointer hover:bg-muted/50 ${
              scan.scan_id === currentScanId ? "bg-muted" : ""
            }`}
            onClick={() => onSelect(scan.scan_id)}
          >
            <TableCell className="text-sm">{formatDateTime(scan.started_at)}</TableCell>
            <TableCell><StatusBadge status={scan.status} /></TableCell>
            <TableCell className="text-sm font-mono">
              {scan.sources.length ? scan.sources.join(", ") : "all"}
            </TableCell>
            <TableCell className="text-right text-sm">
              {scan.total_findings}
              {scan.new_findings > 0 && (
                <span className="text-blue-600 ml-1">(+{scan.new_findings})</span>
              )}
            </TableCell>
            <TableCell className="text-right text-sm text-muted-foreground">
              {formatDuration(scan.duration_seconds)}
            </TableCell>
            <TableCell>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-red-600"
                disabled={deleting === scan.scan_id}
                onClick={(e) => handleDelete(e, scan.scan_id)}
                title="Delete"
              >
                {deleting === scan.scan_id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// ─── ScansPage ───────────────────────────────────────────────────────────────

export default function ScansPage() {
  const { data: historyData, loading: historyLoading, refetch: refetchHistory } = useScanHistory();
  const [scans, setScans] = useState<ScanHistoryEntry[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [currentScanId, setCurrentScanId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [progressExpanded, setProgressExpanded] = useState(false);

  // Sync scans from API into local state so we can delete without refetch
  useEffect(() => {
    if (historyData?.scans) setScans(historyData.scans);
  }, [historyData]);

  const handleRunScan = useCallback(async (sources: string[]) => {
    if (isRunning) return;
    setIsRunning(true);
    setProgressExpanded(true);
    try {
      const res = await fetch("/api/scanner/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sources }),
      });
      const data = await res.json();

      if (res.status === 409) {
        if (data.scan_id) {
          setCurrentScanId(data.scan_id);
          toast.info("Attaching to running scan…");
        } else {
          toast.warning("A scan is already in progress");
          setIsRunning(false);
        }
        return;
      }

      if (!res.ok) throw new Error(data.message || "Failed to start scan");

      setCurrentScanId(data.scan_id);
      toast.success("Scan started");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to start scan");
      setIsRunning(false);
    }
  }, [isRunning]);

  const handleScanDone = useCallback(() => {
    setIsRunning(false);
    setTimeout(() => refetchHistory(), 800);
  }, [refetchHistory]);

  const handleDeleteScan = useCallback((scanId: string) => {
    setScans((prev) => prev.filter((s) => s.scan_id !== scanId));
    if (currentScanId === scanId) setCurrentScanId(null);
  }, [currentScanId]);

  useEffect(() => {
    fetch("/api/scanner/status")
      .then((r) => r.json())
      .then((data) => {
        if (data.running && data.scan_id) {
          setIsRunning(true);
          setCurrentScanId(data.scan_id);
          setProgressExpanded(true);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Scans</h1>
          <p className="text-muted-foreground text-sm">Run security scans and view history</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetchHistory()}
            disabled={isRunning}
            title="Refresh history"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
          <Button onClick={() => setDialogOpen(true)} disabled={isRunning} className="gap-2">
            {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {isRunning ? "Scanning…" : "Run Scan"}
          </Button>
        </div>
      </div>

      <RunScanDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onStart={handleRunScan}
      />

      {/* Scan History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Scan History
          </CardTitle>
          <CardDescription>
            {scans.length} scan{scans.length !== 1 ? "s" : ""} recorded — click a row to view its events
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ScanHistoryTable
            scans={scans}
            loading={historyLoading}
            currentScanId={currentScanId}
            onSelect={(id) => { setCurrentScanId(id); setProgressExpanded(true); }}
            onDelete={handleDeleteScan}
          />
        </CardContent>
      </Card>

      {/* Live Progress */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              Live Progress
              {isRunning && (
                <Badge variant="outline" className="text-blue-600 border-blue-600 gap-1 ml-1">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Running
                </Badge>
              )}
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              onClick={() => setProgressExpanded((v) => !v)}
            >
              {progressExpanded ? (
                <><ChevronUp className="h-4 w-4" /> Collapse</>
              ) : (
                <><ChevronDown className="h-4 w-4" /> Expand</>
              )}
            </Button>
          </div>
          <CardDescription>
            {currentScanId ? (
              <span className="font-mono text-xs">{currentScanId}</span>
            ) : (
              "No active scan"
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LiveProgressPanel
            scanId={currentScanId}
            isRunning={isRunning}
            expanded={progressExpanded}
            onDone={handleScanDone}
          />
        </CardContent>
      </Card>
    </div>
  );
}
