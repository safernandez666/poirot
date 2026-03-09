---
name: web-design-guidelines
description: Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices". Adapted for Poirot (Next.js 14, shadcn/ui, Tailwind CSS, cyber dark theme).
---

# Web Interface Guidelines (Poirot)

Review frontend files for compliance with modern web interface best practices. Based on Vercel's Web Interface Guidelines, adapted for the Poirot DSPM dashboard.

## When to Activate

- Reviewing UI components for accessibility
- Auditing UX patterns and interactions
- Checking design consistency
- Building new pages or components
- Before frontend PRs

## How to Review

1. Read the specified files (or ask which files to review)
2. Check against all rules below
3. Output findings in `file:line — rule — suggestion` format

---

## Rules

### 1. Accessibility

- [ ] Interactive elements have accessible labels (`aria-label`, `aria-labelledby`, or visible text)
- [ ] Use semantic HTML (`<button>` not `<div onClick>`, `<nav>`, `<main>`, `<section>`)
- [ ] `onClick` handlers on non-button elements must have `onKeyDown` + `role` + `tabIndex`
- [ ] Images have `alt` text (decorative images use `alt=""`)
- [ ] Skip navigation link for keyboard users
- [ ] Color is not the only indicator of state (add icons, text, or patterns)
- [ ] Contrast ratio meets WCAG AA (4.5:1 for text, 3:1 for large text)

```typescript
// BAD
<div onClick={handleClick}>Click me</div>

// GOOD
<button onClick={handleClick}>Click me</button>

// If div is necessary:
<div onClick={handleClick} onKeyDown={handleKeyDown} role="button" tabIndex={0}>
  Click me
</div>
```

### 2. Focus States

- [ ] All interactive elements have visible focus styles
- [ ] Use `focus-visible` (not `focus`) to avoid showing focus ring on click
- [ ] Never use bare `outline-none` without a replacement focus indicator
- [ ] Tab order is logical (follows visual layout)

```typescript
// BAD — removes focus indicator entirely
className="outline-none"

// GOOD — only removes for mouse, shows for keyboard
className="focus:outline-none focus-visible:ring-2 focus-visible:ring-cyber-accent"
```

### 3. Forms

- [ ] Inputs have `autocomplete` attribute where applicable
- [ ] Use correct `type` for inputs (`email`, `password`, `url`, `tel`, `number`)
- [ ] Never block paste on password fields
- [ ] Error messages are specific (not just "Invalid input")
- [ ] Labels are associated with inputs (`htmlFor` or wrapping `<label>`)
- [ ] Form submission shows loading state
- [ ] Disabled buttons have `aria-disabled` and explanation

```typescript
// Poirot pattern — Settings page inputs
<Input
  type="password"
  autoComplete="off"
  value={config.apiKey}
  onChange={(e) => setConfig({...config, apiKey: e.target.value})}
/>
<Label htmlFor="openrouter-key">OpenRouter API Key</Label>
```

### 4. Animation & Motion

- [ ] Respect `prefers-reduced-motion` for all animations
- [ ] Use compositor-friendly properties (`transform`, `opacity`) not `width`/`height`/`top`/`left`
- [ ] No `transition: all` — be explicit about what transitions
- [ ] Framer Motion: use `layout` prop carefully, keep durations under 300ms for UI, 500ms for page transitions

```typescript
// BAD
className="transition-all"

// GOOD
className="transition-opacity duration-200"

// Framer Motion — Poirot pattern
<motion.div
  initial={{ opacity: 0, x: -10 }}
  animate={{ opacity: 1, x: 0 }}
  transition={{ delay: Math.min(index * 0.02, 0.5) }}
/>

// Respect reduced motion
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
```

### 5. Typography

- [ ] Use `…` character (not `...`) for truncation
- [ ] Use curly quotes (" " ' ') in user-facing text
- [ ] Use `tabular-nums` for numbers that change (counters, stats, tables)
- [ ] Use `text-wrap: balance` for headings, `text-wrap: pretty` for paragraphs
- [ ] Don't use ALL CAPS in HTML — use `text-transform: uppercase` in CSS

```typescript
// Poirot — stats cards should use tabular nums
<div className="font-mono tabular-nums text-2xl">{alertCount}</div>
```

### 6. Content Handling

- [ ] Truncate long text with `line-clamp` or `truncate` (Tailwind)
- [ ] Empty states have helpful messaging and action button
- [ ] Handle zero/one/many cases (pluralization)
- [ ] Long data (URLs, hashes, file paths) wraps or truncates gracefully

```typescript
// Poirot — alert location can be very long
<span className="truncate max-w-[300px]" title={alert.location}>
  {alert.location}
</span>

// Empty state
{alerts.length === 0 && (
  <div className="text-center py-12 text-muted-foreground">
    <p>No alerts found</p>
    <Button onClick={triggerScan}>Run your first scan</Button>
  </div>
)}
```

### 7. Images & Icons

- [ ] Images have explicit `width` and `height` (or aspect-ratio) to prevent layout shift
- [ ] Use `loading="lazy"` for below-fold images
- [ ] Use `fetchPriority="high"` for LCP images
- [ ] Lucide icons (via shadcn) should have consistent sizes

### 8. Performance

- [ ] Virtualize long lists (> 100 items) with `react-window` or similar
- [ ] No layout thrashing (reading then writing DOM in loops)
- [ ] Use `useMemo` for expensive computations, `useCallback` for stable references
- [ ] Skeleton loading instead of spinners for content areas
- [ ] Preconnect to API origin if external

```typescript
// Poirot — always use Skeleton for loading states
{loading ? (
  <Skeleton className="h-8 w-full" />
) : (
  <CardContent>{data}</CardContent>
)}
```

### 9. Navigation & State

- [ ] URL reflects current state (filters, selected tab, page)
- [ ] Back button works as expected
- [ ] Deep-linking works (share URL → same view)
- [ ] Destructive actions require confirmation dialog
- [ ] Navigation feedback (active state on current page link)

```typescript
// Poirot — filters should be in URL params
const searchParams = useSearchParams();
const severity = searchParams.get('severity') || 'all';
```

### 10. Touch & Interaction

- [ ] Touch targets at least 44x44px
- [ ] No hover-only interactions (must work on touch)
- [ ] Use `touch-action: manipulation` to remove 300ms tap delay
- [ ] `overscroll-behavior: contain` on scrollable modals/drawers

### 11. Dark Theme (Poirot-specific)

- [ ] Use `color-scheme: dark` in CSS
- [ ] Use semantic Tailwind colors (`bg-cyber-dark`, `border-cyber-border`, `text-muted-foreground`)
- [ ] Don't hardcode colors — use CSS variables or Tailwind theme tokens
- [ ] Test text readability on dark backgrounds
- [ ] Status colors consistent: CRITICAL=red, HIGH=orange, MEDIUM=yellow, LOW=blue

```typescript
// Poirot status colors — use consistently
const statusColors = {
  CRITICAL: "bg-red-500/20 text-red-400 border-red-500/30",
  HIGH: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  MEDIUM: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  LOW: "bg-blue-500/20 text-blue-400 border-blue-500/30",
};
```

### 12. Locale & i18n

- [ ] Use `Intl.DateTimeFormat` for dates (not manual formatting)
- [ ] Use `Intl.NumberFormat` for numbers (thousands separators)
- [ ] Don't concatenate translated strings

```typescript
// GOOD
new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date)

// BAD
`${date.getMonth()}/${date.getDate()}/${date.getFullYear()}`
```

### 13. Hydration Safety (Next.js)

- [ ] Don't read `window`/`localStorage`/`Date.now()` during render without `useEffect`
- [ ] Use `suppressHydrationWarning` for dynamic client-only values (timestamps)
- [ ] Controlled inputs must have both `value` and `onChange`

### 14. Copy & Messaging

- [ ] Use active voice ("Scan completed" not "The scan has been completed")
- [ ] Use title case for headings, sentence case for descriptions
- [ ] Button labels are specific ("Run Scan" not "Submit", "Delete Alert" not "OK")
- [ ] Error messages explain what happened AND what to do next
- [ ] No technical jargon in user-facing messages (no raw error codes)

### 15. Anti-Patterns Checklist

Flag these if found:

- [ ] `user-select: none` on selectable content
- [ ] Disabled zoom (`maximum-scale=1`)
- [ ] Paste blocked on inputs
- [ ] `cursor: pointer` on buttons (browsers already do this)
- [ ] Custom scrollbar styling that hides native scrollbar functionality
- [ ] `pointer-events: none` as a substitute for proper `disabled` state
- [ ] Placeholder text used as the only label
- [ ] Auto-playing animations without reduced-motion check

---

## Output Format

When reviewing, output findings as:

```
## UX/UI Review: [filename]

### Issues Found

1. `src/app/alerts/page.tsx:45` — **Accessibility** — `<div onClick>` should be `<button>`. Non-semantic element missing role and keyboard handler.

2. `src/app/settings/page.tsx:120` — **Focus** — `outline-none` without `focus-visible` replacement. Keyboard users lose focus indicator.

3. `src/components/alert-card.tsx:23` — **Content** — Long location string not truncated. Add `truncate` class with `title` attribute.

### Passed
- Dark theme consistency
- Skeleton loading states
- Severity color mapping
```

## Pre-Review Checklist

- [ ] All interactive elements are keyboard accessible
- [ ] Focus states visible for keyboard navigation
- [ ] Loading states use Skeleton components
- [ ] Empty states have helpful messaging
- [ ] Animations respect prefers-reduced-motion
- [ ] Dark theme colors use semantic tokens
- [ ] Numbers use tabular-nums for alignment
- [ ] Destructive actions have confirmation
- [ ] URLs reflect application state
- [ ] Touch targets are at least 44x44px

**Remember:** Good UX is invisible. Users should never struggle to understand what's happening or what to do next.
