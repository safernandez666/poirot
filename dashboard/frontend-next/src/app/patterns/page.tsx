"use client";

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
import {
  Fingerprint,
  RotateCcw,
  CreditCard,
  Key,
  User,
  Server,
  Shield,
  Circle,
} from "lucide-react";

// ─── Config ──────────────────────────────────────────────────────────────────

const CATEGORY_ORDER = ["PCI", "CREDENTIALS", "PII", "INFRA", "CRYPTO", "OTHER"];

const CATEGORY_META: Record<string, {
  label: string;
  icon: React.ElementType;
  badgeClass: string;
  headerClass: string;
}> = {
  PCI: {
    label: "PCI — Payment Card Industry",
    icon: CreditCard,
    badgeClass: "bg-red-50 text-red-700 border-red-200",
    headerClass: "text-red-700",
  },
  CREDENTIALS: {
    label: "Credentials",
    icon: Key,
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
    headerClass: "text-orange-700",
  },
  PII: {
    label: "PII — Personally Identifiable Information",
    icon: User,
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    headerClass: "text-purple-700",
  },
  INFRA: {
    label: "Infrastructure",
    icon: Server,
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    headerClass: "text-blue-700",
  },
  CRYPTO: {
    label: "Crypto & Wallets",
    icon: Shield,
    badgeClass: "bg-yellow-50 text-yellow-700 border-yellow-200",
    headerClass: "text-yellow-700",
  },
  OTHER: {
    label: "Other",
    icon: Circle,
    badgeClass: "bg-gray-50 text-gray-700 border-gray-200",
    headerClass: "text-gray-600",
  },
};

function severityVariant(s: string) {
  switch (s) {
    case "CRITICAL": return "critical" as const;
    case "HIGH":     return "high" as const;
    case "MEDIUM":   return "medium" as const;
    default:         return "low" as const;
  }
}

// ─── CategorySection ─────────────────────────────────────────────────────────

function CategorySection({ category, patterns }: { category: string; patterns: PatternConfig[] }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.OTHER;
  const Icon = meta.icon;

  return (
    <div className="space-y-2">
      {/* Category header */}
      <div className="flex items-center gap-2 text-foreground">
        <Icon className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{meta.label}</span>
        <span className="text-xs font-normal text-muted-foreground ml-1">
          {patterns.length} pattern{patterns.length !== 1 ? "s" : ""}
        </span>
      </div>

      {/* Pattern rows */}
      <div className="rounded-lg border overflow-hidden">
        {patterns.map((p, i) => (
          <div
            key={p.name}
            className={`flex items-start gap-3 px-4 py-2.5 ${
              i < patterns.length - 1 ? "border-b" : ""
            } ${i % 2 === 0 ? "bg-muted/30" : "bg-background"}`}
          >
            {/* Severity */}
            <div className="pt-0.5 shrink-0">
              <Badge variant={severityVariant(p.severity)} className="text-xs">
                {p.severity}
              </Badge>
            </div>

            {/* Name + regex */}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium leading-snug">{p.name}</p>
              <code className="text-xs text-muted-foreground font-mono truncate block mt-0.5">
                {p.regex}
              </code>
            </div>

            {/* Category pill */}
            <span
              className={`shrink-0 self-center inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
            >
              {category}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function PatternsPage() {
  const { data, loading, refetch } = useConfigPatterns();
  const patterns: PatternConfig[] = data?.patterns ?? [];

  // Group by category in defined order
  const grouped = CATEGORY_ORDER.reduce<Record<string, PatternConfig[]>>((acc, cat) => {
    const items = patterns.filter((p) => (p.category || "OTHER") === cat);
    if (items.length > 0) acc[cat] = items;
    return acc;
  }, {});

  // Any categories not in the order list go to OTHER
  const unknownCats = patterns
    .filter((p) => !CATEGORY_ORDER.includes(p.category || "OTHER"))
    .map((p) => ({ ...p, category: "OTHER" }));
  if (unknownCats.length > 0) {
    grouped["OTHER"] = [...(grouped["OTHER"] ?? []), ...unknownCats];
  }

  const totalByCategory = Object.entries(grouped).map(([cat, ps]) => ({
    cat,
    count: ps.length,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Patterns</h1>
          <p className="text-muted-foreground text-sm">
            Sensitive data patterns loaded from fingerprint.yml
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} title="Refresh">
          <RotateCcw className="h-4 w-4" />
        </Button>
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

          {/* Category summary chips */}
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
          ) : patterns.length === 0 ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground text-sm">
              No patterns found — check that fingerprint.yml is mounted correctly
            </div>
          ) : (
            Object.entries(grouped).map(([cat, ps]) => (
              <CategorySection key={cat} category={cat} patterns={ps} />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
