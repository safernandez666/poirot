"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Calendar,
  Filter,
  BarChart3,
  Shield,
  AlertTriangle,
  ChevronRight,
  FileSpreadsheet,
  FileJson,
  Eye,
  Loader2,
  Download,
  Trash2,
  CheckCircle,
  XCircle,
  Sparkles,
  X,
  RefreshCw,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useStats, useAlerts, useReportsHistory, generateReport, downloadReport, deleteReport, generateAiAnalysis } from "@/hooks/use-api";
import { toast } from "sonner";
import type { Report } from "@/types";
import { cn } from "@/lib/utils";

const REPORT_TYPES = [
  {
    id: "executive",
    title: "Executive Summary",
    description: "High-level overview with key metrics and risk assessment for management",
    icon: Shield,
    color: "#00f0ff",
  },
  {
    id: "alerts",
    title: "Alerts Report",
    description: "Detailed list of all alerts with filters and full analysis",
    icon: AlertTriangle,
    color: "#f97316",
  },
  {
    id: "trends",
    title: "Trend Analysis",
    description: "Historical trends and pattern detection over time",
    icon: BarChart3,
    color: "#a855f7",
  },
  {
    id: "compliance",
    title: "Compliance Report",
    description: "PCI-DSS, PII and data protection compliance status",
    icon: FileText,
    color: "#22c55e",
  },
] as const;

const DATE_RANGES = [
  { id: "24h", label: "Last 24h" },
  { id: "7d", label: "Last 7 days" },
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

function ReportTypeLabel({ type }: { type: string }) {
  const rt = REPORT_TYPES.find(r => r.id === type);
  return <span>{rt?.title ?? type}</span>;
}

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

export default function ReportsPage() {
  const [selectedType, setSelectedType]           = useState<string>("executive");
  const [dateRange, setDateRange]                 = useState<string>("7d");
  const [selectedSeverities, setSelectedSeverities] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses]   = useState<string[]>([]);
  const [generatingFormat, setGeneratingFormat]   = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis]               = useState<string | null>(null);
  const [aiModel, setAiModel]                     = useState<string>("");
  const [aiDuration, setAiDuration]               = useState<number>(0);
  const [isAnalyzing, setIsAnalyzing]             = useState(false);

  const { data: statsData } = useStats();
  const { data: alertsData } = useAlerts();
  const { data: historyData, refetch: refetchHistory } = useReportsHistory();

  const stats  = statsData;
  const alerts = alertsData?.alerts ?? [];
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

  const hasValidFilters = () => selectedSeverities.length > 0 || selectedStatuses.length > 0;

  const getFilterDescription = () => {
    const parts = [];
    if (selectedSeverities.length > 0) parts.push(`Severities: ${selectedSeverities.join(", ")}`);
    if (selectedStatuses.length   > 0) parts.push(`Statuses: ${selectedStatuses.join(", ")}`);
    return parts.length > 0 ? parts.join(" | ") : "No filters applied";
  };

  const handleAnalyze = async () => {
    if (!hasValidFilters()) {
      toast.error("Please select at least one filter (Severity or Status) to generate a focused analysis");
      return;
    }
    const filteredAlerts = getFilteredAlerts();
    if (filteredAlerts.length === 0) {
      toast.warning("No alerts match the selected filters. Please adjust your filters.");
      return;
    }
    setIsAnalyzing(true);
    try {
      const res = await generateAiAnalysis({
        type:      selectedType,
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
      toast.success(`Analysis generated for ${filteredAlerts.length} filtered alerts (${res.model})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Analysis failed";
      toast.error(msg.includes("503") ? "Ollama is not available" : msg);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleGenerate = async (format: "pdf" | "excel" | "json") => {
    if (!hasValidFilters()) {
      toast.error("Please select at least one filter (Severity or Status) to generate a focused report");
      return;
    }
    const filteredCount = getFilteredAlerts().length;
    if (filteredCount === 0) {
      toast.warning("No alerts match the selected filters. Please adjust your filters.");
      return;
    }
    setGeneratingFormat(format);
    try {
      // Auto-generate AI analysis if not already available
      let analysis = aiAnalysis;
      if (!analysis) {
        toast.info("Generating AI analysis...", { duration: 15000, id: "ai-toast" });
        try {
          const aiRes = await generateAiAnalysis({
            type:      selectedType,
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
          // Ollama not available — generate report without analysis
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
        const filename = `poirot-${selectedType}-${dateRange}.${ext}`;
        await downloadReport(res.report_id, format, filename);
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
  const isGenerating = generatingFormat !== null;

  return (
    <main className="flex-1 overflow-y-auto bg-cyber-grid">
      <div className="p-6 space-y-6 max-w-[1600px] mx-auto">

        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center justify-between"
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Security Reports</h1>
            <p className="text-muted-foreground text-sm mt-1">Generate and export security analysis reports</p>
          </div>
          <Badge variant="outline" className="text-cyber-cyan border-cyber-cyan/30 gap-1.5">
            <Calendar className="h-3 w-3" />
            {reports.length} report{reports.length !== 1 ? "s" : ""} generated
          </Badge>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* Left: Type selector + quick stats */}
          <div className="lg:col-span-1 space-y-4">

            {/* Report Type */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <FileText className="h-4 w-4 text-cyber-cyan" />
                  Report Type
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-2">
                {REPORT_TYPES.map((report, index) => {
                  const Icon = report.icon;
                  const isSelected = selectedType === report.id;
                  return (
                    <motion.button
                      key={report.id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.08 }}
                      onClick={() => setSelectedType(report.id)}
                      className={cn(
                        "w-full text-left p-3 rounded-xl border transition-all duration-200",
                        isSelected
                          ? "bg-cyber-panel border-cyber-cyan/40 shadow-[0_0_16px_rgba(0,240,255,0.08)]"
                          : "bg-cyber-dark/50 border-cyber-border hover:border-cyber-cyan/20"
                      )}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="p-2 rounded-lg transition-colors"
                          style={isSelected
                            ? { backgroundColor: `${report.color}20`, color: report.color }
                            : undefined}
                        >
                          <Icon className={cn("h-4 w-4", !isSelected && "text-muted-foreground")} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-sm">{report.title}</span>
                            {isSelected && <ChevronRight className="h-3.5 w-3.5 text-cyber-cyan" />}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{report.description}</p>
                        </div>
                      </div>
                    </motion.button>
                  );
                })}
              </CardContent>
            </Card>

            {/* Quick Stats */}
            {stats && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm">Current Data Overview</CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: "Total Alerts", value: stats.total_alerts, color: "text-cyber-cyan" },
                      { label: "Critical",      value: stats.by_severity?.CRITICAL ?? 0, color: "text-red-400" },
                      { label: "High",          value: stats.by_severity?.HIGH ?? 0,     color: "text-orange-400" },
                      { label: "New",           value: alerts.filter(a => a.status === "NEW").length, color: "text-blue-400" },
                    ].map(item => (
                      <div key={item.label} className="p-3 rounded-lg bg-cyber-dark border border-cyber-border">
                        <div className={cn("text-2xl font-bold", item.color)}>{item.value}</div>
                        <div className="text-xs text-muted-foreground">{item.label}</div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right: Filters + Preview + Export */}
          <div className="lg:col-span-2 space-y-4">

            {/* Filters */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Filter className="h-4 w-4 text-cyber-cyan" />
                  Report Filters
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-5">

                {/* Date Range */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-2 block">Date Range</label>
                  <div className="flex flex-wrap gap-2">
                    {DATE_RANGES.map(range => (
                      <button
                        key={range.id}
                        onClick={() => setDateRange(range.id)}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs transition-colors border",
                          dateRange === range.id
                            ? "bg-cyber-cyan/20 text-cyber-cyan border-cyber-cyan/30"
                            : "bg-cyber-dark border-cyber-border text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {range.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Severity */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-2 block">
                    Severity Levels <span className="text-muted-foreground/50">(all if none selected)</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {SEVERITIES.map(sev => {
                      const isActive = selectedSeverities.includes(sev);
                      const color = SEVERITY_COLOR[sev];
                      return (
                        <button
                          key={sev}
                          onClick={() => toggleSeverity(sev)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                            isActive ? "" : "bg-cyber-dark border-cyber-border text-muted-foreground"
                          )}
                          style={isActive ? {
                            backgroundColor: `${color}20`,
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
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-2 block">
                    Alert Status <span className="text-muted-foreground/50">(all if none selected)</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {STATUSES.map(status => {
                      const isActive = selectedStatuses.includes(status);
                      return (
                        <button
                          key={status}
                          onClick={() => toggleStatus(status)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                            isActive
                              ? "bg-cyber-cyan/20 text-cyber-cyan border-cyber-cyan/30"
                              : "bg-cyber-dark border-cyber-border text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {status.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Preview */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Eye className="h-4 w-4 text-cyber-cyan" />
                  Report Preview
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-3">
                <div className="p-4 rounded-lg bg-cyber-dark border border-cyber-border space-y-2 text-sm">
                  <div className="flex items-center gap-2 mb-3">
                    {selectedReportType && (() => {
                      const IconComp = selectedReportType.icon;
                      return <IconComp className="h-4 w-4" style={{ color: selectedReportType.color }} />;
                    })()}
                    <span className="font-medium">{selectedReportType?.title}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <span className="text-muted-foreground">Type</span>
                    <span>{selectedReportType?.title}</span>
                    <span className="text-muted-foreground">Date Range</span>
                    <span>{DATE_RANGES.find(r => r.id === dateRange)?.label ?? dateRange}</span>
                    <span className="text-muted-foreground">Severities</span>
                    <span>{selectedSeverities.length > 0 ? selectedSeverities.join(", ") : "All"}</span>
                    <span className="text-muted-foreground">Statuses</span>
                    <span>{selectedStatuses.length > 0 ? selectedStatuses.join(", ") : "All"}</span>
                    <span className="text-muted-foreground">Total Records</span>
                    <span>{alerts.length} alerts</span>
                  </div>
                </div>

                {stats && (
                  <div className="p-4 rounded-lg bg-cyber-dark border border-cyber-border">
                    <h4 className="text-xs font-medium mb-3 text-muted-foreground uppercase tracking-wider">Severity Distribution</h4>
                    <div className="h-24 flex items-end gap-2">
                      {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map(sev => {
                        const count = stats.by_severity?.[sev] ?? 0;
                        const pct = stats.total_alerts > 0 ? (count / stats.total_alerts) * 100 : 0;
                        const color = SEVERITY_COLOR[sev];
                        return (
                          <div key={sev} className="flex-1 flex flex-col items-center gap-1">
                            <div
                              className="w-full rounded-t"
                              style={{
                                backgroundColor: color,
                                height: `${pct}%`,
                                minHeight: count > 0 ? "6px" : "0",
                                opacity: 0.7,
                              }}
                            />
                            <span className="text-[10px] text-muted-foreground">{sev.slice(0, 4)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* AI Analysis */}
            <Card className="border-purple-500/20">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Sparkles className="h-4 w-4 text-purple-400" />
                    AI-Powered Analysis
                    <Badge variant="outline" className="text-[10px] font-bold text-purple-400 border-purple-500/30 bg-purple-500/10 ml-1">
                      Ollama
                    </Badge>
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    {aiAnalysis && (
                      <button
                        onClick={() => setAiAnalysis(null)}
                        className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                        title="Clear analysis"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      onClick={handleAnalyze}
                      disabled={isAnalyzing}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all border",
                        isAnalyzing
                          ? "bg-purple-500/10 text-purple-400 border-purple-500/30 cursor-not-allowed"
                          : "bg-purple-500/10 text-purple-400 border-purple-500/30 hover:bg-purple-500/20"
                      )}
                    >
                      {isAnalyzing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : aiAnalysis ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {isAnalyzing ? "Analyzing..." : aiAnalysis ? "Regenerate" : "Generate Analysis"}
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                {aiAnalysis ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="space-y-3"
                  >
                    <div className="p-4 rounded-lg bg-cyber-dark border border-purple-500/20 text-sm space-y-2">
                      {aiAnalysis.split("\n").map((line, i) => {
                        if (line.startsWith("## ")) return (
                          <h3 key={i} className="font-bold text-purple-300 mt-3 first:mt-0">{line.slice(3)}</h3>
                        );
                        if (line.startsWith("# ")) return (
                          <h2 key={i} className="font-bold text-purple-200 text-base mt-3 first:mt-0">{line.slice(2)}</h2>
                        );
                        if (line.startsWith("- ") || line.startsWith("* ")) return (
                          <p key={i} className="text-muted-foreground pl-3 before:content-['•'] before:mr-2 before:text-purple-400">{line.slice(2)}</p>
                        );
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
                    <div className="flex items-center gap-3 text-[10px] text-muted-foreground/60 font-mono">
                      <span>Model: {aiModel}</span>
                      <span>·</span>
                      <span>{(aiDuration / 1000).toFixed(1)}s</span>
                      <span>·</span>
                      <span className="text-purple-400/60">Analysis will be included in exported report</span>
                    </div>
                  </motion.div>
                ) : (
                  <div className="text-center py-6 text-muted-foreground">
                    <Sparkles className="h-10 w-10 mx-auto mb-2 opacity-20" />
                    <p className="text-xs">Click "Generate Analysis" to get AI-powered security insights</p>
                    <p className="text-[10px] mt-1 opacity-60">Requires Ollama running with a compatible model</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Filter Status Banner */}
            <Card className={hasValidFilters() ? "border-green-500/20 bg-green-500/5" : "border-yellow-500/20 bg-yellow-500/5"}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  {hasValidFilters() ? (
                    <>
                      <div className="p-2 rounded-lg bg-green-500/10">
                        <Filter className="h-4 w-4 text-green-400" />
                      </div>
                      <div className="flex-1">
                        <h3 className="font-medium text-sm text-green-400">Filters Applied</h3>
                        <p className="text-xs text-muted-foreground mt-1">{getFilterDescription()}</p>
                        <p className="text-xs text-green-400/80 mt-1">
                          {getFilteredAlerts().length} alerts will be included in the report
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="p-2 rounded-lg bg-yellow-500/10">
                        <AlertTriangle className="h-4 w-4 text-yellow-400" />
                      </div>
                      <div className="flex-1">
                        <h3 className="font-medium text-sm text-yellow-400">No Filters Selected</h3>
                        <p className="text-xs text-muted-foreground mt-1">
                          Please select at least one Severity or Status filter to generate a focused report.
                        </p>
                        <p className="text-xs text-yellow-400/80 mt-1">
                          This ensures the analysis and report are relevant to your specific needs.
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Export */}
            <Card className="border-cyber-cyan/20">
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h3 className="font-medium text-sm">Export Report</h3>
                    <p className="text-xs text-muted-foreground">
                      {selectedReportType?.title} · {DATE_RANGES.find(r => r.id === dateRange)?.label}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(["pdf", "excel", "json"] as const).map(fmt => {
                      const icons = { pdf: FileText, excel: FileSpreadsheet, json: FileJson };
                      const Icon = icons[fmt];
                      const loading = generatingFormat === fmt;
                      return (
                        <Button
                          key={fmt}
                          variant="outline"
                          size="sm"
                          disabled={isGenerating}
                          onClick={() => handleGenerate(fmt)}
                          className="gap-1.5"
                        >
                          {loading
                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            : <Icon className="h-3.5 w-3.5" />
                          }
                          {fmt.toUpperCase()}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* History Table */}
        {reports.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4 text-cyber-cyan" />
                  Report History
                  <Badge variant="outline" className="ml-auto text-[10px] font-bold text-muted-foreground">
                    {reports.length}
                  </Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-cyber-border">
                        {["Title", "Format", "Date Range", "Size", "Created", "Status", ""].map(h => (
                          <th key={h} className="px-4 py-3 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {reports.map((report, i) => (
                        <motion.tr
                          key={report.id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: i * 0.04 }}
                          className="border-b border-cyber-border/50 hover:bg-cyber-panel/30 transition-colors"
                        >
                          <td className="px-4 py-3 font-medium">
                            <ReportTypeLabel type={report.type} />
                          </td>
                          <td className="px-4 py-3">
                            <FormatBadge format={report.format} />
                          </td>
                          <td className="px-4 py-3 text-muted-foreground text-xs font-mono">
                            {report.date_range}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground text-xs font-mono">
                            {formatBytes(report.file_size)}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground text-xs">
                            {formatDate(report.created_at)}
                          </td>
                          <td className="px-4 py-3">
                            {report.status === "completed" ? (
                              <span className="flex items-center gap-1 text-xs text-green-400">
                                <CheckCircle className="h-3 w-3" /> DONE
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 text-xs text-red-400">
                                <XCircle className="h-3 w-3" /> FAILED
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
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>
    </main>
  );
}
