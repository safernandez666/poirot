---
name: ui-page-builder
description: Create complete new pages for the Poirot dashboard. Use when building a new page from scratch with data fetching, loading states, filters, and the standard Poirot layout. Outputs a full page.tsx file.
---

# Page Builder (Poirot)

Create complete, production-ready pages for the Poirot DSPM dashboard.

## When to Activate

- Building a new page from scratch
- Major redesign of an existing page
- Adding a new section to the dashboard

## Page Structure

Every Poirot page follows this structure:

```
src/app/{page-name}/page.tsx
```

### Standard Page Template

```typescript
"use client";

import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { PageIcon, Search, Filter } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/components/auth-provider";
import { toast } from "sonner";
import type { DataType } from "@/types";

// ============================================================================
// CONSTANTS
// ============================================================================

const FILTERS = { /* ... */ };

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

function DataCard({ item, index }: { item: DataType; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.5) }}
    >
      <Card className="bg-cyber-dark border-cyber-border hover:border-cyber-cyan/40 transition-all duration-300">
        <CardContent className="p-4">
          {/* Card content */}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function DataCardSkeleton() {
  return (
    <Card className="bg-cyber-dark border-cyber-border">
      <CardContent className="p-4">
        <Skeleton className="h-5 w-1/3 mb-3" />
        <Skeleton className="h-4 w-full mb-2" />
        <Skeleton className="h-4 w-2/3" />
      </CardContent>
    </Card>
  );
}

// ============================================================================
// MAIN PAGE
// ============================================================================

export default function PageName() {
  const { isAdmin } = useAuth();

  // ── Data fetching ────────────────────────────────────────────────────
  const { data, loading, error, refetch } = useApi<DataType[]>("/api/endpoint");

  // ── Local state ──────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [filterValue, setFilterValue] = useState("all");

  // ── Derived state ────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    if (!data) return [];
    return data
      .filter(item => filterValue === "all" || item.type === filterValue)
      .filter(item =>
        searchQuery === "" ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase())
      );
  }, [data, searchQuery, filterValue]);

  // ── Stats ────────────────────────────────────────────────────────────
  const stats = useMemo(() => ({
    total: data?.length ?? 0,
    filtered: filtered.length,
  }), [data, filtered]);

  // ── Render ───────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <PageIcon className="h-5 w-5 text-cyber-cyan" />
            Page Title
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Description of what this page shows
          </p>
        </div>
        {isAdmin && (
          <Button size="sm" className="bg-cyber-cyan/20 text-cyber-cyan hover:bg-cyber-cyan/30">
            Action Button
          </Button>
        )}
      </motion.div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))
        ) : (
          <>
            <StatCard label="Total" value={stats.total} color="#00f0ff" />
            {/* More stat cards */}
          </>
        )}
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-cyber-dark border-cyber-border h-9"
          />
        </div>
        <Select value={filterValue} onValueChange={setFilterValue}>
          <SelectTrigger className="w-full sm:w-40 bg-cyber-dark border-cyber-border h-9">
            <Filter className="h-3.5 w-3.5 mr-2 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            {/* Filter options */}
          </SelectContent>
        </Select>
      </div>

      {/* Content Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <DataCardSkeleton key={i} />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <PageIcon className="h-12 w-12 mx-auto mb-4 opacity-30" />
          <p className="text-lg font-medium">No results found</p>
          <p className="text-sm mt-1">Try adjusting your search or filters</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item, index) => (
            <DataCard key={item.id} item={item} index={index} />
          ))}
        </div>
      )}
    </div>
  );
}
```

## Page Checklist

- [ ] "use client" directive at top
- [ ] Data fetching with `useApi` hook
- [ ] Loading state with Skeleton components
- [ ] Empty state with icon + message
- [ ] Error handling with toast
- [ ] Search/filter with `useMemo` (not useState for derived data)
- [ ] Responsive grid (1 col mobile → 2-3 cols desktop)
- [ ] Page header with icon + description
- [ ] Auth check for admin actions (`useAuth`)
- [ ] Framer Motion entrance animations
- [ ] TypeScript interfaces for all data types
- [ ] Consistent cyber dark theme styling

## API Integration

```typescript
// Add new hooks to src/hooks/use-api.ts
export function useNewEndpoint() {
  return useApi<ResponseType>(`${API_BASE}/new-endpoint`);
}

// For mutations, use fetcher directly
export async function createItem(data: CreateItemParams) {
  return fetcher<ItemResponse>(`${API_BASE}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
```

## File Organization

- Page component: `src/app/{name}/page.tsx`
- Shared components: `src/components/{name}.tsx`
- Types: `src/types/index.ts`
- API hooks: `src/hooks/use-api.ts`
