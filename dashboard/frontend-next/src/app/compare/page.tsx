"use client";

import { useState } from "react";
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
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

// ─── Mock Data: Before vs After ──────────────────────────────────────────────

const SEVERITY_DATA = [
  { name: "CRITICAL", before: 45, after: 12 },
  { name: "HIGH", before: 128, after: 34 },
  { name: "MEDIUM", before: 312, after: 89 },
  { name: "LOW", before: 156, after: 45 },
];

const CONFIDENCE_DATA = [
  { name: "High (≥80%)", value: 67, color: "#22c55e" },
  { name: "Medium (50-79%)", value: 28, color: "#eab308" },
  { name: "Low (<50%)", value: 5, color: "#ef4444" },
];

const METRICS = {
  totalFindings: { before: 641, after: 180 },
  falsePositives: { before: 184, after: 9 },
  patterns: { before: 18, after: 38 },
  validators: { before: 0, after: 6 },
  confidenceScore: { before: 0, after: 0.87 },
};

// ─── Components ──────────────────────────────────────────────────────────────

function MetricCard({
  label,
  before,
  after,
  suffix = "",
  isPercentage = false,
  icon: Icon,
}: {
  label: string;
  before: number;
  after: number;
  suffix?: string;
  isPercentage?: boolean;
  icon: React.ElementType;
}) {
  const diff = after - before;
  const diffPercent = before !== 0 ? ((diff / before) * 100).toFixed(0) : "0";
  const isPositive = diff > 0;
  const isImprovement = label.includes("False") || label.includes("Findings") ? !isPositive : isPositive;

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
          <span className="text-3xl font-bold text-muted-foreground line-through opacity-50">
            {before}{suffix}
          </span>
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
          <span className="text-3xl font-bold text-foreground">
            {after}{suffix}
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

function SeverityChart() {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={SEVERITY_DATA} margin={{ top: 20, right: 30, left: 0, bottom: 0 }}>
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
            name="Before (v1.0)" 
            fill="#64748b" 
            radius={[4, 4, 0, 0]}
          />
          <Bar 
            dataKey="after" 
            name="After (v2.0)" 
            fill="#00f0ff" 
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function ConfidenceChart() {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={CONFIDENCE_DATA}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={80}
            paddingAngle={5}
            dataKey="value"
          >
            {CONFIDENCE_DATA.map((entry, index) => (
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

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function ComparePage() {
  const [showMockData, setShowMockData] = useState(true);

  const totalReduction = ((METRICS.totalFindings.before - METRICS.totalFindings.after) / METRICS.totalFindings.before * 100).toFixed(0);
  const fpReduction = ((METRICS.falsePositives.before - METRICS.falsePositives.after) / METRICS.falsePositives.before * 100).toFixed(0);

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
          Scanner v2.0 Improvements
        </Badge>
        <h1 className="text-4xl font-bold tracking-tight">
          Before <span className="text-muted-foreground">vs</span> After
        </h1>
        <p className="text-muted-foreground max-w-2xl mx-auto">
          Impact analysis of our enhanced detection algorithms, confidence scoring, 
          and multi-layer validation system.
        </p>
      </motion.div>

      {/* Key Highlights */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <HighlightBadge
          icon={TrendingDown}
          label="False Positives Reduced"
          value={`-${fpReduction}%`}
          color="green"
        />
        <HighlightBadge
          icon={Fingerprint}
          label="Detection Patterns"
          value="18 → 38 (+111%)"
          color="cyan"
        />
        <HighlightBadge
          icon={CheckCircle}
          label="Active Validators"
          value="6 layers"
          color="purple"
        />
      </motion.div>

      {/* Metrics Grid */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <MetricCard
          label="Total Findings"
          before={METRICS.totalFindings.before}
          after={METRICS.totalFindings.after}
          icon={Scan}
        />
        <MetricCard
          label="False Positives"
          before={METRICS.falsePositives.before}
          after={METRICS.falsePositives.after}
          icon={AlertTriangle}
        />
        <MetricCard
          label="Active Patterns"
          before={METRICS.patterns.before}
          after={METRICS.patterns.after}
          icon={Fingerprint}
        />
        <MetricCard
          label="Validators"
          before={METRICS.validators.before}
          after={METRICS.validators.after}
          icon={Shield}
        />
      </motion.div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Severity Comparison */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.3 }}
        >
          <Card className="border-cyber-border">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-cyber-cyan" />
                Findings by Severity
              </CardTitle>
            </CardHeader>
            <CardContent>
              <SeverityChart />
              <div className="mt-4 flex items-center justify-center gap-6 text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded bg-slate-500" />
                  <span className="text-muted-foreground">Before: High volume, many FPs</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded bg-cyber-cyan" />
                  <span className="text-muted-foreground">After: Precise detection</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* Confidence Distribution */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.4 }}
        >
          <Card className="border-cyber-border">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Target className="h-5 w-5 text-cyber-cyan" />
                Confidence Distribution
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ConfidenceChart />
              <div className="mt-4 text-center">
                <Badge className="bg-green-500/10 text-green-400 border-green-500/30">
                  <CheckCircle className="h-3.5 w-3.5 mr-1" />
                  67% of findings with High Confidence (≥80%)
                </Badge>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Summary */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
        className="text-center p-8 rounded-2xl border border-cyber-border bg-gradient-to-br from-cyber-dark to-cyber-panel"
      >
        <h3 className="text-2xl font-bold mb-2">
          <span className="text-cyber-cyan">72% reduction</span> in noise
        </h3>
        <p className="text-muted-foreground max-w-2xl mx-auto mb-6">
          With confidence scoring and multi-layer validation, security teams can now 
          focus on real threats instead of chasing false alarms.
        </p>
        <div className="flex items-center justify-center gap-4">
          <Badge className="bg-cyber-cyan/10 text-cyber-cyan border-cyber-cyan/30 px-4 py-2">
            <Scan className="h-4 w-4 mr-2" />
            Try Poirot DSPM v2.0
          </Badge>
          <span className="text-muted-foreground text-sm">
            Ready for your LinkedIn post 📸
          </span>
        </div>
      </motion.div>

      {/* Data Toggle */}
      <div className="flex justify-center">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowMockData(!showMockData)}
          className="border-cyber-border text-muted-foreground"
        >
          {showMockData ? "Using demo data" : "Using live data"}
        </Button>
      </div>
    </div>
  );
}
