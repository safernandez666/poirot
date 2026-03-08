"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import {
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Target,
  Shield,
  Fingerprint,
  CheckCircle,
  Zap,
  Scan,
  AlertTriangle,
  BarChart3,
  Play,
  Calendar,
  Clock,
  FileSearch,
  ChevronDown,
  Plus,
  Minus,
  Equal,
  Database,
  FileCode,
  ChevronUp,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useScanSnapshots, useScanCompare, type ScanSnapshot, type ScanCompareResult } from "@/hooks/use-api";

// ═══════════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════════

interface Alert {
  alert_hash: string;
  pattern_name: string;
  severity: string;
  data_source: string;
  location: string;
}

interface MetricCardProps {
  label: string;
  before: number;
  after: number;
  icon: React.ElementType;
  loading?: boolean;
  lowerIsBetter?: boolean;
}

interface SeverityChartProps {
  data: Array<{ name: string; before: number; after: number }>;
  loading: boolean;
}

interface ConfidenceChartProps {
  data: Array<{ name: string; value: number; color: string }>;
  loading: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Components
// ═══════════════════════════════════════════════════════════════════════════════

function MetricCard({
  label,
  before,
  after,
  icon: Icon,
  loading = false,
  lowerIsBetter = false,
}: MetricCardProps) {
  if (loading) {
    return (
      <div className="p-5 rounded-xl border border-cyber-border bg-cyber-dark">
        <Skeleton className="h-4 w-24 mb-3" />
        <Skeleton className="h-8 w-32" />
      </div>
    );
  }

  const diff = after - before;
  const diffPercent = before !== 0 ? ((diff / before) * 100).toFixed(0) : "0";
  const isPositive = diff > 0;
  const isImprovement = lowerIsBetter ? !isPositive : isPositive;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative p-5 rounded-xl border border-cyber-border bg-cyber-dark overflow-hidden group"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-cyber-cyan/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
      
      <div className="relative">
        <div className="flex items-center gap-2 mb-3">
          <div className="p-2 rounded-lg bg-cyber-panel">
            <Icon className="h-4 w-4 text-cyber-cyan" />
          </div>
          <span className="text-xs text-muted-foreground uppercase tracking-wider">{label}</span>
        </div>

        <div className="flex items-baseline gap-3">
          <span className="text-2xl font-bold text-muted-foreground line-through opacity-50">
            {before.toLocaleString()}
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
          <span className="text-2xl font-bold text-foreground">
            {after.toLocaleString()}
          </span>
        </div>

        <div className={`flex items-center gap-1 mt-2 text-sm ${isImprovement ? "text-green-400" : "text-red-400"}`}>
          {isImprovement ? (
            <TrendingDown className="h-4 w-4" />
          ) : (
            <TrendingUp className="h-4 w-4" />
          )}
          <span>
            {isPositive ? "+" : ""}{diffPercent}%
          </span>
          <span className="text-muted-foreground ml-1">
            ({isImprovement ? "improvement" : "increase"})
          </span>
        </div>
      </div>
    </motion.div>
  );
}

function SeverityChart({ data, loading }: SeverityChartProps) {
  if (loading) {
    return (
      <div className="h-64 flex items-center justify-center">
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
          <XAxis 
            dataKey="name" 
            tick={{ fill: '#94a3b8', fontSize: 12 }}
            axisLine={{ stroke: '#334155' }}
          />
          <YAxis 
            tick={{ fill: '#94a3b8', fontSize: 12 }}
            axisLine={{ stroke: '#334155' }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '8px',
            }}
            labelStyle={{ color: '#f8fafc' }}
          />
          <Legend 
            wrapperStyle={{ paddingTop: '10px' }}
            formatter={(value) => <span className="text-muted-foreground">{value}</span>}
          />
          <Bar 
            dataKey="before" 
            name="Previous Scan" 
            fill="#64748b" 
            radius={[4, 4, 0, 0]}
          />
          <Bar 
            dataKey="after" 
            name="Latest Scan" 
            fill="#00f0ff" 
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function ConfidenceChart({ data, loading }: ConfidenceChartProps) {
  if (loading) {
    return (
      <div className="h-64 flex items-center justify-center">
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={80}
            paddingAngle={5}
            dataKey="value"
          >
            {data.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '8px',
            }}
            labelStyle={{ color: '#f8fafc' }}
          />
          <Legend 
            verticalAlign="bottom" 
            height={36}
            formatter={(value) => <span className="text-muted-foreground text-sm">{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function HighlightBadge({
  icon: Icon,
  label,
  value,
  color = "cyan",
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  color?: "cyan" | "green" | "purple";
}) {
  const colorClasses = {
    cyan: "bg-cyber-cyan/10 text-cyber-cyan border-cyber-cyan/30",
    green: "bg-green-500/10 text-green-400 border-green-500/30",
    purple: "bg-purple-500/10 text-purple-400 border-purple-500/30",
  };

  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${colorClasses[color]}`}>
      <Icon className="h-5 w-5" />
      <div>
        <p className="text-xs opacity-80">{label}</p>
        <p className="font-semibold">{value}</p>
      </div>
    </div>
  );
}

function ScanSelector({
  label,
  value,
  onChange,
  options,
  loading,
  disabled = false,
}: {
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  options: ScanSnapshot[];
  loading: boolean;
  disabled?: boolean;
}) {
  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getSourceLabel = (snapshot: ScanSnapshot) => {
    // Prefer sources_scanned (explicit from scan run), fall back to by_source keys
    if (snapshot.sources_scanned) {
      return snapshot.sources_scanned;
    }
    const sourceKeys = Object.keys(snapshot.by_source || {});
    return sourceKeys.length > 0 ? sourceKeys.join(', ') : 'all sources';
  };

  return (
    <div className="space-y-2">
      <label className="text-xs text-muted-foreground uppercase tracking-wider">{label}</label>
      <Select
        value={value || undefined}
        onValueChange={onChange}
        disabled={loading || disabled || options.length === 0}
      >
        <SelectTrigger className="w-full bg-cyber-panel border-cyber-border">
          <SelectValue placeholder={loading ? "Loading..." : "Select a scan"} />
        </SelectTrigger>
        <SelectContent className="bg-cyber-panel border-cyber-border">
          {options.map((snapshot) => (
            <SelectItem
              key={snapshot.scan_id}
              value={snapshot.scan_id}
              className="focus:bg-cyber-cyan/10"
            >
              <div className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="font-medium">{getSourceLabel(snapshot)}</span>
                <span className="text-muted-foreground">—</span>
                <span>{formatDate(snapshot.created_at)}</span>
                <span className="text-muted-foreground">—</span>
                <span className="text-cyber-cyan">{snapshot.total_alerts} findings</span>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function EmptyState() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center justify-center py-24 text-center"
    >
      <div className="relative mb-6">
        <div className="absolute inset-0 bg-cyber-cyan/20 blur-xl rounded-full" />
        <div className="relative p-6 rounded-2xl bg-cyber-panel border border-cyber-border">
          <BarChart3 className="h-12 w-12 text-cyber-cyan" />
        </div>
      </div>
      <h2 className="text-2xl font-bold mb-2">No Scan Data Available</h2>
      <p className="text-muted-foreground max-w-md mb-6">
        Run at least 2 scans to enable comparison between detection results.
      </p>
      <Link href="/scans">
        <Button>
          <Play className="h-4 w-4 mr-2" />
          Start a Scan
        </Button>
      </Link>
    </motion.div>
  );
}

function ComparisonEmptyState() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center justify-center py-16 text-center border border-dashed border-cyber-border rounded-xl bg-cyber-dark/50"
    >
      <div className="p-4 rounded-xl bg-cyber-panel border border-cyber-border mb-4">
        <ArrowRight className="h-8 w-8 text-cyber-cyan" />
      </div>
      <h3 className="text-lg font-semibold mb-2">Select Scans to Compare</h3>
      <p className="text-muted-foreground max-w-sm">
        Choose a "Before" and "After" scan from the dropdowns above to see detailed comparison metrics.
      </p>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Finding Card Component
// ═══════════════════════════════════════════════════════════════════════════════

const SEVERITY_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  CRITICAL: { bg: "bg-red-500/10", text: "text-red-400", border: "border-red-500/30" },
  HIGH: { bg: "bg-orange-500/10", text: "text-orange-400", border: "border-orange-500/30" },
  MEDIUM: { bg: "bg-yellow-500/10", text: "text-yellow-400", border: "border-yellow-500/30" },
  LOW: { bg: "bg-green-500/10", text: "text-green-400", border: "border-green-500/30" },
};

function FindingCard({
  alert,
  type,
}: {
  alert: Alert;
  type: "new" | "resolved" | "unchanged";
}) {
  const severityStyle = SEVERITY_COLORS[alert.severity] || SEVERITY_COLORS.LOW;

  const typeStyles = {
    new: {
      border: "border-green-500/30",
      bg: "bg-green-500/5",
      badge: "bg-green-500/20 text-green-400 border-green-500/40",
      icon: Plus,
      iconColor: "text-green-400",
    },
    resolved: {
      border: "border-red-500/30",
      bg: "bg-red-500/5",
      badge: "bg-red-500/20 text-red-400 border-red-500/40",
      icon: Minus,
      iconColor: "text-red-400",
    },
    unchanged: {
      border: "border-cyber-border",
      bg: "bg-cyber-dark",
      badge: "bg-cyber-border text-muted-foreground",
      icon: Equal,
      iconColor: "text-muted-foreground",
    },
  };

  const style = typeStyles[type];
  const Icon = style.icon;

  return (
    <motion.div
      initial={{ opacity: 0, x: type === "new" ? 20 : type === "resolved" ? -20 : 0 }}
      animate={{ opacity: 1, x: 0 }}
      className={`relative p-4 rounded-lg border ${style.border} ${style.bg} transition-all hover:border-opacity-60`}
    >
      <div className="flex items-start gap-3">
        {/* Type Indicator */}
        <div className={`flex-shrink-0 mt-0.5 ${style.iconColor}`}>
          <Icon className="h-4 w-4" />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`font-medium text-sm ${type === "resolved" ? "line-through opacity-60" : ""}`}>
              {alert.pattern_name}
            </span>
            <Badge
              variant="outline"
              className={`text-[10px] uppercase ${severityStyle.bg} ${severityStyle.text} ${severityStyle.border}`}
            >
              {alert.severity}
            </Badge>
          </div>

          <div className="flex items-center gap-3 mt-1.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Database className="h-3 w-3" />
              {alert.data_source}
            </span>
            <span className="flex items-center gap-1 truncate">
              <FileCode className="h-3 w-3" />
              <span className="truncate max-w-[200px] sm:max-w-[300px]">{alert.location}</span>
            </span>
          </div>
        </div>

        {/* Type Badge */}
        <Badge variant="outline" className={`text-[10px] capitalize ${style.badge}`}>
          {type}
        </Badge>
      </div>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Findings Section Component
// ═══════════════════════════════════════════════════════════════════════════════

function FindingsSection({
  title,
  icon: Icon,
  iconColor,
  alerts,
  type,
  emptyMessage,
  defaultExpanded = true,
}: {
  title: string;
  icon: React.ElementType;
  iconColor: string;
  alerts: Alert[];
  type: "new" | "resolved" | "unchanged";
  emptyMessage: string;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const headerColors = {
    new: "bg-green-500/10 text-green-400 border-green-500/30",
    resolved: "bg-red-500/10 text-red-400 border-red-500/30",
    unchanged: "bg-cyber-cyan/10 text-cyber-cyan border-cyber-cyan/30",
  };

  return (
    <Card className="overflow-hidden">
      <div
        className={`flex items-center justify-between p-4 border-b ${headerColors[type]} cursor-pointer transition-colors hover:bg-opacity-20`}
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <Icon className={`h-5 w-5 ${iconColor}`} />
          <div>
            <h3 className="font-semibold">{title}</h3>
            <p className="text-xs opacity-80">
              {alerts.length} {alerts.length === 1 ? "finding" : "findings"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className={headerColors[type]}>
            {alerts.length}
          </Badge>
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </div>
      </div>

      {expanded && (
        <CardContent className="p-4">
          {alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
              <CheckCircle className="h-8 w-8 mb-2 opacity-40" />
              <p className="text-sm">{emptyMessage}</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
              {alerts.map((alert, index) => (
                <motion.div
                  key={alert.alert_hash}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.03 }}
                >
                  <FindingCard alert={alert} type={type} />
                </motion.div>
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// Main Page
// ═══════════════════════════════════════════════════════════════════════════════

export default function ComparePage() {
  const { data: snapshotsData, loading: snapshotsLoading } = useScanSnapshots();
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [afterId, setAfterId] = useState<string | null>(null);
  
  const { data: comparisonData, loading: comparisonLoading } = useScanCompare(beforeId, afterId);

  const snapshots = snapshotsData?.snapshots ?? [];
  const hasEnoughScans = snapshots.length >= 2;

  // Sort snapshots by date (newest first)
  const sortedSnapshots = [...snapshots].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  // Auto-select default scans when data loads
  useEffect(() => {
    if (sortedSnapshots.length >= 2 && !beforeId && !afterId) {
      setAfterId(sortedSnapshots[0].scan_id);
      setBeforeId(sortedSnapshots[1].scan_id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotsData]);

  // Prepare chart data from comparison
  const severityChartData = comparisonData?.diff?.severity_change
    ? [
        { name: "CRITICAL", before: comparisonData.before.by_severity.CRITICAL || 0, after: comparisonData.after.by_severity.CRITICAL || 0 },
        { name: "HIGH", before: comparisonData.before.by_severity.HIGH || 0, after: comparisonData.after.by_severity.HIGH || 0 },
        { name: "MEDIUM", before: comparisonData.before.by_severity.MEDIUM || 0, after: comparisonData.after.by_severity.MEDIUM || 0 },
        { name: "LOW", before: comparisonData.before.by_severity.LOW || 0, after: comparisonData.after.by_severity.LOW || 0 },
      ]
    : [];

  // Confidence distribution from severity as proxy (backend doesn't store confidence in snapshots yet)
  const confidenceChartData = comparisonData?.after?.by_severity
    ? [
        {
          name: "Critical + High",
          value: (comparisonData.after.by_severity.CRITICAL || 0) + (comparisonData.after.by_severity.HIGH || 0),
          color: "#ef4444"
        },
        {
          name: "Medium",
          value: comparisonData.after.by_severity.MEDIUM || 0,
          color: "#eab308"
        },
        {
          name: "Low",
          value: comparisonData.after.by_severity.LOW || 0,
          color: "#22c55e"
        },
      ].filter(d => d.value > 0)
    : [];

  // Calculate metrics
  const beforeSecrets = comparisonData?.before?.total_alerts ?? 0;
  const afterSecrets = comparisonData?.after?.total_alerts ?? 0;
  const newSecrets = comparisonData?.diff?.new_count ?? 0;
  const resolvedSecrets = comparisonData?.diff?.resolved_count ?? 0;

  // Not enough scans state
  if (!hasEnoughScans && !snapshotsLoading) {
    return (
      <div className="max-w-[1400px] mx-auto">
        <div className="text-center space-y-4 mb-12">
          <Badge className="bg-cyber-cyan/10 text-cyber-cyan border-cyber-cyan/30 px-4 py-1">
            <Zap className="h-3.5 w-3.5 mr-1.5" />
            Scanner Comparison
          </Badge>
          <h1 className="text-4xl font-bold tracking-tight">
            Before <span className="text-muted-foreground">vs</span> After
          </h1>
        </div>
        <EmptyState />
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-[1400px] mx-auto">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center space-y-4"
      >
        <Badge className="bg-cyber-cyan/10 text-cyber-cyan border-cyber-cyan/30 px-4 py-1">
          <Zap className="h-3.5 w-3.5 mr-1.5" />
          Scanner Comparison
        </Badge>
        <h1 className="text-4xl font-bold tracking-tight">
          Before <span className="text-muted-foreground">vs</span> After
        </h1>
        <p className="text-muted-foreground max-w-2xl mx-auto">
          Compare detection results across scans to analyze improvements in accuracy and confidence.
        </p>
      </motion.div>

      {/* Scan Selectors */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6 rounded-xl border border-cyber-border bg-cyber-panel"
      >
        <ScanSelector
          label="Before Scan"
          value={beforeId}
          onChange={setBeforeId}
          options={sortedSnapshots}
          loading={snapshotsLoading}
          disabled={snapshotsLoading}
        />
        <ScanSelector
          label="After Scan"
          value={afterId}
          onChange={setAfterId}
          options={sortedSnapshots}
          loading={snapshotsLoading}
          disabled={snapshotsLoading}
        />
      </motion.div>

      {/* Comparison Content */}
      {!comparisonData && !comparisonLoading ? (
        <ComparisonEmptyState />
      ) : (
        <>
          {/* Key Highlights */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="grid grid-cols-1 md:grid-cols-3 gap-4"
          >
            <HighlightBadge
              icon={TrendingDown}
              label="New Secrets Found"
              value={`+${newSecrets.toLocaleString()}`}
              color={newSecrets > 0 ? "purple" : "green"}
            />
            <HighlightBadge
              icon={CheckCircle}
              label="Secrets Resolved"
              value={`${resolvedSecrets.toLocaleString()}`}
              color="green"
            />
            <HighlightBadge
              icon={FileSearch}
              label="Unchanged"
              value={`${(comparisonData?.diff?.unchanged_count ?? 0).toLocaleString()}`}
              color="cyan"
            />
          </motion.div>

          {/* Metric Cards */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <MetricCard
              label="Total Secrets"
              before={beforeSecrets}
              after={afterSecrets}
              icon={Shield}
              loading={comparisonLoading}
            />
            <MetricCard
              label="Critical Findings"
              before={comparisonData?.before?.by_severity?.CRITICAL || 0}
              after={comparisonData?.after?.by_severity?.CRITICAL || 0}
              icon={AlertTriangle}
              loading={comparisonLoading}
              lowerIsBetter={true}
            />
            <MetricCard
              label="High Findings"
              before={comparisonData?.before?.by_severity?.HIGH || 0}
              after={comparisonData?.after?.by_severity?.HIGH || 0}
              icon={Target}
              loading={comparisonLoading}
              lowerIsBetter={true}
            />
            <MetricCard
              label="New Findings"
              before={0}
              after={newSecrets}
              icon={Scan}
              loading={comparisonLoading}
            />
          </motion.div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Severity Comparison */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.4 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-cyber-cyan" />
                    Severity Distribution
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <SeverityChart 
                    data={severityChartData} 
                    loading={comparisonLoading} 
                  />
                </CardContent>
              </Card>
            </motion.div>

            {/* Confidence Distribution */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
            >
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Fingerprint className="h-5 w-5 text-cyber-cyan" />
                    Confidence Distribution (After)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ConfidenceChart 
                    data={confidenceChartData} 
                    loading={comparisonLoading} 
                  />
                </CardContent>
              </Card>
            </motion.div>
          </div>

          {/* Detailed Findings Sections */}
          {comparisonData && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 }}
              className="grid grid-cols-1 lg:grid-cols-2 gap-6"
            >
              {/* New Findings */}
              <FindingsSection
                title="New Findings"
                icon={Plus}
                iconColor="text-green-400"
                alerts={comparisonData.new_alerts}
                type="new"
                emptyMessage="No new findings detected"
                defaultExpanded={true}
              />

              {/* Resolved Findings */}
              <FindingsSection
                title="Resolved Findings"
                icon={CheckCircle}
                iconColor="text-red-400"
                alerts={comparisonData.resolved_alerts}
                type="resolved"
                emptyMessage="No resolved findings"
                defaultExpanded={true}
              />
            </motion.div>
          )}

          {/* Unchanged Findings (Collapsible) */}
          {comparisonData && comparisonData.unchanged_alerts && comparisonData.unchanged_alerts.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.7 }}
            >
              <FindingsSection
                title="Unchanged Findings"
                icon={Equal}
                iconColor="text-cyber-cyan"
                alerts={comparisonData.unchanged_alerts}
                type="unchanged"
                emptyMessage="No unchanged findings"
                defaultExpanded={false}
              />
            </motion.div>
          )}
        </>
      )}
    </div>
  );
}
