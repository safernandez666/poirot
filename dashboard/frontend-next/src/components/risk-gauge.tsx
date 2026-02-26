"use client";

interface RiskGaugeProps {
  score: number;
  size?: "sm" | "md" | "lg";
}

function getRiskLevel(score: number): { label: string; color: string; trackColor: string } {
  if (score >= 75) return { label: "CRITICAL", color: "#ef4444", trackColor: "rgba(239,68,68,0.15)" };
  if (score >= 50) return { label: "HIGH",     color: "#f97316", trackColor: "rgba(249,115,22,0.15)" };
  if (score >= 25) return { label: "MEDIUM",   color: "#eab308", trackColor: "rgba(234,179,8,0.15)" };
  return               { label: "LOW",     color: "#22c55e", trackColor: "rgba(34,197,94,0.15)" };
}

const sizes = {
  sm: { r: 44, sw: 7,  size: 110, scoreClass: "text-2xl", labelClass: "text-xs" },
  md: { r: 56, sw: 9,  size: 140, scoreClass: "text-4xl", labelClass: "text-sm" },
  lg: { r: 72, sw: 11, size: 180, scoreClass: "text-5xl", labelClass: "text-base" },
};

export function RiskGauge({ score, size = "md" }: RiskGaugeProps) {
  const { label, color, trackColor } = getRiskLevel(score);
  const { r, sw, size: dim, scoreClass, labelClass } = sizes[size];

  const cx = dim / 2;
  const cy = dim / 2;

  // Full circle circumference
  const circumference = 2 * Math.PI * r;

  // Leave a small gap at the bottom (270° of circle = 75%)
  const arcRatio   = 0.75;
  const arcLength  = circumference * arcRatio;
  const gapLength  = circumference * (1 - arcRatio);

  // How much of the arc to fill
  const filled     = arcLength * Math.min(Math.max(score, 0), 100) / 100;

  // Rotate so arc starts at bottom-left and ends at bottom-right
  const rotation   = 135; // degrees

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: dim, height: dim }}>
        <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`}>
          <defs>
            <filter id="ringGlow">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Track (background arc) */}
          <circle
            cx={cx} cy={cy} r={r}
            fill="none"
            stroke="#1a1a25"
            strokeWidth={sw}
            strokeDasharray={`${arcLength} ${gapLength}`}
            strokeDashoffset={0}
            strokeLinecap="round"
            transform={`rotate(${rotation} ${cx} ${cy})`}
          />

          {/* Colored arc */}
          <circle
            cx={cx} cy={cy} r={r}
            fill="none"
            stroke={color}
            strokeWidth={sw}
            strokeDasharray={`${filled} ${circumference - filled}`}
            strokeDashoffset={0}
            strokeLinecap="round"
            transform={`rotate(${rotation} ${cx} ${cy})`}
            filter="url(#ringGlow)"
            style={{ transition: "stroke-dasharray 0.8s ease-out, stroke 0.4s ease" }}
          />
        </svg>

        {/* Center text */}
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`font-bold tabular-nums leading-none ${scoreClass}`} style={{ color }}>
            {score}
          </span>
          <span className={`font-semibold mt-1 ${labelClass}`} style={{ color }}>
            {label}
          </span>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Risk Score</p>
    </div>
  );
}
