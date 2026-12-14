---
name: ui-ux-review
description: Review UI/UX of Poirot pages for usability, accessibility, and design consistency. Use when asked to audit a page, review user flows, check accessibility, or improve UX. Combines UX research methodology with Poirot-specific patterns.
---

# UX Review & Audit (Poirot)

Comprehensive UX review methodology for Poirot dashboard pages.

## When to Activate

- Reviewing a page before release
- Auditing user flows for usability issues
- Accessibility review
- Comparing design alternatives
- Post-user-feedback analysis

## Review Framework

### 1. First Impressions (5-second test)
- What is the page about? Is it clear immediately?
- What is the primary action? Is it visible?
- Is the visual hierarchy correct? (most important info largest/first)

### 2. User Flow Analysis
For each user task on the page:
- How many clicks to complete the task?
- Are there dead ends?
- Is the next step obvious?
- Is there feedback after each action? (toast, state change, loading indicator)

### 3. Information Architecture
- Is content grouped logically?
- Are labels clear and consistent?
- Is the most important information visible without scrolling?
- Are filters/search discoverable?

### 4. Accessibility Audit (WCAG AA)

```
CRITICAL:
- [ ] Keyboard navigable (Tab, Enter, Escape)
- [ ] Focus visible on all interactive elements
- [ ] Screen reader announces state changes
- [ ] Color not sole indicator of meaning

HIGH:
- [ ] Contrast ratio ≥ 4.5:1 (text), ≥ 3:1 (large text)
- [ ] Touch targets ≥ 44x44px
- [ ] Error messages specific and actionable
- [ ] Form inputs have labels

MEDIUM:
- [ ] Skip navigation link
- [ ] Heading hierarchy (h1 > h2 > h3)
- [ ] aria-labels on icon-only buttons
- [ ] Focus trap in modals
```

### 5. Poirot Design Consistency

```
Theme:
- [ ] Uses cyber-dark, cyber-border, cyber-cyan consistently
- [ ] Severity colors: CRITICAL=red, HIGH=orange, MEDIUM=yellow, LOW=blue
- [ ] Glow effects match other pages
- [ ] Card style matches (rounded-xl, hover glow, border accent)

Components:
- [ ] Uses shadcn/ui (not custom) for Button, Card, Badge, Dialog, Select
- [ ] Loading states use Skeleton (not spinners)
- [ ] Empty states have icon + message + action
- [ ] Toasts for success/error feedback (Sonner)

Typography:
- [ ] Stats use font-mono tabular-nums
- [ ] Headings: text-xl font-bold
- [ ] Descriptions: text-sm text-muted-foreground
- [ ] Badge text: text-[10px] uppercase font-bold

Spacing:
- [ ] Page sections: space-y-6
- [ ] Card padding: p-4
- [ ] Grid gaps: gap-4
- [ ] Filter bar: gap-3
```

### 6. Responsive Check

Test at these widths:
- 375px (iPhone SE)
- 768px (iPad)
- 1280px (laptop)
- 1920px (desktop)

```
- [ ] No horizontal scroll at 375px
- [ ] Cards stack on mobile
- [ ] Tables scroll or convert to cards
- [ ] Modals fit viewport
- [ ] Text readable without zoom
```

### 7. Performance Perception

- [ ] Skeleton shows within 100ms
- [ ] Content appears within 1s
- [ ] Interactions respond within 100ms
- [ ] No layout shift when content loads
- [ ] Animations don't block interaction

## Heuristic Evaluation (Nielsen's 10)

| # | Heuristic | Check |
|---|-----------|-------|
| 1 | Visibility of system status | Loading indicators, scan progress, connection status |
| 2 | Match real world | Security terminology matches industry standards |
| 3 | User control | Cancel, undo, back navigation works |
| 4 | Consistency | Same patterns across all pages |
| 5 | Error prevention | Confirmation on destructive actions, validation |
| 6 | Recognition over recall | Labels visible, not hidden in tooltips |
| 7 | Flexibility | Keyboard shortcuts, search, filters |
| 8 | Aesthetic & minimal | No clutter, progressive disclosure |
| 9 | Error recovery | Clear error messages with next steps |
| 10 | Help & docs | /docs page, tooltips on complex features |

## Output Format

```markdown
## UX Review: [Page Name]

### Score: X/10

### Critical Issues (must fix)
1. **[Category]** — Description — Suggestion

### Improvements (should fix)
1. **[Category]** — Description — Suggestion

### Nice to Have
1. **[Category]** — Description — Suggestion

### What Works Well
- List of things that are good

### Accessibility Score: X/10
- Issues found: ...
```

## Comparative Analysis

When comparing two designs:
1. List the key differences
2. Evaluate each against the framework above
3. Consider: which has fewer clicks for the primary task?
4. Consider: which is more consistent with existing Poirot pages?
5. Recommend one with clear reasoning
