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
  Bot,
  Pencil,
  CheckCircle,
  ArrowLeft,
  ArrowRight,
  Code,
  Sparkles,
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
} from "@/components/ui/dialog";
import { useConfigPatterns, usePatterns } from "@/hooks/use-api";
import { getValidToken } from "@/lib/keycloak";
import type { PatternConfig } from "@/types";
import { toast } from "sonner";
import { useAuth } from "@/components/auth-provider";
import { cn } from "@/lib/utils";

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
// 3-STEP WIZARD MODAL
// ============================================================================

type MethodType = "manual" | "ai";
type Step = 1 | 2 | 3;

interface GeneratedRegex {
  regex: string;
  explanation: string;
  examples: string[];
  severity_suggestion: string;
  validator_suggestion: string;
}

interface TestResult {
  valid: boolean;
  matches: string[];
  match_count: number;
}

function AddPatternModal({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [step, setStep] = useState<Step>(1);
  const [method, setMethod] = useState<MethodType | null>(null);
  
  // Form state
  const [name, setName] = useState("");
  const [regex, setRegex] = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [category, setCategory] = useState("OTHER");
  const [validator, setValidator] = useState("");
  const [description, setDescription] = useState("");
  
  // AI state
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<GeneratedRegex | null>(null);
  const [ollamaError, setOllamaError] = useState<string | null>(null);
  
  // Test state
  const [testText, setTestText] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [saving, setSaving] = useState(false);

  const regexError = validateRegex(regex);
  const canSave = name.trim().length > 0 && regex.trim().length > 0 && !regexError;

  function reset() {
    setStep(1);
    setMethod(null);
    setName("");
    setRegex("");
    setSeverity("MEDIUM");
    setCategory("OTHER");
    setValidator("");
    setDescription("");
    setGenerated(null);
    setOllamaError(null);
    setTestText("");
    setTestResult(null);
  }

  function handleClose() { reset(); onClose(); }

  function handleNext() {
    if (step === 1 && method) setStep(2);
    else if (step === 2 && canSave) setStep(3);
  }

  function handleBack() {
    if (step === 2) { setStep(1); setMethod(null); }
    else if (step === 3) setStep(2);
  }

  // Generate regex from AI
  async function handleGenerate() {
    if (!description.trim()) return;
    setGenerating(true);
    setOllamaError(null);
    try {
      const token = await getValidToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/patterns/generate-regex", {
        method: "POST",
        headers,
        body: JSON.stringify({ description: description.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 503) {
          setOllamaError("Ollama is not available. Please use Manual mode or check your Ollama configuration.");
        } else {
          throw new Error(data.error || "Failed to generate regex");
        }
        return;
      }
      setGenerated(data);
      setRegex(data.regex);
      setName(data.description || description.trim());
      setSeverity(data.severity_suggestion || "MEDIUM");
      setValidator(data.validator_suggestion || "");
      if (data.validator_suggestion?.includes("luhn")) setCategory("PCI");
      else if (data.validator_suggestion?.includes("ssn")) setCategory("PII");
      else if (data.validator_suggestion?.includes("password")) setCategory("CREDENTIALS");
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to generate regex");
    } finally {
      setGenerating(false);
    }
  }

  // Test regex against text
  async function handleTest() {
    if (!regex.trim() || !testText.trim()) return;
    setTesting(true);
    try {
      const token2 = await getValidToken();
      const testHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (token2) testHeaders["Authorization"] = `Bearer ${token2}`;
      const res = await fetch("/api/patterns/test-regex", {
        method: "POST",
        headers: testHeaders,
        body: JSON.stringify({ regex: regex.trim(), test_text: testText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to test regex");
      setTestResult(data);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to test regex");
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      const token3 = await getValidToken();
      const saveHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (token3) saveHeaders["Authorization"] = `Bearer ${token3}`;
      const res = await fetch("/api/config/patterns", {
        method: "POST",
        headers: saveHeaders,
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

  // Highlight matches in test text
  function renderHighlightedText() {
    if (!testResult?.matches?.length) return testText;
    let result = testText;
    result = result.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    testResult.matches.forEach((match) => {
      const escaped = match.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      result = result.replace(escaped, `<mark class="bg-cyber-cyan/30 text-cyber-cyan px-1 rounded">${escaped}</mark>`);
    });
    return <div dangerouslySetInnerHTML={{ __html: result }} />;
  }

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="sm:max-w-3xl bg-cyber-panel border-cyber-border p-0 gap-0">
        {/* Header */}
        <DialogHeader className="p-6 pb-4 border-b border-cyber-border">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyber-cyan/10">
              <Fingerprint className="h-5 w-5 text-cyber-cyan" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold">Create Pattern</DialogTitle>
              <p className="text-sm text-muted-foreground mt-0.5">
                Step {step} of 3 — {step === 1 ? "Choose method" : step === 2 ? "Configure" : "Review & Save"}
              </p>
            </div>
          </div>
          
          {/* Step indicator */}
          <div className="flex items-center justify-center gap-2 mt-4">
            {[1, 2, 3].map((s) => (
              <div key={s} className="flex items-center gap-2">
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold transition-colors",
                  step === s ? "bg-cyber-cyan text-cyber-dark" : 
                  step > s ? "bg-cyber-cyan/20 text-cyber-cyan" : "bg-cyber-border text-muted-foreground"
                )}>
                  {step > s ? <CheckCircle className="h-4 w-4" /> : s}
                </div>
                {s < 3 && <div className={cn("w-12 h-0.5 transition-colors", step > s ? "bg-cyber-cyan" : "bg-cyber-border")} />}
              </div>
            ))}
          </div>
        </DialogHeader>

        {/* Content */}
        <div className="p-6 min-h-[400px] max-h-[60vh] overflow-y-auto">
          <AnimatePresence mode="wait">
            {/* Step 1: Choose Method */}
            {step === 1 && (
              <motion.div 
                key="step1" 
                initial={{ opacity: 0, x: -20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-4"
              >
                <p className="text-sm text-muted-foreground">Choose how you want to create your pattern:</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Manual Option */}
                  <button
                    onClick={() => setMethod("manual")}
                    className={cn(
                      "p-6 rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyber-cyan",
                      method === "manual"
                        ? "border-cyber-cyan bg-cyber-cyan/5 shadow-[0_0_20px_rgba(0,240,255,0.1)]"
                        : "border-cyber-border hover:border-cyber-cyan/40 hover:bg-cyber-dark/50"
                    )}
                  >
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-blue-500/10">
                      <Code className="h-6 w-6 text-blue-400" />
                    </div>
                    <h3 className="font-semibold text-lg mb-2">Manual</h3>
                    <p className="text-sm text-muted-foreground">
                      Write your own regex pattern. Best for custom detection rules and advanced users.
                    </p>
                  </button>

                  {/* AI Option */}
                  <button
                    onClick={() => setMethod("ai")}
                    className={cn(
                      "p-6 rounded-xl border-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyber-cyan",
                      method === "ai"
                        ? "border-cyber-cyan bg-cyber-cyan/5 shadow-[0_0_20px_rgba(0,240,255,0.1)]"
                        : "border-cyber-border hover:border-cyber-cyan/40 hover:bg-cyber-dark/50"
                    )}
                  >
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-4 bg-purple-500/10">
                      <Sparkles className="h-6 w-6 text-purple-400" />
                    </div>
                    <h3 className="font-semibold text-lg mb-2">AI Generated</h3>
                    <p className="text-sm text-muted-foreground">
                      Describe what you want to detect in natural language. AI will generate the regex for you.
                    </p>
                  </button>
                </div>
              </motion.div>
            )}

            {/* Step 2: Configure */}
            {step === 2 && (
              <motion.div 
                key="step2" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                {/* Method Badge */}
                <div className="flex items-center gap-3 p-3 rounded-lg bg-cyber-dark/50 border border-cyber-border">
                  <div className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center",
                    method === "manual" ? "bg-blue-500/10" : "bg-purple-500/10"
                  )}>
                    {method === "manual" ? <Code className="h-4 w-4 text-blue-400" /> : <Sparkles className="h-4 w-4 text-purple-400" />}
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Creation Method</p>
                    <p className="font-semibold text-sm">{method === "manual" ? "Manual" : "AI Generated"}</p>
                  </div>
                </div>

                {/* AI: Description Input */}
                {method === "ai" && (
                  <div className="space-y-2 p-4 rounded-xl border border-cyber-border bg-cyber-dark/30">
                    <Label className="text-sm font-medium">Describe what you want to detect</Label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="e.g. Visa credit card numbers, AWS access keys, email addresses..."
                      className="w-full h-20 px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50 transition-colors resize-none"
                    />
                    <Button
                      onClick={handleGenerate}
                      disabled={!description.trim() || generating}
                      leftIcon={generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      className="w-full"
                    >
                      {generating ? "Generating..." : "Generate Regex"}
                    </Button>

                    {/* Ollama Error */}
                    {ollamaError && (
                      <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 mt-3">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-xs text-amber-400">{ollamaError}</p>
                            <button
                              onClick={() => { setMethod("manual"); setOllamaError(null); }}
                              className="text-xs text-cyber-cyan hover:underline mt-1"
                            >
                              Switch to Manual mode →
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Generated Results */}
                    {generated && (
                      <motion.div
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="space-y-3 mt-3 p-3 rounded-lg bg-cyber-dark/50 border border-cyber-border"
                      >
                        <div className="flex items-center gap-2 text-green-400">
                          <CheckCircle2 className="h-4 w-4" />
                          <span className="text-sm font-medium">Regex Generated</span>
                        </div>
                        {generated.explanation && (
                          <p className="text-xs text-muted-foreground">{generated.explanation}</p>
                        )}
                        {generated.examples?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {generated.examples.slice(0, 3).map((ex, i) => (
                              <code key={i} className="px-2 py-0.5 rounded bg-cyber-dark border border-cyber-border text-xs font-mono text-cyber-cyan">
                                {ex}
                              </code>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </div>
                )}

                {/* Pattern Name */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium text-muted-foreground">Pattern Name <span className="text-red-400">*</span></Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Credit Card - Visa"
                    className="bg-cyber-dark border-cyber-border focus:border-cyber-cyan/50"
                  />
                </div>

                {/* Regex Pattern */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium text-muted-foreground">Regex Pattern <span className="text-red-400">*</span></Label>
                  <div className="relative">
                    <Regex className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      value={regex}
                      onChange={(e) => setRegex(e.target.value)}
                      placeholder={method === "manual" ? `e.g. \\b4[0-9]{12}(?:[0-9]{3})?\\b` : "Generated regex will appear here..."}
                      className={cn(
                        "pl-10 bg-cyber-dark border-cyber-border font-mono text-sm focus:border-cyber-cyan/50",
                        regexError ? "border-red-500" : regex && !regexError ? "border-green-500" : ""
                      )}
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

                {/* Severity & Category */}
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

                {/* Test Section */}
                <div className="border-t border-cyber-border pt-4 space-y-3">
                  <Label className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                    <Search className="h-4 w-4" />
                    Test Pattern
                  </Label>
                  <textarea
                    value={testText}
                    onChange={(e) => { setTestText(e.target.value); setTestResult(null); }}
                    placeholder="Paste sample text here to test your regex..."
                    className="w-full h-24 px-3 py-2 rounded-lg bg-cyber-dark border border-cyber-border text-sm focus:outline-none focus:border-cyber-cyan/50 transition-colors resize-none"
                  />
                  <Button
                    onClick={handleTest}
                    disabled={!regex.trim() || !testText.trim() || testing}
                    variant="secondary"
                    leftIcon={testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  >
                    {testing ? "Testing..." : "Test Regex"}
                  </Button>

                  {/* Test Results */}
                  {testResult && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="p-3 rounded-lg bg-cyber-dark border border-cyber-border"
                    >
                      {testResult.match_count > 0 ? (
                        <>
                          <p className="text-sm text-green-400 mb-2">
                            Found {testResult.match_count} match{testResult.match_count !== 1 ? "es" : ""}
                          </p>
                          <div className="text-sm font-mono whitespace-pre-wrap break-all">
                            {renderHighlightedText()}
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-amber-400">No matches found</p>
                      )}
                    </motion.div>
                  )}
                </div>
              </motion.div>
            )}

            {/* Step 3: Review & Save */}
            {step === 3 && (
              <motion.div 
                key="step3" 
                initial={{ opacity: 0, x: 20 }} 
                animate={{ opacity: 1, x: 0 }} 
                exit={{ opacity: 0, x: -20 }}
                className="space-y-5"
              >
                {/* Summary Card */}
                <div className="p-5 rounded-xl border border-cyber-border bg-cyber-dark/50 space-y-4">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-400" />
                    Pattern Summary
                  </h3>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Name</p>
                      <p className="text-sm font-medium">{name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Method</p>
                      <p className="text-sm font-medium capitalize">{method}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Severity</p>
                      <Badge
                        className="text-[10px] mt-1"
                        style={{
                          backgroundColor: `${SEVERITY_CONFIG[severity as keyof typeof SEVERITY_CONFIG]?.color}20`,
                          color: SEVERITY_CONFIG[severity as keyof typeof SEVERITY_CONFIG]?.color,
                        }}
                      >
                        {severity}
                      </Badge>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Category</p>
                      <p className="text-sm font-medium">{CATEGORIES[category]?.label ?? category}</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground mb-1">Regex Pattern</p>
                    <code className="block p-2 rounded-lg bg-cyber-black border border-cyber-border font-mono text-xs break-all">
                      {regex}
                    </code>
                  </div>

                  {testResult && (
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">Test Results</p>
                      <p className={cn("text-sm", testResult.match_count > 0 ? "text-green-400" : "text-amber-400")}>
                        {testResult.match_count > 0 
                          ? `✓ ${testResult.match_count} match${testResult.match_count !== 1 ? "es" : ""} found in test`
                          : "⚠ No matches found in test"
                        }
                      </p>
                    </div>
                  )}
                </div>

                <p className="text-sm text-muted-foreground text-center">
                  Review your pattern above. Click Save to add it to your detection patterns.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-cyber-border bg-cyber-dark/50 flex gap-3">
          {step > 1 && (
            <Button variant="secondary" onClick={handleBack} leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Back
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          {step < 3 ? (
            <Button 
              onClick={handleNext}
              disabled={step === 1 ? !method : !canSave}
              leftIcon={<ArrowRight className="h-4 w-4" />}
            >
              Next
            </Button>
          ) : (
            <Button
              onClick={handleSave}
              disabled={!canSave || saving}
              leftIcon={saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            >
              {saving ? "Saving..." : "Save Pattern"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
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
      const delToken = await getValidToken();
      const delHeaders: Record<string, string> = {};
      if (delToken) delHeaders["Authorization"] = `Bearer ${delToken}`;
      const res = await fetch(`/api/config/patterns/${encodeURIComponent(deleteTarget)}`, {
        method: "DELETE",
        headers: delHeaders,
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
                Create Pattern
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
                        onDelete={isAdmin ? setDeleteTarget : () => {}}
                      />
                    ))}
                  </div>
                </motion.div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-16">
            <Fingerprint className="h-12 w-12 mx-auto mb-4 text-muted-foreground/30" />
            <p className="text-muted-foreground">No patterns found</p>
            {(searchQuery || filterSeverity || filterCategory) && (
              <button
                onClick={() => { setSearchQuery(""); setFilterSeverity(null); setFilterCategory(null); }}
                className="text-cyber-cyan hover:underline mt-2"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Add Pattern Modal */}
      <AddPatternModal
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAdded={handleAdded}
      />

      {/* Delete Confirmation */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => !deleting && setDeleteTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-sm bg-cyber-panel border border-cyber-border rounded-xl p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 rounded-lg bg-red-500/10">
                  <AlertTriangle className="h-5 w-5 text-red-400" />
                </div>
                <h2 className="text-lg font-bold">Delete Pattern?</h2>
              </div>
              <p className="text-sm text-muted-foreground mb-6">
                Are you sure you want to delete <strong>{deleteTarget}</strong>? This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => setDeleteTarget(null)}
                  disabled={deleting}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={handleDelete}
                  disabled={deleting}
                  leftIcon={deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                >
                  {deleting ? "Deleting..." : "Delete"}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
