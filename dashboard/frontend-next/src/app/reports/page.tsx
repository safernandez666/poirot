"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  FileText, Calendar, Filter, BarChart3, Shield, AlertTriangle,
  FileSpreadsheet, FileJson, Loader2, Download, Trash2, CheckCircle,
  XCircle, Sparkles, X, RefreshCw, ChevronDown, TrendingUp,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useStats, useAlerts, useReportsHistory,
  generateReport, downloadReport, deleteReport, generateAiAnalysis,
} from "@/hooks/use-api";
import { toast } from "sonner";
import type { Report } from "@/types";
import { cn } from "@/lib/utils";

// ============================================================================
// CONSTANTS
// ============================================================================

const REPORT_TYPES = [
  {
    id: "executive",
    title: "Executive Summary",
    description: "High-level overview with key metrics and risk assessment for management",
    icon: Shield,
    color: "#00f0ff",
    emoji: "📊",
  },
  {
    id: "alerts",
    title: "Alerts Report",
    description: "Detailed list of all alerts with filters and full analysis",
    icon: AlertTriangle,
    color: "#f97316",
    emoji: "⚠️",
  },
  {
    id: "trends",
    title: "Trends Analysis",
    description: "Historical trends and pattern detection over time",
    icon: TrendingUp,
    color: "#a855f7",
    emoji: "📈",
  },
  {
    id: "compliance",
    title: "Compliance Report",
    description: "PCI-DSS, PII and data protection compliance status",
    icon: FileText,
    color: "#22c55e",
    emoji: "✅",
  },
] as const;

const DATE_RANGES = [
  { id: "24h", label: "Last 24h" },
  { id: "7d",  label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
];

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const STATUSES   = ["NEW", "SENT", "ACKNOWLEDGED", "CLOSED", "FALSE_POSITIVE"];

const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: "#ef4444",
  HIGH:     "#f97316",
  MEDIUM:   "#eab308",
  LOW:      "#22c55e",
};

const FORMAT_EXT: Record<string, string> = { pdf: "pdf", excel: "xlsx", json: "json" };

function formatBytes(bytes: number): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
}

// ============================================================================
// REPORT TYPE CARD WITH GENERATE DROPDOWN
// ============================================================================

function ReportTypeCard({
  report,
  isSelected,
  onClick,
  onGenerate,
  isGenerating,
  generatingFormat,
  isOpen,
  onToggleDropdown,
}: {
  report: typeof REPORT_TYPES[number];
  isSelected: boolean;
  onClick: () => void;
  onGenerate: (format: "pdf" | "excel" | "json") => void;
  isGenerating: boolean;
  generatingFormat: string | null;
  isOpen: boolean;
  onToggleDropdown: () => void;
}) {
  const Icon = report.icon;
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        onToggleDropdown();
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isOpen, onToggleDropdown]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "relative rounded-xl border transition-all duration-200 cursor-pointer group overflow-visible h-full flex flex-col",
        isSelected
          ? "border-cyber-cyan/50 shadow-[0_0_20px_rgba(0,240,255,0.12)] bg-cyber-panel"
          : "border-cyber-border bg-cyber-dark hover:border-cyber-cyan/25 hover:bg-cyber-panel/60"
      )}
      onClick={onClick}
    >
      {/* Top accent line */}
      <div
        className="absolute top-0 left-4 right-4 h-px rounded-full transition-opacity"
        style={{ backgroundColor: report.color, opacity: isSelected ? 0.6 : 0 }}
      />

      <div className="p-5 flex flex-col gap-3 flex-1">
        {/* Icon */}
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center border transition-colors"
          style={{
            backgroundColor: isSelected ? `${report.color}20` : `${report.color}10`,
            borderColor: `${report.color}30`,
          }}
        >
          <Icon className="h-5 w-5" style={{ color: report.color }} />
        </div>

        {/* Title + desc */}
        <div className="flex-1">
          <h3 className={cn(
            "font-semibold text-sm mb-1 transition-colors",
            isSelected ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
          )}>
            {report.title}
          </h3>
          <p className="text-xs text-muted-foreground/70 leading-relaxed line-clamp-2">
            {report.description}
          </p>
        </div>

        {/* Generate dropdown */}
        <div
          ref={dropdownRef}
          className="relative"
          onClick={e => e.stopPropagation()}
        >
          <button
            onClick={onToggleDropdown}
            disabled={isGenerating}
            className={cn(
              "w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium border transition-all",
              isSelected
                ? "bg-cyber-cyan/10 border-cyber-cyan/30 text-cyber-cyan hover:bg-cyber-cyan/20"
                : "bg-cyber-dark border-cyber-border text-muted-foreground hover:text-foreground hover:border-cyber-cyan/20",
              isGenerating && "opacity-50 cursor-not-allowed"
            )}
          >
            <span className="flex items-center gap-1.5">
              {isGenerating && generatingFormat ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Download className="h-3 w-3" />
              )}
              {isGenerating ? "Generating…" : "Generate"}
            </span>
            <ChevronDown className={cn("h-3 w-3 transition-transform", isOpen && "rotate-180")} />
          </button>

          <AnimatePresence>
            {isOpen && (
              <motion.div
                initial={{ opacity: 0, y: -4, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.97 }}
                transition={{ duration: 0.12 }}
                className="absolute bottom-full left-0 right-0 mb-1 z-50 rounded-lg border border-cyber-border bg-cyber-panel shadow-xl overflow-hidden"
              >
                {(["pdf", "excel", "json"] as const).map(fmt => {
                  const icons = { pdf: FileText, excel: FileSpreadsheet, json: FileJson };
                  const colors = { pdf: "#ef4444", excel: "#22c55e", json: "#3b82f6" };
                  const FmtIcon = icons[fmt];
                  return (
                    <button
                      key={fmt}
                      onClick={() => { onToggleDropdown(); onGenerate(fmt); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs hover:bg-cyber-dark transition-colors"
                    >
                      <FmtIcon className="h-3.5 w-3.5" style={{ color: colors[fmt] }} />
                      <span className="font-medium">{fmt.toUpperCase()}</span>
                      <span className="text-muted-foreground/60 ml-auto">
                        {fmt === "pdf" ? "Document" : fmt === "excel" ? "Spreadsheet" : "Raw data"}
                      </span>
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================================
// FORMAT BADGE
// ============================================================================

function FormatBadge({ format }: { format: string }) {
  const colors: Record<string, string> = {
    pdf:   "text-red-400 border-red-500/30 bg-red-500/10",
    excel: "text-green-400 border-green-500/30 bg-green-500/10",
    json:  "text-blue-400 border-blue-500/30 bg-blue-500/10",
  };
  return (
    <Badge variant="outline" className={cn("text-[10px] font-bold uppercase tracking-wider", colors[format] ?? "text-gray-400")}>
      {format.toUpperCase()}
    </Badge>
  );
}

// ============================================================================
// PAGE
// ============================================================================

export default function ReportsPage() {
  const [selectedType, setSelectedType]             = useState<string>("executive");
  const [dateRange, setDateRange]                   = useState<string>("7d");
  const [selectedSeverities, setSelectedSeverities] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses]     = useState<string[]>([]);
  const [generatingFormat, setGeneratingFormat]     = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis]                 = useState<string | null>(null);
  const [aiModel, setAiModel]                       = useState<string>("");
  const [aiDuration, setAiDuration]                 = useState<number>(0);
  const [isAnalyzing, setIsAnalyzing]               = useState(false);
  const [openDropdown, setOpenDropdown]             = useState<string | null>(null);
  const [historyExpanded, setHistoryExpanded]       = useState(true);
  const [historyPage, setHistoryPage]               = useState(0);

  const { data: statsData }                       = useStats();
  const { data: alertsData }                      = useAlerts();
  const { data: historyData, refetch: refetchHistory } = useReportsHistory();

  const stats   = statsData;
  const alerts  = alertsData?.alerts ?? [];
  const reports: Report[] = historyData?.reports ?? [];

  const toggleSeverity = (sev: string) =>
    setSelectedSeverities(prev => prev.includes(sev) ? prev.filter(s => s !== sev) : [...prev, sev]);

  const toggleStatus = (status: string) =>
    setSelectedStatuses(prev => prev.includes(status) ? prev.filter(s => s !== status) : [...prev, status]);

  const getFilteredAlerts = () =>
    alerts.filter(a =>
      (selectedSeverities.length === 0 || selectedSeverities.includes(a.severity)) &&
      (selectedStatuses.length   === 0 || selectedStatuses.includes(a.status))
    );

  // ── AI Analysis ──────────────────────────────────────────────────────────

  const handleAnalyze = async () => {
    const filteredAlerts = getFilteredAlerts();
    setIsAnalyzing(true);
    try {
      const res = await generateAiAnalysis({
        type: selectedType,
        dateRange,
        filters: {
          severities: selectedSeverities.length > 0 ? selectedSeverities : undefined,
          statuses:   selectedStatuses.length   > 0 ? selectedStatuses   : undefined,
        },
        stats: {
          total_alerts: filteredAlerts.length,
          critical:     filteredAlerts.filter(a => a.severity === "CRITICAL").length,
          high:         filteredAlerts.filter(a => a.severity === "HIGH").length,
          medium:       filteredAlerts.filter(a => a.severity === "MEDIUM").length,
          low:          filteredAlerts.filter(a => a.severity === "LOW").length,
          by_source:    stats?.by_source ?? {},
        },
        alerts: filteredAlerts.slice(0, 20),
      });
      setAiAnalysis(res.analysis);
      setAiModel(res.model);
      setAiDuration(res.duration_ms);
      toast.success(`Analysis generated (${res.model})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Analysis failed";
      toast.error(msg.includes("503") ? "Ollama is not available" : msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ── Generate Report ───────────────────────────────────────────────────────

  const handleGenerate = async (format: "pdf" | "excel" | "json") => {
    setGeneratingFormat(format);
    try {
      let analysis = aiAnalysis;
      if (!analysis) {
        toast.info("Generating AI analysis…", { duration: 15000, id: "ai-toast" });
        try {
          const aiRes = await generateAiAnalysis({
            type: selectedType,
            dateRange,
            filters: {
              severities: selectedSeverities.length > 0 ? selectedSeverities : undefined,
              statuses:   selectedStatuses.length   > 0 ? selectedStatuses   : undefined,
            },
            stats: {
              total_alerts: stats?.total_alerts ?? 0,
              critical:     stats?.by_severity?.CRITICAL ?? 0,
              high:         stats?.by_severity?.HIGH ?? 0,
              medium:       stats?.by_severity?.MEDIUM ?? 0,
              low:          stats?.by_severity?.LOW ?? 0,
              by_source:    stats?.by_source ?? {},
            },
            alerts: alerts.slice(0, 20),
          });
          analysis = aiRes.analysis;
          setAiAnalysis(analysis);
          setAiModel(aiRes.model);
          setAiDuration(aiRes.duration_ms);
          toast.dismiss("ai-toast");
        } catch {
          toast.dismiss("ai-toast");
          toast.warning("Ollama unavailable — generating report without AI analysis");
        }
      }

      const res = await generateReport({
        type: selectedType,
        format,
        dateRange,
        filters: {
          severities: selectedSeverities.length > 0 ? selectedSeverities : undefined,
          statuses:   selectedStatuses.length   > 0 ? selectedStatuses   : undefined,
        },
        aiAnalysis: analysis ?? undefined,
      });
      toast.success(`${format.toUpperCase()} report generated`);
      if (res.report_id) {
        const ext = FORMAT_EXT[format];
        await downloadReport(res.report_id, format, `poirot-${selectedType}-${dateRange}.${ext}`);
      }
      refetchHistory();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate report");
    } finally {
      setGeneratingFormat(null);
    }
  };

  const handleDelete = async (reportId: string) => {
    try {
      await deleteReport(reportId);
      toast.success("Report deleted");
      refetchHistory();
    } catch {
      toast.error("Failed to delete report");
    }
  };

  const handleDownload = async (report: Report) => {
    try {
      const ext = FORMAT_EXT[report.format] ?? report.format;
      await downloadReport(report.id, report.format, `poirot-${report.type}-${report.id.slice(0, 8)}.${ext}`);
    } catch {
      toast.error("Failed to download report");
    }
  };

  const selectedReportType = REPORT_TYPES.find(r => r.id === selectedType);
  const isGenerating       = generatingFormat !== null;
  const filteredAlerts     = getFilteredAlerts();
  const HISTORY_PAGE_SIZE  = 5;
  const pagedReports       = reports.slice(historyPage * HISTORY_PAGE_SIZE, (historyPage + 1) * HISTORY_PAGE_SIZE);
  const totalPages         = Math.ceil(reports.length / HISTORY_PAGE_SIZE);

  return (
    <main className="flex-1 overflow-y-auto bg-cyber-grid">
      <div className="p-6 space-y-5 max-w-[1600px] mx-auto">

        {/* ── Header ── */}
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between"
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Security Reports</h1>
            <p className="text-muted-foreground text-sm mt-0.5">Generate and export security analysis reports</p>
          </div>
          <Badge variant="outline" className="text-cyber-cyan border-cyber-cyan/30 gap-1.5">
            <Calendar className="h-3 w-3" />
            {reports.length} report{reports.length !== 1 ? "s" : ""}
          </Badge>
        </motion.div>

        {/* ── 1. Report Type Cards (2×2 grid) ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
          {REPORT_TYPES.map((report, i) => (
            <motion.div key={report.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }} className="h-full">
              <ReportTypeCard
                report={report}
                isSelected={selectedType === report.id}
                onClick={() => setSelectedType(report.id)}
                onGenerate={handleGenerate}
                isGenerating={isGenerating}
                generatingFormat={generatingFormat}
                isOpen={openDropdown === report.id}
                onToggleDropdown={() => setOpenDropdown(prev => prev === report.id ? null : report.id)}
              />
            </motion.div>
          ))}
        </div>

        {/* ── 2. Global Filters (sticky) ── */}
        <div className="sticky top-0 z-10">
          <Card className="border-cyber-border/80 backdrop-blur-sm bg-cyber-dark/95">
            <CardContent className="p-4">
              <div className="flex flex-wrap items-start gap-6">

                {/* Date Range */}
                <div className="flex-shrink-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 mb-2">Date Range</p>
                  <div className="flex flex-wrap gap-1.5">
                    {DATE_RANGES.map(range => (
                      <button
                        key={range.id}
                        onClick={() => setDateRange(range.id)}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                          dateRange === range.id
                            ? "bg-cyber-cyan/15 text-cyber-cyan border-cyber-cyan/30"
                            : "bg-cyber-panel border-cyber-border text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {range.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Severity */}
                <div className="flex-shrink-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 mb-2">Severity</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SEVERITIES.map(sev => {
                      const active = selectedSeverities.includes(sev);
                      const color  = SEVERITY_COLOR[sev];
                      return (
                        <button
                          key={sev}
                          onClick={() => toggleSeverity(sev)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border",
                            active ? "" : "bg-cyber-panel border-cyber-border text-muted-foreground hover:text-foreground"
                          )}
                          style={active ? {
                            backgroundColor: `${color}18`,
                            color,
                            borderColor: `${color}40`,
                          } : undefined}
                        >
                          {sev}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Status */}
                <div className="flex-shrink-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 mb-2">Status</p>
                  <div className="flex flex-wrap gap-1.5">
                    {STATUSES.map(status => {
                      const active = selectedStatuses.includes(status);
                      return (
                        <button
                          key={status}
                          onClick={() => toggleStatus(status)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                            active
                              ? "bg-cyber-cyan/15 text-cyber-cyan border-cyber-cyan/30"
                              : "bg-cyber-panel border-cyber-border text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {status.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* AI Button — pushed to right */}
                <div className="ml-auto flex items-end pb-0.5">
                  <button
                    onClick={handleAnalyze}
                    disabled={isAnalyzing}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all",
                      isAnalyzing
                        ? "bg-purple-500/10 text-purple-400 border-purple-500/30 cursor-not-allowed"
                        : "bg-purple-500/10 text-purple-400 border-purple-500/30 hover:bg-purple-500/20 hover:shadow-[0_0_16px_rgba(168,85,247,0.15)]"
                    )}
                  >
                    {isAnalyzing
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : <Sparkles className="h-4 w-4" />
                    }
                    {isAnalyzing ? "Analyzing…" : "🤖 AI Analysis"}
                  </button>
                </div>

              </div>

              {/* Filter summary pill */}
              {(selectedSeverities.length > 0 || selectedStatuses.length > 0) && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  className="mt-3 pt-3 border-t border-cyber-border flex items-center gap-2 flex-wrap"
                >
                  <Filter className="h-3 w-3 text-cyber-cyan flex-shrink-0" />
                  <span className="text-xs text-cyber-cyan">{filteredAlerts.length} alerts match</span>
                  {selectedSeverities.map(s => (
                    <span key={s} className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border"
                      style={{ color: SEVERITY_COLOR[s], borderColor: `${SEVERITY_COLOR[s]}40`, backgroundColor: `${SEVERITY_COLOR[s]}10` }}
                    >
                      {s}
                      <button onClick={() => toggleSeverity(s)}><X className="h-2.5 w-2.5" /></button>
                    </span>
                  ))}
                  {selectedStatuses.map(s => (
                    <span key={s} className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-cyber-cyan/30 bg-cyber-cyan/10 text-cyber-cyan">
                      {s.replace("_", " ")}
                      <button onClick={() => toggleStatus(s)}><X className="h-2.5 w-2.5" /></button>
                    </span>
                  ))}
                  <button
                    onClick={() => { setSelectedSeverities([]); setSelectedStatuses([]); }}
                    className="ml-auto text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    Clear all
                  </button>
                </motion.div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ── 3. Preview Panel ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
        >
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm">
                  {selectedReportType && (() => {
                    const IconComp = selectedReportType.icon;
                    return <IconComp className="h-4 w-4" style={{ color: selectedReportType.color }} />;
                  })()}
                  {selectedReportType?.title}
                  <span className="text-muted-foreground font-normal">·</span>
                  <span className="text-muted-foreground font-normal text-xs">
                    {DATE_RANGES.find(r => r.id === dateRange)?.label}
                  </span>
                </CardTitle>
                {/* Export buttons */}
                <div className="flex items-center gap-2">
                  {(["pdf", "excel", "json"] as const).map(fmt => {
                    const icons = { pdf: FileText, excel: FileSpreadsheet, json: FileJson };
                    const FmtIcon = icons[fmt];
                    const loading = generatingFormat === fmt;
                    return (
                      <Button
                        key={fmt}
                        variant="outline"
                        size="sm"
                        disabled={isGenerating}
                        onClick={() => handleGenerate(fmt)}
                        className="gap-1.5 text-xs"
                      >
                        {loading
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <FmtIcon className="h-3.5 w-3.5" />
                        }
                        {fmt.toUpperCase()}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">

              {/* Stats + Chart row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

                {/* Bar Chart */}
                {stats ? (
                  <div className="p-4 rounded-lg bg-cyber-dark border border-cyber-border">
                    <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50 mb-4">
                      Severity Distribution
                    </h4>
                    <div className="h-28 flex items-end gap-3">
                      {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map(sev => {
                        const count = stats.by_severity?.[sev] ?? 0;
                        const pct   = stats.total_alerts > 0 ? (count / stats.total_alerts) * 100 : 0;
                        const color = SEVERITY_COLOR[sev];
                        return (
                          <div key={sev} className="flex-1 flex flex-col items-center gap-1.5">
                            <span className="text-[10px] font-bold" style={{ color }}>{count}</span>
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: `${Math.max(pct, count > 0 ? 6 : 0)}%` }}
                              transition={{ duration: 0.6, delay: 0.2 }}
                              className="w-full rounded-t"
                              style={{ backgroundColor: color, opacity: 0.75, minHeight: count > 0 ? "6px" : "0" }}
                            />
                            <span className="text-[9px] text-muted-foreground">{sev.slice(0, 4)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-lg bg-cyber-dark border border-cyber-border animate-pulse h-40" />
                )}

                {/* Stats Cards */}
                {stats ? (
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: "Total Alerts", value: stats.total_alerts,                           color: "#00f0ff" },
                      { label: "Critical",      value: stats.by_severity?.CRITICAL ?? 0,             color: "#ef4444" },
                      { label: "High",          value: stats.by_severity?.HIGH ?? 0,                 color: "#f97316" },
                      { label: "New",           value: alerts.filter(a => a.status === "NEW").length, color: "#3b82f6" },
                    ].map(item => (
                      <div
                        key={item.label}
                        className="p-3 rounded-lg bg-cyber-dark border border-cyber-border flex flex-col justify-between"
                      >
                        <div className="text-2xl font-bold" style={{ color: item.color }}>{item.value}</div>
                        <div className="text-[10px] text-muted-foreground uppercase tracking-wider">{item.label}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {[1,2,3,4].map(i => <div key={i} className="h-20 rounded-lg bg-cyber-dark border border-cyber-border animate-pulse" />)}
                  </div>
                )}
              </div>

              {/* AI Analysis */}
              <div className="rounded-xl border border-purple-500/20 bg-purple-500/5">
                <div className="flex items-center justify-between px-4 py-3 border-b border-purple-500/15">
                  <div className="flex items-center gap-2 text-sm">
                    <Sparkles className="h-4 w-4 text-purple-400" />
                    <span className="font-medium text-purple-300">AI Analysis</span>
                    <Badge variant="outline" className="text-[10px] text-purple-400 border-purple-500/30 bg-purple-500/10">Ollama</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    {aiAnalysis && (
                      <button onClick={() => setAiAnalysis(null)} className="p-1 text-muted-foreground hover:text-foreground transition-colors">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      onClick={handleAnalyze}
                      disabled={isAnalyzing}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                        isAnalyzing
                          ? "opacity-50 cursor-not-allowed bg-purple-500/10 border-purple-500/30 text-purple-400"
                          : "bg-purple-500/10 border-purple-500/30 text-purple-400 hover:bg-purple-500/20"
                      )}
                    >
                      {isAnalyzing ? <Loader2 className="h-3 w-3 animate-spin" /> : aiAnalysis ? <RefreshCw className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                      {isAnalyzing ? "Analyzing…" : aiAnalysis ? "Regenerate" : "Generate"}
                    </button>
                  </div>
                </div>

                <div className="p-4">
                  <AnimatePresence mode="wait">
                    {aiAnalysis ? (
                      <motion.div
                        key="analysis"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="space-y-2 text-sm"
                      >
                        <div className="space-y-1.5">
                          {aiAnalysis.split("\n").map((line, i) => {
                            if (line.startsWith("## ")) return <h3 key={i} className="font-bold text-purple-300 mt-3 first:mt-0">{line.slice(3)}</h3>;
                            if (line.startsWith("# "))  return <h2 key={i} className="font-bold text-purple-200 text-base mt-3 first:mt-0">{line.slice(2)}</h2>;
                            if (line.startsWith("- ") || line.startsWith("* ")) return <p key={i} className="text-muted-foreground pl-3 before:content-['•'] before:mr-2 before:text-purple-400">{line.slice(2)}</p>;
                            if (line.trim() === "") return <div key={i} className="h-1" />;
                            const parts = line.split(/(\*\*[^*]+\*\*)/g);
                            return (
                              <p key={i} className="text-muted-foreground leading-relaxed">
                                {parts.map((p, j) =>
                                  p.startsWith("**") && p.endsWith("**")
                                    ? <strong key={j} className="text-foreground font-semibold">{p.slice(2, -2)}</strong>
                                    : p
                                )}
                              </p>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-3 pt-2 text-[10px] text-muted-foreground/50 font-mono border-t border-purple-500/10">
                          <span>Model: {aiModel}</span>
                          <span>·</span>
                          <span>{(aiDuration / 1000).toFixed(1)}s</span>
                          <span>·</span>
                          <span className="text-purple-400/50">Included in next export</span>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="empty"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="text-center py-5"
                      >
                        <Sparkles className="h-8 w-8 mx-auto mb-2 text-purple-400/20" />
                        <p className="text-xs text-muted-foreground">Click &quot;Generate&quot; to get AI-powered security insights</p>
                        <p className="text-[10px] text-muted-foreground/50 mt-1">Requires Ollama running with a compatible model</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>

            </CardContent>
          </Card>
        </motion.div>

        {/* ── 4. History (collapsible) ── */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <Card>
            <CardHeader className="pb-0">
              <button
                className="w-full flex items-center justify-between"
                onClick={() => setHistoryExpanded(e => !e)}
              >
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4 text-cyber-cyan" />
                  Report History
                  <Badge variant="outline" className="text-[10px] text-muted-foreground ml-1">{reports.length}</Badge>
                </CardTitle>
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", historyExpanded && "rotate-180")} />
              </button>
            </CardHeader>

            <AnimatePresence>
              {historyExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden"
                >
                  {reports.length === 0 ? (
                    <CardContent className="py-8 text-center text-muted-foreground">
                      <FileText className="h-8 w-8 mx-auto mb-2 opacity-20" />
                      <p className="text-sm">No reports generated yet</p>
                      <p className="text-xs mt-1 opacity-60">Generated reports will appear here</p>
                    </CardContent>
                  ) : (
                    <CardContent className="p-0">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-cyber-border">
                              {["Type", "Format", "Date Range", "Size", "Created", "Status", ""].map(h => (
                                <th key={h} className="px-4 py-3 text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {pagedReports.map((report, i) => {
                              const rt = REPORT_TYPES.find(r => r.id === report.type);
                              const RtIcon = rt?.icon ?? FileText;
                              return (
                                <motion.tr
                                  key={report.id}
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  transition={{ delay: i * 0.04 }}
                                  className="border-b border-cyber-border/40 hover:bg-cyber-panel/30 transition-colors"
                                >
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-2">
                                      <RtIcon className="h-3.5 w-3.5 flex-shrink-0" style={{ color: rt?.color ?? "#888" }} />
                                      <span className="font-medium text-sm">{rt?.title ?? report.type}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-3"><FormatBadge format={report.format} /></td>
                                  <td className="px-4 py-3 text-muted-foreground text-xs font-mono">{report.date_range}</td>
                                  <td className="px-4 py-3 text-muted-foreground text-xs font-mono">{formatBytes(report.file_size)}</td>
                                  <td className="px-4 py-3 text-muted-foreground text-xs">{formatDate(report.created_at)}</td>
                                  <td className="px-4 py-3">
                                    {report.status === "completed" ? (
                                      <span className="flex items-center gap-1 text-xs text-green-400">
                                        <CheckCircle className="h-3 w-3" /> Done
                                      </span>
                                    ) : (
                                      <span className="flex items-center gap-1 text-xs text-red-400">
                                        <XCircle className="h-3 w-3" /> Failed
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div className="flex items-center gap-1">
                                      <button
                                        onClick={() => handleDownload(report)}
                                        className="p-1.5 rounded-lg hover:bg-cyber-cyan/10 hover:text-cyber-cyan text-muted-foreground transition-colors"
                                        title="Download"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        onClick={() => handleDelete(report.id)}
                                        className="p-1.5 rounded-lg hover:bg-red-500/10 hover:text-red-400 text-muted-foreground transition-colors"
                                        title="Delete"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </motion.tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination */}
                      {totalPages > 1 && (
                        <div className="flex items-center justify-between px-4 py-3 border-t border-cyber-border">
                          <span className="text-xs text-muted-foreground">
                            Showing {historyPage * HISTORY_PAGE_SIZE + 1}–{Math.min((historyPage + 1) * HISTORY_PAGE_SIZE, reports.length)} of {reports.length}
                          </span>
                          <div className="flex gap-1">
                            <button
                              disabled={historyPage === 0}
                              onClick={() => setHistoryPage(p => p - 1)}
                              className="px-3 py-1 text-xs rounded border border-cyber-border text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                            >
                              Prev
                            </button>
                            <button
                              disabled={historyPage >= totalPages - 1}
                              onClick={() => setHistoryPage(p => p + 1)}
                              className="px-3 py-1 text-xs rounded border border-cyber-border text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                            >
                              Next
                            </button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </motion.div>

      </div>
    </main>
  );
}
