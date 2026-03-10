---
name: ui-component-generator
description: Generate new UI components following Poirot's design system. Use when creating new components, cards, modals, tables, or page sections. Outputs production-ready TSX with shadcn/ui, Tailwind, Framer Motion, and cyber dark theme.
---

# UI Component Generator (Poirot)

Generate production-ready React components that match Poirot's design system.

## When to Activate

- Creating a new component (card, modal, table, chart, form)
- Building a new page section
- Implementing a UI design from a description or mockup

## Design System Context

### Tech Stack
- Next.js 14 App Router ("use client" for interactive components)
- shadcn/ui components (Card, Badge, Button, Dialog, Select, Input, Label, Skeleton, Tabs)
- Tailwind CSS with custom cyber theme
- Framer Motion for animations
- Lucide React for icons
- Recharts for charts
- Sonner for toast notifications

### Color Palette
```
Background:    bg-cyber-black (#0a0a1a), bg-cyber-dark (#111827)
Borders:       border-cyber-border (#1f2937)
Accent:        text-cyber-cyan (#00f0ff), bg-cyber-cyan/20
Panel:         bg-cyber-panel (#1a1a2e)
Severity:
  CRITICAL:    red-500 (#ef4444)
  HIGH:        orange-500 (#f97316)
  MEDIUM:      yellow-500 (#eab308)
  LOW:         blue-500 (#3b82f6)
Muted:         text-muted-foreground
```

### Glow Effects
```typescript
// Card glow on hover
className="hover:border-cyber-cyan/40 transition-all duration-300"

// Background glow
<div className="absolute -right-10 -top-10 w-32 h-32 rounded-full blur-3xl opacity-15"
     style={{ backgroundColor: accentColor }} />

// Text glow
className="text-cyber-cyan drop-shadow-[0_0_8px_rgba(0,240,255,0.5)]"
```

### Animation Patterns
```typescript
import { motion, AnimatePresence } from "framer-motion";

// List item entrance
<motion.div
  initial={{ opacity: 0, y: 20 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ delay: index * 0.04 }}
>

// Page section entrance
<motion.div
  initial={{ opacity: 0, y: 20 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ delay: 0.1 }}
>

// Exit animation
<AnimatePresence mode="wait">
  {show && <motion.div exit={{ opacity: 0, scale: 0.95 }} />}
</AnimatePresence>
```

## Component Template

```typescript
"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { IconName } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface ComponentProps {
  // Define props with TypeScript interfaces
}

export function ComponentName({ ...props }: ComponentProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <Card className="bg-cyber-dark border-cyber-border hover:border-cyber-cyan/40 transition-all duration-300">
        <CardContent className="p-4">
          {/* Content */}
        </CardContent>
      </Card>
    </motion.div>
  );
}

// Loading skeleton
export function ComponentNameSkeleton() {
  return (
    <Card className="bg-cyber-dark border-cyber-border">
      <CardContent className="p-4">
        <Skeleton className="h-6 w-1/3 mb-2" />
        <Skeleton className="h-4 w-full" />
      </CardContent>
    </Card>
  );
}
```

## Required Patterns

1. **Always include loading skeleton** — every component needs a Skeleton variant
2. **Auth-aware fetch** — use `getValidToken()` from `@/lib/keycloak` for API calls
3. **Toast for feedback** — `import { toast } from "sonner"` for success/error messages
4. **TypeScript interfaces** — no `any` types, define all props and API responses
5. **Responsive** — mobile-first, test at 375px and 1440px
6. **Accessible** — `focus-visible:ring-2`, semantic HTML, aria labels
7. **Touch targets** — minimum 44x44px for interactive elements

## Output Format

When generating a component, provide:
1. The complete TSX file
2. Any new types needed (add to `src/types/index.ts`)
3. Any new API functions needed (add to `src/hooks/use-api.ts`)
4. Usage example showing how to import and use it
