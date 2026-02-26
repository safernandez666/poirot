"use client";

import { TimelineChart } from "@/components/timeline-chart";

export default function TimelinePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Timeline</h1>
        <p className="text-muted-foreground text-sm">
          Alert activity over the last 30 days
        </p>
      </div>
      <TimelineChart />
    </div>
  );
}
