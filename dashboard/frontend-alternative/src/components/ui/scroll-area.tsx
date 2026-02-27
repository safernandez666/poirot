import { cn } from "@/lib/utils";

interface ScrollAreaProps {
  children: React.ReactNode;
  className?: string;
  maxHeight?: string;
}

export function ScrollArea({ children, className, maxHeight }: ScrollAreaProps) {
  return (
    <div
      className={cn(
        "overflow-y-auto scrollbar-thin scrollbar-thumb-cyber-border scrollbar-track-transparent",
        className
      )}
      style={{ maxHeight }}
    >
      {children}
    </div>
  );
}
