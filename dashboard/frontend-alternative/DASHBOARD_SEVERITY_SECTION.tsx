"use client";

import { motion } from "framer-motion";
import { AlertTriangle, TrendingUp } from "lucide-react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { SeverityDonut } from "./SEVERITY_DONUT_IMPROVED";
import { Skeleton } from "@/components/ui/skeleton";

// Example usage in dashboard page
interface SeveritySectionProps {
  bySeverity?: Record<string, number>;
  totalAlerts: number;
  loading?: boolean;
}

export function SeveritySection({
  bySeverity,
  totalAlerts,
  loading,
}: SeveritySectionProps) {
  const data = [
    {
      name: "CRITICAL",
      value: bySeverity?.CRITICAL || 0,
      color: "#ef4444",
    },
    {
      name: "HIGH",
      value: bySeverity?.HIGH || 0,
      color: "#f97316",
    },
    {
      name: "MEDIUM",
      value: bySeverity?.MEDIUM || 0,
      color: "#eab308",
    },
    {
      name: "LOW",
      value: bySeverity?.LOW || 0,
      color: "#22c55e",
    },
  ];

  return (
    <Card className="h-full">
      <CardHeader
        icon={<AlertTriangle className="h-4 w-4 text-cyber-cyan" />}
        action={
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-center gap-1 text-xs text-muted-foreground"
          >
            <TrendingUp className="h-3 w-3" />
            <span>By severity</span>
          </motion.div>
        }
      >
        <CardTitle>Alerts by Severity</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex items-center justify-center py-4">
        {loading ? (
          <div className="flex flex-col items-center gap-4">
            <Skeleton className="w-48 h-48 rounded-full" />
            <div className="grid grid-cols-2 gap-2 w-full max-w-xs">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          </div>
        ) : (
          <SeverityDonut data={data} total={totalAlerts} />
        )}
      </CardContent>
    </Card>
  );
}

// Example of how it replaces the old section in page.tsx:
/*
OLD CODE:
<Card className="rounded-xl shadow-sm">
  <CardHeader className="p-4 pb-2">
    <h3 className="font-semibold text-sm flex items-center gap-2">
      <AlertTriangle className="h-4 w-4 text-muted-foreground" />
      Alerts by Severity
    </h3>
  </CardHeader>
  <CardContent className="px-4 pb-4 pt-0">
    {loading ? (
      <Skeleton className="h-48 w-full" />
    ) : (
      <SeverityDonutChart
        data={Object.entries(data?.by_severity ?? {}).map(([name, value]) => ({
          name,
          value,
          color: ...
        }))}
        total={totalAlerts}
      />
    )}
  </CardContent>
</Card>

NEW CODE:
<SeveritySection 
  bySeverity={data?.by_severity} 
  totalAlerts={totalAlerts} 
  loading={loading} 
/>
*/
