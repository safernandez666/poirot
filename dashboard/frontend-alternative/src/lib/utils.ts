import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: string | Date): string {
  const d = new Date(date);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeTime(date: string | Date): string {
  const now = new Date();
  const d = new Date(date);
  const diffInSeconds = Math.floor((now.getTime() - d.getTime()) / 1000);

  if (diffInSeconds < 60) return "just now";
  if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
  if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
  return `${Math.floor(diffInSeconds / 86400)}d ago`;
}

export function getSeverityColor(severity: string): string {
  switch (severity.toUpperCase()) {
    case "CRITICAL":
      return "#ef4444";
    case "HIGH":
      return "#f97316";
    case "MEDIUM":
      return "#eab308";
    case "LOW":
      return "#22c55e";
    default:
      return "#6b7280";
  }
}

export function getSeverityBgColor(severity: string): string {
  switch (severity.toUpperCase()) {
    case "CRITICAL":
      return "bg-red-500/10 border-red-500/30 text-red-400";
    case "HIGH":
      return "bg-orange-500/10 border-orange-500/30 text-orange-400";
    case "MEDIUM":
      return "bg-yellow-500/10 border-yellow-500/30 text-yellow-400";
    case "LOW":
      return "bg-green-500/10 border-green-500/30 text-green-400";
    default:
      return "bg-gray-500/10 border-gray-500/30 text-gray-400";
  }
}

export function getRiskLevel(score: number): { label: string; color: string } {
  if (score >= 75) return { label: "CRITICAL", color: "#ef4444" };
  if (score >= 50) return { label: "HIGH", color: "#f97316" };
  if (score >= 25) return { label: "MEDIUM", color: "#eab308" };
  return { label: "LOW", color: "#22c55e" };
}
