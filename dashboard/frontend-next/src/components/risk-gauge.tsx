"use client";

interface RiskGaugeProps {
  score: number;
  size?: "sm" | "md" | "lg";
}

function getRiskLevel(score: number): { label: string; color: string } {
  if (score >= 75) return { label: "CRITICAL", color: "#ef4444" };
  if (score >= 50) return { label: "HIGH",     color: "#f97316" };
  if (score >= 25) return { label: "MEDIUM",   color: "#eab308" };
  return                   { label: "LOW",     color: "#22c55e" };
}

const sizes = {
  sm: { width: 120, stroke: 8,  fontClass: "text-2xl", labelClass: "text-xs" },
  md: { width: 180, stroke: 12, fontClass: "text-4xl", labelClass: "text-sm" },
  lg: { width: 240, stroke: 14, fontClass: "text-5xl", labelClass: "text-base" },
};

export function RiskGauge({ score, size = "md" }: RiskGaugeProps) {
  const { label, color } = getRiskLevel(score);
  const { width, stroke, fontClass, labelClass } = sizes[size];

  const radius = (width - stroke) / 2;
  const cx = width / 2;
  const cy = width / 2;

  // Semi-circle arc path (left to right along bottom half)
  const arcPath = `M ${stroke / 2} ${cy} A ${radius} ${radius} 0 0 1 ${width - stroke / 2} ${cy}`;

  // Circumference of a full circle = 2πr, but we only draw a semi-circle = πr
  const halfCircumference = radius * Math.PI;
  // How much of the arc to draw (0-100 mapped to 0-halfCircumference)
  const dashArray = halfCircumference;
  const dashOffset = halfCircumference - (Math.min(Math.max(score, 0), 100) / 100) * halfCircumference;

  // Needle angle: -90deg = left end, +90deg = right end
  const needleAngle = -90 + (score / 100) * 180;
  const rad = (needleAngle * Math.PI) / 180;
  const needleLen = radius - stroke - 4;
  const nx = cx + needleLen * Math.cos(rad);
  const ny = cy + needleLen * Math.sin(rad);

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width, height: cy + 28 }}>
        <svg width={width} height={cy + 28} viewBox={`0 0 ${width} ${cy + 28}`} className="overflow-visible">
          <defs>
            <linearGradient id="gaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%"   stopColor="#22c55e" />
              <stop offset="33%"  stopColor="#eab308" />
              <stop offset="66%"  stopColor="#f97316" />
              <stop offset="100%" stopColor="#ef4444" />
            </linearGradient>
            <filter id="needleGlow">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>

          {/* Track */}
          <path d={arcPath} fill="none" stroke="#1a1a25" strokeWidth={stroke} strokeLinecap="round" />

          {/* Colored arc */}
          <path
            d={arcPath}
            fill="none"
            stroke="url(#gaugeGrad)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${dashArray} ${dashArray}`}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke-dashoffset 0.8s ease-out" }}
          />

          {/* Needle */}
          <line
            x1={cx} y1={cy}
            x2={nx} y2={ny}
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            filter="url(#needleGlow)"
            style={{ transition: "x2 0.8s ease-out, y2 0.8s ease-out" }}
          />
          <circle cx={cx} cy={cy} r={5} fill={color} filter="url(#needleGlow)" />
        </svg>

        {/* Score display */}
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 text-center">
          <span className={`font-bold ${fontClass}`} style={{ color }}>{score}</span>
        </div>
      </div>

      <div className="mt-2 text-center">
        <span className={`font-semibold ${labelClass}`} style={{ color }}>{label}</span>
        <p className="text-xs text-muted-foreground mt-0.5">Risk Score</p>
      </div>
    </div>
  );
}
