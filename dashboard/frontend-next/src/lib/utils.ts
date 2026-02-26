import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getSeverityBgColor(severity: string): string {
  switch (severity) {
    case "CRITICAL": return "bg-gradient-to-br from-red-500/15 to-red-900/5 border-red-500/25";
    case "HIGH":     return "bg-gradient-to-br from-orange-500/15 to-orange-900/5 border-orange-500/25";
    case "MEDIUM":   return "bg-gradient-to-br from-yellow-500/15 to-yellow-900/5 border-yellow-500/25";
    default:         return "bg-gradient-to-br from-green-500/10 to-green-900/5 border-green-500/20";
  }
}

export function getSeverityNumBgColor(severity: number): string {
  switch (severity) {
    case 4: return "bg-gradient-to-br from-red-500/15 to-red-900/5 border-red-500/25";
    case 3: return "bg-gradient-to-br from-orange-500/15 to-orange-900/5 border-orange-500/25";
    case 2: return "bg-gradient-to-br from-yellow-500/15 to-yellow-900/5 border-yellow-500/25";
    default: return "bg-gradient-to-br from-green-500/10 to-green-900/5 border-green-500/20";
  }
}

export function getSeverityIconColor(severity: string): string {
  switch (severity) {
    case "CRITICAL": return "text-red-400";
    case "HIGH":     return "text-orange-400";
    case "MEDIUM":   return "text-yellow-400";
    default:         return "text-green-400";
  }
}

export function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const hrs  = Math.floor(mins / 60);
  const days = Math.floor(hrs / 24);
  if (days > 0)  return `${days}d ago`;
  if (hrs > 0)   return `${hrs}h ago`;
  if (mins > 0)  return `${mins}m ago`;
  return "just now";
}
