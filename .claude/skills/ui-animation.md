---
name: ui-animation
description: Add animations and micro-interactions to Poirot UI. Use when implementing entrance animations, transitions, loading states, hover effects, or page transitions with Framer Motion and CSS.
---

# Animation & Micro-interactions (Poirot)

Implement smooth, performant animations using Framer Motion and CSS transitions in Poirot's cyber dark theme.

## When to Activate

- Adding entrance animations to lists/cards
- Creating loading/skeleton transitions
- Implementing hover effects and micro-interactions
- Page or modal transitions
- Progress indicators and status animations

## Animation Library

**Framer Motion** for complex animations, **Tailwind transitions** for simple hover/focus states.

## Poirot Animation Patterns

### List Item Entrance (Staggered)
```typescript
import { motion } from "framer-motion";

// Staggered list with capped delay
{items.map((item, index) => (
  <motion.div
    key={item.id}
    initial={{ opacity: 0, y: 20 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay: Math.min(index * 0.04, 0.5) }}
  >
    <ItemCard item={item} />
  </motion.div>
))}
```

### Card Entrance (Fade + Scale)
```typescript
<motion.div
  initial={{ opacity: 0, scale: 0.95 }}
  animate={{ opacity: 1, scale: 1 }}
  transition={{ duration: 0.2 }}
>
```

### Modal / Dialog
```typescript
import { AnimatePresence, motion } from "framer-motion";

<AnimatePresence mode="wait">
  {isOpen && (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.15 }}
    >
      {/* Modal content */}
    </motion.div>
  )}
</AnimatePresence>
```

### Step Wizard Transitions
```typescript
<AnimatePresence mode="wait">
  <motion.div
    key={currentStep}
    initial={{ opacity: 0, x: direction > 0 ? 20 : -20 }}
    animate={{ opacity: 1, x: 0 }}
    exit={{ opacity: 0, x: direction > 0 ? -20 : 20 }}
    transition={{ duration: 0.2 }}
  >
    {stepContent}
  </motion.div>
</AnimatePresence>
```

### Number Counter
```typescript
import { useMotionValue, useTransform, animate, motion } from "framer-motion";

function AnimatedCounter({ value }: { value: number }) {
  const count = useMotionValue(0);
  const rounded = useTransform(count, Math.round);

  useEffect(() => {
    const controls = animate(count, value, { duration: 1 });
    return controls.stop;
  }, [value]);

  return <motion.span>{rounded}</motion.span>;
}
```

### Glow Pulse (Status Indicator)
```typescript
// CSS animation for status glow
<div className="relative">
  <div className="absolute inset-0 rounded-full bg-cyber-cyan/20 blur-xl animate-pulse" />
  <div className="relative w-3 h-3 rounded-full bg-cyber-cyan" />
</div>

// Or scanning indicator
<div className="h-1 bg-cyber-dark rounded-full overflow-hidden">
  <motion.div
    className="h-full bg-gradient-to-r from-cyber-cyan/0 via-cyber-cyan to-cyber-cyan/0"
    animate={{ x: ["-100%", "100%"] }}
    transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
  />
</div>
```

### Hover Effects (CSS Transitions)
```typescript
// Card hover — border glow + background shift
className="border border-cyber-border hover:border-cyber-cyan/40
           transition-all duration-300 group"

// Icon color on hover
className="text-muted-foreground group-hover:text-cyber-cyan transition-colors"

// Background glow intensify on hover
className="opacity-15 group-hover:opacity-25 transition-opacity duration-500"

// Scale on hover (buttons/icons)
className="hover:scale-105 active:scale-95 transition-transform"
```

### Skeleton → Content Transition
```typescript
<AnimatePresence mode="wait">
  {loading ? (
    <motion.div key="skeleton" exit={{ opacity: 0 }}>
      <Skeleton className="h-32 w-full" />
    </motion.div>
  ) : (
    <motion.div
      key="content"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      {content}
    </motion.div>
  )}
</AnimatePresence>
```

## Performance Rules

1. **Only animate `transform` and `opacity`** — these are GPU-composited
2. **Never animate `width`, `height`, `top`, `left`** — causes layout thrashing
3. **Cap stagger delays** — `Math.min(index * 0.04, 0.5)` prevents long waits on large lists
4. **Keep durations short** — 150-300ms for UI, 400-500ms max for page transitions
5. **Respect reduced motion**:
```typescript
const prefersReducedMotion = typeof window !== 'undefined'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

<motion.div
  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
  animate={{ opacity: 1, y: 0 }}
/>
```

## Anti-Patterns

- `transition: all` — be explicit about what transitions
- Animations longer than 500ms for UI elements
- Layout animations on lists (use `layoutId` carefully)
- Animating on every re-render (use `key` to control)
- Blocking interactions during animations
