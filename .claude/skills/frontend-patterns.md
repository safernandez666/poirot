---
name: frontend-patterns
description: Use this skill when building React components, managing state, fetching data, optimizing performance, or implementing UI patterns. Adapted for Poirot (Next.js 14, shadcn/ui, Tailwind CSS, Recharts).
---

# Frontend Development Patterns (Poirot)

Modern frontend patterns for React, Next.js, and performant user interfaces. Adapted for the Poirot DSPM dashboard.

## When to Activate

- Building React components (composition, props, rendering)
- Managing state (useState, useEffect, useRef, custom hooks)
- Implementing data fetching (useApi hook, SSE)
- Optimizing performance (memoization, skeleton loading, lazy rendering)
- Working with forms (validation, controlled inputs)
- Building accessible, responsive UI with shadcn/ui + Tailwind

## Poirot-Specific Patterns

### Data Fetching with useApi Hook

```typescript
// Always use the useApi hook from src/hooks/use-api.ts
import { useApi } from "@/hooks/use-api";

// Basic usage
const { data, loading, error, refetch } = useApi<AlertsResponse>("/api/alerts");

// Conditional fetching
const { data: comparison } = useScanCompare(beforeId, afterId);
```

### Auth-Aware API Calls

```typescript
import { getValidToken } from "@/lib/keycloak";

// For non-hook API calls, always include auth token
export async function fetchOllamaModels(url?: string) {
  const token = await getValidToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/ollama/models`, {
    method: "POST",
    headers,
    body: JSON.stringify(url ? { url } : {}),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `API error: ${res.status}`);
  }
  return res.json();
}
```

### SSE for Real-Time Scan Progress

```typescript
// Use EventSource for scan progress streaming
const eventSource = new EventSource(`${API_BASE}/scanner/stream?scan_id=${scanId}`);
eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);
  // data.type: 'scanning', 'finding', 'done', 'error'
  // data.timestamp: ISO 8601 timestamp
};
```

## Component Patterns

### shadcn/ui Component Usage

```typescript
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Loading state with Skeleton
{loading ? (
  <Skeleton className="h-8 w-full" />
) : (
  <CardContent>{data}</CardContent>
)}
```

### IntegrationCard Pattern (Settings)

```typescript
<IntegrationCard
  title="AI Provider"
  icon={Bot}
  iconColor="#00f0ff"
  description="AI-powered report generation"
  enabled={config.enabled}
  statusInfo={status}
  onToggle={() => setConfig(p => ({ ...p, enabled: !p.enabled }))}
>
  <div className="space-y-4">
    {/* Card content */}
  </div>
</IntegrationCard>
```

### Prevent Flicker on Data Load

```typescript
// Always defer rendering until data is available
const isReady = !loading && data !== undefined && Object.keys(data).length > 0;

return isReady ? (
  <Chart data={data} />
) : (
  <Skeleton className="h-64 w-full" />
);
```

## Custom Hooks

### State with Ref for Persistence

```typescript
// Use ref to prevent re-render overwrites
const [status, setStatus] = useState<StatusInfo | undefined>();
const testedRef = useRef(false);

const handleTest = async () => {
  const result = await testConnection();
  setStatus({ status: "connected", message: "OK" });
  testedRef.current = true;
};

// In useEffect, respect the tested flag
useEffect(() => {
  if (data && !testedRef.current) {
    setStatus(data.status === "connected" ? connectedInfo : warningInfo);
  }
}, [data]);
```

### Debounce Hook

```typescript
export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}
```

## Styling Patterns (Tailwind + Cyber Theme)

```typescript
// Consistent dark cyber theme
className="bg-cyber-dark border-cyber-border text-sm h-8"

// Status colors
const statusColors = {
  CRITICAL: "bg-red-500/20 text-red-400",
  HIGH: "bg-orange-500/20 text-orange-400",
  MEDIUM: "bg-yellow-500/20 text-yellow-400",
  LOW: "bg-blue-500/20 text-blue-400",
};

// Animated list items with Framer Motion
<motion.div
  initial={{ opacity: 0, x: -10 }}
  animate={{ opacity: 1, x: 0 }}
  transition={{ delay: Math.min(index * 0.02, 0.5) }}
>
```

## Performance Optimization

### Memoization

```typescript
// useMemo for expensive computations
const sortedAlerts = useMemo(() =>
  alerts.sort((a, b) => b.count - a.count),
[alerts]);

// useCallback for functions passed to children
const handleSearch = useCallback((query: string) => {
  setSearchQuery(query);
}, []);

// React.memo for pure components
export const AlertCard = React.memo<AlertCardProps>(({ alert }) => (
  <Card>{alert.pattern_name}</Card>
));
```

### Avoid Common Mistakes

```typescript
// BAD: useState callback for derived state
const [filtered, setFiltered] = useState(items.filter(x => x.active));

// GOOD: useMemo for derived state
const filtered = useMemo(() => items.filter(x => x.active), [items]);

// BAD: Missing dependency in useEffect
useEffect(() => { fetchData(id) }, []); // Missing id

// GOOD: Include all dependencies
useEffect(() => { fetchData(id) }, [id]);
```

## Recharts Patterns

```typescript
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

<ResponsiveContainer width="100%" height={300}>
  <BarChart data={chartData}>
    <XAxis dataKey="name" stroke="#666" fontSize={12} />
    <YAxis stroke="#666" fontSize={12} />
    <Tooltip contentStyle={{ backgroundColor: "#1a1a2e", border: "1px solid #333" }} />
    <Bar dataKey="count" fill="#00f0ff" radius={[4, 4, 0, 0]} />
  </BarChart>
</ResponsiveContainer>
```

## Pre-Commit Checklist

- [ ] No `any` types — use proper TypeScript interfaces
- [ ] Loading states with Skeleton components
- [ ] Error handling for all API calls
- [ ] Auth token included in manual fetch calls
- [ ] No console.log left in production code
- [ ] Responsive design tested (mobile + desktop)
- [ ] Dark theme consistent (cyber-dark, cyber-border colors)
- [ ] Animations smooth (Framer Motion with reasonable delays)

**Remember:** Keep components focused. One component, one responsibility. Use composition over complexity.
