"use client";

import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Fingerprint,
  Search,
  Plus,
  Trash2,
  Edit3,
  AlertTriangle,
  Shield,
  Filter,
  TrendingUp,
  Hash,
  Tag,
  ChevronRight,
  Save,
  X,
  Regex,
  CheckCircle2,
  XCircle,
  Loader2,
  RotateCcw,
  CreditCard,
  Key,
  User,
  Server,
  Circle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useConfigPatterns, usePatterns } from "@/hooks/use-api";
import type { PatternConfig } from "@/types";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";

// ============================================================================
// CONSTANTS
// ============================================================================

const CATEGORY_ORDER = ["PCI", "CREDENTIALS", "PII", "INFRA", "CRYPTO", "OTHER"];

const CATEGORIES: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  PCI:         { label: "PCI DSS",       color: "#ef4444", icon: CreditCard },
  CREDENTIALS: { label: "Credentials",   color: "#f97316", icon: Key },
  PII:         { label: "PII",           color: "#a855f7", icon: User },
  INFRA:       { label: "Infrastructure", color: "#3b82f6", icon: Server },
  CRYPTO:      { label: "Crypto",        color: "#eab308", icon: Shield },
  OTHER:       { label: "Other",         color: "#6b7280", icon: Circle },
};

const SEVERITY_CONFIG = {
  CRITICAL: { color: "#ef4444", label: "Critical" },
  HIGH:     { color: "#f97316", label: "High" },
  MEDIUM:   { color: "#eab308", label: "Medium" },
  LOW:      { color: "#22c55e", label: "Low" },
};

const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

// ============================================================================
// HELPERS
// ============================================================================

function validateRegex(pattern: string): string | null {
  if (!pattern) return null;
  try { new RegExp(pattern); return null; }
  catch (e: unknown) { return e instanceof Error ? e.message : "Invalid regex"; }
}

// Internal type combining PatternConfig with alert count
interface PatternData extends PatternConfig {
  alertCount: number;
}

// ============================================================================
// PATTERN CARD
// ============================================================================

function PatternCard({
  pattern,
  index,
  onDelete,
}: {
  pattern: PatternData;
  index: number;
  onDelete: (name: string) => void;
}) {
  const { isAdmin } = useAuth();
  const category = CATEGORIES[pattern.category] ?? CATEGORIES.OTHER;
  const CategoryIcon = category.icon;
  const severity = SEVERITY_CONFIG[pattern.severity as keyof typeof SEVERITY_CONFIG] ?? SEVERITY_CONFIG.MEDIUM;
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.04 }}
      className="group relative rounded-xl border border-cyber-border bg-cyber-dark hover:border-cyber-cyan/40 transition-all duration-300 overflow-hidden"
    >
      {/* Severity accent bar on left */}
      <div
        className="absolute left-0 top-0 bottom-0 w-1"
        style={{ backgroundColor: severity.color }}
      />

      {/* Background glow - always visible */}
      <div
        className="absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-15 group-hover:opacity-25 transition-opacity duration-500"
        style={{ backgroundColor: severity.color }}
      />

      <div className="p-4 pl-5">
        {/* Header */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="p-2 rounded-lg shrink-0 bg-cyber-panel border"
              style={{ borderColor: `${category.color}40` }}
            >
              <CategoryIcon className="h-4 w-4" style={{ color: category.color }} />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-sm group-hover:text-cyber-cyan transition-colors truncate">
                {pattern.name}
              </h3>
              <Badge
                variant="ghost"
                className="text-[10px] px-1.5 py-0 mt-0.5"
                style={{ color: category.color }}
              >
                {category.label}
              </Badge>
            </div>
          </div>

          <Badge
            className="text-[10px] uppercase font-bold shrink-0 ml-2"
            style={{
              backgroundColor: `${severity.color}20`,
              color: severity.color,
              borderColor: `${severity.color}40`,
            }}
          >
            {severity.label}
          </Badge>
        </div>

        {/* Stats row */}
        <div className="flex items-center gap-4 mb-3">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span className="font-medium" style={{ color: severity.color }}>
              {pattern.alertCount}
            </span>
            <span>alerts</span>
          </div>

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center gap-1 text-xs text-cyber-cyan hover:underline"
          >
            {isExpanded ? "Hide regex" : "Show regex"}
            <ChevronRight className={`h-3 w-3 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
          </button>
        </div>

        {/* Expandable regex */}
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="mb-3 p-2.5 rounded-lg bg-cyber-black border border-cyber-border font-mono text-xs text-muted-foreground overflow-x-auto">
                <div className="flex items-center gap-2 mb-1 text-[10px] uppercase tracking-wider text-cyber-cyan">
                  <Regex className="h-3 w-3" />
                  Pattern
                </div>
                <span className="break-all">{pattern.regex}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-cyber-border">
          {isAdmin ? (
            <button
              onClick={() => onDelete(pattern.name)}
              className="p-1.5 rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-400 transition-colors"
              title="Delete pattern"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          ) : (
            <div />
          )}

          <div className="text-[10px] text-muted-foreground font-mono truncate max-w-[120px]">
            {pattern.name.slice(0, 20)}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ============================================================================
// PATTERN STATS
// ============================================================================

function PatternStats({ patterns, loading }: { patterns: PatternData[]; loading?: boolean }) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20" />)}
      </div>
    );
  }

  const items = [
    { label: "Total Patterns", value: patterns.length, color: "#00f0ff", icon: Fingerprint },
    { label: "Categories", value: new Set(patterns.map((p) => p.category)).size, color: "#a855f7", icon: Edit3 },
    { label: "Critical", value: patterns.filter((p) => p.severity === "CRITICAL").length, color: "#ef4444", icon: AlertTriangle },
    { label: "Total Alerts", value: patterns.reduce((s, p) => s + p.alertCount, 0), color: "#22c55e", icon: TrendingUp },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {items.map((item, index) => (
        <motion.div
          key={item.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.1 }}
          className="p-4 rounded-xl bg-cyber-dark border border-cyber-border relative overflow-hidden group hover:border-cyber-cyan/30 transition-colors"
        >
          <div
            className="absolute -right-6 -top-6 w-20 h-20 rounded-full blur-2xl opacity-15 group-hover:opacity-25 transition-opacity"
            style={{ backgroundColor: item.color }}
          />
          <div className="relative flex items-center gap-3">
            <div className="p-2 rounded-lg shrink-0" style={{ backgroundColor: `${item.color}20` }}>
              <item.icon className="h-4 w-4" style={{ color: item.color }} />
            </div>
            <div>
              <p className="text-2xl font-bold" style={{ color: item.color }}>{item.value}</p>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">{item.label}</p>
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

// ============================================================================
// ADD PATTERN MODAL - Cyber Style (matches scans modal)
// ============================================================================

function AddPatternModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [name, setName]         = useState("");
  const [regex, setRegex]       = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [category, setCategory] = useState("OTHER");
  const [testStr, setTestStr]   = useState("");
  const [saving, setSaving]     = useState(false);

  const regexError = validateRegex(regex);

  let testResult: "match" | "no-match" | "empty" | "invalid" = "empty";
  if (regex && !regexError) {
    if (!testStr) testResult = "empty";
    else {
      try { testResult = new RegExp(regex).test(testStr) ? "match" : "no-match"; }
      catch { testResult = "invalid"; }
    }
  } else if (regexError) {
    testResult = "invalid";
  }

  function reset() {
    setName(""); setRegex(""); setSeverity("MEDIUM"); setCategory("OTHER"); setTestStr("");
  }

  function handleClose() { reset(); onClose(); }

  async function handleSave() {
    if (!name.trim() || !regex.trim() || regexError) return;
    setSaving(true);
    try {
      const res = await fetch("/api/config/patterns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), regex: regex.trim(), severity, category }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add pattern");
      toast.success(`Pattern "${name.trim()}" added`);
      onAdded();
      handleClose();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to add pattern");
    } finally {
      setSaving(false);
    }
  }

  const canSave = name.trim().length > 0 && regex.trim().length > 0 && !regexError;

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
                        <Fingerprint className="h-6 w-6 text-cyber-cyan" />
                      </div>
                    </div>
                    <div>
                      <h2 className="text-xl font-bold">Add Pattern</h2>
                      <p className="text-sm text-muted-foreground">Create a new detection pattern</p>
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

              {/* Form */}
              <div className="p-6 space-y-4 max-h-[60vh] overflow-y-auto">
                {/* Name */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium text-muted-foreground">Pattern Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Credit Card - Visa"
                    className="bg-cyber-dark border-cyber-border focus:border-cyber-cyan/50"
                  />
                </div>

                {/* Regex */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium text-muted-foreground">Regex Pattern</Label>
                  <div className="relative">
                    <Regex className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={regex}
                      onChange={(e) => setRegex(e.target.value)}
                      placeholder={`e.g. \\b4[0-9]{12}(?:[0-9]{3})?\\b`}
                      className={`pl-10 bg-cyber-dark border-cyber-border font-mono text-sm focus:border-cyber-cyan/50 ${
                        regexError ? "border-red-500" : regex && !regexError ? "border-green-500" : ""
                      }`}
                      spellCheck={false}
                    />
                  </div>
                  {regexError ? (
                    <p className="text-xs text-red-400 flex items-center gap-1">
                      <XCircle className="h-3 w-3 shrink-0" />{regexError}
                    </p>
                  ) : regex ? (
                    <p className="text-xs text-green-400 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />Valid regex
                    </p>
                  ) : null}
                </div>

                {/* Test string */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium text-muted-foreground">
                    Test String <span className="font-normal text-muted-foreground/60">(optional)</span>
                  </Label>
                  <Input
                    value={testStr}
                    onChange={(e) => setTestStr(e.target.value)}
                    placeholder="Paste a sample value to test the regex"
                    className="bg-cyber-dark border-cyber-border focus:border-cyber-cyan/50"
                    spellCheck={false}
                  />
                  {testStr && testResult === "match" && (
                    <p className="text-xs text-green-400 flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3 shrink-0" />Match found
                    </p>
                  )}
                  {testStr && testResult === "no-match" && (
                    <p className="text-xs text-amber-400 flex items-center gap-1">
                      <XCircle className="h-3 w-3 shrink-0" />No match
                    </p>
                  )}
                </div>

                {/* Category & Severity */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium text-muted-foreground">Severity</Label>
                    <Select value={severity} onValueChange={setSeverity}>
                      <SelectTrigger className="bg-cyber-dark border-cyber-border focus:border-cyber-cyan/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium text-muted-foreground">Category</Label>
                    <Select value={category} onValueChange={setCategory}>
                      <SelectTrigger className="bg-cyber-dark border-cyber-border focus:border-cyber-cyan/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORY_ORDER.map((c) => (
                          <SelectItem key={c} value={c}>{CATEGORIES[c]?.label ?? c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-6 border-t border-cyber-border bg-cyber-dark/50 flex gap-3">
                <Button variant="secondary" className="flex-1" onClick={handleClose}>
                  Cancel
                </Button>
                <Button
                  className="flex-1"
                  onClick={handleSave}
                  disabled={!canSave || saving}
                  leftIcon={saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                >
                  Add Pattern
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

export default function PatternsPage() {
  const { isAdmin, isAnalyst } = useAuth();
  const { data: configData, loading: configLoading, refetch } = useConfigPatterns();
  const { data: alertData } = usePatterns();

  const [searchQuery, setSearchQuery]       = useState("");
  const [filterSeverity, setFilterSeverity] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen]       = useState(false);
  const [deleteTarget, setDeleteTarget]     = useState<string | null>(null);
  const [deleting, setDeleting]             = useState(false);

  // Build alert count lookup from usePatterns()
  const alertCountMap = new Map<string, number>(
    (alertData?.patterns ?? []).map((p) => [p.pattern_name, p.total_count])
  );

  // Merge PatternConfig with alert counts
  const allPatterns: PatternData[] = (configData?.patterns ?? []).map((p) => ({
    ...p,
    alertCount: alertCountMap.get(p.name) ?? 0,
  }));

  // Filter
  const filtered = allPatterns.filter((p) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q || p.name.toLowerCase().includes(q) || p.regex.toLowerCase().includes(q);
    const matchesSev = !filterSeverity || p.severity === filterSeverity;
    const matchesCat = !filterCategory || (p.category || "OTHER") === filterCategory;
    return matchesSearch && matchesSev && matchesCat;
  });

  // Group by category (in canonical order)
  const grouped = CATEGORY_ORDER.reduce<Record<string, PatternData[]>>((acc, cat) => {
    const items = filtered.filter((p) => (p.category || "OTHER") === cat);
    if (items.length > 0) acc[cat] = items;
    return acc;
  }, {});
  // Unknown categories → OTHER
  const unknownCat = filtered.filter((p) => !CATEGORY_ORDER.includes(p.category || "OTHER"));
  if (unknownCat.length > 0) {
    grouped["OTHER"] = [...(grouped["OTHER"] ?? []), ...unknownCat.map((p) => ({ ...p, category: "OTHER" }))];
  }

  const handleAdded = useCallback(() => {
    refetch();
  }, [refetch]);

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/config/patterns/${encodeURIComponent(deleteTarget)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      toast.success(`Pattern "${deleteTarget}" deleted`);
      refetch();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  const loading = configLoading;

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
            <h1 className="text-2xl font-bold tracking-tight">Detection Patterns</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Manage regex patterns for sensitive data detection
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => refetch()}
              title="Refresh"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
            {isAnalyst && (
              <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setIsModalOpen(true)}>
                Add Pattern
              </Button>
            )}
          </div>
        </motion.div>

        {/* Stats */}
        <PatternStats patterns={allPatterns} loading={loading} />

        {/* Filters */}
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-wrap items-center gap-4">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search patterns..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 bg-cyber-dark border-cyber-border"
                />
              </div>

              {/* Severity filter */}
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex gap-1">
                  {SEVERITIES.map((sev) => {
                    const cfg = SEVERITY_CONFIG[sev as keyof typeof SEVERITY_CONFIG];
                    return (
                      <button
                        key={sev}
                        onClick={() => setFilterSeverity(filterSeverity === sev ? null : sev)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-all ${
                          filterSeverity === sev
                            ? "bg-cyber-dark border border-current"
                            : "text-muted-foreground hover:text-foreground hover:bg-cyber-dark"
                        }`}
                        style={filterSeverity === sev ? { color: cfg.color } : undefined}
                      >
                        {sev}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category filter */}
              <select
                value={filterCategory || ""}
                onChange={(e) => setFilterCategory(e.target.value || null)}
                className="px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm text-muted-foreground focus:outline-none focus:border-cyber-cyan/50"
              >
                <option value="">All Categories</option>
                {CATEGORY_ORDER.map((k) => (
                  <option key={k} value={k}>{CATEGORIES[k]?.label ?? k}</option>
                ))}
              </select>

              {/* Clear */}
              {(searchQuery || filterSeverity || filterCategory) && (
                <button
                  onClick={() => { setSearchQuery(""); setFilterSeverity(null); setFilterCategory(null); }}
                  className="text-xs text-cyber-cyan hover:underline"
                >
                  Clear filters
                </button>
              )}

              <div className="ml-auto text-sm text-muted-foreground">
                {filtered.length} patterns
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Patterns Grid - Grouped by Category */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-44" />)}
          </div>
        ) : Object.entries(grouped).length > 0 ? (
          <div className="space-y-6">
            {Object.entries(grouped).map(([category, categoryPatterns], groupIndex) => {
              const catInfo = CATEGORIES[category] ?? CATEGORIES.OTHER;
              const CatIcon = catInfo.icon;

              return (
                <motion.div
                  key={category}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: groupIndex * 0.08 }}
                >
                  {/* Category header */}
                  <div className="flex items-center gap-2 mb-3">
                    <CatIcon className="h-4 w-4" style={{ color: catInfo.color }} />
                    <h2 className="font-semibold text-sm uppercase tracking-wider">{catInfo.label}</h2>
                    <Badge variant="ghost" className="text-xs">{categoryPatterns.length}</Badge>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {categoryPatterns.map((pattern, index) => (
                      <PatternCard
                        key={pattern.name}
                        pattern={pattern}
                        index={groupIndex * 10 + index}
                        onDelete={(name) => setDeleteTarget(name)}
                      />
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-16">
            <Fingerprint className="h-16 w-16 mx-auto mb-4 text-muted-foreground opacity-30" />
            <p className="text-muted-foreground">No patterns found</p>
            <p className="text-sm text-muted-foreground mt-1">
              {searchQuery || filterSeverity || filterCategory
                ? "Try adjusting your filters"
                : "No patterns are configured yet"}
            </p>
          </div>
        )}
      </div>

      {/* Add Modal */}
      <AddPatternModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAdded={handleAdded}
      />

      {/* Delete Confirmation */}
      <Dialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete pattern?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">&ldquo;{deleteTarget}&rdquo;</span> will be
            permanently removed. Existing alerts for this pattern will not be affected.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleting} className="gap-2">
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
