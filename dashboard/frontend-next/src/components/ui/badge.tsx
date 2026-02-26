import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive:
          "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "text-foreground",
        ghost: "border-transparent bg-cyber-dark text-muted-foreground",
        critical:
          "border-transparent bg-red-500 text-white hover:bg-red-600",
        high:
          "border-transparent bg-orange-500 text-white hover:bg-orange-600",
        medium:
          "border-transparent bg-yellow-500 text-white hover:bg-yellow-600",
        low:
          "border-transparent bg-green-500 text-white hover:bg-green-600",
        // Alert status variants
        status_new:
          "border-transparent bg-blue-500 text-white hover:bg-blue-600",
        status_sent:
          "border-transparent bg-indigo-500 text-white hover:bg-indigo-600",
        status_acknowledged:
          "border-transparent bg-green-600 text-white hover:bg-green-700",
        status_reopened:
          "border-transparent bg-orange-500 text-white hover:bg-orange-600",
        status_closed:
          "border-transparent bg-gray-500 text-white hover:bg-gray-600",
        status_false_positive:
          "border-transparent bg-purple-500 text-white hover:bg-purple-600",
        // TheHive case status variants
        status_open:
          "border-transparent bg-blue-500 text-white hover:bg-blue-600",
        status_inprogress:
          "border-transparent bg-green-600 text-white hover:bg-green-700",
        status_resolved:
          "border-transparent bg-gray-500 text-white hover:bg-gray-600",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
