"use client";

import { useState, useEffect, useCallback, memo, useRef } from "react";
import { useRouter } from "next/navigation";
import { useScanHistory, useScanStatus, useSources, runScan, validateNotifications } from "@/hooks/use-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Play, 
  RotateCcw, 
  Trash2, 
  ChevronDown,
  ChevronUp,
  Clock,
  CheckCircle,
  XCircle,
  RefreshCw,
  X,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import type { ScanHistoryEntry } from "@/types";

// Status badge component
function StatusBadge({ status }: { status: ScanHistoryEntry["status"] }) {
  const config = {
    running: { icon: RefreshCw, className: "text-blue-600 bg-blue-100", label: "Running" },
    completed: { icon: CheckCircle, className: "text-green-600 bg-green-100", label: "Completed" },
    failed: { icon: XCircle, className: "text-red-600 bg-red-100", label: "Failed" },
    stopped: { icon: XCircle, className: "text-gray-600 bg-gray-100", label: "Stopped" },
    timeout: { icon: Clock, className: "text-amber-600 bg-amber-100", label: "Timeout" },
    error: { icon: XCircle, className: "text-red-600 bg-red-100", label: "Failed" },
  };
  const { icon: Icon, className, label } = config[status];
  
  return (
    <Badge variant="outline" className={cn("gap-1 font-medium", className)}>
      {status === "running" && <Icon className="h-3 w-3 animate-spin" />}
      {status !== "running" && <Icon className="h-3 w-3" />}
      {label}
    </Badge>
  );
}

// Format duration
function formatDuration(startedAt: string, completedAt?: string) {
  const start = new Date(startedAt).getTime();
  const end = completedAt ? new Date(completedAt).getTime() : Date.now();
  const diff = Math.max(0, Math.floor((end - start) / 1000));
  
  if (diff < 60) return `${diff}s`;
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return `${mins}m ${secs}s`;
}

// Format elapsed time with "elapsed" label
function formatElapsed(startedAt: string) {
  const elapsed = formatDuration(startedAt);
  return `elapsed ${elapsed}`;
}

// Format date
function formatDate(dateStr: string) {
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Parse logs to extract summary info
// IMPORTANT: Only counts NEW findings from THIS scan, not historical pending alerts
function parseScanProgress(logs: string[]) {
  const summary = {
    phase: "initializing" as "initializing" | "scanning" | "analyzing" | "notifying" | "completed",
    sources: [] as string[],
    findings: { critical: 0, high: 0, medium: 0, low: 0, total: 0 },
    currentSource: "",
    notifications: { slack: false, smtp: false, teams: false, thehive: false },
    message: "Initializing scan...",
  };
  
  // Track which sources we've seen being scanned
  const scannedSources = new Set<string>();
  let lastSource = "";
  let inFindingsSection = false;
  
  for (const log of logs) {
    // Skip lines about pending/historical alerts (not from this scan)
    if (log.includes("pendientes") || log.includes("Pendientes de revisar") || 
        log.includes("Total críticos/high")) {
      continue;
    }
    
    // Detect HALLAZGOS DETECTADOS section start
    if (log.includes("HALLAZGOS DETECTADOS") || log.includes("FINDINGS DETECTED")) {
      inFindingsSection = true;
      continue;
    }
    
    // Detect end of findings section
    if (log.includes("Sistema de Tracking") || log.includes("Enviando notificaciones")) {
      inFindingsSection = false;
    }
    
    // Detect when scanning starts for a specific source
    const scanningMatch = log.match(/[🔍]?\s*(?:Escaneando|Scanning)\s+(\w+)\.?\.?\.?/i);
    if (scanningMatch) {
      summary.phase = "scanning";
      lastSource = scanningMatch[1];
      summary.currentSource = lastSource;
      scannedSources.add(lastSource);
      summary.message = `Scanning ${lastSource}...`;
      continue;
    }
    
    // Detect when a source completes
    const completedMatch = log.match(/[✅]\s*(\w+)\s+(?:completado|completed|done)/i);
    if (completedMatch) {
      summary.message = `Finished ${completedMatch[1]}, moving to next...`;
      continue;
    }
    
    // Detect consolidated results from scanner
    const consolidatedMatch = log.match(/[📊]?\s*Resultados\s+consolidados?:\s*(\d+)\s+hallazgos?/i);
    if (consolidatedMatch) {
      summary.findings.total = parseInt(consolidatedMatch[1]);
      continue;
    }
    
    // Alternative: "📊 Hallazgos Detectados: Total: X"
    const findingsTotalMatch = log.match(/Hallazgos\s+Detectados:.*Total:\s*(\d+)/i);
    if (findingsTotalMatch && summary.findings.total === 0) {
      summary.findings.total = parseInt(findingsTotalMatch[1]);
    }
    
    // Detect severity counts ONLY from the HALLAZGOS DETECTADOS section
    if (inFindingsSection || log.match(/^[🔴🟠🟡🟢]\s*(CRITICAL|HIGH|MEDIUM|LOW)/)) {
      const criticalMatch = log.match(/[🔴]?\s*CRITICAL\s*[-:]\s*(\d+)/i);
      const highMatch = log.match(/[🟠]?\s*HIGH\s*[-:]\s*(\d+)/i);
      const mediumMatch = log.match(/[🟡]?\s*MEDIUM\s*[-:]\s*(\d+)/i);
      const lowMatch = log.match(/[🟢]?\s*LOW\s*[-:]\s*(\d+)/i);
      
      if (criticalMatch) summary.findings.critical = parseInt(criticalMatch[1]);
      if (highMatch) summary.findings.high = parseInt(highMatch[1]);
      if (mediumMatch) summary.findings.medium = parseInt(mediumMatch[1]);
      if (lowMatch) summary.findings.low = parseInt(lowMatch[1]);
    }
    
    // Detect Ollama analysis phase
    if (log.includes("ollama") && log.includes("Enviando para análisis")) {
      summary.phase = "analyzing";
      summary.message = "AI analyzing findings...";
      const oHighMatch = log.match(/HIGH:(\d+)/);
      const oCriticalMatch = log.match(/CRITICAL:(\d+)/);
      const oMediumMatch = log.match(/MEDIUM:(\d+)/);
      const oLowMatch = log.match(/LOW:(\d+)/);
      if (oHighMatch) summary.findings.high = parseInt(oHighMatch[1]);
      if (oCriticalMatch) summary.findings.critical = parseInt(oCriticalMatch[1]);
      if (oMediumMatch) summary.findings.medium = parseInt(oMediumMatch[1]);
      if (oLowMatch) summary.findings.low = parseInt(oLowMatch[1]);
    } else if (log.includes("Enviando notificaciones") || log.includes("Sending notifications")) {
      summary.phase = "notifying";
      summary.message = "Sending notifications...";
    } else if (log.includes("thehive") && log.includes("Creando")) {
      summary.notifications.thehive = true;
    } else if (log.includes("slack") || log.includes("Slack")) {
      summary.notifications.slack = true;
    } else if (log.includes("smtp") || log.includes("email") || log.includes("Email")) {
      summary.notifications.smtp = true;
    }
  }
  
  // Calculate total from individual severities if we don't have consolidated total
  const severityTotal = summary.findings.critical + summary.findings.high + 
                        summary.findings.medium + summary.findings.low;
  if (summary.findings.total === 0 && severityTotal > 0) {
    summary.findings.total = severityTotal;
  }
  
  // Update message to show current findings count
  if (summary.findings.total > 0 && summary.phase === "scanning") {
    summary.message = `Scanning ${summary.currentSource || 'sources'}... ${summary.findings.total} finding${summary.findings.total !== 1 ? 's' : ''} so far`;
  }
  
  return summary;
}

// Active Scan Card Component - Shows summary instead of terminal
// Wrapped in memo to prevent unnecessary re-renders during polling
interface ActiveScanCardProps {
  scan: ScanHistoryEntry;
  logs: string[];
}

function ActiveScanCardComponent({ scan, logs }: ActiveScanCardProps) {
  const progress = parseScanProgress(logs);
  const hasFindings = progress.findings.total > 0;
  
  // Calculate progress percentage based on phase
  const phaseProgress = {
    initializing: 10,
    scanning: 30,
    analyzing: 70,
    notifying: 90,
    completed: 100,
  };
  
  return (
    <Card className="border-blue-200 bg-gradient-to-br from-blue-50/50 to-indigo-50/30">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                <RefreshCw className="h-5 w-5 text-blue-600 animate-spin" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-lg">Scan in Progress</span>
                <StatusBadge status="running" />
              </div>
              <p className="text-sm text-muted-foreground">
                {scan.sources.length > 0 
                  ? scan.sources.join(", ") 
                  : "All Sources"} • {formatElapsed(scan.started_at)}
              </p>
            </div>
          </div>
        </div>
      </CardHeader>
      
      <CardContent className="space-y-6">
        {/* Progress bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium text-blue-700">{progress.message}</span>
            <span className="text-muted-foreground">{phaseProgress[progress.phase]}%</span>
          </div>
          <div className="h-2.5 w-full bg-blue-100 rounded-full overflow-hidden">
            <div 
              className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-500"
              style={{ width: `${phaseProgress[progress.phase]}%` }}
            />
          </div>
        </div>
        
        {/* Summary Stats */}
        <div className="grid grid-cols-4 gap-4">
          {/* Findings */}
          <div className={cn(
            "rounded-lg p-3 border overflow-hidden",
            hasFindings 
              ? "bg-gradient-to-br from-red-50 to-orange-50 border-red-200" 
              : "bg-white border-slate-200"
          )}>
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">
              {hasFindings ? "🔴 Findings Detected" : "Findings"}
            </div>
            <div className={cn(
              "text-2xl font-bold leading-tight",
              hasFindings ? "text-red-600" : "text-slate-800"
            )}>
              {progress.findings.total > 0 ? progress.findings.total : "—"}
            </div>
            {hasFindings && (
              <div className="flex gap-1 mt-1.5 text-xs flex-wrap">
                {progress.findings.critical > 0 && (
                  <span className="px-1.5 py-0.5 bg-red-100 text-red-700 rounded font-medium">
                    {progress.findings.critical}C
                  </span>
                )}
                {progress.findings.high > 0 && (
                  <span className="px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded font-medium">
                    {progress.findings.high}H
                  </span>
                )}
                {progress.findings.medium > 0 && (
                  <span className="px-1.5 py-0.5 bg-yellow-100 text-yellow-700 rounded font-medium">
                    {progress.findings.medium}M
                  </span>
                )}
                {progress.findings.low > 0 && (
                  <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded font-medium">
                    {progress.findings.low}L
                  </span>
                )}
              </div>
            )}
          </div>
          
          {/* Current Source */}
          <div className="bg-white rounded-lg p-3 border border-slate-200">
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Now Scanning</div>
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
              <div className="text-lg font-semibold text-slate-800 truncate">
                {progress.currentSource || "Starting..."}
              </div>
            </div>
          </div>
          
          {/* Phase */}
          <div className="bg-white rounded-lg p-3 border border-slate-200">
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Phase</div>
            <div className="text-lg font-semibold text-slate-800 capitalize">
              {progress.phase}
            </div>
          </div>
          
          {/* Notifications */}
          <div className="bg-white rounded-lg p-3 border border-slate-200">
            <div className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Channels</div>
            <div className="flex gap-1.5 flex-wrap mt-1">
              {Object.entries(progress.notifications).some(([_, v]) => v) ? (
                <>
                  {progress.notifications.slack && (
                    <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-xs font-medium">Slack</span>
                  )}
                  {progress.notifications.smtp && (
                    <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs font-medium">Email</span>
                  )}
                  {progress.notifications.thehive && (
                    <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-xs font-medium">TheHive</span>
                  )}
                  {progress.notifications.teams && (
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-xs font-medium">Teams</span>
                  )}
                </>
              ) : (
                <span className="text-sm text-muted-foreground">Pending...</span>
              )}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const ActiveScanCard = memo(ActiveScanCardComponent);

// Validation Issue Type
interface ValidationIssue {
  channel: string;
  issue: string;
  action: string;
}

// New Scan Dialog with validation
function NewScanDialog({ 
  onScan 
}: { 
  onScan: (sources: string[]) => void;
}) {
  const router = useRouter();
  const { data: sourcesData } = useSources();
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [validationOpen, setValidationOpen] = useState(false);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [validating, setValidating] = useState(false);
  
  const sources = sourcesData?.sources || [];
  
  const validateAndStart = async () => {
    setValidating(true);
    try {
      const result = await validateNotifications();
      if (!result.valid && result.issues.length > 0) {
        setValidationIssues(result.issues);
        setValidationOpen(true);
        setValidating(false);
        return;
      }
      // No issues, start scan directly
      handleStart();
    } catch (err) {
      // If validation fails, allow scan anyway
      handleStart();
    } finally {
      setValidating(false);
    }
  };
  
  const handleStart = () => {
    onScan(selectedSources.length > 0 ? selectedSources : []);
    setSelectedSources([]);
    setOpen(false);
    setValidationOpen(false);
  };
  
  const toggleSource = (source: string) => {
    setSelectedSources(prev => 
      prev.includes(source) 
        ? prev.filter(s => s !== source)
        : [...prev, source]
    );
  };
  
  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button>
            <Play className="mr-2 h-4 w-4" />
            New Scan
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>New Scan</DialogTitle>
            <DialogDescription>
              Select data sources to scan. Leave empty to scan all configured sources.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Select Sources</label>
              <div className="space-y-2 max-h-[200px] overflow-y-auto border rounded-lg p-3">
                {sources.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No sources configured</p>
                ) : (
                  sources.map((source) => (
                    <div key={source.name} className="flex items-center space-x-2">
                      <Checkbox
                        id={source.name}
                        checked={selectedSources.includes(source.type)}
                        onCheckedChange={() => toggleSource(source.type)}
                      />
                      <label
                        htmlFor={source.name}
                        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                      >
                        {source.name} ({source.type})
                      </label>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" onClick={validateAndStart} disabled={validating}>
              {validating ? "Validating..." : "Start Scan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Validation Issues Dialog */}
      <Dialog open={validationOpen} onOpenChange={setValidationOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Configuration Issues Detected
            </DialogTitle>
            <DialogDescription>
              Some notification channels are enabled but misconfigured. 
              The scan will run but notifications may fail.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-4">
            {validationIssues.map((issue, i) => (
              <div key={i} className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-900">{issue.channel}: {issue.issue}</p>
                  <p className="text-sm text-amber-700">{issue.action}</p>
                </div>
              </div>
            ))}
          </div>
          <DialogFooter className="flex gap-2">
            <Button variant="outline" onClick={() => setValidationOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => {
              setValidationOpen(false);
              router.push("/settings");
            }}>
              Go to Settings
            </Button>
            <Button variant="secondary" onClick={handleStart}>
              Scan Anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Main Page
export default function ScannerPage() {
  const { data: historyData, loading: historyLoading, refetch: refetchHistory } = useScanHistory();
  const { data: scanStatus, refetch: refetchStatus } = useScanStatus();
  const [selectedScan, setSelectedScan] = useState<ScanHistoryEntry | null>(null);
  // Track if we've already shown warnings for the current scan
  const [shownWarningsFor, setShownWarningsFor] = useState<number | null>(null);
  
  const scans: ScanHistoryEntry[] = historyData?.scans || [];
  const isScanning = scanStatus?.running || false;
  
  // Track previous scanning state to detect when scan completes
  const wasScanningRef = useRef(false);
  
  // Poll for status updates (2s interval) - only updates status, not history
  useEffect(() => {
    if (!isScanning) return;
    
    wasScanningRef.current = true;
    
    const interval = setInterval(() => {
      refetchStatus(); // Only poll status (lightweight)
    }, 2000);
    
    return () => clearInterval(interval);
  }, [isScanning]);
  
  // When scan completes, refresh history once
  useEffect(() => {
    if (wasScanningRef.current && !isScanning) {
      // Scan just finished - refresh history once
      refetchHistory();
      wasScanningRef.current = false;
    }
  }, [isScanning, refetchHistory]);
  
  // Show warnings once when scan completes with warnings
  useEffect(() => {
    // Only show if scan just finished (was running, now not running)
    // and we have a result with warnings
    const result = (scanStatus as any)?.result;
    if (!isScanning && result && result.warnings && result.warnings.length > 0) {
      // Use result timestamp/alerts as unique key to avoid duplicate toasts
      const scanKey = result.alerts_found || 0;
      if (shownWarningsFor !== scanKey) {
        const warningCount = result.warnings.length;
        toast.warning(
          `Scan completed with ${warningCount} warning${warningCount > 1 ? 's' : ''}. Check scan details.`,
          { duration: 6000 }
        );
        setShownWarningsFor(scanKey);
      }
    }
  }, [isScanning, scanStatus?.result, shownWarningsFor]);
  
  const handleStartScan = async (sources: string[]) => {
    try {
      await runScan(sources);
      toast.success("Scan started");
      refetchStatus();
      refetchHistory();
    } catch (err: any) {
      toast.error(err.message || "Failed to start scan");
    }
  };
  
  const handleRerun = async (scanId: number) => {
    try {
      await fetch(`/api/scanner/history/${scanId}/rerun`, { method: "POST" });
      toast.success("Scan restarted");
      refetchStatus();
      refetchHistory();
    } catch (err: any) {
      toast.error(err.message || "Failed to restart scan");
    }
  };
  
  const handleDelete = async (scanId: number) => {
    try {
      await fetch(`/api/scanner/history/${scanId}`, { method: "DELETE" });
      toast.success("Scan deleted");
      refetchHistory();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete scan");
    }
  };
  
  // Get active scan (most recent running scan)
  const activeScan = scans.find(s => s.status === "running");
  
  // Get completed scans
  const completedScans = scans.filter(s => s.status !== "running");
  
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Scanner</h1>
          <p className="text-muted-foreground">
            Run scans and view scan history
          </p>
        </div>
        <div className="flex items-center gap-2">
          <NewScanDialog onScan={handleStartScan} />
          <Button variant="outline" size="icon" onClick={() => refetchHistory()}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>
      
      {/* Active Scan */}
      {isScanning && activeScan && (
        <ActiveScanCard 
          scan={activeScan} 
          logs={scanStatus?.logs || []}
        />
      )}
      
      {/* Scan History Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent Scan History</CardTitle>
        </CardHeader>
        <CardContent>
          {historyLoading ? (
            <Skeleton className="h-64" />
          ) : completedScans.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground">
              No scan history available
            </div>
          ) : (
            <div className="space-y-2">
              {/* Table Header */}
              <div className="grid grid-cols-6 gap-4 text-sm font-medium text-muted-foreground px-2">
                <div>Status</div>
                <div className="col-span-2">Sources</div>
                <div>Alerts</div>
                <div>Duration</div>
                <div className="text-right">Actions</div>
              </div>
              
              {/* Table Rows */}
              {completedScans.map((scan) => (
                <div 
                  key={scan.id}
                  className="grid grid-cols-6 gap-4 items-center p-2 rounded-lg hover:bg-muted transition-colors cursor-pointer"
                  onClick={() => setSelectedScan(scan)}
                >
                  <div className="flex items-center gap-2">
                    <StatusBadge status={scan.status} />
                    {scan.warnings && scan.warnings.length > 0 && (
                      <span title="Has warnings">
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                      </span>
                    )}
                  </div>
                  <div className="col-span-2 text-sm truncate">
                    {scan.sources.length > 0 
                      ? scan.sources.join(", ") 
                      : "All Sources"}
                  </div>
                  <div className="text-sm">
                    {scan.alerts_found > 0 ? (
                      <span className="font-medium">{scan.alerts_found}</span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {formatDuration(scan.started_at, scan.completed_at)}
                  </div>
                  <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-8 w-8"
                      onClick={() => handleRerun(scan.id)}
                      title="Rerun scan"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                    <Button 
                      variant="ghost" 
                      size="icon" 
                      className="h-8 w-8 text-destructive"
                      onClick={() => handleDelete(scan.id)}
                      title="Delete scan"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      
      {/* Scan Detail Dialog */}
      {selectedScan && (
        <Dialog open={!!selectedScan} onOpenChange={() => setSelectedScan(null)}>
          <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Scan Details #{selectedScan.id}</DialogTitle>
              <DialogDescription>
                {formatDate(selectedScan.started_at)} • {selectedScan.sources.join(", ") || "All Sources"}
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4 py-4">
              {/* Status */}
              <div className="flex items-center gap-2">
                <StatusBadge status={selectedScan.status} />
                {selectedScan.warnings && selectedScan.warnings.length > 0 && (
                  <div className="flex items-center gap-1 text-amber-600 text-sm">
                    <AlertTriangle className="h-4 w-4" />
                    {selectedScan.warnings.length} warnings
                  </div>
                )}
              </div>
              
              {/* Alerts */}
              <div className="grid grid-cols-4 gap-2">
                <div className="bg-red-50 p-3 rounded-lg text-center">
                  <div className="text-2xl font-bold text-red-600">
                    {selectedScan.alerts_by_severity?.CRITICAL || 0}
                  </div>
                  <div className="text-xs text-red-600">Critical</div>
                </div>
                <div className="bg-orange-50 p-3 rounded-lg text-center">
                  <div className="text-2xl font-bold text-orange-600">
                    {selectedScan.alerts_by_severity?.HIGH || 0}
                  </div>
                  <div className="text-xs text-orange-600">High</div>
                </div>
                <div className="bg-yellow-50 p-3 rounded-lg text-center">
                  <div className="text-2xl font-bold text-yellow-600">
                    {selectedScan.alerts_by_severity?.MEDIUM || 0}
                  </div>
                  <div className="text-xs text-yellow-600">Medium</div>
                </div>
                <div className="bg-blue-50 p-3 rounded-lg text-center">
                  <div className="text-2xl font-bold text-blue-600">
                    {selectedScan.alerts_by_severity?.LOW || 0}
                  </div>
                  <div className="text-xs text-blue-600">Low</div>
                </div>
              </div>
              
              {/* Warnings */}
              {selectedScan.warnings && selectedScan.warnings.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-medium">Warnings</h4>
                  {selectedScan.warnings.map((w, i) => (
                    <div key={i} className="bg-amber-50 border border-amber-200 p-3 rounded-lg">
                      <div className="font-medium text-amber-900">{w.message}</div>
                      {w.details && w.details.length > 0 && (
                        <div className="text-sm text-amber-700 mt-1">
                          {w.details.slice(0, 3).join("; ")}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              
              {/* Logs */}
              {selectedScan.logs && (
                <div>
                  <h4 className="font-medium mb-2">Logs</h4>
                  <pre className="bg-slate-950 text-slate-50 p-3 rounded-lg text-xs overflow-x-auto max-h-64 overflow-y-auto">
                    {JSON.parse(selectedScan.logs).slice(-50).join("\n")}
                  </pre>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
