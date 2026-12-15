"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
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
  Zap,
  Terminal,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Shield,
  Radio,
  Scan,
  ScanLine,
  X,
  ChevronRight,
  Layers,
  Bug,
  Square,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  useScanHistory,
  useScanStatus,
  useSources,
  runScan,
  stopScan,
  deleteScan,
  useScanStream,
} from "@/hooks/use-api";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import type { ScanHistoryEntry, ScanEvent } from "@/types";

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function formatDuration(seconds?: number): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${seconds.toFixed(0)}s`;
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
    second: "2-digit",
  });
}

// ============================================================================
// EVENT LINE COMPONENT
// ============================================================================

function EventLine({ event, index, allEvents }: { event: ScanEvent; index: number; allEvents: ScanEvent[] }) {
  const thehiveComplete = allEvents.some((e) => e.type === "thehive_done");

  // A scan_source row is done when a later scan_source, summary, or done event has arrived
  const thisEventIndex = allEvents.indexOf(event);
  const sourceComplete =
    event.type === "scan_source" &&
    allEvents.slice(thisEventIndex + 1).some(
      (e) => e.type === "scan_source" || e.type === "summary" || e.type === "done"
    );

  const icons: Record<string, React.ReactNode> = {
    start:          <Play className="h-4 w-4 text-cyber-cyan" />,
    scan_progress:  <Activity className="h-4 w-4 text-cyan-400" />,
    scan_source:    <Database className="h-4 w-4 text-purple-400" />,
    finding:        <AlertTriangle className="h-4 w-4 text-amber-400" />,
    notify:         <Radio className="h-4 w-4 text-muted-foreground" />,
    summary:        <Shield className="h-4 w-4 text-green-400" />,
    done:           <CheckCircle className="h-4 w-4 text-green-400" />,
    error:          <XCircle className="h-4 w-4 text-red-400" />,
    thehive_start:  thehiveComplete
                      ? <CheckCircle className="h-4 w-4 text-purple-400" />
                      : <Loader2 className="h-4 w-4 text-purple-400 animate-spin" />,
    thehive_done:   <CheckCircle className="h-4 w-4 text-purple-400" />,
  };

  const getSeverityColor = (severity?: string) => {
    switch (severity) {
      case "CRITICAL": return "text-red-400 border-red-500/30 bg-red-500/10";
      case "HIGH":     return "text-orange-400 border-orange-500/30 bg-orange-500/10";
      case "MEDIUM":   return "text-yellow-400 border-yellow-500/30 bg-yellow-500/10";
      case "LOW":      return "text-green-400 border-green-500/30 bg-green-500/10";
      default:         return "text-muted-foreground border-cyber-border";
    }
  };

  const formatTimestamp = (ts?: string) => {
    if (!ts) return null;
    try {
      return new Date(ts).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return null; }
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: Math.min(index * 0.02, 0.5) }}
      className="flex items-start gap-3 py-2 px-3 rounded-lg hover:bg-cyber-dark/50 transition-colors group"
    >
      {event.timestamp && (
        <span className="shrink-0 mt-0.5 font-mono text-[11px] text-muted-foreground/60 select-all">
          {formatTimestamp(event.timestamp)}
        </span>
      )}

      <div className="shrink-0 mt-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
        {icons[event.type] || <Activity className="h-4 w-4" />}
      </div>

      <div className="flex-1 min-w-0">
        {event.type === "finding" && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={`text-[10px] uppercase ${getSeverityColor(event.severity)}`}>
              {event.severity}
            </Badge>
            <span className="font-medium text-sm">{event.pattern}</span>
            {event.is_new && (
              <Badge variant="outline" className="text-[10px] text-cyber-cyan border-cyber-cyan/30">
                NEW
              </Badge>
            )}
            {event.is_reopen && (
              <Badge variant="outline" className="text-[10px] text-amber-400 border-amber-500/30">
                REOPEN
              </Badge>
            )}
            {event.location && (
              <span className="text-xs text-muted-foreground font-mono truncate max-w-[200px]">
                @ {event.location}
              </span>
            )}
          </div>
        )}

        {event.type === "scan_source" && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Scanning</span>
            <span className="font-mono text-sm text-cyber-cyan">{event.source}</span>
            {sourceComplete
              ? <CheckCircle className="h-3 w-3 text-green-400" />
              : <Loader2 className="h-3 w-3 animate-spin text-cyber-cyan" />
            }
          </div>
        )}

        {event.type === "summary" && (
          <div className="flex items-center gap-3">
            <span className="text-sm">
              <span className="text-green-400 font-bold">{event.total}</span> findings,
              <span className="text-cyber-cyan font-bold ml-1">{event.new}</span> new
            </span>
            <span className="text-xs text-muted-foreground">{formatDuration(event.duration)}</span>
          </div>
        )}

        {event.type === "done" && (
          <span className={`text-sm font-medium ${event.status === "completed" ? "text-green-400" : "text-red-400"}`}>
            Scan {event.status}
          </span>
        )}

        {event.type === "error" && (
          <span className="text-sm text-red-400">{event.message}</span>
        )}

        {event.type === "start" && (
          <span className="text-sm text-cyber-cyan">Initializing scan sequence...</span>
        )}

        {event.type === "scan_progress" && (
          <span className="text-sm text-muted-foreground">{event.message}</span>
        )}

        {event.type === "notify" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>Notify {event.channel}:</span>
            <span className={
              event.status === "sent"
                ? "text-green-400"
                : event.status?.startsWith("skipped")
                ? "text-muted-foreground"
                : "text-red-400"
            }>
              {event.status}
            </span>
          </div>
        )}

        {event.type === "thehive_start" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>TheHive:</span>
            <span className="text-purple-400">Uploading cases...</span>
          </div>
        )}

        {event.type === "thehive_done" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>TheHive:</span>
            {event.error ? (
              <span className="text-red-400">{event.error}</span>
            ) : (
              <span className="text-purple-400 font-medium">
                {event.cases ?? 0} case{event.cases !== 1 ? "s" : ""} created
              </span>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 text-xs text-muted-foreground font-mono opacity-0 group-hover:opacity-100 transition-opacity">
        {event.timestamp ? new Date(event.timestamp).toLocaleTimeString() : "--:--:--"}
      </div>
    </motion.div>
  );
}

// ============================================================================
// LIVE SCAN PANEL - FIXED: No more shaking on complete
// ============================================================================

function LiveScanPanel({
  scanId,
  isRunning,
  onComplete,
  onForceCheck,
}: {
  scanId: string | null;
  isRunning: boolean;
  onComplete: () => void;
  onForceCheck: () => void;
}) {
  const completedRef = useRef(false);

  // When the SSE connection closes, force an immediate status poll so the
  // fallback doesn't wait for the next 1s interval.
  const handleStreamEnd = useCallback(() => {
    if (!completedRef.current) {
      onForceCheck();
    }
  }, [onForceCheck]);

  const { events, connected } = useScanStream(scanId, handleStreamEnd);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(true);
  const [completed, setCompleted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const startTimeRef = useRef<number | null>(null);

  // Elapsed timer — starts when scan starts, stops when completed
  useEffect(() => {
    if (isRunning && !completed) {
      if (startTimeRef.current === null) {
        startTimeRef.current = Date.now();
      }
      const interval = setInterval(() => {
        setElapsedSeconds(Math.floor((Date.now() - startTimeRef.current!) / 1000));
      }, 1000);
      return () => clearInterval(interval);
    }
    if (!isRunning) {
      startTimeRef.current = null;
    }
  }, [isRunning, completed]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (expanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [events, expanded]);

  // Detect completion — call onComplete as soon as "done" event arrives.
  // NOTE: onComplete must NOT be inside a setTimeout here because the
  // useEffect cleanup would cancel it when setCompleted triggers a re-render.
  useEffect(() => {
    const lastEvent = events[events.length - 1];
    if (lastEvent?.type === "done" && !completed) {
      completedRef.current = true;
      setCompleted(true);
      onComplete();
    }
    if (isRunning && events.length === 0) {
      completedRef.current = false;
      setCompleted(false);
      setElapsedSeconds(0);
    }
  }, [events, isRunning, completed, onComplete]);

  const findingsCount = events.filter((e) => e.type === "finding").length;
  const progress = Math.min(100, events.filter((e) => e.type === "scan_source").length * 20);

  // Keep showing the completed scan for a bit before showing empty state
  const showEmptyState = !scanId && !isRunning && events.length === 0;

  if (showEmptyState) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <Scan className="h-16 w-16 mb-4 opacity-30" />
        <p className="text-sm">No active scan</p>
        <p className="text-xs mt-1">Click &quot;New Scan&quot; to start</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Progress Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          {isRunning && !completed ? (
            <>
              <Badge variant="outline" className="text-[10px] uppercase text-cyber-cyan border-cyber-cyan/30 bg-cyber-cyan/10 gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyber-cyan animate-pulse" />
                Scanning
              </Badge>
              <div className="flex items-center gap-3">
                <ProgressBar value={progress} size="sm" className="w-32" />
                <span className="text-xs text-muted-foreground font-mono">
                  {findingsCount} findings · {formatDuration(elapsedSeconds)}
                </span>
              </div>
            </>
          ) : completed ? (
            <Badge variant="outline" className="text-[10px] uppercase text-green-400 border-green-500/30 bg-green-500/10 gap-1.5">
              <CheckCircle className="h-3 w-3" />
              Completed
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] uppercase text-muted-foreground border-cyber-border/50 gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
              Live
            </Badge>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setExpanded(!expanded)}
          leftIcon={expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        >
          {expanded ? "Collapse" : "Expand"}
        </Button>
      </div>

      {/* Terminal View - Fixed: No AnimatePresence on height */}
      <div 
        className={`overflow-hidden transition-all duration-300 ease-out ${
          expanded ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0"
        }`}
      >
        <div className="relative rounded-lg border border-cyber-border bg-cyber-black overflow-hidden">
          {/* Terminal Header */}
          <div className="flex items-center gap-2 px-4 py-2 border-b border-cyber-border bg-cyber-panel">
            <Terminal className="h-4 w-4 text-cyber-cyan" />
            <span className="text-xs font-mono text-muted-foreground">scan_output.log</span>
            <div className="flex-1" />
            {scanId && (
              <span className="text-[10px] font-mono text-muted-foreground">
                ID: {scanId.slice(0, 8)}...
              </span>
            )}
          </div>

          {/* Terminal Content */}
          <div ref={scrollRef} className="h-80 overflow-y-auto p-2 font-mono text-sm scrollbar-thin">
            {events.length === 0 ? (
              <div className="flex items-center justify-center h-full text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                Waiting for events...
              </div>
            ) : (
              events.map((event, i) => <EventLine key={i} event={event} index={i} allEvents={events} />)
            )}

            {isRunning && !completed && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex items-center gap-2 py-2 px-3 text-muted-foreground"
              >
                <span className="w-2 h-2 bg-cyber-cyan rounded-full animate-pulse" />
                <span className="text-xs">Listening for events...</span>
              </motion.div>
            )}
          </div>

          {/* Scan Line Effect */}
          {isRunning && !completed && (
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyber-cyan to-transparent animate-scan opacity-50" />
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// STATUS BADGE
// ============================================================================

function StatusBadge({ status }: { status: string }) {
  const configs: Record<string, { icon: React.ReactNode; className: string; label: string; glow?: boolean }> = {
    completed: {
      icon: <CheckCircle className="h-3.5 w-3.5" />,
      className: "text-green-400 border-green-500/30 bg-green-500/10 uppercase font-bold tracking-wider",
      label: "COMPLETED",
      glow: true,
    },
    running: {
      icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />,
      className: "text-cyber-cyan border-cyber-cyan/30 bg-cyber-cyan/10 uppercase font-bold tracking-wider",
      label: "RUNNING",
      glow: true,
    },
    failed: {
      icon: <XCircle className="h-3.5 w-3.5" />,
      className: "text-red-400 border-red-500/30 bg-red-500/10 uppercase font-bold tracking-wider",
      label: "FAILED",
    },
    timeout: {
      icon: <Clock className="h-3.5 w-3.5" />,
      className: "text-amber-400 border-amber-500/30 bg-amber-500/10 uppercase font-bold tracking-wider",
      label: "TIMEOUT",
    },
    error: {
      icon: <XCircle className="h-3.5 w-3.5" />,
      className: "text-red-400 border-red-500/30 bg-red-500/10 uppercase font-bold tracking-wider",
      label: "ERROR",
    },
  };

  const config = configs[status] || {
    icon: <Activity className="h-3.5 w-3.5" />,
    className: "text-muted-foreground border-cyber-border",
    label: status,
  };

  return (
    <Badge 
      variant="outline" 
      className={cn(
        "gap-1.5 text-xs transition-all",
        config.className,
        config.glow && status === "running" && "shadow-[0_0_8px_rgba(0,240,255,0.3)]",
        config.glow && status === "completed" && "shadow-[0_0_8px_rgba(34,197,94,0.2)]"
      )}
    >
      {config.icon}
      {config.label}
    </Badge>
  );
}

// ============================================================================
// SCAN HISTORY TABLE
// ============================================================================

function ScanHistoryTable({
  scans,
  loading,
  currentScanId,
  onSelect,
  onDelete,
}: {
  scans: ScanHistoryEntry[];
  loading: boolean;
  currentScanId: string | null;
  onSelect: (scanId: string) => void;
  onDelete: (scanId: string) => void;
}) {
  const { isAdmin } = useAuth();
  if (loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}
      </div>
    );
  }

  if (scans.length === 0) {
    return (
      <div className="text-center py-12">
        <Scan className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
        <p className="text-muted-foreground">No scan history yet</p>
        <p className="text-sm text-muted-foreground mt-1">Run your first scan to see results here</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-cyber-border">
            <th className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">Started</th>
            <th className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</th>
            <th className="text-left py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">Sources</th>
            <th className="text-right py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">Findings</th>
            <th className="text-right py-3 px-4 text-xs font-medium text-muted-foreground uppercase tracking-wider">Duration</th>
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
              className={`
                border-b border-cyber-border/50 transition-colors cursor-pointer
                ${scan.scan_id === currentScanId
                  ? "bg-cyber-cyan/5 border-cyber-cyan/30"
                  : "hover:bg-cyber-dark/30"
                }
              `}
              onClick={() => onSelect(scan.scan_id)}
            >
              <td className="py-3 px-4 text-sm">
                <div className="font-medium">{formatDateTime(scan.started_at)}</div>
              </td>
              <td className="py-3 px-4">
                <StatusBadge status={scan.status} />
              </td>
              <td className="py-3 px-4">
                <div className="flex flex-wrap gap-1">
                  {scan.sources.length > 0 ? (
                    scan.sources.map((s) => (
                      <Badge key={s} variant="ghost" className="text-[10px] uppercase font-mono">
                        {s}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground font-mono">all</span>
                  )}
                </div>
              </td>
              <td className="py-3 px-4 text-right">
                <span className="text-sm font-medium">{scan.total_findings}</span>
                {scan.new_findings > 0 && (
                  <span className="text-cyber-cyan text-sm ml-1">(+{scan.new_findings})</span>
                )}
              </td>
              <td className="py-3 px-4 text-right text-sm text-muted-foreground font-mono">
                {formatDuration(scan.duration_seconds)}
              </td>
              <td className="py-3 px-4">
                {isAdmin && (
                  <button
                    onClick={(e) => { e.stopPropagation(); onDelete(scan.scan_id); }}
                    className="p-2 hover:bg-red-500/10 hover:text-red-400 rounded-lg transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </td>
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ============================================================================
// NEW SOURCE SELECTOR MODAL - Cyber Style (With Instance Selection)
// ============================================================================

type SelectedSourcesMap = Record<string, string[]>; // { mysql: ['prod', 'dev'], s3: ['bucket1'] }

function SourceSelectorModal({
  open,
  onClose,
  onStart,
}: {
  open: boolean;
  onClose: () => void;
  onStart: (sourceTypes: string[], selectedSources: SelectedSourcesMap) => void;
}) {
  const { data: sourcesData, loading } = useSources();
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(new Set());
  const [selectedInstances, setSelectedInstances] = useState<SelectedSourcesMap>({});
  const [selectAll, setSelectAll] = useState(true);
  const [expandedType, setExpandedType] = useState<string | null>(null);

  const sources = sourcesData?.sources || [];
  const sourceTypes = Array.from(new Set(sources.map((s) => s.type)));

  // Get instances for a type
  const getInstances = (type: string) => sources.filter((s) => s.type === type);

  const toggleSourceType = (type: string) => {
    setSelectAll(false);
    setSelectedTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        next.delete(type);
        // Also clear instances for this type
        setSelectedInstances((inst) => ({ ...inst, [type]: [] }));
      } else {
        next.add(type);
        // Default: select all instances
        const allInstances = getInstances(type).map((s) => s.name);
        setSelectedInstances((inst) => ({ ...inst, [type]: allInstances }));
        setExpandedType(type);
      }
      return next;
    });
  };

  const toggleInstance = (type: string, name: string) => {
    setSelectedInstances((prev) => {
      const current = prev[type] || [];
      const next = current.includes(name)
        ? current.filter((n) => n !== name)
        : [...current, name];
      return { ...prev, [type]: next };
    });
  };

  const isInstanceSelected = (type: string, name: string) => {
    return selectedInstances[type]?.includes(name) ?? false;
  };

  const handleStart = () => {
    if (selectAll) {
      onStart([], {});
    } else {
      const types = Array.from(selectedTypes);
      // Filter selectedInstances to only include selected types
      const instances: SelectedSourcesMap = {};
      types.forEach((type) => {
        if (selectedInstances[type]?.length > 0) {
          instances[type] = selectedInstances[type];
        }
      });
      onStart(types, instances);
    }
    onClose();
    handleReset();
  };

  const handleReset = () => {
    setSelectedTypes(new Set());
    setSelectedInstances({});
    setSelectAll(true);
    setExpandedType(null);
  };

  const handleClose = () => {
    onClose();
    handleReset();
  };

  const canStart = selectAll || (selectedTypes.size > 0 && 
    Array.from(selectedTypes).every((type) => 
      (selectedInstances[type]?.length || 0) > 0
    )
  );

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"
            onClick={handleClose}
          />
          
          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none"
          >
            <div className="w-full max-w-lg bg-cyber-panel border border-cyber-border rounded-2xl overflow-hidden shadow-2xl shadow-cyber-cyan/10 pointer-events-auto">
              {/* Animated border gradient */}
              <div className="absolute inset-0 rounded-2xl p-[1px] pointer-events-none">
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-cyber-cyan/20 via-purple-500/20 to-cyber-cyan/20 animate-pulse" />
              </div>

              {/* Header */}
              <div className="relative p-6 border-b border-cyber-border bg-gradient-to-r from-cyber-dark via-cyber-panel to-cyber-dark">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="relative">
                      <div className="absolute inset-0 bg-cyber-cyan/30 blur-xl rounded-full" />
                      <div className="relative p-3 rounded-xl bg-cyber-cyan/10 border border-cyber-cyan/30">
                        <ScanLine className="h-6 w-6 text-cyber-cyan" />
                      </div>
                    </div>
                    <div>
                      <h2 className="text-xl font-bold">New Scan</h2>
                      <p className="text-sm text-muted-foreground">Select data sources to scan</p>
                    </div>
                  </div>
                  <button
                    onClick={handleClose}
                    className="p-2 rounded-lg hover:bg-cyber-dark text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* Content */}
              <div className="p-6 space-y-3 max-h-[60vh] overflow-y-auto">
                {/* Select All */}
                <motion.button
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => { setSelectAll(true); setSelectedTypes(new Set()); setSelectedInstances({}); }}
                  className={`
                    w-full flex items-center gap-4 p-4 rounded-xl border-2 transition-all relative overflow-hidden
                    ${selectAll 
                      ? "border-cyber-cyan bg-cyber-cyan/5" 
                      : "border-cyber-border hover:border-cyber-cyan/30 bg-cyber-dark/30"
                    }
                  `}
                >
                  <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
                    selectAll 
                      ? "border-cyber-cyan bg-cyber-cyan" 
                      : "border-cyber-border"
                  }`}>
                    {selectAll && <CheckCircle className="h-4 w-4 text-black" />}
                  </div>
                  <div className="flex items-center gap-3 flex-1 text-left">
                    <Layers className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <div className="font-semibold">All Sources</div>
                      <div className="text-sm text-muted-foreground">Scan every configured source</div>
                    </div>
                  </div>
                  <ChevronRight className={`h-5 w-5 transition-all ${selectAll ? "text-cyber-cyan translate-x-1" : "text-muted-foreground"}`} />
                </motion.button>

                {/* Divider */}
                <div className="flex items-center gap-3 py-2">
                  <div className="h-px flex-1 bg-cyber-border" />
                  <span className="text-xs text-muted-foreground uppercase tracking-wider">Or select specific</span>
                  <div className="h-px flex-1 bg-cyber-border" />
                </div>

                {/* Source List with Instances */}
                {loading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
                  </div>
                ) : sourceTypes.length === 0 ? (
                  <div className="text-center py-6 text-muted-foreground">
                    <Database className="h-12 w-12 mx-auto mb-2 opacity-30" />
                    <p>No sources configured</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {sourceTypes.map((type, index) => {
                      const instances = getInstances(type);
                      const isTypeSelected = selectedTypes.has(type);
                      const selectedCount = selectedInstances[type]?.length || 0;
                      
                      return (
                        <motion.div
                          key={type}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.05 }}
                          className={`
                            rounded-xl border-2 transition-all overflow-hidden
                            ${!selectAll && isTypeSelected 
                              ? "border-cyber-cyan bg-cyber-cyan/5" 
                              : "border-cyber-border/50 bg-cyber-dark/30"
                            }
                          `}
                        >
                          {/* Type Header */}
                          <button
                            onClick={() => toggleSourceType(type)}
                            className="w-full flex items-center gap-4 p-4 hover:bg-cyber-dark/30 transition-colors"
                          >
                            <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
                              !selectAll && isTypeSelected 
                                ? "border-cyber-cyan bg-cyber-cyan" 
                                : "border-cyber-border"
                            }`}>
                              {!selectAll && isTypeSelected && <CheckCircle className="h-4 w-4 text-black" />}
                            </div>
                            <div className="p-2 rounded-lg bg-cyber-dark border border-cyber-border">
                              <Database className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <div className="flex-1 text-left">
                              <div className="font-mono uppercase font-semibold">{type}</div>
                              <div className="text-xs text-muted-foreground">
                                {isTypeSelected 
                                  ? `${selectedCount}/${instances.length} selected`
                                  : `${instances.length} source(s)`
                                }
                              </div>
                            </div>
                            {!selectAll && isTypeSelected && (
                              <motion.div
                                initial={{ scale: 0 }}
                                animate={{ scale: 1 }}
                                className="w-2 h-2 rounded-full bg-cyber-cyan shadow-[0_0_8px_rgba(0,240,255,0.8)]"
                              />
                            )}
                          </button>
                          
                          {/* Instances List */}
                          <AnimatePresence>
                            {isTypeSelected && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="border-t border-cyber-border/50 bg-cyber-dark/50"
                              >
                                <div className="p-3 space-y-1">
                                  <div className="text-xs text-muted-foreground uppercase tracking-wider mb-2 px-2">
                                    Select instances:
                                  </div>
                                  {instances.map((inst) => (
                                    <button
                                      key={inst.name}
                                      onClick={() => toggleInstance(type, inst.name)}
                                      className={`
                                        w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-all
                                        ${isInstanceSelected(type, inst.name)
                                          ? "bg-cyber-cyan/10 text-cyber-cyan"
                                          : "text-muted-foreground hover:bg-cyber-dark"
                                        }
                                      `}
                                    >
                                      <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all ${
                                        isInstanceSelected(type, inst.name)
                                          ? "border-cyber-cyan bg-cyber-cyan"
                                          : "border-cyber-border"
                                      }`}>
                                        {isInstanceSelected(type, inst.name) && <CheckCircle className="h-3 w-3 text-black" />}
                                      </div>
                                      <span className="flex-1 text-left">{inst.name}</span>
                                      {inst.status && (
                                        <Badge variant="outline" className={`
                                          text-[10px] ${
                                            inst.status === 'connected' 
                                              ? 'text-green-400 border-green-500/30' 
                                              : 'text-amber-400 border-amber-500/30'
                                          }
                                        `}>
                                          {inst.status}
                                        </Badge>
                                      )}
                                    </button>
                                  ))}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-6 border-t border-cyber-border bg-cyber-dark/50 flex gap-3">
                <Button variant="secondary" className="flex-1" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  className="flex-1"
                  onClick={handleStart}
                  disabled={!canStart}
                  leftIcon={<Zap className="h-4 w-4" />}
                >
                  Start Scan
                </Button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function ScansPage() {
  const { isAdmin, isAnalyst } = useAuth();
  const { data: scanStatus, refetch: refetchStatus } = useScanStatus(1000);
  const isScanRunning = scanStatus?.running ?? false;
  // Poll history every 2 seconds when scan is running to keep status updated
  const { data: historyData, loading: historyLoading, refetch } = useScanHistory(isScanRunning ? 2000 : undefined);
  const [running, setRunning] = useState(false);
  const [currentScanId, setCurrentScanId] = useState<string | null>(null);
  const [showSourceSelector, setShowSourceSelector] = useState(false);
  const completeCalledRef = useRef(false);

  const scans = historyData?.scans || [];

  // Called by LiveScanPanel when the "done" SSE event arrives,
  // or as fallback when polling detects scan stopped.
  // Refetches history multiple times to guarantee the UI updates.
  const handleScanComplete = useCallback(() => {
    if (completeCalledRef.current) return;
    completeCalledRef.current = true;
    console.log('[scan] handleScanComplete called, setting running=false');
    setRunning(false);
    refetchStatus();
    // Refetch history several times to ensure the DB-updated row is picked up
    refetch();
    setTimeout(() => refetch(), 1000);
    setTimeout(() => refetch(), 3000);
  }, [refetchStatus, refetch]);

  // Sync with server scan status (polls every 1s).
  // - Detects ongoing scan on page refresh
  // - Fallback completion detection when SSE misses the "done" event
  useEffect(() => {
    if (!scanStatus) return;

    console.log('[scan-sync]', { serverRunning: scanStatus.running, uiRunning: running, completeCalled: completeCalledRef.current, scanId: scanStatus.scan_id });

    if (scanStatus.running && scanStatus.scan_id && !completeCalledRef.current) {
      setCurrentScanId(scanStatus.scan_id);
      setRunning(true);
    } else if (!scanStatus.running && running && !completeCalledRef.current) {
      // Scan finished but SSE didn't deliver the "done" event — force completion.
      console.log('[scan-sync] -> calling handleScanComplete (fallback)');
      handleScanComplete();
    } else if (!scanStatus.running && running && completeCalledRef.current) {
      // Safety net: completeCalledRef was set but running state didn't update yet
      console.log('[scan-sync] -> safety net setRunning(false)');
      setRunning(false);
    }
    // Keyed on the fields that matter: scanStatus is a new object on every
    // 1s poll, so depending on it would re-run this effect every second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanStatus?.running, scanStatus?.scan_id, running, handleScanComplete]);

  const handleStartScan = async (sourceTypes: string[], selectedInstances: SelectedSourcesMap) => {
    try {
      completeCalledRef.current = false;
      const result = await runScan(sourceTypes, selectedInstances);
      setCurrentScanId(result.scan_id);
      setRunning(true);
      toast.success("Scan started successfully");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Failed to start scan");
    }
  };

  const handleStopScan = async () => {
    try {
      const result = await stopScan();
      if (result.status === 'not_running') {
        // Scan already finished — reset UI state
        setRunning(false);
        refetch();
        toast.info("Scan already finished");
      } else {
        toast.success("Stop requested - scan will terminate gracefully");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to stop scan");
    }
  };

  const handleDeleteScan = async (scanId: string) => {
    try {
      await deleteScan(scanId);
      refetch();
      toast.success("Scan deleted");
    } catch {
      toast.error("Failed to delete scan");
    }
  };

  return (
    <>
      <div className="space-y-6 max-w-[1600px] mx-auto">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Security Scans</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Run scans and monitor detection progress
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => { refetch(); refetchStatus(); }}
            >
              Refresh
            </Button>
            {running && isAnalyst && (
              <Button
                variant="destructive"
                leftIcon={<Square className="h-4 w-4" />}
                onClick={handleStopScan}
              >
                Stop Scan
              </Button>
            )}
            {isAnalyst && (
              <Button
                leftIcon={running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                onClick={() => setShowSourceSelector(true)}
                disabled={running}
                glow={!running}
              >
                {running ? "Scanning..." : "New Scan"}
              </Button>
            )}
          </div>
        </motion.div>

        {/* Live Scan Panel */}
        <Card glow={running} className={running ? "border-cyber-cyan/30" : ""}>
          <CardHeader
            icon={<Activity className="h-4 w-4 text-cyber-cyan" />}
            action={
              running && (
                <Badge variant="outline" className="text-[10px] uppercase text-cyber-cyan border-cyber-cyan/30 bg-cyber-cyan/10 animate-pulse gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-cyber-cyan" />
                  LIVE
                </Badge>
              )
            }
          >
            <CardTitle>{running ? "Scan in Progress" : "Live Monitor"}</CardTitle>
          </CardHeader>
          <CardContent>
            <LiveScanPanel
              scanId={currentScanId}
              isRunning={running}
              onComplete={handleScanComplete}
              onForceCheck={refetchStatus}
            />
          </CardContent>
        </Card>

        {/* Scan History */}
        <Card>
          <CardHeader
            icon={<Clock className="h-4 w-4 text-cyber-cyan" />}
            action={
              <Badge variant="ghost" className="font-mono">
                {scans.length} scans
              </Badge>
            }
          >
            <CardTitle>Scan History</CardTitle>
          </CardHeader>
          <CardContent>
            <ScanHistoryTable
              scans={scans}
              loading={historyLoading && scans.length === 0}
              currentScanId={currentScanId}
              onSelect={(id) => setCurrentScanId(id)}
              onDelete={handleDeleteScan}
            />
          </CardContent>
        </Card>
      </div>

      {/* Source Selector Modal */}
      <SourceSelectorModal
        open={showSourceSelector}
        onClose={() => setShowSourceSelector(false)}
        onStart={handleStartScan}
      />
    </>
  );
}
