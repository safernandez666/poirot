---
name: ui-responsive-design
description: Adapt Poirot UI for responsive layouts. Use when making pages mobile-friendly, fixing layout issues on different screen sizes, or implementing mobile-first design patterns with Tailwind breakpoints.
---

# Responsive Design (Poirot)

Make Poirot dashboard pages work across all screen sizes with mobile-first Tailwind patterns.

## When to Activate

- Adapting a desktop layout for mobile/tablet
- Fixing layout overflow or cramped elements
- Reviewing responsive behavior of existing pages
- Building new pages with mobile-first approach

## Breakpoints (Tailwind)

```
sm:  640px   — Large phones landscape
md:  768px   — Tablets
lg:  1024px  — Small laptops
xl:  1280px  — Desktops
2xl: 1536px  — Wide screens
```

## Poirot Layout Patterns

### Grid Layouts
```typescript
// Card grids — stack on mobile, multi-column on desktop
<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">

// Stats row — 2 cols mobile, 4 cols desktop
<div className="grid grid-cols-2 lg:grid-cols-4 gap-4">

// Two-column layout — stack on mobile
<div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

// Sidebar layout
<div className="flex flex-col lg:flex-row gap-6">
  <aside className="w-full lg:w-64 shrink-0">{/* sidebar */}</aside>
  <main className="flex-1 min-w-0">{/* content */}</main>
</div>
```

### Navigation
```typescript
// Poirot sidebar — hidden on mobile, visible on desktop
// Mobile: bottom nav or hamburger menu
// Desktop: fixed sidebar with icons + labels

// Page header — stack on mobile
<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
  <h1 className="text-xl font-bold">Page Title</h1>
  <div className="flex gap-2">
    <Button size="sm">Action</Button>
  </div>
</div>
```

### Tables
```typescript
// Horizontal scroll on mobile
<div className="overflow-x-auto -mx-4 sm:mx-0">
  <table className="w-full min-w-[600px]">
    {/* table content */}
  </table>
</div>

// Or card layout on mobile, table on desktop
<div className="hidden lg:block">{/* Table view */}</div>
<div className="lg:hidden space-y-3">{/* Card view */}</div>
```

### Modals / Dialogs
```typescript
// Full screen on mobile, centered on desktop
<DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] overflow-y-auto">

// Step wizard — adjust padding
<div className="p-4 sm:p-6">
```

### Charts (Recharts)
```typescript
// Responsive height
<ResponsiveContainer width="100%" height={window.innerWidth < 640 ? 200 : 300}>

// Hide labels on small screens
<XAxis tick={{ fontSize: window.innerWidth < 640 ? 10 : 12 }} />

// Simplify legend on mobile
<Legend wrapperStyle={{ fontSize: window.innerWidth < 640 ? 10 : 12 }} />
```

## Common Responsive Fixes

### Text Overflow
```typescript
// Truncate long text
className="truncate max-w-[200px] sm:max-w-none"

// Break words in cards
className="break-words"

// Responsive font sizes
className="text-sm sm:text-base lg:text-lg"
```

### Spacing
```typescript
// Responsive padding
className="p-3 sm:p-4 lg:p-6"

// Responsive gap
className="gap-3 sm:gap-4 lg:gap-6"
```

### Hiding Elements
```typescript
// Hide on mobile, show on desktop
className="hidden sm:block"

// Show on mobile, hide on desktop
className="sm:hidden"

// Hide non-essential info on mobile
<span className="hidden lg:inline">{extraInfo}</span>
```

## Review Checklist

- [ ] No horizontal scroll on 375px viewport
- [ ] Touch targets at least 44x44px
- [ ] Text readable without zooming (min 14px)
- [ ] Cards stack vertically on mobile
- [ ] Modals don't overflow viewport
- [ ] Tables have horizontal scroll or card alternative
- [ ] Navigation accessible on mobile
- [ ] Charts readable on small screens
- [ ] Filters/search accessible on mobile (collapsible or sticky)
- [ ] No content hidden that's critical for mobile users

## Output Format

When adapting for responsive:
1. List the breakpoints where layout changes
2. Show before/after Tailwind classes
3. Note any components that need mobile-specific alternatives (table → cards)
