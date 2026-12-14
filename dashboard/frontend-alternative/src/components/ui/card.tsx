import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  glow?: boolean;
  noPadding?: boolean;
}

export function Card({
  children,
  className,
  hover = false,
  glow = false,
  noPadding = false,
}: CardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className={cn(
        "relative rounded-xl bg-cyber-panel border border-cyber-border overflow-hidden",
        hover && "hover:border-cyber-cyan/30 transition-colors cursor-pointer",
        glow && "shadow-lg shadow-cyan-500/10",
        !noPadding && "p-5",
        className
      )}
    >
      {/* Decorative corner */}
      <div className="absolute top-0 right-0 w-8 h-8 overflow-hidden">
        <div className="absolute top-0 right-0 w-[1px] h-4 bg-gradient-to-b from-cyber-cyan/50 to-transparent" />
        <div className="absolute top-0 right-0 h-[1px] w-4 bg-gradient-to-l from-cyber-cyan/50 to-transparent" />
      </div>
      {children}
    </motion.div>
  );
}

interface CardHeaderProps {
  children: React.ReactNode;
  className?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

export function CardHeader({ children, className, icon, action }: CardHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between mb-4", className)}>
      <div className="flex items-center gap-3">
        {icon && (
          <div className="p-2 rounded-lg bg-cyber-dark border border-cyber-border">
            {icon}
          </div>
        )}
        <div>{children}</div>
      </div>
      {action}
    </div>
  );
}

export function CardTitle({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h3 className={cn("text-base font-semibold text-foreground", className)}>
      {children}
    </h3>
  );
}

export function CardDescription({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("text-sm text-muted-foreground", className)}>{children}</p>
  );
}

export function CardContent({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn("", className)}>{children}</div>;
}
