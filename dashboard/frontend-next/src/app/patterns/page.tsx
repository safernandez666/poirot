"use client";

import { useState, useCallback } from "react";
import { useConfigPatterns } from "@/hooks/use-api";
import type { PatternConfig } from "@/types";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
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
import {
  Fingerprint,
  RotateCcw,
  CreditCard,
  Key,
  User,
  Server,
  Shield,
  Circle,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";

// ─── Config ──────────────────────────────────────────────────────────────────

const CATEGORY_ORDER = ["PCI", "CREDENTIALS", "PII", "INFRA", "CRYPTO", "OTHER"];
const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];

const CATEGORY_META: Record<string, {
  label: string;
  icon: React.ElementType;
  badgeClass: string;
  headerClass: string;
}> = {
  PCI:         { label: "PCI — Payment Card Industry",         icon: CreditCard, badgeClass: "bg-red-50 text-red-700 border-red-200",    headerClass: "text-red-700" },
  CREDENTIALS: { label: "Credentials",                         icon: Key,        badgeClass: "bg-orange-50 text-orange-700 border-orange-200", headerClass: "text-orange-700" },
  PII:         { label: "PII — Personally Identifiable Info",  icon: User,       badgeClass: "bg-purple-50 text-purple-700 border-purple-200", headerClass: "text-purple-700" },
  INFRA:       { label: "Infrastructure",                      icon: Server,     badgeClass: "bg-blue-50 text-blue-700 border-blue-200",   headerClass: "text-blue-700" },
  CRYPTO:      { label: "Crypto & Wallets",                    icon: Shield,     badgeClass: "bg-yellow-50 text-yellow-700 border-yellow-200", headerClass: "text-yellow-700" },
  OTHER:       { label: "Other",                               icon: Circle,     badgeClass: "bg-gray-50 text-gray-700 border-gray-200",   headerClass: "text-gray-600" },
};

function severityVariant(s: string) {
  switch (s) {
    case "CRITICAL": return "critical" as const;
    case "HIGH":     return "high" as const;
    case "MEDIUM":   return "medium" as const;
    default:         return "low" as const;
  }
}

// ─── Regex validator ──────────────────────────────────────────────────────────

function validateRegex(pattern: string): string | null {
  if (!pattern) return null;
  try {
    new RegExp(pattern);
    return null; // valid
  } catch (e: unknown) {
    return e instanceof Error ? e.message : "Invalid regex";
  }
}

// ─── Add Pattern Dialog ───────────────────────────────────────────────────────

interface AddPatternDialogProps {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}

function AddPatternDialog({ open, onClose, onAdded }: AddPatternDialogProps) {
  const [name, setName]         = useState("");
  const [regex, setRegex]       = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [category, setCategory] = useState("OTHER");
  const [testStr, setTestStr]   = useState("");
  const [saving, setSaving]     = useState(false);

  const regexError = validateRegex(regex);

  // Test regex against sample string
  let testResult: "match" | "no-match" | "empty" | "invalid" = "empty";
  if (regex && !regexError) {
    if (!testStr) {
      testResult = "empty";
    } else {
      try {
        testResult = new RegExp(regex).test(testStr) ? "match" : "no-match";
      } catch {
        testResult = "invalid";
      }
    }
  } else if (regexError) {
    testResult = "invalid";
  }

  function reset() {
    setName(""); setRegex(""); setSeverity("MEDIUM"); setCategory("OTHER"); setTestStr("");
  }

  function handleClose() {
    reset();
    onClose();
  }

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
      if (!res.ok) throw new Error(data.error || "Failed");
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
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4" />
            Add Pattern
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="p-name">Name</Label>
            <Input
              id="p-name"
              placeholder="e.g. Credit Card - Visa"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {/* Regex */}
          <div className="space-y-1.5">
            <Label htmlFor="p-regex">Regex</Label>
            <Input
              id="p-regex"
              placeholder={`e.g. \\b4[0-9]{12}(?:[0-9]{3})?\\b`}
              value={regex}
              onChange={(e) => setRegex(e.target.value)}
              className={regexError ? "border-red-500 focus-visible:ring-red-500" : regex && !regexError ? "border-green-500 focus-visible:ring-green-500" : ""}
              spellCheck={false}
            />
            {regexError ? (
              <p className="text-xs text-red-600 flex items-center gap-1">
                <XCircle className="h-3 w-3 shrink-0" />
                {regexError}
              </p>
            ) : regex ? (
              <p className="text-xs text-green-600 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                Valid regex
              </p>
            ) : null}
          </div>

          {/* Test string */}
          <div className="space-y-1.5">
            <Label htmlFor="p-test">Test string <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <Input
              id="p-test"
              placeholder="Paste a sample value to test the regex"
              value={testStr}
              onChange={(e) => setTestStr(e.target.value)}
              spellCheck={false}
            />
            {testStr && testResult === "match" && (
              <p className="text-xs text-green-600 flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3 shrink-0" />
                Match found
              </p>
            )}
            {testStr && testResult === "no-match" && (
              <p className="text-xs text-amber-600 flex items-center gap-1">
                <XCircle className="h-3 w-3 shrink-0" />
                No match
              </p>
            )}
          </div>

          {/* Severity + Category */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Severity</Label>
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((s) => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_ORDER.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={!canSave || saving} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add Pattern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── CategorySection ──────────────────────────────────────────────────────────

interface CategorySectionProps {
  category: string;
  patterns: PatternConfig[];
  onDelete: (name: string) => void;
}

function CategorySection({ category, patterns, onDelete }: CategorySectionProps) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.OTHER;
  const Icon = meta.icon;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{meta.label}</span>
        <span className="text-xs font-normal text-muted-foreground ml-1">
          {patterns.length} pattern{patterns.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="rounded-lg border overflow-hidden">
        {patterns.map((p, i) => (
          <div
            key={p.name}
            className={`flex items-start gap-3 px-4 py-2.5 ${
              i < patterns.length - 1 ? "border-b" : ""
            } ${i % 2 === 0 ? "bg-muted/30" : "bg-background"}`}
          >
            <div className="pt-0.5 shrink-0">
              <Badge variant={severityVariant(p.severity)} className="text-xs">
                {p.severity}
              </Badge>
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium leading-snug">{p.name}</p>
              <code className="text-xs text-muted-foreground font-mono truncate block mt-0.5">
                {p.regex}
              </code>
            </div>

            <span className={`shrink-0 self-center inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
              {category}
            </span>

            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-red-600"
              onClick={() => onDelete(p.name)}
              title="Delete pattern"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PatternsPage() {
  const { data, loading, refetch } = useConfigPatterns();
  const [patterns, setPatterns]   = useState<PatternConfig[] | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Sync from API into local state
  if (data?.patterns && patterns === null) {
    setPatterns(data.patterns);
  }

  const allPatterns: PatternConfig[] = patterns ?? data?.patterns ?? [];

  // Group by category
  const grouped = CATEGORY_ORDER.reduce<Record<string, PatternConfig[]>>((acc, cat) => {
    const items = allPatterns.filter((p) => (p.category || "OTHER") === cat);
    if (items.length > 0) acc[cat] = items;
    return acc;
  }, {});
  const unknownCats = allPatterns.filter((p) => !CATEGORY_ORDER.includes(p.category || "OTHER"));
  if (unknownCats.length > 0) {
    grouped["OTHER"] = [...(grouped["OTHER"] ?? []), ...unknownCats.map((p) => ({ ...p, category: "OTHER" }))];
  }

  const totalByCategory = Object.entries(grouped).map(([cat, ps]) => ({ cat, count: ps.length }));

  const handleAdded = useCallback(() => {
    setPatterns(null);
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
      setPatterns((prev) => (prev ?? []).filter((p) => p.name !== deleteTarget));
      toast.success(`Pattern "${deleteTarget}" deleted`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Failed to delete");
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Patterns</h1>
          <p className="text-muted-foreground text-sm">Sensitive data patterns loaded from fingerprint.yml</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => { setPatterns(null); refetch(); }} title="Refresh">
            <RotateCcw className="h-4 w-4" />
          </Button>
          <Button size="sm" className="gap-2" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Pattern
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Fingerprint className="h-5 w-5" />
            Configured Patterns
            <span className="text-base font-normal text-muted-foreground ml-1">
              — {data?.total ?? 0} total
            </span>
          </CardTitle>

          {!loading && totalByCategory.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {totalByCategory.map(({ cat, count }) => {
                const meta = CATEGORY_META[cat] ?? CATEGORY_META.OTHER;
                return (
                  <span
                    key={cat}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                  >
                    {count} {cat}
                  </span>
                );
              })}
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-6">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-32" />
              <Skeleton className="h-24" />
              <Skeleton className="h-20" />
            </div>
          ) : allPatterns.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
              No patterns found — check that fingerprint.yml is mounted correctly
            </div>
          ) : (
            Object.entries(grouped).map(([cat, ps]) => (
              <CategorySection
                key={cat}
                category={cat}
                patterns={ps}
                onDelete={(name) => setDeleteTarget(name)}
              />
            ))
          )}
        </CardContent>
      </Card>

      <AddPatternDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onAdded={handleAdded}
      />

      {/* Delete confirmation dialog */}
      <Dialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete pattern?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">&ldquo;{deleteTarget}&rdquo;</span> will be
            permanently removed from fingerprint.yml. Existing alerts for this pattern will not be affected.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deleting}
              className="gap-2"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
